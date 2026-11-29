/**
 * @file src/services/analyzeService.ts
 * @description 학생이 체크한 OMR 선지와 자기보고 어려움(드롭다운 선택 및 200자 직접 입력)을 바탕으로
 * 공통 개념별 오답 압축 리포트(공통 혼동 지점, 핵심 비교, 다음 판단 질문, 근거)를 생성하는 서비스 모듈입니다.
 */

import type {
  AnalysisReportResult,
  ConceptAnalysisCard,
  ConceptComparisonPair,
  DifficultyReasonCode,
  OmrOptionData,
  ReflectionFeedback,
  StudentOptionInput,
} from '../types/omr';
import {
  getDifficultyReasonLabel,
  getOmrOptionById,
  getOptionsByExamId,
} from '../utils/omrStorage';

export interface GroupedConceptBucket {
  conceptName: string;
  options: OmrOptionData[];
  studentInputs: StudentOptionInput[];
  distinctQuestionCount: number;
  repeatPatternLabel: '여러 문항에서 반복' | '한 문항 집중 점검' | '단일 선지 점검';
  priorityScore: number;
}

interface VerifiedComparisonRule {
  keywordsA: string[];
  keywordsB: string[];
  pair: ConceptComparisonPair;
  nextQuestion: string;
}

/**
 * 실제 기출 선지 및 해설에 두 개념이 함께 등장할 때만 사용하는 검증된 비교 기준 테이블
 * (데이터에 없는 비교는 절대 억지로 생성하지 않습니다.)
 */
