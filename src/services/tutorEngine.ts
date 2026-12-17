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
 * 문장 정규화 및 실질적 중복 여부 판별
 * 표현이나 긍정/부정 어미만 살짝 바꾼 실질적 동일 문항도 중복으로 차단합니다.
 */
export function isSubstantivelyDuplicate(
  candidateText: string,
  historyPrompts: string[]
): boolean {
  const normalize = (s: string) =>
    s
      .replace(/[^가-힣a-zA-Z0-9\s]/g, ' ')
      .replace(
        /(이다|아니다|한다|안된다|않는다|있다|없다|해야|해서는|할 수|모든|반드시|오직)/g,
        ' '
      )
      .replace(/\s+/g, ' ')
      .trim();

  const normCand = normalize(candidateText);
  if (!normCand) return false;
  const candTokens = new Set(
    normCand.split(' ').filter((t) => t.length >= 2)
  );

  for (const prev of historyPrompts) {
    const normPrev = normalize(prev);
    if (!normPrev) continue;
    if (normCand === normPrev) return true;
    if (
      normCand.length >= 12 &&
      normPrev.length >= 12 &&
      (normCand.includes(normPrev) || normPrev.includes(normCand))
    ) {
      return true;
    }

    const prevTokens = new Set(
      normPrev.split(' ').filter((t) => t.length >= 2)
    );
    if (candTokens.size === 0 || prevTokens.size === 0) continue;

    let intersection = 0;
    for (const t of candTokens) {
      if (prevTokens.has(t)) intersection += 1;
    }
    const union = new Set([...candTokens, ...prevTokens]).size;
    if (union > 0 && intersection / union >= 0.72) {
      return true;
    }
  }
  return false;
}

/**
 * [유사 문항 탐색기]
 * 기존 검증된 기출 JSON 데이터에서 현재 복습 중인 선지와 같은 사상가/주제를 다루지만
 * 아직 현재 세션에 포함되지 않은 선지를 우선 찾습니다. (2024_11 OCR 원문 누락 문항 및 실질적 중복 문항 제외)
 */
