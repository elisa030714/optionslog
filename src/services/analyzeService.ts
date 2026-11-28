/**
 * @file src/services/analyzeService.ts
 * @description 학생이 체크한 OMR 선지와 자기보고 어려움(드롭다운 선택 및 200자 직접 입력)을 바탕으로
 * 공통 개념·사상가별 오답 압축 리포트를 생성하는 서비스 모듈입니다.
 */

import type {
  AnalysisReportResult,
  ConceptAnalysisCard,
  OmrOptionData,
  StudentOptionInput,
} from '../types/omr';
import {
  getDifficultyReasonLabel,
  getOptionsByExamId,
} from '../utils/omrStorage';

export interface GroupedConceptBucket {
  conceptName: string;
  options: OmrOptionData[];
  studentInputs: StudentOptionInput[];
  priorityScore: number;
}

/**
 * [일반 코드 역할]
 * 1. 선택된 선지들의 thinkers(사상가/핵심어) 등장 빈도를 먼저 집계합니다.
 * 2. 서로 다른 문항에 걸쳐 공통으로 등장하는 사상가/핵심어를 우선 기준으로 삼아
 *    선택된 선지들을 의미 있는 공통 개념 버킷으로 그룹화합니다.
 * 3. 선택 선지 수 + 이유 선택 여부 + 직접 입력 여부 + 문항 오답률을 바탕으로 복습 우선순위를 정렬합니다.
 */
export function groupSelectedOptionsByConcept(
  examId: string,
  inputsMap: Record<string, StudentOptionInput>
): {
  selectedOptions: OmrOptionData[];
  buckets: GroupedConceptBucket[];
} {
  const examOptions = getOptionsByExamId(examId);
  const selectedOptions = examOptions.filter(
    (opt) => inputsMap[opt.optionId]?.selected
  );

  // 1단계: 선택된 선지들 전체에서 thinkers 빈도 계산 (서로 다른 문항의 공통 사상가 발견)
  const thinkerFreq = new Map<string, number>();
  for (const opt of selectedOptions) {
    const uniqueThinkers = new Set(opt.thinkers ?? []);
    for (const t of uniqueThinkers) {
      thinkerFreq.set(t, (thinkerFreq.get(t) ?? 0) + 1);
    }
  }

  // 2단계: 각 선지를 가장 빈도가 높은 공통 사상가(또는 문항 주제)로 그룹화
  const bucketMap = new Map<
    string,
    { options: OmrOptionData[]; studentInputs: StudentOptionInput[] }
  >();

  for (const opt of selectedOptions) {
    const thinkers = opt.thinkers ?? [];
    let primaryConcept = opt.questionTopic;

    if (thinkers.length > 0) {
      // 빈도가 2 이상으로 겹치는 사상가가 있으면 그 사상가로 묶음
      let bestThinker = thinkers[0];
      let bestCount = thinkerFreq.get(bestThinker) ?? 0;
      for (const t of thinkers) {
        const cnt = thinkerFreq.get(t) ?? 0;
        if (cnt > bestCount) {
          bestThinker = t;
          bestCount = cnt;
        }
      }
      primaryConcept =
        bestCount >= 2 ? `${bestThinker} 핵심 개념` : opt.questionTopic;
    }

    const existing = bucketMap.get(primaryConcept) ?? {
      options: [],
      studentInputs: [],
    };

    const stuInput: StudentOptionInput = inputsMap[opt.optionId] ?? {
      optionId: opt.optionId,
      examId,
      questionNumber: opt.questionNumber,
      optionNumber: opt.optionNumber,
      selected: true,
      difficultyReason: '',
      customReason: '',
    };

    existing.options.push(opt);
    existing.studentInputs.push(stuInput);
    bucketMap.set(primaryConcept, existing);
  }

  const buckets: GroupedConceptBucket[] = [];

  for (const [conceptName, data] of bucketMap.entries()) {
    let score = data.options.length * 10;
    for (const inp of data.studentInputs) {
      if (inp.difficultyReason) score += 2;
      if (
        inp.difficultyReason === 'custom' &&
        inp.customReason.trim().length > 0
      ) {
        score += 4;
      }
    }
    // 평균 오답률이 높은 문항을 조금 더 우선 배치
    const avgWrongRate =
      data.options.reduce((sum, o) => sum + (o.questionWrongRate ?? 0), 0) /
      Math.max(1, data.options.length);
    score += Math.round(avgWrongRate / 25);

    buckets.push({
      conceptName,
      options: data.options,
      studentInputs: data.studentInputs,
      priorityScore: score,
    });
  }

  buckets.sort((a, b) => b.priorityScore - a.priorityScore);

  return { selectedOptions, buckets };
}