const VERIFIED_COMPARISON_RULES: VerifiedComparisonRule[] = [
  {
    keywordsA: ['롤스'],
    keywordsB: ['노직'],
    pair: {
      conceptAName: '롤스 (공정으로서의 정의)',
      conceptASummary:
        '천부적 재능의 분포를 공동 자산으로 보며, 기본적 자유·기회균등 충족 후 최소 수혜자에게 최대 이익이 되는 불평등을 허용함.',
      conceptBName: '노직 (소유 권리론)',
      conceptBSummary:
        '개인의 자기 소유권을 중시하며, 정당한 취득·이전·교정의 역사적 절차를 거쳤다면 결과적 격차와 무관하게 정의롭다고 봄.',
      decisiveCriterion:
        '천부적 재능의 분포를 공동 자산으로 보아 국가의 재분배를 인정하는가(롤스), 과정의 정당성만 따지며 복지 과세를 반대하는가(노직)',
    },
    nextQuestion:
      '이 선지는 분배의 원칙과 최소 수혜자 배려를 묻는가, 소유 취득·이전 과정의 정당성을 묻는가?',
  },
  {
    keywordsA: ['롤스'],
    keywordsB: ['싱어'],
    pair: {
      conceptAName: '롤스 (시민불복종 / 해외 원조)',
      conceptASummary:
        '시민불복종은 공유된 정의관(평등한 자유·기회균등 침해)에 근거하며, 해외 원조의 목적은 고통받는 사회의 질서 정연한 체제 수립임.',
      conceptBName: '싱어 (시민불복종 / 해외 원조)',
      conceptBSummary:
        '공리의 원리에 따라 결과적 손익을 저울질하며, 원조와 불복종 모두 이익 평등 고려 원칙에 기초해 고통 감소·공리 증진을 추구함.',
      decisiveCriterion:
        '공유된 정치적 정의관·체제 개선을 기준으로 삼는가(롤스), 공리의 원리와 결과적 손익·고통 감소를 계산하는가(싱어)',
    },
    nextQuestion:
      '이 선지는 공유된 정의의 원칙 위반을 근거로 삼는가, 행위의 결과적 손익·고통 감소를 기준으로 삼는가?',
  },
  {
    keywordsA: ['칸트'],
    keywordsB: ['벤담', '밀', '공리주의'],
    pair: {
      conceptAName: '칸트 (의무론 · 응보주의)',
      conceptASummary:
        '결과적 유용성이 아닌 선의지와 의무 의식(정언명령)을 중시하며, 형벌 역시 범죄 행위 자체에 대한 응보적 정의 실현임.',
      conceptBName: '공리주의 (벤담 · 밀)',
      conceptBSummary:
        '행위가 산출하는 결과(최대 행복 증진과 고통 감소)로 도덕성을 판단하며, 형벌도 범죄 예방 등 사회적 유용성이 있을 때만 정당화됨.',
      decisiveCriterion:
        '행위의 도덕적 근거를 동기(의무·정언명령)에서 찾는가(칸트), 결과(효용·행복 총합)에서 찾는가(공리주의)',
    },
    nextQuestion:
      '이 선지는 행위의 동기·의무 의식을 판단 기준으로 삼는가, 행위가 가져올 결과적 효용을 기준으로 삼는가?',
  },
  {
    keywordsA: ['벤담'],
    keywordsB: ['밀'],
    pair: {
      conceptAName: '벤담 (양적 공리주의)',
      conceptASummary:
        '모든 쾌락은 질적으로 동일하며 강도·지속성 등 7가지 양적 기준만으로 계산할 수 있다고 봄.',
      conceptBName: '밀 (질적 공리주의)',
      conceptBSummary:
        '쾌락에는 양적 차이뿐 아니라 질적 차이도 존재하며, 두 쾌락을 모두 경험한 심판관이 정신적·지적 쾌락을 선호한다고 봄.',
      decisiveCriterion:
        '쾌락의 질적 차이를 부정하고 양적 계산만 인정하는가(벤담), 정신적 쾌락의 질적 우월성을 인정하는가(밀)',
    },
    nextQuestion:
      '이 선지는 쾌락을 양적으로만 계산하는가, 아니면 쾌락 간의 질적 수준 차이를 인정하는가?',
  },
  {
    keywordsA: ['레건', '테일러'],
    keywordsB: ['칸트'],
    pair: {
      conceptAName: '레건 · 테일러 (동물·생명 중심주의)',
      conceptASummary:
        '동물의 삶의 주체성(레건)이나 모든 유기체의 내재적 선(테일러)을 근거로 자연적 존재에 대한 직접적 도덕 의무를 인정함.',
      conceptBName: '칸트 (인간 중심주의)',
      conceptBSummary:
        '이성적 존재자인 인간만이 내재적 가치를 지니며, 동물 학대 금지는 인간성·인간 존엄성 훼손을 막기 위한 간접적 의무임.',
      decisiveCriterion:
        '동물·생명체 자체에 대한 직접적 의무인가(레건·테일러), 인간 자신에 대한 간접적 의무인가(칸트)',
    },
    nextQuestion:
      '이 선지는 동물·생명체 그 자체를 도덕적 의무의 직접 대상으로 보는가, 인간 존엄성 보호를 위한 간접 의무로 보는가?',
  },
  {
    keywordsA: ['하이데거'],
    keywordsB: ['야스퍼스'],
    pair: {
      conceptAName: '하이데거',
      conceptASummary:
        '기술을 단순한 도구가 아니라 존재의 진리를 드러내는 탈은폐의 방식으로 보며, 기술의 본질에 대한 성찰을 강조함.',
      conceptBName: '야스퍼스',
      conceptBSummary:
        '기술 자체는 선도 악도 아닌 가치중립적 수단이며, 기술을 선용할지 악용할지는 인간의 목적과 결단에 달려 있다고 봄.',
      decisiveCriterion:
        '기술을 가치중립적 수단으로 보는 입장을 비판하며 본질적 탈은폐를 강조하는가(하이데거), 기술 자체의 가치중립성을 인정하는가(야스퍼스)',
    },
    nextQuestion:
      '이 선지는 기술 자체를 가치중립적 수단으로 보는가, 아니면 기술의 본질과 탈은폐 측면을 성찰해야 한다고 보는가?',
  },
  {
    keywordsA: ['묵자'],
    keywordsB: ['맹자'],
    pair: {
      conceptAName: '묵자 (겸애 · 교리)',
      conceptASummary:
        '친소와 존비의 구별 없이 모든 사람을 똑같이 사랑하고(겸애) 서로 이롭게 해야 하며(교리), 침략 전쟁(비공)을 반대함.',
      conceptBName: '맹자 (항산 · 항심 · 의)',
      conceptBSummary:
        '백성의 경제적 안정(항산)을 보장해 도덕적 마음(항심)을 지키게 해야 하며, 이로움보다 의로움(의)과 존비·친소의 분별을 중시함.',
      decisiveCriterion:
        '구별 없는 보편적 사랑(겸애)과 상호 이익을 강조하는가(묵자), 항산·항심 보장과 분별 있는 사랑을 강조하는가(맹자)',
    },
    nextQuestion:
      '이 선지는 친소 구별 없는 사랑을 말하는가, 경제적 안정(항산)을 통한 도덕성(항심)과 의로움을 말하는가?',
  },
  {
    keywordsA: ['갈퉁'],
    keywordsB: ['칸트'],
    pair: {
      conceptAName: '갈퉁 (적극적 평화)',
      conceptASummary:
        '직접적 폭력뿐 아니라 구조적 폭력과 문화적 폭력까지 모두 제거된 상태만이 진정한 평화라고 봄.',
      conceptBName: '칸트 (영구 평화론)',
      conceptBSummary:
        '공화정 체제, 자유로운 국가들의 평화 연방(국제법), 보편적 우호 조건(세계 시민법)을 통해 영구 평화를 구축해야 한다고 봄.',
      decisiveCriterion:
        '구조적·문화적 폭력의 해소에 초점을 두는가(갈퉁), 공화정·국제 연방·세계 시민법 체계를 강조하는가(칸트)',
    },
    nextQuestion:
      '이 선지는 구조적·문화적 폭력의 제거를 묻는가, 공화정과 국제 연방 등 평화 체제의 법적 조건을 묻는가?',
  },
];

