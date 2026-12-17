/**
 * @file src/types/omr.ts
 * @description 선지로그(SeonjiLog) 2.0 — Bloom's Taxonomy 기반 AI 맞춤형 오답 복습 서비스 타입 정의
 */

/** Bloom 개정 인지적 영역 (하위 3단계 집중 + 미분류 진단) */
export type BloomLevel = 'remember' | 'understand' | 'apply' | 'unknown';

/** AI 복습 상단 4단계 학습 진행 상태 (Bloom 인지 단계와 별도 관리) */
export type LearningStage = 'diagnosis' | 'scaffolding' | 'evaluation' | 'completed';

/** Bloom Mastery Map 4가지 상태 */
export type MasteryStatus = '미평가' | '학습 필요' | '학습 중' | '평가 통과';

/** Adaptive Scaffolding 지원 강도 (Fading 원리) */
export type ScaffoldingIntensity = 'high' | 'medium' | 'low';

/**
 * 헷갈린 이유 코드 (Bloom 3단계 + 진단용 1개 + 기존 호환용)
 */
export type DifficultyReasonCode =
  | ''
  | 'remember_concept'    // Level 1 (기억): 개념의 뜻을 잘 모르겠어요.
  | 'understand_similar'  // Level 2 (이해): 비슷한 개념이나 주장이 헷갈려요.
  | 'apply_problem'       // Level 3 (적용): 개념을 문제에 적용하기 어려워요.
  | 'unknown_reason'      // 진단용: 어디서 헷갈렸는지 잘 모르겠어요.
  // 기존 v1 호환 코드
  | 'forgot_recall'
  | 'unknown_meaning'
  | 'confused_similar'
  | 'hard_to_apply'
  | 'unsure_evidence'
  | 'missed_condition'
  | 'custom';

export interface DifficultyReasonMeta {
  code: 'remember_concept' | 'understand_similar' | 'apply_problem' | 'unknown_reason';
  bloomLevel: BloomLevel;
  badgeLabel: string;
  label: string;
  example: string;
}

export const BLOOM_REASON_OPTIONS: DifficultyReasonMeta[] = [
  {
    code: 'remember_concept',
    bloomLevel: 'remember',
    badgeLabel: '기억 (Remember)',
    label: '개념의 뜻을 잘 모르겠어요.',
    example: '용어는 익숙한데 사상가의 핵심 주장이 잘 떠오르지 않아요.',
  },
  {
    code: 'understand_similar',
    bloomLevel: 'understand',
    badgeLabel: '이해 (Understand)',
    label: '비슷한 개념이나 주장이 헷갈려요.',
    example: '개념은 어느 정도 아는데 두 사상가의 입장이 자꾸 섞여요.',
  },
  {
    code: 'apply_problem',
    bloomLevel: 'apply',
    badgeLabel: '적용 (Apply)',
    label: '개념을 문제에 적용하기 어려웠어요.',
    example: '개념은 이해했는데 실제 선지나 새로운 사례 판단이 어려워요.',
  },
  {
    code: 'unknown_reason',
    bloomLevel: 'unknown',
    badgeLabel: '수준 진단',
    label: '어디서 헷갈렸는지 잘 모르겠어요.',
    example: 'AI와 짧은 대화를 나누며 어디에서 막혔는지 먼저 진단해 봐요.',
  },
];

/** 기존 v1 코드 → BloomLevel 안전 변환 헬퍼 */
export function mapReasonToBloomLevel(code: DifficultyReasonCode): BloomLevel {
  switch (code) {
    case 'remember_concept':
    case 'forgot_recall':
    case 'unknown_meaning':
      return 'remember';
    case 'understand_similar':
    case 'confused_similar':
    case 'unsure_evidence':
      return 'understand';
    case 'apply_problem':
    case 'hard_to_apply':
    case 'missed_condition':
      return 'apply';
    default:
      return 'unknown';
  }
}

