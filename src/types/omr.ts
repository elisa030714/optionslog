/**
 * @file src/types/omr.ts
 * @description 선지로그(SeonjiLog) — OMR 기반 모의고사 오답 분석 및 맞춤 복습 MVP의 TypeScript 타입 정의입니다.
 *
 * [핵심 데이터 구조 - Section 6 & 7]
 * 1. OmrOptionData: 기출/데모 모의고사의 개별 선지 JSON 스키마
 * 2. StudentOptionSelection: 학생이 체크한 선지 및 헷갈린 이유(드롭다운 + 직접 입력 보존)
 * 3. ConceptAnalysisCard: AI가 공통 개념별로 압축한 복습 리포트 항목
 */

/** 드롭다운에서 선택 가능한 7가지 헷갈린 이유 코드 */
export type DifficultyReasonCode =
  | ''
  | 'forgot_recall'       // 1. 배운 내용이 기억나지 않았어요.
  | 'unknown_meaning'     // 2. 개념의 뜻을 잘 모르겠어요.
  | 'confused_similar'    // 3. 비슷한 개념이 헷갈렸어요.
  | 'hard_to_apply'       // 4. 개념을 선지에 적용하기 어려웠어요.
  | 'unsure_evidence'     // 5. 맞고 틀린 근거가 불확실했어요.
  | 'missed_condition'    // 6. 중요한 조건이나 표현을 놓쳤어요.
  | 'custom';             // 7. 직접 입력하기

export interface DifficultyReasonMeta {
  code: Exclude<DifficultyReasonCode, ''>;
  label: string;
  example: string; // 선택 메뉴 안에서만 보여주는 짧은 보조 문장
}

export const DIFFICULTY_REASON_OPTIONS: DifficultyReasonMeta[] = [
  {
    code: 'forgot_recall',
    label: '배운 내용이 기억나지 않았어요.',
    example: '예: 분명 공부했는데 시험에서는 생각이 안 났어요.',
  },
  {
    code: 'unknown_meaning',
    label: '개념의 뜻을 잘 모르겠어요.',
    example: '예: 용어는 익숙한데 무슨 의미인지 설명하기 어려워요.',
  },
  {
    code: 'confused_similar',
    label: '비슷한 개념이 헷갈렸어요.',
    example: '예: 두 사상가의 주장이 자꾸 섞여요.',
  },
  {
    code: 'hard_to_apply',
    label: '개념을 선지에 적용하기 어려웠어요.',
    example: '예: 개념은 아는데 이 문장이 맞는지 판단이 안 돼요.',
  },
  {
    code: 'unsure_evidence',
    label: '맞고 틀린 근거가 불확실했어요.',
    example: '예: 답은 짐작했지만 왜 그런지 설명하기 어려워요.',
  },
  {
    code: 'missed_condition',
    label: '중요한 조건이나 표현을 놓쳤어요.',
    example: '예: 다시 보니 판단을 바꾸는 표현을 못 봤어요.',
  },
  {
    code: 'custom',
    label: '직접 입력하기',
    example: '내가 겪은 어려움을 자유롭게 적어요.',
  },
];

/**
 * 모의고사 회차 메타 정보
 */
export interface ExamRoundInfo {
  examId: string;               // 예: "demo_2025_09_life_ethics"
  academicYear: number;         // 학년도 (예: 2025)
  examType: '6월 모의평가' | '9월 모의평가' | '수능';
  subject: string;              // 과목명 (예: "생활과 윤리")
  title: string;                // 화면 표시용 제목
  questionCount: number;        // 문항 수
  isDemo: boolean;              // 데모 데이터 여부
}

/**
 * [Section 6] 기출/데모 선지 데이터 JSON 구조
 */
export interface OmrOptionData {
  optionId: string;             // 고유 식별자 (예: "demo_2025_09_q01_opt1")
  examId: string;               // 모의고사 ID
  academicYear: number;         // 학년도
  examType: '6월 모의평가' | '9월 모의평가' | '수능';
  subject: string;              // 과목명 ("생활과 윤리")
  questionNumber: number;       // 문항 번호 (1, 2, 3...)
  questionTopic: string;        // 문항 주제 요약 (예: "롤스와 노직의 분배적 정의")
  optionNumber: number;         // 선지 번호 (1 ~ 5)
  optionText: string;           // 선지 원문
  correctJudgment: boolean;     // 선지 정오 (true: 옳은 선지 O, false: 틀린 선지 X)
  conceptTags: string[];        // 검수된 핵심 개념 태그 목록 (예: ["롤스의 정의론", "차등의 원칙"])
  explanation: string;          // 검증된 해설
  source: string;               // 출처 표기
  isDemo: boolean;              // 데모 여부
  thinkers?: string[];          // 관련 사상가/핵심어 목록 (실제 기출 해설 JSON)
  questionWrongRate?: number;   // 문항 전체 오답률 (%)
  wrongRateRank?: number;       // 오답률 순위 (TOP 15)
  optionChoiceRate?: number;    // 해당 선지 선택률 (%)
  topTrapChoice?: number;       // 최다 선택 오답 선지 번호
  questionScore?: number;       // 문항 배점 (2점 / 3점)
  correctAnswerNumber?: number; // 해당 문항의 정답 선지 번호 (1~5)
}