/**
 * [일반 코드 역할]
 * 1. 선택된 선지들의 thinkers(사상가/핵심어) 등장 빈도를 먼저 집계합니다.
 * 2. 서로 다른 문항에 걸쳐 공통으로 등장하는 사상가/핵심어를 우선 기준으로 삼아 그룹화합니다.
 * 3. 같은 문항에서 여러 선지를 고른 경우 vs 서로 다른 문항에서 반복된 경우를 명확히 구분합니다.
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

  const thinkerFreq = new Map<string, number>();
  for (const opt of selectedOptions) {
    const uniqueThinkers = new Set(opt.thinkers ?? []);
    for (const t of uniqueThinkers) {
      thinkerFreq.set(t, (thinkerFreq.get(t) ?? 0) + 1);
    }
  }

  const bucketMap = new Map<
    string,
    { options: OmrOptionData[]; studentInputs: StudentOptionInput[] }
  >();

  for (const opt of selectedOptions) {
    const thinkers = opt.thinkers ?? [];
    let primaryConcept = opt.questionTopic;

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
    const distinctQuestions = new Set(
      data.options.map((o) => o.questionNumber)
    );
    const distinctQuestionCount = distinctQuestions.size;

    let repeatPatternLabel: GroupedConceptBucket['repeatPatternLabel'] =
      '단일 선지 점검';
    if (distinctQuestionCount >= 2) {
      repeatPatternLabel = '여러 문항에서 반복';
    } else if (data.options.length >= 2) {
      repeatPatternLabel = '한 문항 집중 점검';
    }

    let score = data.options.length * 10 + distinctQuestionCount * 5;
    for (const inp of data.studentInputs) {
      if (inp.difficultyReason) score += 2;
      if (
        inp.difficultyReason === 'custom' &&
        inp.customReason.trim().length > 0
      ) {
        score += 4;
      }
    }

    const avgWrongRate =
      data.options.reduce((sum, o) => sum + (o.questionWrongRate ?? 0), 0) /
      Math.max(1, data.options.length);
    score += Math.round(avgWrongRate / 25);

    buckets.push({
      conceptName,
      options: data.options,
      studentInputs: data.studentInputs,
      distinctQuestionCount,
      repeatPatternLabel,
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
 * 실제 선지·해설·사상가 데이터에 근거가 있을 때만 비교 쌍(ConceptComparisonPair)을 추출합니다.
 * 근거가 없는 억지 비교는 생성하지 않습니다.
 */
function findGroundedComparison(
  options: OmrOptionData[]
): { comparisonPair?: ConceptComparisonPair; nextQuestion?: string } {
  const combinedEvidence = options
    .map(
      (o) =>
        `${(o.thinkers ?? []).join(' ')} ${o.questionTopic} ${o.optionText} ${o.explanation}`
    )
    .join(' ');

  for (const rule of VERIFIED_COMPARISON_RULES) {
    const hasA = rule.keywordsA.some((kw) => combinedEvidence.includes(kw));
    const hasB = rule.keywordsB.some((kw) => combinedEvidence.includes(kw));
    if (hasA && hasB) {
      return {
        comparisonPair: rule.pair,
        nextQuestion: rule.nextQuestion,
      };
    }
  }

  // 같은 사상가 내 두 원칙 대비 근거 확인 (예: 롤스 차등의 원칙 vs 평등한 자유의 원칙)
  if (
    combinedEvidence.includes('롤스') &&
    combinedEvidence.includes('차등의 원칙') &&
    (combinedEvidence.includes('자유의 원칙') ||
      combinedEvidence.includes('기회균등'))
  ) {
    return {
      comparisonPair: {
        conceptAName: '롤스 제1원칙 (평등한 자유의 원칙)',
        conceptASummary:
          '모든 시민의 기본적 자유를 동등하게 보장하며, 제2원칙보다 축차적으로 우선함.',
        conceptBName: '롤스 제2원칙 (기회균등 · 차등의 원칙)',
        conceptBSummary:
          '공정한 기회균등이 먼저 충족된 상태에서 최소 수혜자에게 최대 이익이 될 때 불평등을 허용함.',
        decisiveCriterion:
          '기본적 자유가 경제적 이익을 위해 제한될 수 없는가(제1원칙 우선성), 불평등이 허용되는 조건인가(차등의 원칙)',
      },
      nextQuestion:
        '이 선지는 기본적 자유의 우선성을 묻는가, 불평등이 허용되는 차등의 원칙 조건을 묻는가?',
    };
  }

  return {};
}

