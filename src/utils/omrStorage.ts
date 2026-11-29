/**
 * @file src/utils/omrStorage.ts
 * @description 통합 로드된 실제 평가원 기출 데이터(문제지·해설지·오답률) 조회 및
 * OMR 선지 체크 상태, 헷갈린 이유, 복습 완료 체크를 localStorage에 저장·관리하는 유틸리티입니다.
 */

import omrExamsRaw from '../data/omrExams.json';
import { INTEGRATED_EXAM_DATA } from './examDataLoader';
import type {
  ConceptReviewDraft,
  ConceptReviewLog,
  DifficultyReasonCode,
  ExamRoundInfo,
  OmrOptionData,
  ReviewProgressStatus,
  StudentOptionInput,
} from '../types/omr';
import { DIFFICULTY_REASON_OPTIONS } from '../types/omr';

const OMR_INPUTS_KEY = 'seonjilog_omr_inputs_v3';
const COMPLETED_CONCEPTS_KEY = 'seonjilog_completed_concepts_v3';
const REVIEW_DRAFTS_KEY = 'seonjilog_review_drafts_v1';
const REVIEW_LOGS_KEY = 'seonjilog_review_logs_v1';
const AI_MODE_KEY = 'seonjilog_analyze_mode_v2';

// 업로드된 27개 실제 기출 JSON이 있으면 우선 사용하고, 없으면 기존 데모 JSON 폴백
const examRounds: ExamRoundInfo[] =
  INTEGRATED_EXAM_DATA.examRounds.length > 0
    ? INTEGRATED_EXAM_DATA.examRounds
    : (omrExamsRaw.examRounds as ExamRoundInfo[]);

const allOptionsMap: Record<string, OmrOptionData[]> =
  INTEGRATED_EXAM_DATA.examRounds.length > 0
    ? INTEGRATED_EXAM_DATA.optionsByExam
    : {
        ...(omrExamsRaw.options as OmrOptionData[]).reduce<
          Record<string, OmrOptionData[]>
        >((acc, opt) => {
          acc[opt.examId] = acc[opt.examId] ?? [];
          acc[opt.examId].push(opt);
          return acc;
        }, {}),
      };

const allOptionsFlat: OmrOptionData[] = Object.values(allOptionsMap).flat();

const subjects = omrExamsRaw.subjects as Array<{
  id: string;
  name: string;
  isAvailable: boolean;
}>;

/** 지원 과목 목록 조회 */
export function getAvailableSubjects() {
  return subjects;
}

/** 사용 가능한 학년도 목록 조회 (최신순 또는 오름차순) */
export function getAvailableYears(): number[] {
  return Array.from(new Set(examRounds.map((r) => r.academicYear))).sort(
    (a, b) => b - a
  );
}

/** 모의고사 회차 목록 조회 */
export function getExamRounds(): ExamRoundInfo[] {
  return examRounds;
}

/** 특정 모의고사 ID의 전체 선지 데이터 조회 */
export function getOptionsByExamId(examId: string): OmrOptionData[] {
  return allOptionsMap[examId] ?? [];
}

/** 선지 고유 ID로 선지 데이터 단건 조회 */
export function getOmrOptionById(optionId: string): OmrOptionData | undefined {
  return allOptionsFlat.find((opt) => opt.optionId === optionId);
}

/** 드롭다운 코드에 해당하는 한글 라벨 반환 */
export function getDifficultyReasonLabel(code: DifficultyReasonCode): string {
  if (!code) return '이유 미선택';
  const found = DIFFICULTY_REASON_OPTIONS.find((item) => item.code === code);
  return found ? found.label : '이유 미선택';
}

/** localStorage에서 학생 입력 상태 전체 로드 */
export function loadStudentInputsMap(): Record<string, StudentOptionInput> {
  try {
    const raw = localStorage.getItem(OMR_INPUTS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, StudentOptionInput>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

/** localStorage에 학생 입력 상태 전체 저장 */
export function saveStudentInputsMap(
  map: Record<string, StudentOptionInput>
): void {
  try {
    localStorage.setItem(OMR_INPUTS_KEY, JSON.stringify(map));
  } catch {
    // localStorage quota 예외 무시
  }
}

/** 개념별 '복습 완료' 체크 상태 로드 */
export function loadCompletedConceptsMap(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(COMPLETED_CONCEPTS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, boolean>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

/** 특정 개념의 '복습 완료' 상태 토글 및 저장 */
export function toggleConceptCompleted(
  examId: string,
  conceptName: string
): Record<string, boolean> {
  const current = loadCompletedConceptsMap();
  const key = `${examId}__${conceptName}`;
  const next = {
    ...current,
    [key]: !current[key],
  };
  try {
    localStorage.setItem(COMPLETED_CONCEPTS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

/** AI 분석 모드 ('mock' | 'api') 설정 로드 및 저장 */
export function loadAnalyzeMode(): 'mock' | 'api' {
  try {
    return localStorage.getItem(AI_MODE_KEY) === 'api' ? 'api' : 'mock';
  } catch {
    return 'mock';
  }
}

export function saveAnalyzeMode(mode: 'mock' | 'api'): void {
  try {
    localStorage.setItem(AI_MODE_KEY, mode);
  } catch {
    // ignore
  }
}

/** 작성 중인 복습 초안(최초 생각, AI 피드백, 최종 정리) 로드 */
export function loadReviewDraftsMap(): Record<string, ConceptReviewDraft> {
  try {
    const raw = localStorage.getItem(REVIEW_DRAFTS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, ConceptReviewDraft>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

/** 특정 시험+개념의 복습 초안 저장 */
export function saveReviewDraft(
  draft: ConceptReviewDraft
): Record<string, ConceptReviewDraft> {
  const current = loadReviewDraftsMap();
  const key = `${draft.examId}__${draft.conceptName}`;
  const next = {
    ...current,
    [key]: draft,
  };
  try {
    localStorage.setItem(REVIEW_DRAFTS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

/** 저장된 개념 복습 로그 전체 로드 */
export function loadReviewLogs(): ConceptReviewLog[] {
  try {
    const raw = localStorage.getItem(REVIEW_LOGS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as ConceptReviewLog[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/** 새로운 복습 로그 추가 저장 (기존 기록 덮어쓰지 않고 누적) */
export function appendReviewLog(log: ConceptReviewLog): ConceptReviewLog[] {
  const current = loadReviewLogs();
  const next = [log, ...current];
  try {
    localStorage.setItem(REVIEW_LOGS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

/** 특정 시험과 개념에 대한 복습 진행 상태 판별 ('복습 전' | '정리 중' | '기록 완료') */
export function getConceptReviewStatus(
  examId: string,
  conceptName: string,
  logs: ConceptReviewLog[],
  drafts: Record<string, ConceptReviewDraft>,
  completedMap: Record<string, boolean>
): ReviewProgressStatus {
  const hasSavedLog = logs.some(
    (l) => l.examId === examId && l.conceptId === conceptName && l.completed
  );
  if (hasSavedLog || completedMap[`${examId}__${conceptName}`]) {
    return '기록 완료';
  }
  const draft = drafts[`${examId}__${conceptName}`];
  if (
    draft &&
    (draft.initialExplanation.trim().length > 0 || Boolean(draft.aiFeedback))
  ) {
    return '정리 중';
  }
  return '복습 전';
}