/** 모의고사 회차 메타 정보 */
export interface ExamRoundInfo {
  examId: string;
  academicYear: number;
  examType: '6월 모의평가' | '9월 모의평가' | '수능';
  subject: string;
  title: string;
  questionCount: number;
  isDemo: boolean;
}

/** 기출/데모 선지 데이터 JSON 구조 */
export interface OmrOptionData {
  optionId: string;
  examId: string;
  academicYear: number;
  examType: '6월 모의평가' | '9월 모의평가' | '수능';
  subject: string;
  questionNumber: number;
  questionTopic: string;
  optionNumber: number;
  optionText: string;
  correctJudgment: boolean;
  conceptTags: string[];
  explanation: string;
  source: string;
  isDemo: boolean;
  thinkers?: string[];
  questionWrongRate?: number;
  wrongRateRank?: number;
  optionChoiceRate?: number;
  topTrapChoice?: number;
  questionScore?: number;
  correctAnswerNumber?: number;
}

/** 학생 입력 데이터 구조 */
export interface StudentOptionInput {
  optionId: string;
  examId: string;
  questionNumber: number;
  optionNumber: number;
  selected: boolean;
  difficultyReason: DifficultyReasonCode;
  customReason: string;
}

/** 공통 개념별 그룹화된 복습 주제 */
export interface ConceptCluster {
  conceptName: string;
  relatedOptionIds: string[];
  selectedCount: number;
  distinctQuestionCount: number;
  repeatPatternLabel: '여러 문항에서 반복' | '한 문항 집중 점검' | '단일 선지 점검';
  initialBloomLevel: BloomLevel;
  diagnosisSummary: string;     // 오답률·선택률·선택 이유 기반 초기 진단
  recommendationReason: string; // 왜 먼저 복습해야 하는지 간결한 안내
  priorityScore: number;
}

/** 대화 내 인터랙티브 활동(퀴즈 / Self-teaching / 유사 문항) */
export interface InteractiveActivity {
  type: 'ox_quiz' | 'term_select' | 'self_teaching' | 'transfer_option';
  prompt: string;
  choices?: string[];           // ox_quiz 또는 term_select 선택지
  correctAnswer?: string;       // 정답 (검증용)
  sourceLabel?: string;         // 검증된 기출 출처 또는 '[AI 생성 확인 문제]' 명시
  relatedOptionId?: string;
  isAiGenerated?: boolean;
  isReviewRepeat?: boolean;
  targetBloomLevel?: BloomLevel;
}

/** AI 튜터의 구조화된 턴 응답 (Section 7) */
export interface TutorTurnResponse {
  bloomLevel: BloomLevel;
  learningStage: LearningStage;
  diagnosisReason: string;
  supportType:
    | 'diagnosis'
    | 'example'
    | 'comparison'
    | 'hint'
    | 'quiz'
    | 'self_teaching'
    | 'feedback';
  scaffoldingIntensity: ScaffoldingIntensity;
  message: string;
  quickReplies: string[];
  interactiveActivity?: InteractiveActivity;
  nextAction:
    | 'continue_scaffolding'
    | 'start_evaluation'
    | 'retry_evaluation'
    | 'complete';
  evaluationResult?: {
    passed: boolean;
    wellUnderstood: string;
    toSupplement: string;
  };
  isCompleted: boolean;
  isMock: boolean;
  apiFallbackReason?: string;
}

/** 대화 메시지 1개 */
export interface TutorMessage {
  id: string;
  sender: 'ai' | 'student';
  text: string;
  timestamp: string;
  turnMeta?: Omit<TutorTurnResponse, 'message'>;
}