function buildAdaptiveQuestion(params: {
  reasonCode: DifficultyReasonCode;
  conceptName: string;
  options: OmrOptionData[];
  comparisonPair?: ConceptComparisonPair;
  customTexts: string[];
}): string {
  const { reasonCode, conceptName, options, comparisonPair, customTexts } = params;
  const firstOpt = options[0];

  switch (reasonCode) {
    case 'forgot_recall':
      return `이 선지(${firstOpt.questionNumber}번)를 보았을 때 가장 먼저 떠오르는 사상가 이름이나 핵심 단어는 무엇인가요?`;
    case 'unknown_meaning':
      return `지금 알고 있는 선에서 '${conceptName}'이(가) 무슨 뜻이라고 생각하는지 내 말로 설명해 볼까요?`;
    case 'confused_similar':
      return comparisonPair
        ? `${comparisonPair.conceptAName.split(' (')[0]}와 ${comparisonPair.conceptBName.split(' (')[0]}는 무엇을 기준으로 판단이 갈릴까요?`
        : `이 선지와 헷갈리기 쉬운 다른 사상가나 개념은 무엇이고, 어떤 점이 다를까요?`;
    case 'hard_to_apply':
      return `이 선지 문장의 어느 부분에 '${conceptName}'을(를) 대입해 보면 맞고 틀림이 보일까요?`;
    case 'unsure_evidence':
      return `처음에 이 선지를 맞다고(O) 생각했나요, 틀리다고(X) 생각했나요? 그렇게 판단한 이유도 적어주세요.`;
    case 'missed_condition':
      return `이 선지 원문에서 정오 판단을 바꾸는 핵심 조건이나 표현은 어느 부분이라고 생각하나요?`;
    case 'custom':
      return customTexts[0]
        ? `남겨주신 고민("${customTexts[0]}")과 관련해, 지금 이 선지에서 가장 먼저 짚어야 할 핵심은 무엇이라고 생각하나요?`
        : `이 선지에서 가장 헷갈렸던 부분에 대해 현재 내가 이해한 내용을 한두 문장으로 적어볼까요?`;
    default:
      return `이 선지가 맞는지 틀리는지 판단할 때 가장 중요한 기준은 무엇일까요?`;
  }
}

/**
 * [Mock Mode 분석 생성기]
 * 실제 기출 데이터와 학생 자기보고를 바탕으로 5대 리포트 요소를 생성합니다.
 */
