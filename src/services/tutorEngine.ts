/**
 * @file src/services/tutorEngine.ts
 * @description 선지로그 2.0 — Bloom's Taxonomy 기반 적응형 AI 튜터 & Soft Scaffolding 엔진
 *
 * [핵심 교육공학적 설계]
 * 1. Bloom 하위 3단계(기억·이해·적용) + 수준 진단('어디서 헷갈렸는지 잘 모르겠어요')
 * 2. Adaptive Soft Scaffolding: Contingency(응답에 따른 지원 조절), Fading(힌트 점진 축소), Transfer of Responsibility(독립 해결)
 * 3. 문항 데이터(오답률·선지 선택률) 기반 초기 진단
 * 4. Self-teaching / OX 퀴즈 / 검증된 유사 기출 선지를 활용한 재평가 및 미도달 시 추가 스캐폴딩 루프
 */

import type {
  BloomLevel,
  ConceptCluster,
  InteractiveActivity,
  LearningStage,
  OmrOptionData,
  ScaffoldingIntensity,
  StudentOptionInput,
  TutorMessage,
  TutorSessionState,
  TutorTurnResponse,
} from '../types/omr';
import { mapReasonToBloomLevel } from '../types/omr';
import {
  getAllExamOptions,
  getOmrOptionById,
  getOptionsByExamId,
} from '../utils/omrStorage';

function circleNumber(num: number): string {
  const circles = ['①', '②', '③', '④', '⑤'];
  return circles[num - 1] ?? `(${num})`;
}

/**
 * 문항 오답률과 선지 선택률 데이터를 기반으로 초기 진단 코멘트 생성
 * (실제 데이터가 없는 경우 임의 수치를 생성하지 않습니다.)
 */
function buildRateDiagnosisNote(options: OmrOptionData[]): string {
  const notes: string[] = [];
  const rated = options.filter((o) => o.questionWrongRate !== undefined);
  if (rated.length > 0) {
    const avgWrong =
      rated.reduce((s, o) => s + (o.questionWrongRate ?? 0), 0) / rated.length;
    const rounded = Math.round(avgWrong * 10) / 10;
    if (rounded < 35) {
      notes.push(
        `오답률이 비교적 낮은 문항(평균 ${rounded}%)이라 기초 개념 기억 여부를 먼저 점검해 보면 좋아요.`
      );
    } else if (rounded >= 50) {
      notes.push(
        `오답률이 높은 문항(평균 ${rounded}%)이라 유사 개념 구별과 조건 적용을 꼼꼼히 확인해야 해요.`
      );
    } else {
      notes.push(`문항 평균 오답률은 ${rounded}%입니다.`);
    }
  }

  const highTrapOpt = options.find(
    (o) =>
      (o.optionChoiceRate !== undefined && o.optionChoiceRate >= 20) ||
      (o.topTrapChoice !== undefined && o.topTrapChoice === o.optionNumber)
  );
  if (highTrapOpt && highTrapOpt.optionChoiceRate !== undefined) {
    notes.push(
      `선택하신 ${highTrapOpt.questionNumber}번 ${circleNumber(highTrapOpt.optionNumber)} 선지는 수험생 선택률이 ${highTrapOpt.optionChoiceRate}%인 대표적인 혼동 지점이에요.`
    );
  }

  return notes.join(' ');
}

/**
 * 선택된 선지들을 공통 개념·사상가별로 자동 그룹화하고 복습 우선순위를 계산합니다.
 */