function circleNumber(num: number): string {
  const circles = ['①', '②', '③', '④', '⑤'];
  return circles[num - 1] ?? `(${num})`;
}

/**
 * [Mock Mode 분석 생성기]
 * 실제 기출 JSON의 topic, thinkers, key_point, 오답률(wrong_rate)과
 * 학생이 선택한 이유·직접 입력 텍스트를 조합하여 개념별 복습 카드를 생성합니다.
 */
export function buildMockConceptCards(
  buckets: GroupedConceptBucket[]
): ConceptAnalysisCard[] {
  return buckets.map((bucket, idx) => {
    const { conceptName, options, studentInputs } = bucket;

    const reasonCounts = new Map<string, number>();
    const customTexts: string[] = [];

    for (const inp of studentInputs) {
      if (inp.difficultyReason === 'custom') {
        const cleanCustom = inp.customReason.trim();
        if (cleanCustom) {
          customTexts.push(
            `${inp.questionNumber}번 ${circleNumber(inp.optionNumber)}: "${cleanCustom}"`
          );
          reasonCounts.set(
            '직접 입력한 고민',
            (reasonCounts.get('직접 입력한 고민') ?? 0) + 1
          );
        }
      } else if (inp.difficultyReason) {
        const label = getDifficultyReasonLabel(inp.difficultyReason);
        reasonCounts.set(label, (reasonCounts.get(label) ?? 0) + 1);
      }
    }

    const reportedDifficulties: string[] = [];
    for (const [label, count] of reasonCounts.entries()) {
      reportedDifficulties.push(count > 1 ? `${label} (${count}건)` : label);
    }
    if (reportedDifficulties.length === 0) {
      reportedDifficulties.push('헷갈린 선지로 체크 (이유 미선택)');
    }

    // 실제 기출 해설(key_point)과 주제를 바탕으로 맞춤형 복습 포인트 구성
    const uniqueTopics = Array.from(new Set(options.map((o) => o.questionTopic)));
    const uniqueKeyPoints = Array.from(
      new Set(options.map((o) => o.explanation))
    );

    const hasSimilarConfusion = studentInputs.some(
      (i) =>
        i.difficultyReason === 'confused_similar' ||
        i.customReason.includes('헷갈') ||
        i.customReason.includes('비교')
    );
    const hasPhrasingConfusion = studentInputs.some(
      (i) =>
        i.difficultyReason === 'confused_phrasing' ||
        i.customReason.includes('표현') ||
        i.customReason.includes('모든') ||
        i.customReason.includes('반드시')
    );

    let reviewPoint = `${uniqueKeyPoints.slice(0, 2).join(' 또한, ')}`;
    if (hasSimilarConfusion) {
      reviewPoint += ` (유사 사상가 비교 팁: ${uniqueTopics.join(', ')}에서 각 사상가의 입장 차이를 표로 대조해 보세요.)`;
    } else if (hasPhrasingConfusion) {
      reviewPoint += ` (선지 표현 점검: '오직', '모든', '~만' 같은 한정 표현이 사상가의 원리에 부합하는지 확인해 보세요.)`;
    } else {
      reviewPoint += ` (관련 주제: ${uniqueTopics.join(', ')})`;
    }

    const qListStr = options
      .map((o) => `${o.questionNumber}번 ${circleNumber(o.optionNumber)}`)
      .join(', ');

    const maxWrongRate = Math.max(
      ...options.map((o) => o.questionWrongRate ?? 0)
    );
    const rateNote =
      maxWrongRate > 0 ? ` (포함 문항 최고 오답률 ${maxWrongRate}%)` : '';

    let recommendationReason = `체크하신 ${qListStr} 선지(${options.length}개)가 '${conceptName}' 주제와 연결되었습니다${rateNote}.`;
    if (customTexts.length > 0) {
      recommendationReason += ` 직접 작성해 주신 내용(${customTexts.join(' / ')})을 반영하여 핵심 원리와 비교 포인트를 정리했습니다.`;
    } else if (reasonCounts.size > 0) {
      const topReasons = Array.from(reasonCounts.keys()).join(', ');
      recommendationReason += ` 자기보고해 주신 어려움('${topReasons}')을 바탕으로 복습 포인트를 구성했습니다.`;
    }

    let priorityLabel: ConceptAnalysisCard['priorityLabel'] =
      '우선 복습하면 좋을 개념';
    if (options.length >= 2 && idx === 0) {
      priorityLabel = '반복해서 헷갈린 개념';
    } else if (options.length === 1 && idx >= 2) {
      priorityLabel = '함께 점검할 개념';
    }

    return {
      conceptName,
      relatedOptionIds: options.map((o) => o.optionId),
      selectedCount: options.length,
      reportedDifficulties,
      reviewPoint,
      recommendationReason,
      priorityLabel,
    };
  });
}