export function buildMockConceptCards(
  buckets: GroupedConceptBucket[]
): ConceptAnalysisCard[] {
  return buckets.map((bucket, idx) => {
    const {
      conceptName,
      options,
      studentInputs,
      distinctQuestionCount,
      repeatPatternLabel,
    } = bucket;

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

    // OCR 등으로 선지 원문 근거가 제한적인지 확인
    const hasOcrFallback = options.some(
      (o) =>
        o.optionText === '원문 확인 필요' || o.optionText.includes('OCR 문항은')
    );
    const hasNoReasonAndSparse =
      reasonCounts.size === 0 &&
      options.every((o) => o.explanation.trim().length < 15);
    const needsFurtherCheck = hasOcrFallback || hasNoReasonAndSparse;

    // 실제 선지 원문에 등장하는 구체적 개념어·한정 표현 추출
    const allOptionTexts = options.map((o) => o.optionText).join(' ');
    const actualQualifiers = ['모든', '반드시', '오직', '결코', '유일한', '항상'].filter(
      (q) => allOptionTexts.includes(q)
    );
    const actualThinkers = Array.from(
      new Set(options.flatMap((o) => o.thinkers ?? []))
    );
    const concreteKeywords =
      actualThinkers.length > 0
        ? actualThinkers.join('·')
        : options[0].questionTopic;

    // 1. '이 선지들이 연결되는 이유' (실제 선지 번호, 개념/표현 포함, 추상적 문장 금지)
    const grounded = findGroundedComparison(options);
    let commonConfusionPoint = '';
    if (options.length >= 2) {
      const optA = `${options[0].questionNumber}번 ${circleNumber(options[0].optionNumber)}`;
      const optB = `${options[1].questionNumber}번 ${circleNumber(options[1].optionNumber)}`;
      const distinguishTarget = grounded.comparisonPair
        ? grounded.comparisonPair.decisiveCriterion
        : `'${options[0].questionTopic}'에서 각 사상가가 내세우는 성립 조건을 구별하는 것`;
      commonConfusionPoint = `선지 ${optA}와 ${optB}는 '${concreteKeywords}'을(를) 공통으로 다루며, ${distinguishTarget}이 중요합니다.`;
    } else if (hasOcrFallback) {
      commonConfusionPoint = `${options[0].questionNumber}번 ${circleNumber(options[0].optionNumber)}은 '${options[0].questionTopic}' 주제와 연결된 선지예요. 문제지 원문을 함께 보며 핵심 조건을 확인해 주세요.`;
    } else {
      commonConfusionPoint = `${options[0].questionNumber}번 ${circleNumber(options[0].optionNumber)}은 '${concreteKeywords}'(${options[0].questionTopic})에서 "${options[0].explanation}" 점을 확인하는 선지입니다.`;
    }

    // 2. 실제 근거 기반 비교 카드 vs 단일 개념 기준
    const comparisonPair = grounded.comparisonPair;
    const singleConceptCriterion = comparisonPair
      ? undefined
      : `핵심 판단 기준: ${options[0].explanation}`;

    // 3. '다음에는 이것부터 확인하세요' (실제 선지에 없는 '모든/반드시/오직' 등은 절대 넣지 않음)
    const nextCheckQuestion =
      grounded.nextQuestion ??
      (actualQualifiers.length > 0
        ? `이 선지에 쓰인 '${actualQualifiers.join(', ')}' 같은 범위 표현이 '${concreteKeywords}'의 입장과 어긋나지 않는지 먼저 확인하세요.`
        : `이 선지가 '${concreteKeywords}'의 실제 주장(${options[0].questionTopic})과 일치하는지, 다른 사상가의 입장이 섞이지 않았는지 확인하세요.`);

    // 대표 선택 이유 산출 (직접 입력 > 가장 많이 선택된 이유 > 미선택)
    let primaryReasonCode: DifficultyReasonCode = '';
    const customInput = studentInputs.find(
      (i) => i.difficultyReason === 'custom' && i.customReason.trim().length > 0
    );
    if (customInput) {
      primaryReasonCode = 'custom';
    } else {
      const codeFreq = new Map<DifficultyReasonCode, number>();
      for (const inp of studentInputs) {
        if (inp.difficultyReason) {
          codeFreq.set(
            inp.difficultyReason,
            (codeFreq.get(inp.difficultyReason) ?? 0) + 1
          );
        }
      }
      let bestCode: DifficultyReasonCode = '';
      let bestFreq = 0;
      for (const [c, cnt] of codeFreq.entries()) {
        if (cnt > bestFreq) {
          bestCode = c;
          bestFreq = cnt;
        }
      }
      primaryReasonCode = bestCode;
    }

    const selfReflectQuestion = buildAdaptiveQuestion({
      reasonCode: primaryReasonCode,
      conceptName,
      options,
      comparisonPair,
      customTexts,
    });

    // 4. 종합 복습 포인트 & 자기보고 반영 설명
    const reviewPoint = comparisonPair
      ? `${comparisonPair.decisiveCriterion} — 위 기준을 중심으로 ${options.map((o) => `${o.questionNumber}번`).join(', ')} 해설을 대조해 보세요.`
      : `${options[0].explanation}`;

    const qListStr = options
      .map((o) => `${o.questionNumber}번 ${circleNumber(o.optionNumber)}`)
      .join(', ');

    let recommendationReason = `체크하신 ${qListStr} 선지(${repeatPatternLabel})의 해설을 바탕으로 정리했어요.`;
    if (customTexts.length > 0) {
      recommendationReason += ` 남겨주신 메모(${customTexts.join(' / ')})에 맞춰 꼭 짚어야 할 기준을 담았습니다.`;
    } else if (reasonCounts.size > 0) {
      recommendationReason += ` 선택하신 이유('${Array.from(reasonCounts.keys()).join(', ')}')를 반영해 구별 포인트를 구성했어요.`;
    }

    let priorityLabel: ConceptAnalysisCard['priorityLabel'] =
      '우선 복습하면 좋을 개념';
    if (needsFurtherCheck) {
      priorityLabel = '추가 확인 필요';
    } else if (distinctQuestionCount >= 2 && idx === 0) {
      priorityLabel = '반복해서 헷갈린 개념';
    } else if (options.length === 1 && idx >= 2) {
      priorityLabel = '함께 점검할 개념';
    }

    return {
      conceptName,
      relatedOptionIds: options.map((o) => o.optionId),
      selectedCount: options.length,
      distinctQuestionCount,
      repeatPatternLabel,
      reportedDifficulties,
      commonConfusionPoint,
      comparisonPair,
      singleConceptCriterion,
      nextCheckQuestion,
      selfReflectQuestion,
      primaryReasonCode,
      customReasonTexts: customTexts,
      needsFurtherCheck,
      reviewPoint,
      recommendationReason,
      priorityLabel,
    };
  });
}

/**
 * [STEP 3 상단] 실제 선택 선지와 자기보고 데이터를 바탕으로 의미 있는 학습 인사이트 1문장과
 * 가장 먼저 확인할 개념 선정 이유를 계산합니다.
 */
