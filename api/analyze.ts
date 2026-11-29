/**
 * @file api/analyze.ts
 * @description Vercel Serverless Function (/api/analyze)
 *
 * 학생이 체크한 선지 원문, 검증된 해설, 오답률, 자기보고(선택 이유 및 200자 직접 입력)를 바탕으로
 * 공통 혼동 지점, 핵심 개념 비교(근거가 있을 때만), 다음 문제 판단 질문, 근거 부족 여부를 JSON으로 생성합니다.
 */

import fs from 'node:fs';
import path from 'node:path';

interface AnalyzeOptionPayload {
  optionId: string;
  questionNumber: number;
  questionTopic?: string;
  thinkers?: string[];
  optionNumber: number;
  optionText: string;
  correctJudgment: boolean;
  conceptTags: string[];
  explanation: string;
  questionWrongRate?: number;
  optionChoiceRate?: number;
  difficultyReasonLabel: string;
  customReason: string;
}

interface AnalyzeBucketPayload {
  conceptName: string;
  relatedOptionIds: string[];
  selectedCount: number;
  distinctQuestionCount?: number;
  repeatPatternLabel?: string;
  options: AnalyzeOptionPayload[];
}

interface VercelRequest {
  method?: string;
  body?: {
    action?: 'analyze' | 'compare_reflection';
    examId?: string;
    buckets?: AnalyzeBucketPayload[];
    // compare_reflection 전용 필드
    conceptName?: string;
    relatedOptionIds?: string[];
    studentExplanation?: string;
    comparisonPair?: unknown;
    options?: AnalyzeOptionPayload[];
  };
}

interface VercelResponse {
  status: (code: number) => VercelResponse;
  json: (data: unknown) => void;
}

