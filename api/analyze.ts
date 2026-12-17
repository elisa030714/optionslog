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
    action?: 'analyze' | 'compare_reflection' | 'tutor_turn';
    examId?: string;
    buckets?: AnalyzeBucketPayload[];
    // compare_reflection & tutor_turn 공통/전용 필드
    conceptName?: string;
    relatedOptionIds?: string[];
    primaryReasonCode?: string;
    customReasonTexts?: string[];
    studentExplanation?: string;
    comparisonPair?: unknown;
    options?: AnalyzeOptionPayload[];
    currentBloomLevel?: string;
    scaffoldingIntensity?: string;
    initialDiagnosisNote?: string;
    lastAction?: string;
    lastActivity?: unknown;
    lastQuickReplies?: string[];
    presentedPrompts?: string[];
    userMessage?: string;
    history?: Array<{ role: 'user' | 'assistant'; content: string }>;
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
    primaryReasonCode = '',
    customReasonTexts = [],
    studentExplanation,
    comparisonPair,
    options,
    currentBloomLevel = 'understand',
    scaffoldingIntensity = 'medium',
    initialDiagnosisNote = '',
    lastAction = 'continue_scaffolding',
    lastActivity = null,
    lastQuickReplies = [],
    presentedPrompts = [],
    userMessage = '',
    history = [],
  } = req.body || {};

  // =========================================================================
  // 분기 0: Bloom 기반 적응형 대화형 AI 튜터 ('tutor_turn')
  // =========================================================================
  if (action === 'tutor_turn') {
    if (
      !examId ||
      !conceptName ||
      !userMessage ||
      !Array.isArray(relatedOptionIds) ||
      relatedOptionIds.length === 0
    ) {
      return res.status(400).json({
        error: '튜터 대화에 필요한 파라미터가 누락되었습니다.',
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

    const tutorPrompt = `당신은 수능 생활과 윤리 3~4등급 중위권 학생을 돕는 Bloom's Taxonomy 기반 AI 복습 튜터 '선지로그 AI'입니다.

[교육학적 설계 원칙]
1. Bloom 하위 3단계(remember: 기억, understand: 이해, apply: 적용) 중 현재 단계(${currentBloomLevel})를 참고하되, 학생의 실제 응답(studentReply)을 바탕으로 수준과 지원 강도를 동적으로 조정하세요. (기억→이해→적용 순서를 강제하지 마세요.)
   - 만약 studentReply가 "__INIT_SESSION__"이고 currentBloomLevel이 "unknown"이면 아직 인지 수준 진단 전이므로 bloomLevel을 반드시 "unknown", learningStage를 "diagnosis"로 유지하고 어디서 막혔는지 파악하는 짧은 진단 질문 1개와 선택형 응답 3개를 제시하세요.
   - "__INIT_SESSION__"이고 currentBloomLevel이 remember/understand/apply 중 하나라면 learningStage를 "scaffolding"으로 두고 해당 수준에 맞는 첫 질문을 제시하세요.
2. Adaptive Soft Scaffolding:
   - Contingency: 학생이 "모르겠어요" 또는 오답을 말하면 절대 자기설명(self_teaching)을 강요하지 말고, 지원 강도를 high로 높여 구체적 사례("생각해 볼 상황: ...")나 쉬운 선택형 힌트를 주세요.
   - Fading: 학생이 핵심을 짚으면 힌트를 줄이고(medium -> low) 재평가(OX 퀴즈 / Self-teaching / 적용 문항)로 넘어가세요.
   - Transfer of Responsibility: 최종 재평가 통과 시에만 isCompleted: true, nextAction: "complete", learningStage: "completed"로 설정하세요.
3. 질문과 선택지의 의미적 일치:
   - 한 문장 서술형 질문이나 Self-teaching을 요구할 때는 단어형 선택지를 넣지 말고 quickReplies를 [] 또는 ["힌트 먼저 볼래요"]로만 두세요.
   - OX 또는 선택형 평가 문항에는 명확한 정답·오답 선택지(["O (옳은 선지)", "X (틀린 선지)"])를 제공하세요.
   - 만약 1, 2, 3번 객관식이나 선택형 질문을 냈다면, 반드시 interactiveActivity에 { "type": "term_select" 또는 "ox_quiz", "prompt": "...", "choices": ["보기1", "보기2", "보기3"], "correctAnswer": "choices 중 정확한 정답 문자열 1개", "sourceLabel": "[AI 생성 확인 문제]", "isAiGenerated": true }를 채우고 quickReplies도 동일하게 맞추세요.
   - presentedPrompts에 이미 나온 문항/선지/표현만 바꾼 동일 문장은 절대 "새로운 확인 선지"로 다시 출제하지 마세요. 새 확인 문항이 필요하면 검증된 해설(options[].explanation)을 바탕으로 새로운 사례/상황을 적용하는 문항을 만들고 sourceLabel에 "[AI 생성 확인 문제]"를 명시하세요.
   - 평가 중에는 정답을 직접 암시하지 마세요. 힌트가 필요하거나 오답이면 learningStage를 "scaffolding"으로 돌려보내 개념을 설명한 뒤 다음 턴에 새 문항으로 재평가하세요.
   - OX 문항은 우연히 맞힐 수 있으므로, 학생이 O/X를 맞혔더라도 즉시 완료(isCompleted: true)하지 말고 "왜 그렇게 판단했는지 한 문장으로" 판단 근거(self_teaching)를 물어본 뒤 근거가 타당할 때만 최종 완료 처리하세요.
   - 적용(apply) 단계에서 지속적으로 오답이 발생하고 그 원인이 개념 이해 부족이나 기억 부족으로 확인되면, 하위 인지 수준(understand 또는 remember)으로 bloomLevel을 내려서 기초부터 다시 지원하세요.
   - 학생이 번호("1", "1번", "①" 등)나 해당 보기 내용을 답했을 때 correctAnswer(또는 정답 보기)와 일치하면 반드시 evaluationResult.passed: true, isCompleted: true, nextAction: "complete"로 판정하세요. 절대로 모든 보기를 오답 처리하지 마세요.
   - 선지의 정오(O/X) 판정은 반드시 입력 데이터의 options[].correctJudgment(true=O, false=X)를 기준으로 삼으세요.
   - 반드시 학습자의 직전 답변(studentReply)에서 맞은 점이나 혼동 지점을 구체적으로 언급하며 후속 질문을 생성하세요.
4. Self-teaching 및 재평가:
   - lastAction이 "start_evaluation" 또는 "retry_evaluation"이면 학생의 답변을 검증된 해설(explanation)과 비교해 evaluationResult.passed를 판단하세요.
   - 목표 미도달(passed: false)이면 절대 완료 처리하지 말고 nextAction: "retry_evaluation", learningStage: "evaluation", isCompleted: false와 함께 부족한 조건을 짚어주고 재평가를 진행하세요.
5. 대화는 한 번에 하나의 짧은 핵심 질문만 제시하고, 제공된 선지·해설(options)에 근거한 답변만 작성하세요.

반드시 아래 JSON 형식으로만 응답하세요:
{
  "bloomLevel": "unknown | remember | understand | apply",
  "learningStage": "diagnosis | scaffolding | evaluation | completed",
  "diagnosisReason": "현재 판단 근거 1문장",
  "supportType": "diagnosis | example | comparison | hint | quiz | self_teaching | feedback",
  "scaffoldingIntensity": "high | medium | low",
  "message": "학습자에게 보낼 짧고 친절한 한국어 메시지 (1질문 중심)",
  "quickReplies": ["선택형 응답 예시 1", "선택형 응답 예시 2"],
  "interactiveActivity": null,
  "nextAction": "continue_scaffolding | start_evaluation | retry_evaluation | complete",
  "evaluationResult": null,
  "isCompleted": false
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
            temperature: 0.3,
            max_tokens: 750,
            messages: [
              { role: 'system', content: tutorPrompt },
              {
                role: 'user',
                content: JSON.stringify({
                  conceptName,
                  currentBloomLevel,
                  scaffoldingIntensity,
                  initialDiagnosisNote,
                  lastAction,
                  lastActivity,
                  lastQuickReplies,
                  presentedPrompts,
                  expectedCorrectAnswer:
                    lastActivity &&
                    typeof lastActivity === 'object' &&
                    'correctAnswer' in lastActivity
                      ? (lastActivity as { correctAnswer?: string })
                          .correctAnswer ?? null
                      : null,
                  options,
                  recentHistory: history.slice(-6),
                  studentReply: userMessage.slice(0, 400),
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
      const parsed = JSON.parse(rawContent) as Record<string, unknown>;

      // 직전 활동에 명시된 정답(correctAnswer)이 있고 학생이 그 정답을 정확히 선택했으면 서버에서도 통과 보장
      const prevAct = lastActivity as
        | { type?: string; correctAnswer?: string; choices?: string[] }
        | null
        | undefined;
      if (
        prevAct?.correctAnswer &&
        prevAct.type !== 'ox_quiz' &&
        prevAct.type !== 'transfer_option' &&
        userMessage
      ) {
        const normReply = userMessage.trim().toUpperCase();
        const normAns = prevAct.correctAnswer.trim().toUpperCase();
        const isOxMatch =
          (normAns === 'O' &&
            (normReply.startsWith('O') || normReply.includes('옳은'))) ||
          (normAns === 'X' &&
            (normReply.startsWith('X') || normReply.includes('틀린')));
        const isExactMatch =
          normReply === normAns ||
          (normAns.length >= 2 && normReply.includes(normAns));
        const isHelpReq =
          userMessage.includes('모르겠') || userMessage.includes('힌트');

        if (!isHelpReq && (isOxMatch || isExactMatch)) {
          parsed.evaluationResult = {
            passed: true,
            wellUnderstood:
              (parsed.evaluationResult as { wellUnderstood?: string } | null)
                ?.wellUnderstood ||
              `정답(${prevAct.correctAnswer})을 정확히 선택했습니다.`,
            toSupplement:
              (parsed.evaluationResult as { toSupplement?: string } | null)
                ?.toSupplement ||
              '핵심 판단 기준을 잘 적용했습니다.',
          };
        }
      }

      // evaluationResult.passed가 있으면 완료/재평가 상태를 서버에서 일관되게 보정
      const evalObj = parsed.evaluationResult as
        | { passed?: boolean }
        | null
        | undefined;
      if (evalObj && typeof evalObj.passed === 'boolean') {
        if (evalObj.passed) {
          parsed.isCompleted = true;
          parsed.nextAction = 'complete';
          parsed.learningStage = 'completed';
        } else {
          parsed.isCompleted = false;
          parsed.nextAction = 'retry_evaluation';
          parsed.learningStage = 'evaluation';
        }
      }

      const validStages = ['diagnosis', 'scaffolding', 'evaluation', 'completed'];
      if (!validStages.includes(String(parsed.learningStage))) {
        parsed.learningStage = parsed.isCompleted
          ? 'completed'
          : parsed.nextAction === 'start_evaluation' ||
              parsed.nextAction === 'retry_evaluation'
            ? 'evaluation'
            : parsed.bloomLevel === 'unknown'
              ? 'diagnosis'
              : 'scaffolding';
      }
      return res.status(200).json(parsed);
    } catch (err) {
      return res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : 'AI 튜터 응답 생성 중 오류가 발생했습니다.',
      });
    }
  }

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
학생이 AI 설명을 보기 전에 스스로 작성한 개념 설명(studentExplanation)을 아래 검증된 선지·해설 데이터와 비교해 짧고 정확하게 피드백하세요.

[학생이 선택한 어려움 유형(primaryReasonCode)별 적응형 피드백 전략]
- forgot_recall(기억 안 남): 학생이 떠올린 단어 중 맞는 부분을 확인하고, 기억에서 빠진 핵심 개념을 짧게 상기·보완하세요.
- unknown_meaning(개념 뜻 모름): 쉬운 정의와 구체적 예시로 개념을 설명하고, 부정확한 이해를 교정하세요.
- confused_similar(비슷한 개념 혼동): 실제 관련된 두 개념/사상가의 공통점과 결정적 차이를 비교해 구별 기준을 주세요.
- hard_to_apply(적용 어려움): 선지 원문의 실제 단서와 개념을 단계적으로 연결해 판단 과정을 설명하세요.
- unsure_evidence(근거 불확실): 학생의 O/X 판단과 이유를 검증된 해설의 핵심 근거와 비교해 명확히 설명하세요.
- missed_condition(조건·표현 놓침): 선지 원문에서 판단을 가르는 핵심 조건·표현을 짚고 왜 중요한지 설명하세요.
- custom(직접 입력): customReasonTexts에 적힌 학생의 구체적 고민에 직접 답하며 피드백하세요.

[엄격한 원칙]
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
                  primaryReasonCode,
                  customReasonTexts,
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
이 서비스의 모든 기준은 '학생'입니다. 단순 요약이나 보고서식 설명이 아니라, 학생이 읽자마자 "아, 이 부분을 이렇게 공부하면 되겠구나" 하고 바로 이해할 수 있도록 학생에게 직접 건네는 친절한 해요체로 작성하세요.

[엄격한 작성 원칙]
1. 제공된 개념명(conceptName)과 선지 ID(relatedOptionIds)를 절대 변경하거나 새로 만들어내지 마세요.
2. 선지 원문(optionText)과 해설(explanation)에 없는 내용은 절대 지어내지 마세요.
3. commonConfusionPoint ('이 선지들이 연결되는 이유'):
   - 아래 같은 추상적 문장은 절대 쓰지 마세요:
     × "핵심 개념의 적용 조건을 구분하기 어렵습니다."
     × "해당 사상가의 핵심 원리를 확인하세요."
     × "관련 문항에서 공통된 판단 기준이 발견됐습니다."
     × "개념을 정확하게 이해할 필요가 있습니다."
   - 여러 선지일 때는 반드시 다음 구조를 따르세요:
     "선지 A(N번 ①)와 선지 B(M번 ②)는 [실제 선지에 등장하는 구체적인 개념·용어·표현]을 공통으로 다루며, [실제로 구별해야 할 내용]이 중요합니다."
   - 단일 선지일 때는 해당 선지의 실제 개념/표현과 핵심 판단 이유를 1문장으로 써주세요.
4. comparisonPair: 제공된 선지·해설·사상가(thinkers)에 실제로 대비되는 두 개념(예: 롤스 vs 노직, 칸트 vs 공리주의, 같은 사상가의 두 원칙)이 명시된 경우에만 작성하세요. 단일 개념만 확인하면 되는 경우 반드시 null로 두고, 대신 singleConceptCriterion에 핵심 판단 기준 1문장을 작성하세요.
5. nextCheckQuestion ('다음에는 이것부터 확인하세요'):
   - 실제 선지 정오 판단에 영향을 미치는 특정 조건, 개념의 차이, 핵심 표현을 1문장으로 명시하세요.
   - 실제 선지 원문(optionText)에 없는 '모든', '반드시', '오직' 같은 표현을 일반적인 팁처럼 무조건 넣지 마세요.
6. 학생의 메모(customReason, difficultyReasonLabel)는 단정적 진단 대신, 학생이 헷갈린 포인트를 해결해 주는 방향으로 자연스럽게 녹여내세요.
7. 선지 원문이 '원문 확인 필요'이거나 해설 근거가 부족한 경우 needsFurtherCheck를 true로 설정하세요.

반드시 아래 JSON 형식으로만 응답하세요:
{
  "conceptCards": [
    {
      "conceptName": "입력된 개념명 그대로",
      "relatedOptionIds": ["입력된 선지 ID 그대로"],
      "commonConfusionPoint": "학생 입장에서 공부에 바로 도움이 되는 공통 혼동 지점 (1문장, 해요체)",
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
      "recommendationReason": "체크한 선지와 남긴 메모를 바탕으로 어떤 기준을 정리했는지 학생에게 안내 (1~2문장)"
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
