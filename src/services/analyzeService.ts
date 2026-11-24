/**
 * @file src/services/analyzeService.ts
 * @description 학생이 체크한 OMR 선지와 자기보고 어려움(드롭다운 선택 및 200자 직접 입력)을 바탕으로
 * 공통 개념별 오답 압축 리포트를 생성하는 서비스 모듈입니다.
 *
 * [설계 원칙 - Section 7 & 8: 일반 코드와 AI의 역할 분리]
 * 1. 일반 TypeScript 코드:
 *    - 선택된 선지 필터링 및 검증된 JSON 데이터(omrExams.json) 매칭
 *    - 공통 개념(conceptTags) 기준 그룹화 및 정확한 선지 개수(selectedCount) 계산
 *    - 우선순위 정렬 (선택 선지 수 + 이유 입력 여부 + 직접 입력 여부 반영)
 *    - AI가 존재하지 않는 개념명을 만들거나 선택하지 않은 선지를 연결하지 못하도록 엄격히 검증
 * 2. AI 분석 (Mock 모드 및 /api/analyze GPT API 연동):
 *    - 같은 개념 아래 묶인 여러 선지들의 의미적 연결성 분석
 *    - 학생이 자기보고한 어려움(드롭다운 이유 + 직접 작성한 customReason)을 반영한 맞춤형 복습 포인트 생성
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

/** 대표 상위 개념별 기본 학습 가이드 데이터베이스 (Mock 모드 및 폴백 보강용) */
const CONCEPT_BASE_GUIDES: Record<
  string,
  {
    corePoint: string;
    contrastTip: string;
    expressionTip: string;
  }
> = {
  '롤스의 정의론': {
    corePoint:
      '롤스가 사회적·경제적 불평등을 허용하는 조건(차등의 원칙)과 정의의 원칙 간 축차적 우선성(제1원칙 평등한 자유 → 공정한 기회균등 → 차등의 원칙)을 정리해 보세요.',
    contrastTip:
      '특히 천부적 재능의 분포를 공동 자산으로 보는 롤스의 입장을 노직의 자기 소유권·소유 권리론과 대조하여 표로 비교해 보세요.',
    expressionTip:
      '"모든 불평등 제거", "최소 수혜자를 위해 기본적 자유 제한 가능", "재능 자체를 몰수"와 같은 단정적 함정 표현을 주의 깊게 구별해 보세요.',
  },
  '노직의 소유 권리론': {
    corePoint:
      '노직의 소유 권리론(정당한 취득·이전·교정의 원리)이 결과가 아닌 과거의 과정을 중시하는 역사적·비정형적 원리임을 정리해 보세요.',
    contrastTip:
      '국가의 복지 재분배 과세(반대)와 개인의 자발적 기부·증여(정당한 이전으로 인정), 과거 사기·강탈을 바로잡는 교정을 위한 국가 개입(인정)을 명확히 구분해 보세요.',
    expressionTip:
      '"도덕적 공적이나 필요라는 정형적 기준", "먼저 점유하기만 하면 무조건 정당", "자발적 기부도 부정의" 같은 표현 함정을 점검해 보세요.',
  },
  '칸트의 의무론과 정언명령': {
    corePoint:
      '칸트 의무론에서 도덕적 가치를 지니는 행위는 결과적 유용성이나 자연적 경향성(동정심)이 아니라 오직 선의지와 의무 의식에서 나온 행위임을 정리해 보세요.',
    contrastTip:
      '정언명령의 보편화 정식("네 의지의 준칙이 보편적 입법의 원리가 되게 하라")과 인격주의 정식을 공리주의의 결과론적 판단과 비교해 보세요.',
    expressionTip:
      '인격주의 정식에서 "결코 수단으로 대우하지 말라(X)"와 "단지 수단으로만 대우하지 말고 동시에 목적으로 대우하라(O)"의 조사 차이를 꼭 확인하세요.',
  },
  '벤담과 밀의 공리주의': {
    corePoint:
      '공리주의의 기본 원리(결과론, 최대 다수의 최대 행복)를 바탕으로 벤담의 양적 공리주의와 밀의 질적 공리주의의 차이를 정리해 보세요.',
    contrastTip:
      '모든 쾌락이 질적으로 같다고 본 벤담과, 두 쾌락을 모두 경험한 정통한 심판관이 선호하는 정신적 쾌락의 질적 우위를 강조한 밀의 입장을 비교해 보세요.',
    expressionTip:
      '행위의 동기만으로 도덕성을 판단한다거나, 행위자 자신의 행복을 타인보다 더 무겁게 계산한다는 선지는 공리주의의 공평성 원리에 어긋남을 확인하세요.',
  },
  '시민불복종 (롤스 vs 싱어)': {
    corePoint:
      '시민불복종의 공통 조건(공개성, 비폭력성, 위법에 따른 처벌 감수, 최후의 수단)과 롤스·싱어의 정당화 근거 차이를 정리해 보세요.',
    contrastTip:
      '롤스는 다수자의 공유된 정의관(제1원칙 및 공정한 기회균등의 심각한 침해)을 기준으로 삼는 반면, 싱어는 공리의 원리에 따라 시민불복종이 가져올 결과적 손익을 저울질한다는 점을 비교해 보세요.',
    expressionTip:
      '롤스에서 "차등의 원칙을 위반한 모든 법이 시민불복종 대상이다(X)"라는 빈출 함정 선지를 다시 점검해 보세요.',
  },
};

export interface GroupedConceptBucket {
  conceptName: string;
  options: OmrOptionData[];
  studentInputs: StudentOptionInput[];
  priorityScore: number;
}