/**
 * [Section 6] 학생 입력 데이터 구조
 * - customReason은 드롭다운(difficultyReason)을 다른 항목으로 변경하더라도 보존됩니다.
 */
export interface StudentOptionInput {
  optionId: string;             // 고유 선지 ID
  examId: string;               // 모의고사 ID
  questionNumber: number;       // 문항 번호
  optionNumber: number;         // 선지 번호 (1~5)
  selected: boolean;            // OMR 체크 여부
  difficultyReason: DifficultyReasonCode; // 선택한 드롭다운 이유
  customReason: string;         // '직접 입력하기'에서 작성한 텍스트 (최대 200자, 드롭다운 변경 시에도 보존)
}

/**
 * 구별해야 할 두 개념(또는 두 원칙)의 핵심 비교 정보
 * - 실제 선지 및 검증된 해설에 근거가 있을 때만 생성됩니다.
 */
export interface ConceptComparisonPair {
  conceptAName: string;
  conceptASummary: string;
  conceptBName: string;
  conceptBSummary: string;
  decisiveCriterion: string;
}

/**
 * [Section 7] AI 출력 JSON 구조 (개념별 분석 카드 1개)
 */
export interface ConceptAnalysisCard {
  conceptName: string;          // 1. 복습할 개념명
  relatedOptionIds: string[];   // 연결된 선택 선지 ID 목록
  selectedCount: number;        // 관련 선지 개수
  distinctQuestionCount: number; // 서로 다른 문항 수
  repeatPatternLabel: '여러 문항에서 반복' | '한 문항 집중 점검' | '단일 선지 점검';
  reportedDifficulties: string[]; // 학생이 자기보고한 주요 어려움 요약 목록
  commonConfusionPoint: string; // 2. AI가 찾은 공통 혼동 지점 (한 문장)
  comparisonPair?: ConceptComparisonPair; // 3. 구별해야 할 핵심 개념 비교 (근거가 있을 때만)
  singleConceptCriterion?: string; // 단일 개념만 확인하면 될 때 핵심 판단 기준
  nextCheckQuestion: string;    // 4. 다음에 선지를 볼 때 확인할 판단 질문
  selfReflectQuestion: string;  // 선택한 이유에 맞춘 AI의 짧은 질문 1개
  primaryReasonCode: DifficultyReasonCode; // 이 카드의 대표 선택 이유 (적응형 전략 결정)
  customReasonTexts: string[];  // 학생이 직접 입력한 고민 목록
  needsFurtherCheck: boolean;   // 근거 부족 시 '추가 확인 필요' 표시
  reviewPoint: string;          // 종합 복습 포인트
  recommendationReason: string; // 학생의 자기보고(선택 이유/직접 입력)가 어떻게 반영되었는지 설명
  priorityLabel:
    | '반복해서 헷갈린 개념'
    | '우선 복습하면 좋을 개념'
    | '함께 점검할 개념'
    | '추가 확인 필요';
}

/**
 * AI 설명과 비교하기 피드백 구조 (각 항목 1~2문장)
 */
export interface ReflectionFeedback {
  wellUnderstood: string;       // 잘 이해한 부분
  toSupplement: string;         // 보완하면 좋은 부분
  nextCriterion: string;        // 다음 선지에서 확인할 기준
  isMock: boolean;              // Mock 데모 피드백 여부
  fallbackNotice?: string;
}

/**
 * 개념별 복습 진행 상태 (3단계)
 */
export type ReviewProgressStatus = '복습 전' | '정리 중' | '기록 완료';

/**
 * 작성 중인 복습 초안 (새로고침 시에도 입력 보존)
 */
export interface ConceptReviewDraft {
  examId: string;
  conceptName: string;
  initialExplanation: string;
  aiFeedback?: ReflectionFeedback;
  finalSummary: string;
  updatedAt: string;
}

/**
 * 저장된 개념 복습 로그 (localStorage 누적 저장)
 */
export interface ConceptReviewLog {
  logId: string;
  examId: string;
  subject: string;
  conceptId: string;            // 개념명/식별자
  relatedOptionIds: string[];
  reportedReasons: string[];
  customReasons: string[];
  initialExplanation: string;
  aiFeedback: ReflectionFeedback;
  finalSummary: string;
  savedAt: string;
  completed: boolean;
}

/**
 * 최종 AI 오답 압축 리포트 전체 응답 구조
 */
export interface AnalysisReportResult {
  examId: string;
  learningInsight: string;      // 상단 핵심 학습 인사이트 (한 문장)
  topPriorityReason: string;    // 가장 먼저 복습할 개념 선정 이유 (한 문장)
  totalSelectedOptions: number; // 선택한 선지 수
  totalConceptCount: number;    // 복습 주제 수
  repeatedConceptCount: number; // 여러 문항에서 반복된 개념 수
  analyzedAt: string;
  mode: 'mock' | 'api';
  fallbackNotice?: string;
  conceptCards: ConceptAnalysisCard[];
}

/**
 * 4단계 사용자 흐름 스텝
 * 1. 모의고사 선택 + 화면 1(OMR 선지 체크)
 * 2. 화면 2(헷갈린 이유 선택 및 직접 입력)
 * 3. 화면 3(AI 오답 압축 리포트)
 */
export type WorkflowStep = 'step1_omr' | 'step2_reason' | 'step3_report';
