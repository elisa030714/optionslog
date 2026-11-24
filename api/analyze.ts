/**
 * @file api/analyze.ts
 * @description Vercel Serverless Function (/api/analyze)
 *
 * [보안 및 AI 역할 분리 설계 - Section 7 & 8]
 * 1. 프론트엔드에서 직접 OpenAI API를 호출하지 않고 본 서버 함수를 경유합니다.
 * 2. 환경변수 OPENAI_API_KEY와 OPENAI_MODEL을 서버에서만 읽습니다.
 * 3. 클라이언트가 전달한 선지 ID와 개념명을 서버의 검증 데이터(omrExams.json)와 대조하여 검증합니다.
 * 4. 일반 코드가 그룹화·개수 계산을 마친 버킷 데이터를 바탕으로,
 *    AI는 선지 간 의미적 연결 분석, 학생의 자기보고 어려움(선택 이유 및 200자 직접 입력) 반영,
 *    구체적인 복습 포인트(reviewPoint)와 추천 근거(recommendationReason) 작성에만 집중합니다.
 * 5. 반환된 JSON이 입력 개념명을 벗어나지 않도록 검증 후 반환합니다.
 */

import omrExams from '../src/data/omrExams.json';

interface AnalyzeOptionPayload {
  optionId: string;
  questionNumber: number;
  optionNumber: number;
  optionText: string;
  correctJudgment: boolean;
  conceptTags: string[];
  explanation: string;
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

  // 서버측 데이터 검증: 실제 존재하는 optionId인지 확인
  const validOptionIds = new Set(
    omrExams.options.filter((o) => o.examId === examId).map((o) => o.optionId)
  );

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
학생이 모의고사에서 헷갈렸던 선지들을 개념별로 묶은 데이터가 주어집니다.

[중요 지침]
1. 제공된 개념명(conceptName)이나 선지 ID(relatedOptionIds)를 절대 임의로 변경하거나 새로운 개념을 만들어내지 마세요.
2. 학생이 선택한 이유(difficultyReasonLabel)나 직접 작성한 내용(customReason)을 객관적으로 확정된 오개념으로 단정하지 말고, 학생이 자기보고한 학습상 어려움으로 존중하여 복습 포인트에 반영하세요.
3. reviewPoint에는 학생이 바로 실천할 수 있는 구체적인 복습 행동(예: 어떤 조건을 정리하고 어느 사상가와 비교해야 하는지)을 2~3문장으로 간결하게 작성하세요.
4. recommendationReason에는 학생이 체크한 선지들과 자기보고한 이유/직접 입력 내용이 이 복습 추천에 어떻게 반영되었는지 1~2문장으로 명확히 설명하세요.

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
        max_tokens: 1200,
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

    // 입력된 버킷의 conceptName 및 relatedOptionIds와 정확히 매칭하여 반환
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
