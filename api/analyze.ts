/**
 * @file api/analyze.ts
 * @description Vercel Serverless Function (/api/analyze)
 *
 * 업로드된 9개 실제 평가원 기출(2025·2026·2027학년도 6월·9월·수능) 및 데모 데이터를 검증한 뒤
 * OpenAI GPT API로 개념별 복습 포인트와 추천 근거를 생성합니다.
 */

import fs from 'node:fs';
import path from 'node:path';

interface AnalyzeOptionPayload {
  optionId: string;
  questionNumber: number;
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
  options: AnalyzeOptionPayload[];
}

interface VercelRequest {
  method?: string;
  body?: {
    examId?: string;
    buckets?: AnalyzeBucketPayload[];
  };
}

interface VercelResponse {
  status: (code: number) => VercelResponse;
  json: (data: unknown) => void;
}

/** 서버에서 examId에 해당하는 유효한 optionId 집합을 생성 (실제 기출 + 데모 폴백) */
function getValidOptionIdsForExam(examId: string): Set<string> {
  const validSet = new Set<string>();

  // 1. 데모 JSON 확인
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
    // 파일 읽기 실패 시 무시
  }

  // 2. 업로드된 실제 기출 해설 JSON 폴더 확인 (예: 2024_06_life_ethics -> 2024_06_life_ethics_exp.json)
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
    // 파일 읽기 실패 시 무시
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

  const { examId, buckets } = req.body || {};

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

  const systemPrompt = `당신은 수능 사회탐구(생활과 윤리) 모의고사 오답 분석 및 맞춤 복습 코치 '선지로그 AI'입니다.
학생이 실제 평가원 모의고사·수능에서 헷갈렸던 선지들을 공통 개념·사상가별로 묶은 데이터(선지 원문, 핵심 해설, 문항 오답률, 학생 자기보고)가 주어집니다.

[중요 지침]
1. 제공된 개념명(conceptName)이나 선지 ID(relatedOptionIds)를 절대 임의로 변경하거나 새로운 개념을 만들어내지 마세요.
2. 학생이 선택한 이유(difficultyReasonLabel)나 직접 작성한 내용(customReason)을 객관적으로 확정된 오개념으로 단정하지 말고, 학생이 자기보고한 학습상 어려움으로 존중하여 복습 포인트에 반영하세요.
3. reviewPoint에는 학생이 바로 실천할 수 있는 구체적인 복습 행동(예: 어떤 사상가의 어떤 개념을 비교하고 어느 선지 함정을 주의해야 하는지)을 2~3문장으로 간결하게 작성하세요.
4. recommendationReason에는 학생이 체크한 선지 번호, 문항 오답률, 자기보고한 이유/직접 입력 내용이 이 복습 추천에 어떻게 반영되었는지 1~2문장으로 명확히 설명하세요.

반드시 아래 JSON 형식으로만 응답하세요:
{
  "conceptCards": [
    {
      "conceptName": "입력된 개념명 그대로",
      "relatedOptionIds": ["입력된 선지 ID 배열 그대로"],
      "selectedCount": 2,
      "reviewPoint": "구체적인 복습 행동 가이드",
      "recommendationReason": "학생의 자기보고 어려움 및 직접 입력이 어떻게 반영되었는지 설명"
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
        temperature: 0.3,
        max_tokens: 1400,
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