let isAnalyzeInFlight = false;

/**
 * [메인 분석 실행 함수]
 */
export async function analyzeConfusedOptions(params: {
  examId: string;
  inputsMap: Record<string, StudentOptionInput>;
  mode: 'mock' | 'api';
}): Promise<AnalysisReportResult> {
  if (isAnalyzeInFlight) {
    throw new Error('분석이 이미 진행 중입니다. 잠시만 기다려 주세요.');
  }

  const { examId, inputsMap, mode } = params;
  const { selectedOptions, buckets } = groupSelectedOptionsByConcept(
    examId,
    inputsMap
  );

  if (selectedOptions.length === 0) {
    throw new Error('최소 1개 이상의 선지를 선택해 주세요.');
  }

  isAnalyzeInFlight = true;

  try {
    const baseMockCards = buildMockConceptCards(buckets);

    if (mode === 'mock') {
      await new Promise((resolve) => setTimeout(resolve, 420));
      return {
        examId,
        totalSelectedOptions: selectedOptions.length,
        totalConceptCount: baseMockCards.length,
        analyzedAt: new Date().toISOString(),
        mode: 'mock',
        conceptCards: baseMockCards,
      };
    }

    const payload = {
      examId,
      buckets: buckets.map((b) => ({
        conceptName: b.conceptName,
        relatedOptionIds: b.options.map((o) => o.optionId),
        selectedCount: b.options.length,
        options: b.options.map((o) => {
          const inp = inputsMap[o.optionId];
          return {
            optionId: o.optionId,
            questionNumber: o.questionNumber,
            optionNumber: o.optionNumber,
            optionText: o.optionText,
            correctJudgment: o.correctJudgment,
            conceptTags: o.conceptTags,
            explanation: o.explanation,
            questionWrongRate: o.questionWrongRate,
            optionChoiceRate: o.optionChoiceRate,
            difficultyReasonLabel: inp?.difficultyReason
              ? getDifficultyReasonLabel(inp.difficultyReason)
              : '미선택',
            customReason:
              inp?.difficultyReason === 'custom'
                ? inp.customReason.trim().slice(0, 200)
                : '',
          };
        }),
      })),
    };

    const res = await fetch('/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const errJson = await res.json().catch(() => ({}));
      const msg =
        (errJson as { error?: string }).error ||
        `서버 응답 오류 (HTTP ${res.status})`;
      throw new Error(msg);
    }

    const data = (await res.json()) as {
      conceptCards?: Array<{
        conceptName?: string;
        reviewPoint?: string;
        recommendationReason?: string;
      }>;
    };

    if (!Array.isArray(data.conceptCards)) {
      throw new Error('AI 분석 응답 JSON 형식이 올바르지 않습니다.');
    }

    const verifiedCards: ConceptAnalysisCard[] = baseMockCards.map((baseCard) => {
      const aiMatch = data.conceptCards?.find(
        (c) => c.conceptName === baseCard.conceptName
      );
      return {
        ...baseCard,
        reviewPoint:
          aiMatch?.reviewPoint && aiMatch.reviewPoint.trim().length > 10
            ? aiMatch.reviewPoint.trim()
            : baseCard.reviewPoint,
        recommendationReason:
          aiMatch?.recommendationReason &&
          aiMatch.recommendationReason.trim().length > 10
            ? aiMatch.recommendationReason.trim()
            : baseCard.recommendationReason,
      };
    });

    return {
      examId,
      totalSelectedOptions: selectedOptions.length,
      totalConceptCount: verifiedCards.length,
      analyzedAt: new Date().toISOString(),
      mode: 'api',
      conceptCards: verifiedCards,
    };
  } catch (err) {
    const fallbackCards = buildMockConceptCards(buckets);
    const reason =
      err instanceof Error ? err.message : 'API 연결을 확인할 수 없습니다.';

    return {
      examId,
      totalSelectedOptions: selectedOptions.length,
      totalConceptCount: fallbackCards.length,
      analyzedAt: new Date().toISOString(),
      mode: 'mock',
      fallbackNotice: `현재 서버에 OPENAI_API_KEY가 설정되지 않았거나 로컬 데모 환경(${reason})이므로, 선택하신 기출 데이터와 직접 입력 내용을 반영한 Mock 분석 모드로 리포트를 생성했습니다.`,
      conceptCards: fallbackCards,
    };
  } finally {
    isAnalyzeInFlight = false;
  }
}