export function clusterOptionsIntoConcepts(
  examId: string | 'ALL',
  inputsMap: Record<string, StudentOptionInput>
): ConceptCluster[] {
  const pool =
    examId === 'ALL' ? getAllExamOptions() : getOptionsByExamId(examId);
  const selectedOptions = pool.filter(
    (opt) => inputsMap[opt.optionId]?.selected
  );
  if (selectedOptions.length === 0) return [];

  // 1. 사상가/핵심어 등장 빈도 계산 (서로 다른 문항의 공통 개념 발견)
  const thinkerFreq = new Map<string, number>();
  for (const opt of selectedOptions) {
    for (const t of new Set(opt.thinkers ?? [])) {
      thinkerFreq.set(t, (thinkerFreq.get(t) ?? 0) + 1);
    }
  }

  // 2. 공통 개념 버킷 생성
  const bucketMap = new Map<string, OmrOptionData[]>();
  for (const opt of selectedOptions) {
    const thinkers = opt.thinkers ?? [];
    let conceptName = opt.questionTopic;

    if (thinkers.length > 0) {
      let bestThinker = thinkers[0];
      let bestCount = thinkerFreq.get(bestThinker) ?? 0;
      for (const t of thinkers) {
        const cnt = thinkerFreq.get(t) ?? 0;
        if (cnt > bestCount) {
          bestThinker = t;
          bestCount = cnt;
        }
      }
      conceptName =
        bestCount >= 2 ? `${bestThinker}의 핵심 개념` : opt.questionTopic;
    }

    const list = bucketMap.get(conceptName) ?? [];
    list.push(opt);
    bucketMap.set(conceptName, list);
  }

  const clusters: ConceptCluster[] = [];

  for (const [conceptName, options] of bucketMap.entries()) {
    const distinctQuestions = new Set(
      options.map((o) => `${o.examId}_${o.questionNumber}`)
    );
    const distinctQuestionCount = distinctQuestions.size;

    let repeatPatternLabel: ConceptCluster['repeatPatternLabel'] =
      '단일 선지 점검';
    if (distinctQuestionCount >= 2) {
      repeatPatternLabel = '여러 문항에서 반복';
    } else if (options.length >= 2) {
      repeatPatternLabel = '한 문항 집중 점검';
    }

    // 대표 Bloom 단계 산출
    const levelCounts: Record<BloomLevel, number> = {
      remember: 0,
      understand: 0,
      apply: 0,
      unknown: 0,
    };
    for (const opt of options) {
      const code = inputsMap[opt.optionId]?.difficultyReason ?? '';
      const lvl = mapReasonToBloomLevel(code);
      levelCounts[lvl] += 1;
    }

    let initialBloomLevel: BloomLevel = 'unknown';
    if (levelCounts.remember > 0 && levelCounts.remember >= levelCounts.understand && levelCounts.remember >= levelCounts.apply) {
      initialBloomLevel = 'remember';
    } else if (levelCounts.understand > 0 && levelCounts.understand >= levelCounts.apply) {
      initialBloomLevel = 'understand';
    } else if (levelCounts.apply > 0) {
      initialBloomLevel = 'apply';
    }

    const rateNote = buildRateDiagnosisNote(options);
    const recommendationReason =
      distinctQuestionCount >= 2
        ? `서로 다른 ${distinctQuestionCount}개 문항에서 '${conceptName}' 관련 선지를 반복적으로 헷갈렸어요. 이 개념을 먼저 복습해 보세요.`
        : options.length >= 2
        ? `${options[0].questionNumber}번 문항에서 ${options.length}개 선지가 함께 선택되었어요.`
        : `'${options[0].questionTopic}' 문항에서 체크한 선지를 확인해 보세요.`;

    const avgWrongRate =
      options.reduce((s, o) => s + (o.questionWrongRate ?? 0), 0) /
      Math.max(1, options.length);
    const priorityScore =
      options.length * 10 +
      distinctQuestionCount * 6 +
      Math.round(avgWrongRate / 20);

    clusters.push({
      conceptName,
      relatedOptionIds: options.map((o) => o.optionId),
      selectedCount: options.length,
      distinctQuestionCount,
      repeatPatternLabel,
      initialBloomLevel,
      diagnosisSummary: rateNote || '선택하신 선지와 해설을 바탕으로 단계별 복습을 진행합니다.',
      recommendationReason,
      priorityScore,
    });
  }

  clusters.sort((a, b) => b.priorityScore - a.priorityScore);
  return clusters;
}

/**
 * [유사 문항 탐색기]
 * 기존 검증된 기출 JSON 데이터에서 현재 복습 중인 선지와 같은 사상가/주제를 다루지만
 * 아직 현재 세션에 포함되지 않은 선지를 우선 찾습니다. (2024_11 OCR 원문 누락 문항은 제외)
 */
function findVerifiedTransferOption(
  conceptName: string,
  excludeIds: string[],
  targetThinkers: string[]
): OmrOptionData | undefined {
  const excludeSet = new Set(excludeIds);
  const all = getAllExamOptions();

  return all.find((opt) => {
    if (excludeSet.has(opt.optionId)) return false;
    if (opt.optionText === '원문 확인 필요') return false;
    const sharedThinker = (opt.thinkers ?? []).some((t) =>
      targetThinkers.includes(t)
    );
    const sharedConcept = opt.questionTopic.includes(
      conceptName.replace('의 핵심 개념', '')
    );
    return sharedThinker || sharedConcept;
  });
}

/**
 * [Phase 3] Bloom 인지 단계 & 문항 데이터 기반 초기 튜터 세션 생성
 */