/** 서버에서 examId에 해당하는 유효한 optionId 집합을 생성 (실제 기출 + 데모 폴백) */
function getValidOptionIdsForExam(examId: string): Set<string> {
  const validSet = new Set<string>();

  try {
    const demoPath = path.join(process.cwd(), 'src', 'data', 'omrExams.json');
    if (fs.existsSync(demoPath)) {
      const demoJson = JSON.parse(fs.readFileSync(demoPath, 'utf8')) as {
        options?: Array<{ examId: string; optionId: string }>;
      };
      for (const o of demoJson.options ?? []) {
        if (o.examId === examId) {
          validSet.add(o.optionId);
        }
      }
    }
  } catch {
    // ignore
  }

  try {
    const expPath = path.join(
      process.cwd(),
      'src',
      'data',
      'life_ethics_exp_json_files',
      `${examId}_exp.json`
    );
    if (fs.existsSync(expPath)) {
      const expJson = JSON.parse(fs.readFileSync(expPath, 'utf8')) as {
        questions?: Array<{ question_no: number }>;
      };
      for (const q of expJson.questions ?? []) {
        for (let optNum = 1; optNum <= 5; optNum++) {
          validSet.add(
            `${examId}_q${String(q.question_no).padStart(2, '0')}_opt${optNum}`
          );
        }
      }
    }
  } catch {
    // ignore
  }

  return validSet;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed. Use POST.' });
  }

  const apiKey = process.env.OPENAI_API_KEY;
  const model = process.env.OPENAI_MODEL || 'gpt-4o-mini';

  if (!apiKey) {
    return res.status(503).json({
      error:
        '서버 환경변수 OPENAI_API_KEY가 설정되지 않았습니다. 로컬 데모에서는 Mock 분석 모드가 작동합니다.',
    });
  }

  const {
    action = 'analyze',
    examId,
    buckets,
    conceptName,
    relatedOptionIds,
    studentExplanation,
    comparisonPair,
    options,
  } = req.body || {};

  // =========================================================================
  // 분기 1: 'AI 설명과 비교하기' (학생의 최초 설명을 검증된 해설과 비교)
  // =========================================================================
  if (action === 'compare_reflection') {
    if (
      !examId ||
      !conceptName ||
      !studentExplanation ||
      !Array.isArray(relatedOptionIds) ||
      relatedOptionIds.length === 0
    ) {
      return res.status(400).json({
        error: '비교 피드백에 필요한 파라미터가 누락되었습니다.',
      });
    }

    const validOptionIds = getValidOptionIdsForExam(examId);
    for (const oid of relatedOptionIds) {
      if (!validOptionIds.has(oid)) {
        return res.status(400).json({
          error: `검증되지 않은 선지 ID가 포함되어 있습니다: ${oid}`,
        });
      }
    }

    const comparePrompt = `당신은 수능 사회탐구(생활과 윤리) 메타인지 학습 코치 '선지로그 AI'입니다.
학생이 AI 설명을 보기 전에 스스로 작성한 개념 설명을 아래 검증된 선지·해설 데이터와 비교해 짧고 정확하게 피드백하세요.

[원칙]
1. 학생 설명에서 실제로 검증된 해설과 일치하는 정확한 내용만 wellUnderstood로 인정하세요. 정확한 부분이 없으면 억지로 칭찬하지 말고 "작성한 내용에서는 핵심 조건이 아직 명확히 확인되지 않습니다."처럼 중립적으로 작성하세요.
2. 빠뜨린 조건, 혼동한 개념, 부정확한 표현은 toSupplement에 구체적으로 안내하세요.
3. 제공된 선지·해설에 없는 근거는 절대 지어내지 마세요.
4. 각 항목은 최대 1~2문장으로 간결하게 작성하세요.

반드시 아래 JSON 형식으로만 응답하세요:
{
  "wellUnderstood": "잘 이해한 부분 (1~2문장)",
  "toSupplement": "보완하면 좋은 부분 (1~2문장)",
  "nextCriterion": "다음 선지에서 확인할 짧은 판단 질문 또는 기준 (1문장)"
}`;

    try {
      const openAiRes = await fetch(
        'https://api.openai.com/v1/chat/completions',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model,
            response_format: { type: 'json_object' },
            temperature: 0.2,
            max_tokens: 500,
            messages: [
              { role: 'system', content: comparePrompt },
              {
                role: 'user',
                content: JSON.stringify({
                  conceptName,
                  studentExplanation: studentExplanation.slice(0, 300),
                  comparisonPair,
                  options,
                }),
              },
            ],
          }),
        }
      );

      if (!openAiRes.ok) {
        const errText = await openAiRes.text();
        return res.status(openAiRes.status).json({
          error: `OpenAI API 오류 (${openAiRes.status})`,
          details: errText.slice(0, 200),
        });
      }

      const completion = (await openAiRes.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const rawContent = completion.choices?.[0]?.message?.content || '{}';
      const parsed = JSON.parse(rawContent) as {
        wellUnderstood?: string;
        toSupplement?: string;
        nextCriterion?: string;
      };

      return res.status(200).json({
        wellUnderstood: parsed.wellUnderstood || '',
        toSupplement: parsed.toSupplement || '',
        nextCriterion: parsed.nextCriterion || '',
      });
    } catch (err) {
      return res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : '비교 피드백 생성 중 오류가 발생했습니다.',
      });
    }
  }

  // =========================================================================
  // 분기 2: 기존 STEP 3 오답 압축 리포트 생성
  // =========================================================================
  if (!examId || !Array.isArray(buckets) || buckets.length === 0) {
    return res.status(400).json({
      error: '유효한 examId와 선택된 선지 버킷(buckets)이 필요합니다.',
    });
  }

  const validOptionIds = getValidOptionIdsForExam(examId);

  for (const bucket of buckets) {
    for (const oid of bucket.relatedOptionIds) {
      if (!validOptionIds.has(oid)) {
        return res.status(400).json({
          error: `검증되지 않은 선지 ID가 포함되어 있습니다: ${oid}`,
        });
      }
    }
  }

  const systemPrompt = `당신은 수능 사회탐구(생활과 윤리) 오답 분석 코치 '선지로그 AI'입니다.
단순 요약이 아니라, 학생이 다음 선지를 볼 때 **무엇을 기준으로 구별해야 하는지** 알려주는 것이 목표입니다.

[엄격한 작성 원칙]
1. 제공된 개념명(conceptName)과 선지 ID(relatedOptionIds)를 절대 변경하거나 새로 만들어내지 마세요.
2. 선지 원문(optionText)과 해설(explanation)에 없는 내용은 절대 지어내지 마세요.
3. commonConfusionPoint: 학생이 체크한 선지들과 자기보고(difficultyReasonLabel, customReason)에서 드러난 공통 혼동 지점을 정확히 1문장으로 작성하세요.
4. comparisonPair: 제공된 선지·해설·사상가(thinkers)에 실제로 대비되는 두 개념(예: 롤스 vs 노직, 칸트 vs 공리주의, 같은 사상가의 두 원칙)이 명시된 경우에만 작성하세요. 단일 개념만 확인하면 되는 경우 반드시 null로 두고, 대신 singleConceptCriterion에 핵심 판단 기준 1문장을 작성하세요. 억지로 두 개념을 만들어 비교하지 마세요.
5. nextCheckQuestion: 학생이 다음 문제를 풀 때 즉시 적용할 수 있는 짧은 판단 질문 1개를 작성하세요 (예: "이 선지는 분배의 원칙을 묻는가, 소유 과정의 정당성을 묻는가?").
6. 학생의 자기보고(customReason, difficultyReasonLabel)는 객관적인 오개념 진단으로 단정하지 말고, "학생이 보고한 고민을 반영하여~"처럼 존중하는 표현을 쓰세요.
7. 선지 원문이 OCR로 불완전하거나 해설 근거가 부족한 경우 needsFurtherCheck를 true로 설정하세요.

반드시 아래 JSON 형식으로만 응답하세요:
{
  "conceptCards": [
    {
      "conceptName": "입력된 개념명 그대로",
      "relatedOptionIds": ["입력된 선지 ID 그대로"],
      "commonConfusionPoint": "AI가 발견한 공통 혼동 지점 (1문장)",
      "comparisonPair": {
        "conceptAName": "개념 A",
        "conceptASummary": "짧은 핵심 설명 (1문장)",
        "conceptBName": "개념 B",
        "conceptBSummary": "짧은 핵심 설명 (1문장)",
        "decisiveCriterion": "두 개념을 구분하는 결정적 기준"
      },
      "singleConceptCriterion": null,
      "nextCheckQuestion": "다음에 선지를 볼 때 확인할 짧은 판단 질문 1개",
      "needsFurtherCheck": false,
      "reviewPoint": "핵심 복습 요약 1~2문장",
      "recommendationReason": "학생이 선택한 선지 및 자기보고(직접 입력 포함)가 어떻게 반영되었는지 1~2문장"
    }
  ]
}`;

  try {
    const openAiRes = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        response_format: { type: 'json_object' },
        temperature: 0.25,
        max_tokens: 1800,
        messages: [
          { role: 'system', content: systemPrompt },
          {
            role: 'user',
            content: JSON.stringify({ examId, buckets }),
          },
        ],
      }),
    });

    if (!openAiRes.ok) {
      const errText = await openAiRes.text();
      return res.status(openAiRes.status).json({
        error: `OpenAI API 오류 (${openAiRes.status})`,
        details: errText.slice(0, 200),
      });
    }

    const completion = (await openAiRes.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const rawContent = completion.choices?.[0]?.message?.content || '{}';
    const parsed = JSON.parse(rawContent) as {
      conceptCards?: Array<{
        conceptName?: string;
        commonConfusionPoint?: string;
        comparisonPair?: {
          conceptAName?: string;
          conceptASummary?: string;
          conceptBName?: string;
          conceptBSummary?: string;
          decisiveCriterion?: string;
        } | null;
        singleConceptCriterion?: string | null;
        nextCheckQuestion?: string;
        needsFurtherCheck?: boolean;
        reviewPoint?: string;
        recommendationReason?: string;
      }>;
    };

    const validatedCards = buckets.map((b) => {
      const matched = parsed.conceptCards?.find(
        (c) => c.conceptName === b.conceptName
      );
      return {
        conceptName: b.conceptName,
        relatedOptionIds: b.relatedOptionIds,
        selectedCount: b.selectedCount,
        commonConfusionPoint: matched?.commonConfusionPoint || '',
        comparisonPair: matched?.comparisonPair ?? null,
        singleConceptCriterion: matched?.singleConceptCriterion ?? null,
        nextCheckQuestion: matched?.nextCheckQuestion || '',
        needsFurtherCheck: Boolean(matched?.needsFurtherCheck),
        reviewPoint: matched?.reviewPoint || '',
        recommendationReason: matched?.recommendationReason || '',
      };
    });

    return res.status(200).json({ conceptCards: validatedCards });
  } catch (err) {
    return res.status(500).json({
      error:
        err instanceof Error
          ? err.message
          : 'AI 분석 중 서버 오류가 발생했습니다.',
    });
  }
}