/**
 * [일반 코드 역할]
 * 학생이 선택한 선지들을 검증된 상위 개념(conceptTags[0]) 기준으로 그룹화하고
 * 관련 선지 수, 이유 선택 여부, 직접 입력 여부를 바탕으로 복습 우선순위를 계산합니다.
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

  const bucketMap = new Map<
    string,
    { options: OmrOptionData[]; studentInputs: StudentOptionInput[] }
  >();

  for (const opt of selectedOptions) {
    // 각 선지의 대표 개념 태그(conceptTags[0])를 기준으로 공통 개념 그룹화
    const primaryConcept = opt.conceptTags[0] || opt.questionTopic;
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
    // 우선순위 점수 계산:
    // - 선택된 선지 1개당 10점
    // - 드롭다운 이유를 선택한 선지 1개당 +2점
    // - 직접 입력(customReason)이 작성된 선지 1개당 +4점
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

    buckets.push({
      conceptName,
      options: data.options,
      studentInputs: data.studentInputs,
      priorityScore: score,
    });
  }

  // 반복 등장 및 자기보고 밀도가 높은 순서대로 정렬
  buckets.sort((a, b) => b.priorityScore - a.priorityScore);

  return { selectedOptions, buckets };
}

/**
 * [Mock Mode 분석 생성기]
 * 선택된 실제 선지들과 학생이 선택한 드롭다운 이유, 직접 작성한 200자 이내 텍스트를
 * 논리적으로 결합하여 개념별 복습 카드를 생성합니다.
 * (선택하지 않은 선지를 포함하거나 존재하지 않는 개념을 절대 생성하지 않습니다.)
 */
export function buildMockConceptCards(
  buckets: GroupedConceptBucket[]
): ConceptAnalysisCard[] {
  return buckets.map((bucket, idx) => {
    const { conceptName, options, studentInputs } = bucket;
    const baseGuide = CONCEPT_BASE_GUIDES[conceptName] ?? {
      corePoint: `${conceptName}의 핵심 정의와 정당화 조건을 기출 선지 표현과 연결하여 정리해 보세요.`,
      contrastTip:
        '유사 사상가의 입장과 공통점·차이점을 비교하며 복습해 보세요.',
      expressionTip:
        '선지의 한정 표현("오직", "모든", "~만")이 사상가의 원리와 부합하는지 확인해 보세요.',
    };

    // 1. 학생이 자기보고한 어려움 수집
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

    // 2. 학생의 어려움 유형과 직접 입력 내용을 반영한 맞춤형 AI 복습 포인트 조립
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

    const subTags = Array.from(
      new Set(options.flatMap((o) => o.conceptTags.slice(1)))
    );
    const subTagText =
      subTags.length > 0 ? ` (세부 주제: ${subTags.join(', ')})` : '';

    let reviewPoint = `${baseGuide.corePoint}${subTagText}`;
    if (hasSimilarConfusion) {
      reviewPoint += ` ${baseGuide.contrastTip}`;
    } else if (hasPhrasingConfusion) {
      reviewPoint += ` ${baseGuide.expressionTip}`;
    } else {
      reviewPoint += ` ${baseGuide.contrastTip}`;
    }

    // 3. 자기보고 내용이 추천에 어떻게 반영되었는지 설명 (확정적 진단 대신 자기보고 기반 안내)
    const qListStr = options
      .map((o) => `${o.questionNumber}번 ${circleNumber(o.optionNumber)}`)
      .join(', ');

    let recommendationReason = `체크하신 ${qListStr} 선지(${options.length}개)에서 '${conceptName}' 주제가 공통으로 등장했습니다.`;
    if (customTexts.length > 0) {
      recommendationReason += ` 직접 작성해 주신 내용(${customTexts.join(' / ')})을 반영하여 사상가 간 비교와 조건 구별을 우선 복습 포인트로 구성했습니다.`;
    } else if (reasonCounts.size > 0) {
      const topReasons = Array.from(reasonCounts.keys()).join(', ');
      recommendationReason += ` 자기보고해 주신 어려움('${topReasons}')을 바탕으로 개념 기준과 선지 표현 점검을 추천합니다.`;
    } else {
      recommendationReason += ` 여러 문항에 걸쳐 헷갈린 선지로 체크되어 우선 복습 주제로 묶었습니다.`;
    }

    // 4. 비진단적 우선순위 라벨 부여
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

function circleNumber(num: number): string {
  const circles = ['①', '②', '③', '④', '⑤'];
  return circles[num - 1] ?? `(${num})`;
}

// 중복 요청 방지 락
let isAnalyzeInFlight = false;

/**
 * [메인 분석 실행 함수]
 * Mock 모드 또는 Vercel 서버 함수(/api/analyze)를 호출하여 오답 압축 리포트를 반환합니다.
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
      await new Promise((resolve) => setTimeout(resolve, 450));
      return {
        examId,
        totalSelectedOptions: selectedOptions.length,
        totalConceptCount: baseMockCards.length,
        analyzedAt: new Date().toISOString(),
        mode: 'mock',
        conceptCards: baseMockCards,
      };
    }

    // GPT API 모드: Vercel 서버 함수 (/api/analyze) 호출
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

    // 서버 응답의 conceptName과 relatedOptionIds를 일반 코드의 버킷과 매칭·검증하여
    // AI가 임의의 개념이나 선택하지 않은 선지를 절대 생성하지 못하도록 보장합니다.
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
      fallbackNotice: `현재 서버에 OPENAI_API_KEY가 설정되지 않았거나 로컬 데모 환경(${reason})이므로, 선택하신 데이터와 직접 입력 내용을 반영한 Mock 분석 모드로 리포트를 생성했습니다.`,
      conceptCards: fallbackCards,
    };
  } finally {
    isAnalyzeInFlight = false;
  }
}