function findVerifiedTransferOption(
  conceptName: string,
  excludeIds: string[],
  targetThinkers: string[],
  excludePrompts: string[] = []
): OmrOptionData | undefined {
  const excludeSet = new Set(excludeIds);
  const all = getAllExamOptions();
  const baseName = conceptName.replace('의 핵심 개념', '');

  const isUnused = (opt: OmrOptionData) =>
    !excludeSet.has(opt.optionId) &&
    opt.optionText !== '원문 확인 필요' &&
    !isSubstantivelyDuplicate(opt.optionText, excludePrompts);

  // 1순위: 같은 사상가 또는 주제를 다루는 아직 출제되지 않은 다른 기출 선지
  const primaryMatch = all.find((opt) => {
    if (!isUnused(opt)) return false;
    const sharedThinker = (opt.thinkers ?? []).some((t) =>
      targetThinkers.includes(t)
    );
    const sharedConcept = opt.questionTopic.includes(baseName);
    return sharedThinker || sharedConcept;
  });
  if (primaryMatch) return primaryMatch;

  // 2순위: conceptTags 키워드가 겹치는 아직 출제되지 않은 기출 선지
  return all.find((opt) => {
    if (!isUnused(opt)) return false;
    return (opt.conceptTags ?? []).some(
      (tag) => baseName.includes(tag) || tag.includes(baseName)
    );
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

  if (currentBloom === 'remember') {
    intensity = 'high';
    supportType = 'example';
    firstMsgText = `**${cluster.conceptName}**의 핵심 뜻부터 부담 없이 가볍게 확인해 볼게요.\n\n선지("${primaryOpt?.optionText ?? ''}")를 보았을 때, **${thinkerStr}**의 핵심 주장에 대해 지금 기억나는 내용이 있나요?`;
    quickReplies = [
      '전혀 기억나지 않아요, 쉬운 예시로 알려주세요',
      '단어는 아는데 정확한 뜻이 헷갈려요',
      '비슷한 다른 사상가와 자꾸 섞여요',
    ];
  } else if (currentBloom === 'understand') {
    intensity = avgWrongRate < 35 ? 'high' : 'medium';
    supportType = 'comparison';
    const contrastNote =
      thinkers.length >= 2
        ? `**${thinkers[0]}**과 **${thinkers[1]}**의 입장이`
        : `**${thinkerStr}**의 주장이 다른 입장과`;
    firstMsgText = `**${cluster.conceptName}**에서 ${contrastNote} 어디에서 갈리는지 같이 짚어볼게요.\n\n${
      cluster.diagnosisSummary ? `*(진단 참고: ${cluster.diagnosisSummary})*\n\n` : ''
    }이 선지("${primaryOpt?.optionText ?? ''}")에서 **${thinkerStr}**의 입장을 가르는 핵심 기준은 무엇이라고 생각하나요?`;
    quickReplies = [
      '두 사상가의 판단 기준이 자꾸 섞여요',
      '개념 뜻 자체를 잘 모르겠어요',
      '개념은 알겠는데 선지 적용이 어려워요',
    ];
  } else if (currentBloom === 'apply') {
    intensity = 'low';
    supportType = 'hint';
    firstMsgText = `개념의 큰 틀은 알고 계시니, 실제 선지에 적용하는 연습을 해볼게요!\n\n체크하신 선지(**"${primaryOpt?.optionText ?? ''}"**)의 문장에서 정오를 결정짓는 **핵심 단서나 조건**은 어느 부분이라고 보셨나요?`;
    quickReplies = [
      '문장 속 핵심 조건을 못 찾겠어요',
      '사실 개념부터 다시 확인하고 싶어요',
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
    presentedOptionIds: [...cluster.relatedOptionIds],
    presentedPrompts: options.map((o) => o.optionText).filter(Boolean),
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
  const rawTrimmed = userMessage.trim();
  const options = session.relatedOptionIds
    .map((id) => getOmrOptionById(id))
    .filter((o): o is OmrOptionData => Boolean(o));

  const primaryOpt = options[0];
  const thinkers = Array.from(new Set(options.flatMap((o) => o.thinkers ?? [])));
  const aiTurns = session.messages.filter((m) => m.sender === 'ai');
  const lastAiMeta = aiTurns[aiTurns.length - 1]?.turnMeta;
  const studentTurnCount =
    session.messages.filter((m) => m.sender === 'student').length + 1;

  // 사용자가 "1", "1번", "①" 등 번호로 입력한 경우 직전 선택지 텍스트로 정규화
  const activeChoices = (() => {
    const q = lastAiMeta?.quickReplies ?? [];
    const a = lastAiMeta?.interactiveActivity?.choices ?? [];
    const merged = [...q];
    for (const c of a) {
      if (!merged.includes(c)) merged.push(c);
    }
    return merged;
  })();

  const numberMatch = rawTrimmed.match(/^(?:([1-9])(?:번)?|([①②③④⑤]))$/);
  const circleIdxMap: Record<string, number> = {
    '①': 0,
    '②': 1,
    '③': 2,
    '④': 3,
    '⑤': 4,
  };
  let resolvedChoiceText = rawTrimmed;
  if (numberMatch && activeChoices.length > 0) {
    const idx = numberMatch[1]
      ? Number(numberMatch[1]) - 1
      : (circleIdxMap[numberMatch[2]] ?? -1);
    if (idx >= 0 && idx < activeChoices.length) {
      resolvedChoiceText = activeChoices[idx];
    }
  }
  const trimmed = resolvedChoiceText;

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
          lastQuickReplies: lastAiMeta?.quickReplies ?? [],
          presentedPrompts: Array.from(
            new Set([
              ...(session.presentedPrompts ?? []),
              ...session.messages
                .map((m) => m.turnMeta?.interactiveActivity?.prompt)
                .filter((p): p is string => Boolean(p)),
            ])
          ),
          userMessage: trimmed.slice(0, 400),
          history: session.messages.slice(-6).map((m) => ({
            role: m.sender === 'student' ? 'user' : 'assistant',
            content:
              m.sender === 'ai' && m.turnMeta?.quickReplies?.length
                ? `${m.text}\n[제시한 선택지: ${m.turnMeta.quickReplies.join(' | ')}]`
                : m.text,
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
  await new Promise((resolve) => setTimeout(resolve, 350));

  const keywords = Array.from(
    new Set([
      ...(thinkers ?? []),
      ...(primaryOpt?.conceptTags ?? []),
      ...(primaryOpt?.explanation
        .replace(/[^가-힣a-zA-Z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 2) ?? []),
    ])
  );
  const matched = keywords.filter((kw) => trimmed.includes(kw));

  const isAskingHelp =
    trimmed.includes('모르겠') ||
    trimmed.includes('힌트') ||
    trimmed.includes('전혀') ||
    trimmed.includes('안 떠올') ||
    trimmed.includes('기억 안') ||
    trimmed.includes('못 찾') ||
    trimmed.includes('쉽게 설명');

  const isConfused =
    trimmed.includes('헷갈') ||
    trimmed.includes('섞여') ||
    trimmed.includes('구분') ||
    trimmed.includes('차이') ||
    trimmed.includes('비슷');

  const isWantApply =
    trimmed.includes('적용') ||
    trimmed.includes('대입') ||
    trimmed.includes('확인 문제');

  const usedOptionIds = Array.from(
    new Set([
      ...session.relatedOptionIds,
      ...(session.presentedOptionIds ?? []),
      ...session.messages
        .map((m) => m.turnMeta?.interactiveActivity?.relatedOptionId)
        .filter((id): id is string => Boolean(id)),
    ])
  );
  const usedPrompts = Array.from(
    new Set([
      ...(session.presentedPrompts ?? []),
      ...session.messages
        .map((m) => m.turnMeta?.interactiveActivity?.prompt)
        .filter((p): p is string => Boolean(p)),
    ])
  );

  const transferOpt = findVerifiedTransferOption(
    session.conceptName,
    usedOptionIds,
    thinkers,
    usedPrompts
  );

  const buildTransferActivity = (
    targetLevel: BloomLevel = session.currentBloomLevel
  ): InteractiveActivity => {
    if (transferOpt) {
      return {
        type: 'transfer_option',
        prompt: transferOpt.optionText,
        choices: ['O (옳은 선지)', 'X (틀린 선지)'],
        correctAnswer: transferOpt.correctJudgment ? 'O' : 'X',
        sourceLabel: `${transferOpt.academicYear}학년도 ${transferOpt.examType} ${transferOpt.questionNumber}번 ${circleNumber(transferOpt.optionNumber)}`,
        relatedOptionId: transferOpt.optionId,
        isAiGenerated: false,
        targetBloomLevel: targetLevel,
      };
    }

    // 미사용 기출 선지가 없을 때: Bloom 단계에 맞는 AI 생성 확인 문제 또는 명시적 기존 선지 재확인
    const cleanExp = (primaryOpt?.explanation ?? '').trim();
    if (targetLevel === 'apply' && cleanExp.length >= 12) {
      const thinkerLead = thinkers[0] || session.conceptName;
      return {
        type: 'ox_quiz',
        prompt: `[사례 적용] ${thinkerLead}의 입장("${cleanExp.slice(0, 60)}")에 비추어 볼 때, 처음 체크했던 선지 판단 기준을 새로운 상황에도 동일하게 적용할 수 있다.`,
        choices: ['O (옳은 선지)', 'X (틀린 선지)'],
        correctAnswer: 'O',
        sourceLabel: '[AI 생성 확인 문제 · 적용 단계]',
        isAiGenerated: true,
        targetBloomLevel: 'apply',
      };
    }

    return {
      type: 'ox_quiz',
      prompt: primaryOpt?.optionText ?? '',
      choices: ['O (옳은 선지)', 'X (틀린 선지)'],
      correctAnswer: primaryOpt?.correctJudgment ? 'O' : 'X',
      sourceLabel: '[기존 선지 다시 확인하기]',
      isAiGenerated: false,
      isReviewRepeat: true,
      targetBloomLevel: targetLevel,
    };
  };

  // 1. 재평가(start_evaluation / retry_evaluation) 응답 채점 및 루프 처리
  if (
    lastAiMeta?.nextAction === 'start_evaluation' ||
    lastAiMeta?.nextAction === 'retry_evaluation'
  ) {
    const activity = lastAiMeta.interactiveActivity;
    const evalOpt =
      (activity?.relatedOptionId
        ? getOmrOptionById(activity.relatedOptionId)
        : undefined) ?? primaryOpt;

    // 1-A. OX 퀴즈 또는 유사 기출 문항(transfer_option) 채점
    if (
      activity &&
      (activity.type === 'ox_quiz' || activity.type === 'transfer_option') &&
      activity.correctAnswer
    ) {
      const upper = trimmed.toUpperCase();
      const pickedO =
        upper === 'O' ||
        upper.startsWith('O ') ||
        upper.startsWith('O(') ||
        trimmed === 'ㅇ' ||
        trimmed.includes('옳은') ||
        trimmed.includes('맞');
      const pickedX =
        upper === 'X' ||
        upper.startsWith('X ') ||
        upper.startsWith('X(') ||
        trimmed === 'ㅌ' ||
        trimmed.includes('틀린') ||
        trimmed.includes('아님') ||
        trimmed.includes('거짓');

      if (!pickedO && !pickedX) {
        return {
          bloomLevel:
            session.currentBloomLevel === 'unknown'
              ? 'remember'
              : session.currentBloomLevel,
          learningStage: 'scaffolding',
          diagnosisReason: '평가 중 힌트 요청 — 학습 단계로 복귀해 개념 보완 후 새 문항 평가',
          supportType: 'hint',
          scaffoldingIntensity: 'high',
          message: `잠깐 학습 단계로 돌아가 핵심 원리부터 짚어볼게요!\n\n**핵심 해설 기준:** "${evalOpt?.explanation ?? ''}"\n\n이 원리를 이해하셨다면, **새로운 확인 문항**으로 다시 점검해 볼까요?`,
          quickReplies: [
            '이해했어요, 새 확인 문제 풀래요',
            '조금 더 쉽게 설명해 주세요',
          ],
          nextAction: 'continue_scaffolding',
          isCompleted: false,
          isMock: true,
          apiFallbackReason,
        };
      }

      const userAns = pickedO ? 'O' : 'X';
      const passed = userAns === activity.correctAnswer;

      const previousFailCount = session.messages.filter(
        (m) => m.sender === 'ai' && m.turnMeta?.evaluationResult?.passed === false
      ).length;

      if (passed) {
        const targetLevel =
          activity.targetBloomLevel && activity.targetBloomLevel !== 'unknown'
            ? activity.targetBloomLevel
            : session.currentBloomLevel === 'unknown'
              ? activity.type === 'transfer_option'
                ? 'apply'
                : 'remember'
              : session.currentBloomLevel;

        // OX 문항은 우연한 정답(찍기)을 방지하기 위해 완료 전 판단 근거를 1문장으로 확인
        return {
          bloomLevel: targetLevel,
          learningStage: 'evaluation',
          diagnosisReason: 'OX 정답 선택 확인 — 우연한 정답 방지를 위한 판단 근거 검증',
          supportType: 'self_teaching',
          scaffoldingIntensity: 'low',
          message: `정답은 **${activity.correctAnswer}**가 맞아요! 다만 우연히 맞힌 것이 아닌지 확인하기 위해, **왜 그렇게 판단했는지 핵심 근거를 한 문장으로** 설명해 줄래요?`,
          quickReplies: [
            '개념이 기억나지 않아 찍었어요',
            '비슷한 개념과 헷갈려 근거를 모르겠어요',
          ],
          interactiveActivity: {
            type: 'self_teaching',
            prompt: `[판단 근거 확인] "${activity.prompt}"가 ${activity.correctAnswer}인 이유를 내 말로 설명해 보세요.`,
            relatedOptionId: evalOpt?.optionId,
            targetBloomLevel: targetLevel,
          },
          nextAction: 'start_evaluation',
          isCompleted: false,
          isMock: true,
          apiFallbackReason,
        };
      }

      // 목표 미도달 → 적용 단계 등에서 반복 오답 시 하위 인지 수준(이해/기억)으로 하향 조정
      const totalFails = previousFailCount + 1;
      const shouldStepDownFromApply =
        session.currentBloomLevel === 'apply' && totalFails >= 2;
      const steppedDownLevel: BloomLevel = shouldStepDownFromApply
        ? totalFails >= 3 || (evalOpt?.questionWrongRate ?? 50) < 35
          ? 'remember'
          : 'understand'
        : session.currentBloomLevel === 'unknown'
          ? 'remember'
          : session.currentBloomLevel;

      return {
        bloomLevel: steppedDownLevel,
        learningStage: 'scaffolding',
        diagnosisReason: shouldStepDownFromApply
          ? `적용 단계 반복 오답(${totalFails}회) — ${steppedDownLevel === 'remember' ? '기억' : '이해'} 단계로 하향 조정해 기초 보완`
          : '재평가 미도달 — 학습 단계 복귀 후 새 문항으로 재평가',
        supportType: 'feedback',
        scaffoldingIntensity: 'high',
        message: shouldStepDownFromApply
          ? `아쉽지만 **${userAns}**가 아니에요. 적용 문항에서 반복해서 막히는 것을 보니, 문제 풀이 전에 **${steppedDownLevel === 'remember' ? '기초 개념의 뜻' : '유사 개념 구별 기준'}**부터 다시 잡는 게 좋겠어요.\n\n**공식 해설 근거:** "${evalOpt?.explanation ?? ''}"\n\n이 기준을 바탕으로 다시 차근차근 정리해 볼까요?`
          : `아쉽지만 **${userAns}**가 아니에요. 왜 헷갈렸는지 핵심 근거부터 다시 짚고 넘어갈게요.\n\n**공식 해설 근거:** "${evalOpt?.explanation ?? ''}"\n\n방금 짚은 기준을 정리했다면 **새로운 확인 문항**에 도전해 볼까요?`,
        quickReplies: shouldStepDownFromApply
          ? [
              '네, 기초 개념부터 다시 설명해 주세요',
              '두 입장의 차이를 예시로 보여주세요',
            ]
          : [
              '이해했어요, 새 확인 문제 풀래요',
              '조금 더 쉽게 설명해 주세요',
            ],
        nextAction: 'continue_scaffolding',
        evaluationResult: {
          passed: false,
          wellUnderstood: '스스로 판단을 시도한 점이 좋아요.',
          toSupplement:
            evalOpt?.explanation ?? '핵심 조건을 다시 확인해 주세요.',
        },
        isCompleted: false,
        isMock: true,
        apiFallbackReason,
      };
    }

    // 1-A-2. 일반 객관식(term_select 등) 채점 — 선택지 중 correctAnswer가 있는 경우
    if (
      activity &&
      activity.type === 'term_select' &&
      activity.correctAnswer
    ) {
      if (isAskingHelp) {
        return {
          bloomLevel:
            session.currentBloomLevel === 'unknown'
              ? 'remember'
              : session.currentBloomLevel,
          learningStage: 'evaluation',
          diagnosisReason: '선택형 확인 중 힌트 요청',
          supportType: 'hint',
          scaffoldingIntensity: 'high',
          message: `힌트를 드릴게요!\n\n**핵심 해설:** "${evalOpt?.explanation ?? ''}"\n\n이 기준을 보고 다시 선택해 보세요.`,
          quickReplies: activity.choices ?? [],
          interactiveActivity: activity,
          nextAction: 'retry_evaluation',
          isCompleted: false,
          isMock: true,
          apiFallbackReason,
        };
      }

      const isMatch =
        trimmed === activity.correctAnswer ||
        trimmed.includes(activity.correctAnswer) ||
        activity.correctAnswer.includes(trimmed);

      if (isMatch) {
        return {
          bloomLevel:
            session.currentBloomLevel === 'unknown'
              ? 'remember'
              : session.currentBloomLevel,
          learningStage: 'completed',
          diagnosisReason: '선택형 확인 문항 정답',
          supportType: 'feedback',
          scaffoldingIntensity: 'low',
          message: `정확해요! **${activity.correctAnswer}**이(가) 정답입니다.\n\n**근거 확인:** ${evalOpt?.explanation ?? ''}`,
          quickReplies: [],
          nextAction: 'complete',
          evaluationResult: {
            passed: true,
            wellUnderstood: `'${activity.correctAnswer}'을(를) 정확히 선택했습니다.`,
            toSupplement:
              evalOpt?.explanation || '핵심 개념을 잘 파악하고 있습니다.',
          },
          isCompleted: true,
          isMock: true,
          apiFallbackReason,
        };
      }

      return {
        bloomLevel:
          session.currentBloomLevel === 'unknown'
            ? 'remember'
            : session.currentBloomLevel,
        learningStage: 'evaluation',
        diagnosisReason: '선택형 확인 오답 — 추가 힌트 제공',
        supportType: 'feedback',
        scaffoldingIntensity: 'high',
        message: `아쉽지만 선택하신 보기는 정답이 아니에요.\n\n**공식 해설 근거:** "${evalOpt?.explanation ?? ''}"\n\n위 근거를 참고해 다시 골라볼까요?`,
        quickReplies: activity.choices ?? [],
        interactiveActivity: activity,
        nextAction: 'retry_evaluation',
        evaluationResult: {
          passed: false,
          wellUnderstood: '스스로 보기를 골라보며 확인한 점이 좋아요.',
          toSupplement: evalOpt?.explanation ?? '핵심 조건을 다시 확인해 주세요.',
        },
        isCompleted: false,
        isMock: true,
        apiFallbackReason,
      };
    }

    // 1-B. Self-teaching 및 판단 근거 확인 평가
    const isGuessed = trimmed.includes('찍었');
    if (isGuessed || isAskingHelp || (isConfused && trimmed.length < 15)) {
      const fallbackLvl: BloomLevel =
        isGuessed || trimmed.includes('기억') || trimmed.includes('모르겠')
          ? 'remember'
          : 'understand';
      return {
        bloomLevel: fallbackLvl,
        learningStage: 'scaffolding',
        diagnosisReason: isGuessed
          ? '우연한 정답 확인 — 기억/이해 단계 스캐폴딩으로 복귀'
          : '판단 근거 설명 어려움 — 하위 단계 스캐폴딩으로 복귀',
        supportType: fallbackLvl === 'remember' ? 'example' : 'comparison',
        scaffoldingIntensity: 'high',
        message: `솔직하게 말해줘서 고마워요! 찍어서 넘어가기보다 **${fallbackLvl === 'remember' ? '핵심 개념의 뜻' : '구별 기준'}**부터 확실히 짚고 넘어가요.\n\n**공식 해설:** "${evalOpt?.explanation ?? primaryOpt?.explanation ?? ''}"\n\n이 설명을 보니 조금 이해가 되나요?`,
        quickReplies: [
          '네, 이제 이해됐어요! 새 확인 문제 풀래요',
          '조금 더 쉽게 설명해 주세요',
        ],
        nextAction: 'continue_scaffolding',
        evaluationResult: {
          passed: false,
          wellUnderstood: '근거가 확실하지 않음을 스스로 점검한 점이 좋습니다.',
          toSupplement:
            evalOpt?.explanation ??
            primaryOpt?.explanation ??
            '핵심 기준을 다시 확인해 주세요.',
        },
        isCompleted: false,
        isMock: true,
        apiFallbackReason,
      };
    }

    const evalKeywords = Array.from(
      new Set([
        ...keywords,
        ...(evalOpt?.thinkers ?? []),
        ...(evalOpt?.conceptTags ?? []),
        ...(evalOpt?.explanation
          .replace(/[^가-힣a-zA-Z0-9\s]/g, ' ')
          .split(/\s+/)
          .filter((w) => w.length >= 2) ?? []),
      ])
    );
    const evalMatched = evalKeywords.filter((kw) => trimmed.includes(kw));
    const passed = evalMatched.length >= 1 && trimmed.length >= 10;

    if (passed) {
      const verifiedLevel: BloomLevel =
        activity?.targetBloomLevel && activity.targetBloomLevel !== 'unknown'
          ? activity.targetBloomLevel
          : session.currentBloomLevel === 'unknown'
            ? 'understand'
            : session.currentBloomLevel;
      const lvlLabel =
        verifiedLevel === 'remember'
          ? '기억(Remember)'
          : verifiedLevel === 'apply'
            ? '적용(Apply)'
            : '이해(Understand)';

      return {
        bloomLevel: verifiedLevel,
        learningStage: 'completed',
        diagnosisReason: '판단 근거(Self-teaching) 검증 완료',
        supportType: 'feedback',
        scaffoldingIntensity: 'low',
        message: `정말 잘 설명해 주셨어요! **'${evalMatched.slice(0, 3).join(', ')}'** 핵심 근거를 정확히 짚어내셨습니다.\n\n판단 근거까지 스스로 설명했으므로 **${lvlLabel}** 단계 평가를 통과했어요!`,
        quickReplies: [],
        nextAction: 'complete',
        evaluationResult: {
          passed: true,
          wellUnderstood: `'${evalMatched.slice(0, 3).join(', ')}' 핵심 근거를 자신의 말로 설명했습니다.`,
          toSupplement: `공식 해설 요약: ${evalOpt?.explanation ?? primaryOpt?.explanation ?? ''}`,
        },
        isCompleted: true,
        isMock: true,
        apiFallbackReason,
      };
    }

    // Self-teaching 미도달 → 누락된 핵심 조건 안내 후 재평가
    return {
      bloomLevel:
        session.currentBloomLevel === 'unknown'
          ? 'understand'
          : session.currentBloomLevel,
      learningStage: 'evaluation',
      diagnosisReason: '판단 근거 보완 필요 — 핵심 조건 힌트 제공',
      supportType: 'hint',
      scaffoldingIntensity: 'high',
      message: `${
        evalMatched.length > 0
          ? `**'${evalMatched[0]}'** 부분은 잘 짚으셨어요! 다만 핵심 조건이 조금 더 들어가면 완벽해요.`
          : '아직 판단 근거가 충분히 드러나지 않았어요.'
      }\n\n**보완 힌트:** "${evalOpt?.explanation ?? primaryOpt?.explanation ?? ''}"\n\n위 내용을 참고해서 **핵심 기준 한 가지**를 넣어 다시 설명해 줄래요?`,
      quickReplies: [
        '개념이 기억나지 않아 찍었어요',
        '비슷한 개념과 헷갈려 근거를 모르겠어요',
      ],
      interactiveActivity: {
        type: 'self_teaching',
        prompt: `${session.conceptName}의 핵심 기준을 다시 한 번 쉽게 설명해 주세요.`,
        relatedOptionId: evalOpt?.optionId,
        targetBloomLevel: activity?.targetBloomLevel ?? session.currentBloomLevel,
      },
      nextAction: 'retry_evaluation',
      evaluationResult: {
        passed: false,
        wellUnderstood:
          evalMatched.length > 0
            ? `'${evalMatched[0]}' 관련 방향은 적절했습니다.`
            : '근거를 설명하려는 시도는 좋았어요.',
        toSupplement:
          evalOpt?.explanation ??
          primaryOpt?.explanation ??
          '해설의 핵심 조건이나 사상가의 입장을 포함해 설명해 보세요.',
      },
      isCompleted: false,
      isMock: true,
      apiFallbackReason,
    };
  }

  // 2. 진단 및 적응적 스캐폴딩 단계 (동일 선지·동일 이유라도 실제 응답에 따라 지원 차별화)
  // 2-A. 전혀 모르거나 기초 개념이 비어 있는 응답 (학생 A 유형) → 기억(Remember) + 쉬운 사례/시나리오
  if (isAskingHelp || (matched.length === 0 && !isConfused && !isWantApply)) {
    const scenarioText = primaryOpt?.explanation
      ? `생각해 볼 상황: 시험에서 **"${primaryOpt.optionText}"** 같은 문장이 나오면, 핵심 기준은 **${primaryOpt.explanation}**입니다.`
      : `생각해 볼 상황: **${session.conceptName}**에서 가장 먼저 떠올려야 할 핵심 기준을 쉬운 말로 확인해 볼게요.`;

    // 이미 한 번 쉬운 설명을 들은 뒤 '확인 문제 풀래요' 등을 누른 경우 → 새로운 확인 문항으로 평가
    if (
      trimmed.includes('이해됐') ||
      trimmed.includes('확인 문제') ||
      studentTurnCount >= 2
    ) {
      const targetLvl =
        session.currentBloomLevel === 'apply' ? 'apply' : 'remember';
      const act = buildTransferActivity(targetLvl);
      return {
        bloomLevel: targetLvl,
        learningStage: 'evaluation',
        diagnosisReason: '기초 개념 안내 후 확인 문항 평가 전환',
        supportType: 'quiz',
        scaffoldingIntensity: 'medium',
        message: transferOpt
          ? `좋아요! 방금 확인한 핵심 뜻을 바탕으로 **새로운 확인 선지**를 한 번 판단해 볼까요?`
          : act.isAiGenerated
            ? `좋아요! 방금 확인한 핵심 뜻을 바탕으로 **AI 생성 확인 문제**를 판단해 볼까요?`
            : `좋아요! 방금 확인한 핵심 뜻을 바탕으로 **기존 선지를 다시 확인**해 볼까요?`,
        quickReplies: [
          'O (옳은 선지)',
          'X (틀린 선지)',
          '모르겠어요 · 힌트 주세요',
        ],
        interactiveActivity: act,
        nextAction: 'start_evaluation',
        isCompleted: false,
        isMock: true,
        apiFallbackReason,
      };
    }

    return {
      bloomLevel: 'remember',
      learningStage: 'scaffolding',
      diagnosisReason:
        '실제 응답에서 기초 개념 회상 어려움 확인 → 기억 단계 고강도 스캐폴딩',
      supportType: 'example',
      scaffoldingIntensity: 'high',
      message: `괜찮아요! 무리해서 외우려 하지 말고 쉬운 예시부터 같이 볼게요.\n\n${scenarioText}\n\n방금 설명한 핵심 내용이 조금 감이 오시나요?`,
      quickReplies: [
        '네, 이해됐어요! 확인 문제 풀래요',
        '조금 더 쉽게 핵심 단어만 짚어주세요',
      ],
      nextAction: 'continue_scaffolding',
      isCompleted: false,
      isMock: true,
      apiFallbackReason,
    };
  }

  // 2-B. 일부 개념은 알지만 입장이 섞이거나 혼동하는 응답 (학생 B 유형) → 이해(Understand) + 비교 & Self-teaching
  // 단, 핵심 키워드 2개 이상과 함께 적용 연습(isWantApply)을 요청한 학생 C 유형은 2-C로 우선 진행
  if (
    !(isWantApply && matched.length >= 2) &&
    (isConfused || matched.length === 1)
  ) {
    const acknowledged =
      matched.length === 1
        ? `**'${matched[0]}'**에 주목하신 점은 아주 좋아요! `
        : '';

    // 2번째 스캐폴딩 턴이거나 학생이 직접 설명할 준비가 됐을 때만 Self-teaching으로 전환
    if (trimmed.includes('직접 설명') || studentTurnCount >= 2) {
      return {
        bloomLevel: 'understand',
        learningStage: 'evaluation',
        diagnosisReason:
          '유사 개념 비교 스캐폴딩 완료 → Self-teaching 이해도 평가 전환',
        supportType: 'self_teaching',
        scaffoldingIntensity: 'low',
        message: `방향을 아주 잘 잡으셨어요! 이제 **선생님이 되었다고 생각하고**, "${session.conceptName}"의 핵심 구별 기준을 저에게 한두 문장으로 설명해 줄래요?`,
        quickReplies: ['힌트 먼저 볼래요'],
        interactiveActivity: {
          type: 'self_teaching',
          prompt: `${session.conceptName}의 핵심 구별 기준을 나만의 말로 설명해 주세요.`,
        },
        nextAction: 'start_evaluation',
        isCompleted: false,
        isMock: true,
        apiFallbackReason,
      };
    }

    const contrastTarget =
      thinkers.length >= 2
        ? `**${thinkers[0]}**과 **${thinkers[1]}**의 입장 차이`
        : `**${session.conceptName}**의 핵심 판단 기준`;

    return {
      bloomLevel: 'understand',
      learningStage: 'scaffolding',
      diagnosisReason:
        '부분 이해 및 개념 혼동 확인 → 이해 단계 비교 스캐폴딩',
      supportType: 'comparison',
      scaffoldingIntensity: 'medium',
      message: `${acknowledged}헷갈리기 쉬운 지점을 딱 짚어드릴게요.\n\n**공식 해설 기준:** "${primaryOpt?.explanation ?? ''}"\n\n이 기준을 보면 ${contrastTarget}가 분명해집니다. 이제 위 기준을 자신의 말로 한 번 정리해 볼까요?`,
      quickReplies: [
        '이해했어요, 직접 설명해 볼게요',
        '모르겠어요, 더 쉬운 예시로 알려주세요',
      ],
      nextAction: 'continue_scaffolding',
      isCompleted: false,
      isMock: true,
      apiFallbackReason,
    };
  }

  // 2-C. 개념을 정확히 설명했거나 적용 단계 연습을 원하는 응답 (학생 C 유형) → 적용(Apply) + 새로운 기출 선지 전이 평가
  const applyActivity = buildTransferActivity('apply');
  return {
    bloomLevel: 'apply',
    learningStage: 'evaluation',
    diagnosisReason:
      matched.length >= 2
        ? `핵심 키워드('${matched.slice(0, 2).join(', ')}') 이해 확인 → 적용 단계 전이 평가`
        : '적용 연습 요청 확인 → 새로운 기출 선지 전이 평가',
    supportType: 'quiz',
    scaffoldingIntensity: 'low',
    message: `${
      matched.length >= 2
        ? `**'${matched.slice(0, 2).join(', ')}'** 핵심 기준을 정확히 알고 계시네요! `
        : ''
    }${
      transferOpt
        ? '이제 힌트 없이 **새로운 기출 선지**에 배운 기준을 바로 적용해 볼까요?'
        : applyActivity.isAiGenerated
          ? '이제 힌트 없이 아래 **AI 생성 확인 문제**에 배운 기준을 적용해 볼까요?'
          : '이제 힌트 없이 **기존 선지를 다시 확인**해 볼까요?'
    }`,
    quickReplies: [
      'O (옳은 선지)',
      'X (틀린 선지)',
      '모르겠어요 · 힌트 주세요',
    ],
    interactiveActivity: applyActivity,
    nextAction: 'start_evaluation',
    isCompleted: false,
    isMock: true,
    apiFallbackReason,
  };
}