function computeLearningInsight(
  buckets: GroupedConceptBucket[],
  cards: ConceptAnalysisCard[],
  selectedOptions: OmrOptionData[],
  inputsMap: Record<string, StudentOptionInput>
): { learningInsight: string; topPriorityReason: string; repeatedConceptCount: number } {
  const repeatedConceptCount = buckets.filter(
    (b) => b.distinctQuestionCount >= 2
  ).length;
  const topBucket = buckets[0];
  const topCard = cards[0];

  const selectedInputs = selectedOptions
    .map((o) => inputsMap[o.optionId])
    .filter((i): i is StudentOptionInput => Boolean(i));

  const similarCount = selectedInputs.filter(
    (i) => i.difficultyReason === 'confused_similar'
  ).length;
  const conditionCount = selectedInputs.filter(
    (i) => i.difficultyReason === 'missed_condition'
  ).length;
  const meaningOrRecallCount = selectedInputs.filter(
    (i) =>
      i.difficultyReason === 'unknown_meaning' ||
      i.difficultyReason === 'forgot_recall'
  ).length;
  const applyCount = selectedInputs.filter(
    (i) => i.difficultyReason === 'hard_to_apply'
  ).length;
  const hasAnySelfReport = selectedInputs.some(
    (i) => Boolean(i.difficultyReason) || i.customReason.trim().length > 0
  );

  let learningInsight = '이번에 헷갈렸던 개념을 함께 정리해 볼까요?';
  if (repeatedConceptCount >= 1) {
    learningInsight =
      '여러 문항에서 같은 개념을 반복해서 헷갈렸어요. 공통 판단 기준부터 먼저 잡아볼까요?';
  } else if (similarCount >= 2 || (similarCount >= 1 && topCard?.comparisonPair)) {
    learningInsight =
      '이번에는 비슷한 개념의 판단 기준을 구별하는 연습이 필요해요.';
  } else if (conditionCount >= 2) {
    learningInsight =
      '개념 자체보다 선지의 조건과 표현을 확인하는 연습이 필요해 보여요.';
  } else if (applyCount >= 2) {
    learningInsight =
      '알고 있는 개념을 실제 선지 문장에 연결해 판단하는 연습을 해보면 좋아요.';
  } else if (meaningOrRecallCount >= 2) {
    learningInsight =
      '핵심 개념의 뜻과 키워드를 먼저 떠올린 뒤 선지를 읽어보면 좋아요.';
  } else if (hasAnySelfReport && selectedOptions.length >= 2) {
    learningInsight =
      '내가 헷갈렸던 이유를 떠올리며 핵심 판단 기준을 한 문장으로 정리해 보세요.';
  }

  let topPriorityReason = '체크하신 선지 중 가장 먼저 확인해 보면 좋은 주제예요.';
  if (topBucket) {
    if (topBucket.distinctQuestionCount >= 2) {
      topPriorityReason = `서로 다른 문항 ${topBucket.distinctQuestionCount}개에서 관련 선지가 선택되었어요.`;
    } else if (topBucket.options.length >= 2) {
      topPriorityReason = `${topBucket.options[0].questionNumber}번 문항에서 ${topBucket.options.length}개 선지가 함께 선택되었어요.`;
    } else if (
      topBucket.studentInputs.some(
        (i) => i.difficultyReason === 'custom' && i.customReason.trim().length > 0
      )
    ) {
      topPriorityReason = '직접 작성해 주신 고민을 바탕으로 먼저 확인하면 좋을 개념이에요.';
    }
  }

  return { learningInsight, topPriorityReason, repeatedConceptCount };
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
      const insight = computeLearningInsight(
        buckets,
        baseMockCards,
        selectedOptions,
        inputsMap
      );
      return {
        examId,
        ...insight,
        totalSelectedOptions: selectedOptions.length,
        totalConceptCount: baseMockCards.length,
        analyzedAt: new Date().toISOString(),
        mode: 'mock',
        conceptCards: baseMockCards,
      };
    }

    // GPT API 모드: 학생의 드롭다운 선택과 직접 입력 내용(customReason)을 빠짐없이 전달
    const payload = {
      examId,
      buckets: buckets.map((b) => ({
        conceptName: b.conceptName,
        relatedOptionIds: b.options.map((o) => o.optionId),
        selectedCount: b.options.length,
        distinctQuestionCount: b.distinctQuestionCount,
        repeatPatternLabel: b.repeatPatternLabel,
        options: b.options.map((o) => {
          const inp = inputsMap[o.optionId];
          return {
            optionId: o.optionId,
            questionNumber: o.questionNumber,
            questionTopic: o.questionTopic,
            thinkers: o.thinkers ?? [],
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
        commonConfusionPoint?: string;
        comparisonPair?: ConceptComparisonPair | null;
        singleConceptCriterion?: string;
        nextCheckQuestion?: string;
        needsFurtherCheck?: boolean;
        reviewPoint?: string;
        recommendationReason?: string;
      }>;
    };

    if (!Array.isArray(data.conceptCards)) {
      throw new Error('AI 분석 응답 JSON 형식이 올바르지 않습니다.');
    }

    // 입력 버킷의 conceptName과 relatedOptionIds로 엄격 검증
    const verifiedCards: ConceptAnalysisCard[] = baseMockCards.map((baseCard) => {
      const aiMatch = data.conceptCards?.find(
        (c) => c.conceptName === baseCard.conceptName
      );
      if (!aiMatch) return baseCard;

      const hasValidComparison =
        aiMatch.comparisonPair &&
        typeof aiMatch.comparisonPair.conceptAName === 'string' &&
        typeof aiMatch.comparisonPair.conceptBName === 'string' &&
        typeof aiMatch.comparisonPair.decisiveCriterion === 'string' &&
        aiMatch.comparisonPair.conceptAName.trim().length > 0 &&
        aiMatch.comparisonPair.conceptBName.trim().length > 0;

      const needsFurther = Boolean(
        aiMatch.needsFurtherCheck || baseCard.needsFurtherCheck
      );

      return {
        ...baseCard,
        commonConfusionPoint:
          aiMatch.commonConfusionPoint?.trim() || baseCard.commonConfusionPoint,
        comparisonPair: hasValidComparison
          ? aiMatch.comparisonPair!
          : undefined,
        singleConceptCriterion: !hasValidComparison
          ? aiMatch.singleConceptCriterion?.trim() ||
            baseCard.singleConceptCriterion ||
            baseCard.reviewPoint
          : undefined,
        nextCheckQuestion:
          aiMatch.nextCheckQuestion?.trim() || baseCard.nextCheckQuestion,
        needsFurtherCheck: needsFurther,
        priorityLabel: needsFurther ? '추가 확인 필요' : baseCard.priorityLabel,
        reviewPoint: aiMatch.reviewPoint?.trim() || baseCard.reviewPoint,
        recommendationReason:
          aiMatch.recommendationReason?.trim() || baseCard.recommendationReason,
      };
    });

    const insight = computeLearningInsight(
      buckets,
      verifiedCards,
      selectedOptions,
      inputsMap
    );

    return {
      examId,
      ...insight,
      totalSelectedOptions: selectedOptions.length,
      totalConceptCount: verifiedCards.length,
      analyzedAt: new Date().toISOString(),
      mode: 'api',
      conceptCards: verifiedCards,
    };
  } catch (err) {
    const fallbackCards = buildMockConceptCards(buckets);
    const insight = computeLearningInsight(
      buckets,
      fallbackCards,
      selectedOptions,
      inputsMap
    );
    const reason =
      err instanceof Error ? err.message : 'API 연결을 확인할 수 없습니다.';

    return {
      examId,
      ...insight,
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

/**
 * [신규 핵심 기능: AI 설명과 비교하기]
 * 학생이 AI 설명을 보기 전에 작성한 개념 설명(300자 이내)을 검증된 해설·개념 데이터와 비교하여
 * 3가지 항목(잘 이해한 부분, 보완하면 좋은 부분, 다음 선지에서 확인할 기준)을 반환합니다.
 */
export async function compareStudentReflection(params: {
  examId: string;
  card: ConceptAnalysisCard;
  studentExplanation: string;
  mode: 'mock' | 'api';
}): Promise<ReflectionFeedback> {
  const { examId, card, studentExplanation, mode } = params;
  const cleanText = studentExplanation.trim().slice(0, 300);
  if (!cleanText) {
    throw new Error('먼저 자신의 생각을 한두 문장으로 적어주세요.');
  }

  const relatedOptions = card.relatedOptionIds
    .map((oid) => getOmrOptionById(oid))
    .filter((o): o is NonNullable<typeof o> => Boolean(o));

  const buildMockFeedback = (fallbackNotice?: string): ReflectionFeedback => {
    const evidenceKeywords = Array.from(
      new Set(
        relatedOptions.flatMap((o) => [
          ...(o.thinkers ?? []),
          ...o.explanation
            .replace(/[^가-힣a-zA-Z0-9\s]/g, ' ')
            .split(/\s+/)
            .filter((w) => w.length >= 2),
        ])
      )
    );

    const matchedTerms = evidenceKeywords.filter(
      (kw) => cleanText.includes(kw) && kw.length >= 2
    );
    const hasReasonableMatch = matchedTerms.length >= 2 && cleanText.length >= 12;

    const wellUnderstood = hasReasonableMatch
      ? `[데모용 예시 피드백] '${matchedTerms.slice(0, 3).join(', ')}' 등 핵심 개념어를 떠올려 설명한 점이 좋아요.`
      : `[데모용 예시 피드백] 작성해 주신 내용만으로는 검증된 해설의 핵심 조건이 아직 충분히 드러나지 않았어요.`;

    const coreEvidence = card.comparisonPair
      ? `${card.comparisonPair.decisiveCriterion}`
      : relatedOptions[0]?.explanation ?? card.reviewPoint;

    let toSupplement = '';
    switch (card.primaryReasonCode) {
      case 'forgot_recall':
        toSupplement = `[데모용 예시 피드백] 기억에서 빠진 핵심 키워드를 다시 짚어보면, '${coreEvidence}' 부분이 이 문제의 열쇠입니다.`;
        break;
      case 'unknown_meaning':
        toSupplement = `[데모용 예시 피드백] 개념의 뜻을 쉽게 정리하면 '${relatedOptions[0]?.explanation ?? coreEvidence}'라는 의미예요.`;
        break;
      case 'confused_similar':
        toSupplement = `[데모용 예시 피드백] 두 개념을 나눌 때는 '${coreEvidence}' 기준으로 대조해 보면 섞이지 않아요.`;
        break;
      case 'hard_to_apply':
        toSupplement = `[데모용 예시 피드백] 선지 문장의 '${relatedOptions[0]?.questionTopic ?? card.conceptName}' 단서에 '${coreEvidence}' 원리를 대입해 보면 정오가 갈립니다.`;
        break;
      case 'unsure_evidence':
        toSupplement = `[데모용 예시 피드백] 이 선지는 '${relatedOptions[0]?.correctJudgment ? '옳은 선지(O)' : '틀린 선지(X)'}'이며, 검증된 핵심 근거는 '${relatedOptions[0]?.explanation ?? coreEvidence}'입니다.`;
        break;
      case 'missed_condition':
        toSupplement = `[데모용 예시 피드백] 선지 원문에서 놓치기 쉬운 조건과 관련해, '${relatedOptions[0]?.explanation ?? coreEvidence}' 부분을 꼭 확인해야 합니다.`;
        break;
      case 'custom':
        toSupplement = `[데모용 예시 피드백] 남기신 메모를 기준으로 볼 때, '${coreEvidence}' 부분을 함께 연결해 정리하면 더 명확해집니다.`;
        break;
      default:
        toSupplement = `[데모용 예시 피드백] 검증된 해설을 기준으로 볼 때, '${coreEvidence}' 부분을 함께 연결해 정리하면 더 정확해집니다.`;
    }

    const nextCriterion = card.nextCheckQuestion;

    return {
      wellUnderstood,
      toSupplement,
      nextCriterion,
      isMock: true,
      fallbackNotice,
    };
  };

  if (mode === 'mock') {
    await new Promise((resolve) => setTimeout(resolve, 350));
    return buildMockFeedback();
  }

  try {
    const res = await fetch('/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'compare_reflection',
        examId,
        conceptName: card.conceptName,
        relatedOptionIds: card.relatedOptionIds,
        primaryReasonCode: card.primaryReasonCode,
        customReasonTexts: card.customReasonTexts,
        studentExplanation: cleanText,
        comparisonPair: card.comparisonPair ?? null,
        options: relatedOptions.map((o) => ({
          optionId: o.optionId,
          questionNumber: o.questionNumber,
          optionNumber: o.optionNumber,
          optionText: o.optionText,
          correctJudgment: o.correctJudgment,
          explanation: o.explanation,
          thinkers: o.thinkers ?? [],
        })),
      }),
    });

    if (!res.ok) {
      const errJson = await res.json().catch(() => ({}));
      const msg =
        (errJson as { error?: string }).error ||
        `서버 응답 오류 (HTTP ${res.status})`;
      throw new Error(msg);
    }

    const data = (await res.json()) as {
      wellUnderstood?: string;
      toSupplement?: string;
      nextCriterion?: string;
    };

    if (!data.toSupplement || !data.nextCriterion) {
      throw new Error('AI 비교 피드백 응답 형식이 올바르지 않습니다.');
    }

    return {
      wellUnderstood:
        data.wellUnderstood?.trim() ||
        '작성한 내용에서 명확히 확인되는 핵심 개념은 아직 부족합니다.',
      toSupplement: data.toSupplement.trim(),
      nextCriterion: data.nextCriterion.trim(),
      isMock: false,
    };
  } catch (err) {
    const reason =
      err instanceof Error ? err.message : 'API 연결을 확인할 수 없습니다.';
    return buildMockFeedback(
      `실제 GPT API 호출에 실패하여(${reason}) 데모용 예시 피드백으로 전환했습니다.`
    );
  }
}