/** 개념별 AI 튜터 세션 상태 (중도 종료 후 이어하기 지원) */
export interface TutorSessionState {
  sessionId: string;
  examId: string;
  conceptName: string;
  relatedOptionIds: string[];
  initialBloomLevel: BloomLevel;
  currentBloomLevel: BloomLevel; // 진단 전에는 'unknown' 유지
  learningStage: LearningStage;
  scaffoldingIntensity: ScaffoldingIntensity;
  messages: TutorMessage[];
  status: MasteryStatus; // '학습 중' | '학습 필요' | '평가 통과'
  initialDiagnosisNote: string;
  finalEvaluationNote?: string;
  presentedOptionIds?: string[]; // 세션 내 이미 출제·확인한 선지 ID 이력
  presentedPrompts?: string[];   // 세션 내 이미 제시한 문항/사례/질문 원문 이력
  updatedAt: string;
}

/**
 * Bloom Mastery Map 항목 (개념 × 기억·이해·적용)
 * 상위 단계 통과 시 하위 단계 자동 통과 처리 금지!
 */
export interface ConceptBloomProgress {
  conceptName: string;
  remember: MasteryStatus;
  understand: MasteryStatus;
  apply: MasteryStatus;
  initialDiagnosis: string;
  latestResultSummary: string;
  recommendedNextGoal: string;
  updatedAt: string;
}

/** 4개 사이드바 메뉴 탭 */
export type MainNavTab = 'home' | 'log' | 'tutor' | 'learning';

/** v1 호환 타입 (기존 localStorage 로그 마이그레이션용) */
export interface ConceptReviewLog {
  logId: string;
  examId: string;
  subject: string;
  conceptId: string;
  relatedOptionIds: string[];
  reportedReasons: string[];
  customReasons: string[];
  initialExplanation: string;
  aiFeedback: {
    wellUnderstood: string;
    toSupplement: string;
    nextCriterion: string;
    isMock: boolean;
  };
  finalSummary: string;
  savedAt: string;
  completed: boolean;
}

/** v1 하위 호환용 타입 및 상수 (기존 v1 컴포넌트 타입 검사 유지용) */
export const DIFFICULTY_REASON_OPTIONS = BLOOM_REASON_OPTIONS.map((item) => ({
  code: item.code as Exclude<DifficultyReasonCode, ''>,
  label: item.label,
  example: item.example,
}));

export interface ConceptComparisonPair {
  conceptAName: string;
  conceptASummary: string;
  conceptBName: string;
  conceptBSummary: string;
  decisiveCriterion: string;
}

export interface ReflectionFeedback {
  wellUnderstood: string;
  toSupplement: string;
  nextCriterion: string;
  isMock: boolean;
  fallbackNotice?: string;
}

export type ReviewProgressStatus = '복습 전' | '정리 중' | '기록 완료';

export interface ConceptReviewDraft {
  examId: string;
  conceptName: string;
  initialExplanation: string;
  aiFeedback?: ReflectionFeedback;
  finalSummary: string;
  updatedAt: string;
}

export interface ConceptAnalysisCard {
  conceptName: string;
  relatedOptionIds: string[];
  selectedCount: number;
  distinctQuestionCount: number;
  repeatPatternLabel: '여러 문항에서 반복' | '한 문항 집중 점검' | '단일 선지 점검';
  reportedDifficulties: string[];
  commonConfusionPoint: string;
  comparisonPair?: ConceptComparisonPair;
  singleConceptCriterion?: string;
  nextCheckQuestion: string;
  selfReflectQuestion: string;
  primaryReasonCode: DifficultyReasonCode;
  customReasonTexts: string[];
  needsFurtherCheck: boolean;
  reviewPoint: string;
  recommendationReason: string;
  priorityLabel:
    | '반복해서 헷갈린 개념'
    | '우선 복습하면 좋을 개념'
    | '함께 점검할 개념'
    | '추가 확인 필요';
}

export interface AnalysisReportResult {
  examId: string;
  learningInsight: string;
  topPriorityReason: string;
  totalSelectedOptions: number;
  totalConceptCount: number;
  repeatedConceptCount: number;
  analyzedAt: string;
  mode: 'mock' | 'api';
  fallbackNotice?: string;
  conceptCards: ConceptAnalysisCard[];
}
