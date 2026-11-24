/**
 * @file src/utils/omrStorage.ts
 * @description OMR 선지 체크 상태, 선지별 헷갈린 이유(드롭다운 및 직접 입력 200자 보존),
 * 개념 카드별 '복습 완료' 체크 상태를 localStorage에 저장·관리하는 유틸리티입니다.
 */

import omrExamsRaw from '../data/omrExams.json';
import type {
  DifficultyReasonCode,
  ExamRoundInfo,
  OmrOptionData,
  StudentOptionInput,
} from '../types/omr';
import { DIFFICULTY_REASON_OPTIONS } from '../types/omr';

const OMR_INPUTS_KEY = 'seonjilog_omr_inputs_v2';
const COMPLETED_CONCEPTS_KEY = 'seonjilog_completed_concepts_v2';
const AI_MODE_KEY = 'seonjilog_analyze_mode_v2';

const examRounds = omrExamsRaw.examRounds as ExamRoundInfo[];
const allOptions = omrExamsRaw.options as OmrOptionData[];
const subjects = omrExamsRaw.subjects as Array<{
  id: string;
  name: string;
  isAvailable: boolean;
}>;

/** 지원 과목 목록 조회 */
export function getAvailableSubjects() {
  return subjects;
}

/** 모의고사 회차 목록 조회 */
export function getExamRounds(): ExamRoundInfo[] {
  return examRounds;
}

/** 특정 모의고사 ID의 전체 선지 데이터 조회 */
export function getOptionsByExamId(examId: string): OmrOptionData[] {
  return allOptions.filter((opt) => opt.examId === examId);
}

/** 선지 고유 ID로 선지 데이터 단건 조회 */
export function getOmrOptionById(optionId: string): OmrOptionData | undefined {
  return allOptions.find((opt) => opt.optionId === optionId);
}

/** 드롭다운 코드에 해당하는 한글 라벨 반환 */
export function getDifficultyReasonLabel(code: DifficultyReasonCode): string {
  if (!code) return '이유 미선택';
  const found = DIFFICULTY_REASON_OPTIONS.find((item) => item.code === code);
  return found ? found.label : '이유 미선택';
}

/**
 * localStorage에서 학생 입력 상태 전체 로드
 */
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

/**
 * localStorage에 학생 입력 상태 전체 저장
 */
export function saveStudentInputsMap(
  map: Record<string, StudentOptionInput>
): void {
  try {
    localStorage.setItem(OMR_INPUTS_KEY, JSON.stringify(map));
  } catch {
    // localStorage quota 예외 무시
  }
}

/**
 * 개념별 '복습 완료' 체크 상태 로드
 * key 형식: `${examId}__${conceptName}`
 */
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

/**
 * 특정 개념의 '복습 완료' 상태 토글 및 저장
 */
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

/**
 * AI 분석 모드 ('mock' | 'api') 설정 로드 및 저장
 */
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