export function createInitialTutorSession(
  examId: string,
  cluster: ConceptCluster
): TutorSessionState {
  const options = cluster.relatedOptionIds
    .map((id) => getOmrOptionById(id))
    .filter((o): o is OmrOptionData => Boolean(o));

  const primaryOpt = options[0];
  const thinkers = Array.from(new Set(options.flatMap((o) => o.thinkers ?? [])));
  const thinkerStr = thinkers.length > 0 ? thinkers.join('·') : cluster.conceptName;

  // 진단 이전('unknown')에는 인지 단계를 확정하지 않음!
  const currentBloom: BloomLevel = cluster.initialBloomLevel;
  const learningStage: LearningStage =
    currentBloom === 'unknown' ? 'diagnosis' : 'scaffolding';

  // 문항 오답률에 따라 초기 스캐폴딩 강도 보정
  const avgWrongRate =
    options.reduce((s, o) => s + (o.questionWrongRate ?? 40), 0) /
    Math.max(1, options.length);

  let intensity: ScaffoldingIntensity =
    avgWrongRate < 35 ? 'high' : 'medium';
  let firstMsgText = '';
  let quickReplies: string[] = [];
  let supportType: TutorTurnResponse['supportType'] = 'diagnosis';
  let interactiveActivity: InteractiveActivity | undefined;

  if (currentBloom === 'remember') {
    intensity = 'high';
    supportType = 'example';
    firstMsgText = `**${cluster.conceptName}**의 핵심 뜻부터 부담 없이 가볍게 확인해 볼게요.\n\n선지("${primaryOpt?.optionText ?? ''}")를 보았을 때, **${thinkerStr}** 하면 가장 먼저 떠오르는 단어나 느낌을 골라볼까요?`;
    quickReplies = [
      '모르겠어요, 쉬운 예시로 알려주세요',
      '힌트 주세요',
    ];
    interactiveActivity = {
      type: 'term_select',
      prompt: `'${cluster.conceptName}'과 가장 밀접한 핵심 키워드/설명을 골라보세요.`,
      choices: [
        primaryOpt?.explanation.slice(0, 48) + '...' || '핵심 원리 기억하기',
        '모르겠어요 (쉬운 설명 듣기)',
      ],
    };
  } else if (currentBloom === 'understand') {
    intensity = avgWrongRate < 35 ? 'high' : 'medium';
    supportType = 'comparison';
    const contrastNote =
      thinkers.length >= 2
        ? `**${thinkers[0]}**과 **${thinkers[1]}**의 입장이`
        : `**${thinkerStr}**의 주장이 다른 입장과`;
    firstMsgText = `개념은 어느 정도 알고 계시네요! 이제 ${contrastNote} 어디에서 갈리는지 같이 짚어볼게요.\n\n${
      cluster.diagnosisSummary ? `*(진단 참고: ${cluster.diagnosisSummary})*\n\n` : ''
    }이 선지("${primaryOpt?.optionText ?? ''}")에서 **${thinkerStr}**의 입장을 가르는 가장 핵심 기준은 무엇이라고 생각하나요?`;
    quickReplies = [
      '두 사상가의 판단 기준이 자꾸 섞여요',
      '힌트 주세요',
      '모르겠어요',
    ];
  } else if (currentBloom === 'apply') {
    intensity = 'low';
    supportType = 'hint';
    firstMsgText = `개념은 이미 이해하고 계시니, 실제 선지에 적용하는 연습만 하면 돼요!\n\n체크하신 선지(**"${primaryOpt?.optionText ?? ''}"**)의 문장에서 정오를 결정짓는 **핵심 단서나 조건**은 어느 부분이라고 보셨나요?`;
    quickReplies = [
      '문장 속 핵심 조건을 못 찾겠어요',
      '힌트 주세요',
    ];
  } else {
    // '어디서 헷갈렸는지 잘 모르겠어요' → 진단 전이므로 currentBloom = 'unknown' 유지
    intensity = 'medium';
    supportType = 'diagnosis';
    firstMsgText = `어디에서 막혔는지 먼저 진단해 볼게요! 체크하신 **${primaryOpt?.questionNumber ?? ''}번 ${circleNumber(primaryOpt?.optionNumber ?? 1)}** 선지를 다시 보았을 때, 지금 느낌에 가장 가까운 것은 무엇인가요?`;
    quickReplies = [
      '용어나 사상가 뜻 자체가 잘 안 떠올라요 (기억)',
      '비슷한 사상가 주장과 자꾸 헷갈려요 (이해)',
      '개념은 아는데 이 선지에 대입이 안 돼요 (적용)',
    ];
  }

  const initialMsg: TutorMessage = {
    id: `msg_ai_${Date.now()}`,
    sender: 'ai',
    text: firstMsgText,
    timestamp: new Date().toLocaleTimeString('ko-KR', {
      hour: '2-digit',
      minute: '2-digit',
    }),
    turnMeta: {
      bloomLevel: currentBloom,
      learningStage,
      diagnosisReason: cluster.diagnosisSummary,
      supportType,
      scaffoldingIntensity: intensity,
      quickReplies,
      interactiveActivity,
      nextAction: 'continue_scaffolding',
      isCompleted: false,
      isMock: true,
    },
  };

  return {
    sessionId: `sess_${examId}_${cluster.conceptName}_${Date.now()}`,
    examId,
    conceptName: cluster.conceptName,
    relatedOptionIds: cluster.relatedOptionIds,
    initialBloomLevel: cluster.initialBloomLevel,
    currentBloomLevel: currentBloom,
    learningStage,
    scaffoldingIntensity: intensity,
    messages: [initialMsg],
    status: '학습 중',
    initialDiagnosisNote: cluster.diagnosisSummary,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * GPT API 모드에서는 첫 턴도 실제 /api/analyze를 호출해 맞춤형 진단/도입 질문을 생성한다.
 * API 호출이 실패하면 Mock 초기 세션으로 폴백하되 apiFallbackReason을 기록한다.
 */
export async function initTutorSessionAsync(
  examId: string,
  cluster: ConceptCluster,
  mode: 'mock' | 'api'
): Promise<TutorSessionState> {
  const baseSession = createInitialTutorSession(examId, cluster);
  if (mode !== 'api') {
    return baseSession;
  }

  const aiResp = await processTutorTurn({
    session: { ...baseSession, messages: [] },
    userMessage: '__INIT_SESSION__',
    mode: 'api',
  });

  const firstMsg: TutorMessage = {
    id: `msg_ai_${Date.now()}`,
    sender: 'ai',
    text: aiResp.message,
    timestamp: new Date().toLocaleTimeString('ko-KR', {
      hour: '2-digit',
      minute: '2-digit',
    }),
    turnMeta: aiResp,
  };

  return {
    ...baseSession,
    currentBloomLevel: aiResp.bloomLevel,
    learningStage: aiResp.learningStage,
    scaffoldingIntensity: aiResp.scaffoldingIntensity,
    messages: [firstMsg],
    updatedAt: new Date().toISOString(),
  };
}

/**
 * [Phase 3 & 4] 학습자 응답을 받아 적응형 스캐폴딩 / Self-teaching / 재평가를 진행하는 핵심 엔진
 */
export async function processTutorTurn(params: {
  session: TutorSessionState;
  userMessage: string;
  mode: 'mock' | 'api';
}): Promise<TutorTurnResponse> {
  const { session, userMessage, mode } = params;
  const trimmed = userMessage.trim();
  const options = session.relatedOptionIds
    .map((id) => getOmrOptionById(id))
    .filter((o): o is OmrOptionData => Boolean(o));

  const primaryOpt = options[0];
  const thinkers = Array.from(new Set(options.flatMap((o) => o.thinkers ?? [])));
  const aiTurns = session.messages.filter((m) => m.sender === 'ai');
  const lastAiMeta = aiTurns[aiTurns.length - 1]?.turnMeta;
  const studentTurnCount =
    session.messages.filter((m) => m.sender === 'student').length + 1;

  let apiFallbackReason: string | undefined;

  // GPT API 모드인 경우 /api/analyze (action: 'tutor_turn') 호출 시도
  if (mode === 'api') {
    try {
      const res = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'tutor_turn',
          examId: session.examId,
          conceptName: session.conceptName,
          relatedOptionIds: session.relatedOptionIds,
          currentBloomLevel: session.currentBloomLevel,
          scaffoldingIntensity: session.scaffoldingIntensity,
          initialDiagnosisNote: session.initialDiagnosisNote,
          lastAction: lastAiMeta?.nextAction ?? 'continue_scaffolding',
          lastActivity: lastAiMeta?.interactiveActivity ?? null,
          userMessage: trimmed.slice(0, 400),
          history: session.messages.slice(-6).map((m) => ({
            role: m.sender === 'student' ? 'user' : 'assistant',
            content: m.text,
          })),
          options: options.map((o) => ({
            optionId: o.optionId,
            questionNumber: o.questionNumber,
            optionNumber: o.optionNumber,
            questionTopic: o.questionTopic,
            thinkers: o.thinkers ?? [],
            optionText: o.optionText,
            correctJudgment: o.correctJudgment,
            explanation: o.explanation,
            questionWrongRate: o.questionWrongRate,
            optionChoiceRate: o.optionChoiceRate,
          })),
        }),
      });

      if (res.ok) {
        const data = (await res.json()) as Partial<TutorTurnResponse>;
        if (data.message && data.bloomLevel && data.nextAction) {
          const derivedStage: LearningStage = data.isCompleted
            ? 'completed'
            : data.nextAction === 'start_evaluation' ||
              data.nextAction === 'retry_evaluation'
            ? 'evaluation'
            : data.bloomLevel === 'unknown'
            ? 'diagnosis'
            : 'scaffolding';

          return {
            bloomLevel: data.bloomLevel,
            learningStage: data.learningStage || derivedStage,
            diagnosisReason: data.diagnosisReason || session.initialDiagnosisNote,
            supportType: data.supportType || 'feedback',
            scaffoldingIntensity: data.scaffoldingIntensity || 'medium',
            message: data.message,
            quickReplies: Array.isArray(data.quickReplies)
              ? data.quickReplies
              : [],
            interactiveActivity: data.interactiveActivity,
            nextAction: data.nextAction,
            evaluationResult: data.evaluationResult,
            isCompleted: Boolean(data.isCompleted),
            isMock: false,
          };
        }
        apiFallbackReason = 'GPT 응답 형식이 불완전하여 Mock 모드로 전환됨';
      } else {
        const errBody = await res.json().catch(() => ({}));
        apiFallbackReason =
          (errBody as { error?: string }).error || `HTTP ${res.status} 오류`;
      }
    } catch (err) {
      apiFallbackReason =
        err instanceof Error
          ? `네트워크/로컬 서버 연결 실패 (${err.message})`
          : 'API 서버 연결 실패';
    }
  }

  // =========================================================================
  // Mock 적응형 스캐폴딩 & 재평가 엔진 (API 키 없이도 모든 교육공학 루프 체험 가능)
  // =========================================================================
  await new Promise((resolve) => setTimeout(resolve, 380));

  const isAskingHelp =
    trimmed.includes('모르겠') ||
    trimmed.includes('힌트') ||
    trimmed.includes('헷갈') ||
    trimmed.includes('못 찾');

  // 1. 초기 수준 미분류('unknown')에서 학생이 진단 응답을 고른 경우
  if (
    session.initialBloomLevel === 'unknown' &&
    studentTurnCount === 1
  ) {
    let nextLevel: Exclude<BloomLevel, 'unknown'> = 'understand';
    let msg = '';
    if (trimmed.includes('기억') || trimmed.includes('뜻')) {
      nextLevel = 'remember';
      msg = `[데모 Mock 튜터 · 기억 단계로 진단] 좋아요! 뜻부터 가볍게 짚고 넘어가요.\n\n핵심 개념을 쉽게 풀면 **"${primaryOpt?.explanation ?? ''}"**라는 뜻이에요. 그렇다면 이 선지(**"${primaryOpt?.optionText ?? ''}"**)는 O(맞음)일까요, X(틀림)일까요?`;
      return {
        bloomLevel: nextLevel,
        learningStage: 'evaluation',
        diagnosisReason: '초기 진단 결과 기초 개념 기억 보완 필요',
        supportType: 'quiz',
        scaffoldingIntensity: 'high',
        message: msg,
        quickReplies: ['O (옳은 선지)', 'X (틀린 선지)', '모르겠어요'],
        interactiveActivity: {
          type: 'ox_quiz',
          prompt: primaryOpt?.optionText ?? '',
          choices: ['O (옳은 선지)', 'X (틀린 선지)'],
          correctAnswer: primaryOpt?.correctJudgment ? 'O' : 'X',
          sourceLabel: primaryOpt?.source,
        },
        nextAction: 'start_evaluation',
        isCompleted: false,
        isMock: true,
        apiFallbackReason,
      };
    }
    if (trimmed.includes('적용') || trimmed.includes('대입')) {
      nextLevel = 'apply';
      msg = `[데모 Mock 튜터 · 적용 단계로 진단] 개념은 알고 계시니 문항 단서 연결 연습을 해봐요!\n\n해설의 핵심 근거는 **"${primaryOpt?.explanation ?? ''}"**입니다. 이 근거를 아래 유사 기출 선지에 바로 적용해 볼까요?`;
      const transferOpt = findVerifiedTransferOption(
        session.conceptName,
        session.relatedOptionIds,
        thinkers
      );
      return {
        bloomLevel: nextLevel,
        learningStage: 'evaluation',
        diagnosisReason: '초기 진단 결과 실전 선지 적용 훈련 필요',
        supportType: 'quiz',
        scaffoldingIntensity: 'low',
        message: msg,
        quickReplies: ['O (옳은 선지)', 'X (틀린 선지)', '힌트 주세요'],
        interactiveActivity: transferOpt
          ? {
              type: 'transfer_option',
              prompt: transferOpt.optionText,
              choices: ['O (옳은 선지)', 'X (틀린 선지)'],
              correctAnswer: transferOpt.correctJudgment ? 'O' : 'X',
              sourceLabel: `${transferOpt.academicYear}학년도 ${transferOpt.examType} ${transferOpt.questionNumber}번 ${circleNumber(transferOpt.optionNumber)}`,
              relatedOptionId: transferOpt.optionId,
            }
          : {
              type: 'ox_quiz',
              prompt: primaryOpt?.optionText ?? '',
              choices: ['O (옳은 선지)', 'X (틀린 선지)'],
              correctAnswer: primaryOpt?.correctJudgment ? 'O' : 'X',
              sourceLabel: '[AI 연습 문항]',
            },
        nextAction: 'start_evaluation',
        isCompleted: false,
        isMock: true,
        apiFallbackReason,
      };
    }

    // Understand
    return {
      bloomLevel: 'understand',
      learningStage: 'evaluation',
      diagnosisReason: '초기 진단 결과 유사 개념 구별 필요',
      supportType: 'comparison',
      scaffoldingIntensity: 'medium',
      message: `[데모 Mock 튜터 · 이해 단계로 진단] 좋아요! 두 입장의 차이를 명확히 가르는 게 핵심이에요.\n\n**"${primaryOpt?.explanation ?? ''}"**\n\n방금 핵심을 확인했으니, 이제 선생님이 되었다고 생각하고 **${session.conceptName}**의 핵심 기준을 저에게 한 문장으로 설명해 줄래요?`,
      quickReplies: ['모르겠어요, 예시를 먼저 보여주세요'],
      interactiveActivity: {
        type: 'self_teaching',
        prompt: `${session.conceptName}의 핵심 기준을 나만의 쉬운 말로 설명해 보세요.`,
      },
      nextAction: 'start_evaluation',
      isCompleted: false,
      isMock: true,
      apiFallbackReason,
    };
  }

  // 2. 재평가(start_evaluation / retry_evaluation) 응답 채점 및 루프 처리
  if (
    lastAiMeta?.nextAction === 'start_evaluation' ||
    lastAiMeta?.nextAction === 'retry_evaluation'
  ) {
    const activity = lastAiMeta.interactiveActivity;

    // 2-A. OX 퀴즈 또는 유사 문항(transfer_option) 채점
    if (
      activity &&
      (activity.type === 'ox_quiz' || activity.type === 'transfer_option') &&
      activity.correctAnswer
    ) {
      const pickedO = trimmed.startsWith('O') || trimmed.includes('옳은');
      const pickedX = trimmed.startsWith('X') || trimmed.includes('틀린');

      if (!pickedO && !pickedX) {
        return {
          bloomLevel: session.currentBloomLevel,
          learningStage: 'evaluation',
          diagnosisReason: '추가 힌트 요청',
          supportType: 'hint',
          scaffoldingIntensity: 'high',
          message: `[데모 Mock 튜터] 괜찮아요! 힌트를 드릴게요: **"${primaryOpt?.explanation ?? ''}"**\n\n이 힌트를 보고 다시 한번 **O**인지 **X**인지 골라볼까요?`,
          quickReplies: ['O (옳은 선지)', 'X (틀린 선지)'],
          interactiveActivity: activity,
          nextAction: 'retry_evaluation',
          isCompleted: false,
          isMock: true,
          apiFallbackReason,
        };
      }

      const userAns = pickedO ? 'O' : 'X';
      const passed = userAns === activity.correctAnswer;

      if (passed) {
        return {
          bloomLevel: session.currentBloomLevel,
          learningStage: 'completed',
          diagnosisReason: '재평가 문항 정확히 해결',
          supportType: 'feedback',
          scaffoldingIntensity: 'low',
          message: `[데모 Mock 튜터] 정확해요! 정답은 **${activity.correctAnswer}**입니다.\n\n핵심 기준을 스스로 적용해 내셨네요. 이번 개념의 **${session.currentBloomLevel === 'remember' ? '기억' : session.currentBloomLevel === 'understand' ? '이해' : '적용'}** 단계 학습 목표에 도달했습니다!`,
          quickReplies: [],
          nextAction: 'complete',
          evaluationResult: {
            passed: true,
            wellUnderstood: `${activity.correctAnswer} 판단을 정확히 맞히며 핵심 기준을 적용했습니다.`,
            toSupplement: '다음에도 선지 속 조건을 먼저 확인하는 습관을 유지해 보세요.',
          },
          isCompleted: true,
          isMock: true,
          apiFallbackReason,
        };
      }

      // 목표 미도달 → 추가 스캐폴딩 후 재평가
      return {
        bloomLevel: session.currentBloomLevel,
        learningStage: 'evaluation',
        diagnosisReason: '재평가 미도달 — 추가 스캐폴딩 제공',
        supportType: 'feedback',
        scaffoldingIntensity: 'high',
        message: `[데모 Mock 튜터] 아쉽지만 **${userAns}**가 아니에요! 다시 한 번 같이 볼까요?\n\n검증된 해설의 핵심은 **"${primaryOpt?.explanation ?? ''}"**입니다. 이 기준에 비추어 다시 판단해 보세요.`,
        quickReplies: ['O (옳은 선지)', 'X (틀린 선지)'],
        interactiveActivity: activity,
        nextAction: 'retry_evaluation',
        evaluationResult: {
          passed: false,
          wellUnderstood: '끝까지 스스로 판단해 보려고 시도한 점이 좋아요.',
          toSupplement: primaryOpt?.explanation ?? '핵심 조건을 다시 확인해 주세요.',
        },
        isCompleted: false,
        isMock: true,
        apiFallbackReason,
      };
    }

    // 2-B. Self-teaching 평가 (핵심 키워드 포함 여부 및 길이 검증)
    const keywords = Array.from(
      new Set([
        ...(thinkers ?? []),
        ...(primaryOpt?.explanation
          .replace(/[^가-힣a-zA-Z0-9\s]/g, ' ')
          .split(/\s+/)
          .filter((w) => w.length >= 2) ?? []),
      ])
    );
    const matched = keywords.filter((kw) => trimmed.includes(kw));
    const passed = !isAskingHelp && matched.length >= 2 && trimmed.length >= 10;

    if (passed) {
      return {
        bloomLevel: session.currentBloomLevel,
        learningStage: 'completed',
        diagnosisReason: 'Self-teaching 핵심 개념 설명 확인',
        supportType: 'feedback',
        scaffoldingIntensity: 'low',
        message: `[데모 Mock 튜터] 정말 잘 가르쳐 주셨어요! **'${matched.slice(0, 3).join(', ')}'** 핵심 포인트를 정확히 짚어내셨습니다.\n\n스스로 설명하는 데 성공했으므로 **이해(Understand)** 단계 학습을 완료하고 기록에 저장할게요!`,
        quickReplies: [],
        nextAction: 'complete',
        evaluationResult: {
          passed: true,
          wellUnderstood: `'${matched.slice(0, 3).join(', ')}' 핵심 개념을 자신의 말로 정확히 설명했습니다.`,
          toSupplement: `공식 해설 요약: ${primaryOpt?.explanation ?? ''}`,
        },
        isCompleted: true,
        isMock: true,
        apiFallbackReason,
      };
    }

    // Self-teaching 미도달 시 추가 스캐폴딩 제공 후 재평가
    return {
      bloomLevel: session.currentBloomLevel,
      learningStage: 'evaluation',
      diagnosisReason: 'Self-teaching 보완 필요 — 추가 힌트 제공',
      supportType: 'hint',
      scaffoldingIntensity: 'high',
      message: `[데모 Mock 튜터] 조금 더 핵심 기준이 들어가면 완벽해요!\n\n힌트: **"${primaryOpt?.explanation ?? ''}"**\n\n위 내용을 참고해서, 이번엔 **선생님처럼 핵심 차이 한 가지만** 다시 설명해 줄래요?`,
      quickReplies: [],
      interactiveActivity: {
        type: 'self_teaching',
        prompt: `${session.conceptName}의 핵심 기준을 다시 한 번 쉽게 설명해 주세요.`,
      },
      nextAction: 'retry_evaluation',
      evaluationResult: {
        passed: false,
        wellUnderstood: isAskingHelp
          ? '어려운 부분을 솔직하게 알려주셔서 좋아요.'
          : '개념을 설명하려는 시도는 좋았어요.',
        toSupplement: '해설의 핵심 조건이나 사상가의 입장을 포함해 설명해 보세요.',
      },
      isCompleted: false,
      isMock: true,
      apiFallbackReason,
    };
  }

  // 3. 스캐폴딩 단계 (Contingency & Fading): 도움 요청 시 쉬운 지원, 아니면 재평가로 이행
  if (isAskingHelp) {
    return {
      bloomLevel: session.currentBloomLevel,
      learningStage: 'evaluation',
      diagnosisReason: '학습자 도움 요청에 따른 Contingency 스캐폴딩 상향',
      supportType: 'example',
      scaffoldingIntensity: 'high',
      message: `[데모 Mock 튜터 · 집중 힌트] 괜찮아요! 핵심부터 쉽게 짚어드릴게요.\n\n**핵심 내용**: "${primaryOpt?.explanation ?? ''}"\n\n이 설명을 바탕으로 먼저 간단한 **O/X 확인**부터 해볼까요?`,
      quickReplies: ['O (옳은 선지)', 'X (틀린 선지)'],
      interactiveActivity: {
        type: 'ox_quiz',
        prompt: primaryOpt?.optionText ?? '',
        choices: ['O (옳은 선지)', 'X (틀린 선지)'],
        correctAnswer: primaryOpt?.correctJudgment ? 'O' : 'X',
        sourceLabel: primaryOpt?.source,
      },
      nextAction: 'start_evaluation',
      isCompleted: false,
      isMock: true,
      apiFallbackReason,
    };
  }

  // 학생이 스스로 답을 시도한 경우 → Fading 후 Cognitive Level에 맞는 재평가로 전환
  if (session.currentBloomLevel === 'remember') {
    return {
      bloomLevel: 'remember',
      learningStage: 'evaluation',
      diagnosisReason: '기억 단계 확인 — OX 퀴즈 재평가 전환',
      supportType: 'quiz',
      scaffoldingIntensity: 'medium',
      message: `[데모 Mock 튜터] 좋아요! 방금 떠올린 내용을 바탕으로 실제 선지 판단을 확인해 볼게요.\n\n해설 포인트(**"${primaryOpt?.explanation ?? ''}"**)를 떠올리며 아래 선지가 맞는지(O) 틀린지(X) 골라보세요.`,
      quickReplies: ['O (옳은 선지)', 'X (틀린 선지)'],
      interactiveActivity: {
        type: 'ox_quiz',
        prompt: primaryOpt?.optionText ?? '',
        choices: ['O (옳은 선지)', 'X (틀린 선지)'],
        correctAnswer: primaryOpt?.correctJudgment ? 'O' : 'X',
        sourceLabel: primaryOpt?.source,
      },
      nextAction: 'start_evaluation',
      isCompleted: false,
      isMock: true,
      apiFallbackReason,
    };
  }

  if (session.currentBloomLevel === 'apply') {
    const transferOpt = findVerifiedTransferOption(
      session.conceptName,
      session.relatedOptionIds,
      thinkers
    );
    return {
      bloomLevel: 'apply',
      learningStage: 'evaluation',
      diagnosisReason: '적용 단계 확인 — 유사 기출 선지 전이 평가',
      supportType: 'quiz',
      scaffoldingIntensity: 'low',
      message: `[데모 Mock 튜터] 핵심 단서를 잘 짚으셨어요! 이제 힌트 없이 **다른 실제 기출 선지**에 배운 기준을 바로 적용해 볼까요?`,
      quickReplies: ['O (옳은 선지)', 'X (틀린 선지)'],
      interactiveActivity: transferOpt
        ? {
            type: 'transfer_option',
            prompt: transferOpt.optionText,
            choices: ['O (옳은 선지)', 'X (틀린 선지)'],
            correctAnswer: transferOpt.correctJudgment ? 'O' : 'X',
            sourceLabel: `${transferOpt.academicYear}학년도 ${transferOpt.examType} ${transferOpt.questionNumber}번 ${circleNumber(transferOpt.optionNumber)}`,
            relatedOptionId: transferOpt.optionId,
          }
        : {
            type: 'ox_quiz',
            prompt: primaryOpt?.optionText ?? '',
            choices: ['O (옳은 선지)', 'X (틀린 선지)'],
            correctAnswer: primaryOpt?.correctJudgment ? 'O' : 'X',
            sourceLabel: '[AI 연습 문항]',
          },
      nextAction: 'start_evaluation',
      isCompleted: false,
      isMock: true,
      apiFallbackReason,
    };
  }

  // Understand → Self-teaching
  return {
    bloomLevel: 'understand',
    learningStage: 'evaluation',
    diagnosisReason: '이해 단계 확인 — Self-teaching 재평가 전환',
    supportType: 'self_teaching',
    scaffoldingIntensity: 'low',
    message: `[데모 Mock 튜터] 방향을 아주 잘 잡으셨어요! 이제 **선생님이 되었다고 생각하고**, "${session.conceptName}"의 핵심 구별 기준을 저에게 한두 문장으로 설명해 줄래요?`,
    quickReplies: ['모르겠어요, 힌트 주세요'],
    interactiveActivity: {
      type: 'self_teaching',
      prompt: `${session.conceptName}의 핵심 구별 기준을 AI 학생에게 설명해 주세요.`,
    },
    nextAction: 'start_evaluation',
    isCompleted: false,
    isMock: true,
    apiFallbackReason,
  };
}

