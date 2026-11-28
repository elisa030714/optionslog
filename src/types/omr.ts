/**
 * @file src/types/omr.ts
 * @description 선지로그(SeonjiLog) — OMR 기반 모의고사 오답 분석 및 맞춤 복습 MVP의 TypeScript 타입 정의입니다.
 *
 * [핵심 데이터 구조 - Section 6 & 7]
 * 1. OmrOptionData: 기출/데모 모의고사의 개별 선지 JSON 스키마
 * 2. StudentOptionSelection: 학생이 체크한 선지 및 헷갈린 이유(드롭다운 + 직접 입력 보존)
 * 3. ConceptAnalysisCard: AI가 공통 개념별로 압축한 복습 리포트 항목
 */

/** 드롭다운에서 선택 가능한 6가지 헷갈린 이유 코드 */
export type DifficultyReasonCode =
  | ''
  | 'unknown_concept'     // 1. 개념 자체를 몰랐어요.
  | 'confused_similar'    // 2. 비슷한 개념과 헷갈렸어요.
  | 'confused_phrasing'   // 3. 선지의 표현이 헷갈렸어요.
  | 'unsure_evidence'     // 4. 알고 있었지만 근거가 확실하지 않았어요.
  | 'dont_know_why'       // 5. 왜 헷갈렸는지 모르겠어요.
  | 'custom';             // 6. 직접 입력하기

export interface DifficultyReasonMeta {
  code: Exclude<DifficultyReasonCode, ''>;
  label: string;
}

export const DIFFICULTY_REASON_OPTIONS: DifficultyReasonMeta[] = [
  { code: 'unknown_concept', label: '개념 자체를 몰랐어요.' },
  { code: 'confused_similar', label: '비슷한 개념과 헷갈렸어요.' },
  { code: 'confused_phrasing', label: '선지의 표현이 헷갈렸어요.' },
  { code: 'unsure_evidence', label: '알고 있었지만 근거가 확실하지 않았어요.' },
  { code: 'dont_know_why', label: '왜 헷갈렸는지 모르겠어요.' },
  { code: 'custom', label: '직접 입력하기' },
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
 * [Section 7] AI 출력 JSON 구조 (개념별 분석 카드 1개)
 */
export interface ConceptAnalysisCard {
  conceptName: string;          // 개념명 (예: "롤스의 정의론")
  relatedOptionIds: string[];   // 연결된 선택 선지 ID 목록
  selectedCount: number;        // 관련 선지 개수
  reportedDifficulties: string[]; // 학생이 자기보고한 주요 어려움 요약 목록
  reviewPoint: string;          // AI가 제시하는 구체적 복습 행동 포인트
  recommendationReason: string; // 학생의 자기보고(선택 이유/직접 입력)가 어떻게 반영되었는지 설명
  priorityLabel: '반복해서 헷갈린 개념' | '우선 복습하면 좋을 개념' | '함께 점검할 개념';
}

/**
 * 최종 AI 오답 압축 리포트 전체 응답 구조
 */
export interface AnalysisReportResult {
  examId: string;
  totalSelectedOptions: number; // 실제 선택한 선지 수
  totalConceptCount: number;    // 실제 도출된 복습 개념 주제 수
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
