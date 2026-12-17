/**
 * @file src/utils/omrStorage.ts
 * @description 통합 로드된 실제 평가원 기출 데이터(문제지·해설지·오답률) 조회 및
 * OMR 선지 체크, AI 튜터 세션, Bloom Mastery Map을 localStorage에 저장·관리하는 유틸리티입니다.
 */

import omrExamsRaw from '../data/omrExams.json';
import { INTEGRATED_EXAM_DATA } from './examDataLoader';
import type {
  BloomLevel,
  ConceptBloomProgress,
  DifficultyReasonCode,
  ExamRoundInfo,
  MasteryStatus,
  OmrOptionData,
  StudentOptionInput,
  TutorSessionState,
} from '../types/omr';
import { BLOOM_REASON_OPTIONS } from '../types/omr';

const OMR_INPUTS_KEY = 'seonjilog_omr_inputs_v3';
const TUTOR_SESSIONS_KEY = 'seonjilog_tutor_sessions_v2';
const BLOOM_MASTERY_KEY = 'seonjilog_bloom_mastery_v2';
const AI_MODE_KEY = 'seonjilog_analyze_mode_v2';

const examRounds: ExamRoundInfo[] =
  INTEGRATED_EXAM_DATA.examRounds.length > 0
    ? INTEGRATED_EXAM_DATA.examRounds
    : (omrExamsRaw.examRounds as ExamRoundInfo[]);

const allOptionsMap: Record<string, OmrOptionData[]> =
  INTEGRATED_EXAM_DATA.examRounds.length > 0
    ? INTEGRATED_EXAM_DATA.optionsByExam
    : (omrExamsRaw.options as OmrOptionData[]).reduce<
        Record<string, OmrOptionData[]>
      >((acc, opt) => {
        acc[opt.examId] = acc[opt.examId] ?? [];
        acc[opt.examId].push(opt);
        return acc;
      }, {});

const allOptionsFlat: OmrOptionData[] = Object.values(allOptionsMap).flat();

const subjects = omrExamsRaw.subjects as Array<{
  id: string;
  name: string;
  isAvailable: boolean;
}>;

export function getAvailableSubjects() {
  return subjects;
}

export function getAvailableYears(): number[] {
  return Array.from(new Set(examRounds.map((r) => r.academicYear))).sort(
    (a, b) => b - a
  );
}

export function getExamRounds(): ExamRoundInfo[] {
  return examRounds;
}

export function getOptionsByExamId(examId: string): OmrOptionData[] {
  return allOptionsMap[examId] ?? [];
}

export function getAllExamOptions(): OmrOptionData[] {
  return allOptionsFlat;
}

export function getOmrOptionById(optionId: string): OmrOptionData | undefined {
  return allOptionsFlat.find((opt) => opt.optionId === optionId);
}

/** Bloom 이유 및 v1 호환 코드 라벨 반환 */
export function getDifficultyReasonLabel(code: DifficultyReasonCode): string {
  if (!code) return '이유 미선택';
  const bloomMatch = BLOOM_REASON_OPTIONS.find((item) => item.code === code);
  if (bloomMatch) return bloomMatch.label;

  const legacyMap: Record<string, string> = {
    forgot_recall: '개념의 뜻을 잘 모르겠어요.',
    unknown_meaning: '개념의 뜻을 잘 모르겠어요.',
    confused_similar: '비슷한 개념이나 주장이 헷갈려요.',
    hard_to_apply: '개념을 문제에 적용하기 어려웠어요.',
    unsure_evidence: '맞고 틀린 근거가 불확실했어요.',
    missed_condition: '중요한 조건이나 표현을 놓쳤어요.',
    custom: '직접 입력',
  };
  return legacyMap[code] ?? '이유 미선택';
}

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

export function saveStudentInputsMap(
  map: Record<string, StudentOptionInput>
): void {
  try {
    localStorage.setItem(OMR_INPUTS_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

/** AI 튜터 세션 맵 로드 (key: `${examId}__${conceptName}`) */
export function loadTutorSessionsMap(): Record<string, TutorSessionState> {
  try {
    const raw = localStorage.getItem(TUTOR_SESSIONS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, TutorSessionState>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

/** AI 튜터 세션 저장 (중도 종료 후에도 상태 보존) */
export function saveTutorSession(
  session: TutorSessionState
): Record<string, TutorSessionState> {
  const current = loadTutorSessionsMap();
  const key = `${session.examId}__${session.conceptName}`;
  const next = {
    ...current,
    [key]: session,
  };
  try {
    localStorage.setItem(TUTOR_SESSIONS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

/** Bloom Mastery Map 로드 (key: conceptName) */
export function loadBloomMasteryMap(): Record<string, ConceptBloomProgress> {
  try {
    const raw = localStorage.getItem(BLOOM_MASTERY_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, ConceptBloomProgress>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

/**
 * 특정 개념의 특정 Bloom 단계 상태만 업데이트합니다.
 * ※ 중요: 상위 단계(예: apply)를 통과해도 하위 단계(remember, understand)를 자동으로 통과 처리하지 않습니다.
 */
export function updateConceptBloomMastery(params: {
  conceptName: string;
  level: BloomLevel;
  status: MasteryStatus;
  initialDiagnosis?: string;
  latestResultSummary: string;
}): Record<string, ConceptBloomProgress> {
  const { conceptName, level, status, initialDiagnosis, latestResultSummary } =
    params;
  const current = loadBloomMasteryMap();
  const existing: ConceptBloomProgress = current[conceptName] ?? {
    conceptName,
    remember: '미평가',
    understand: '미평가',
    apply: '미평가',
    initialDiagnosis: initialDiagnosis || '수준 진단 중',
    latestResultSummary,
    recommendedNextGoal: '',
    updatedAt: new Date().toISOString(),
  };

  // 실제 진단 이전('unknown')에는 하위 인지 단계 상태를 임의로 확정하지 않음
  // 이해/적용 단계 통과 시 선행 인지 단계(기억 / 기억+이해)도 함께 통과 처리
  const cascadePass: Partial<ConceptBloomProgress> =
    status === '평가 통과' && level === 'understand'
      ? { remember: '평가 통과' }
      : status === '평가 통과' && level === 'apply'
        ? { remember: '평가 통과', understand: '평가 통과' }
        : {};

  const updated: ConceptBloomProgress = {
    ...existing,
    ...(level !== 'unknown' ? { [level]: status } : {}),
    ...cascadePass,
    initialDiagnosis: initialDiagnosis || existing.initialDiagnosis,
    latestResultSummary,
    updatedAt: new Date().toISOString(),
  };

  // 다음 학습 목표 추천 계산 (상위 단계 통과 시 하위 단계로 되돌아가지 않음)
  if (updated.apply === '평가 통과') {
    updated.recommendedNextGoal =
      '적용(Apply) 단계 평가 통과 (다른 개념 복습 또는 실전 유지 권장)';
  } else if (updated.understand === '평가 통과') {
    updated.recommendedNextGoal =
      '적용(Apply): 새로운 기출 선지 및 사례에 적용하기';
  } else if (updated.remember === '평가 통과') {
    updated.recommendedNextGoal =
      '이해(Understand): 유사 사상가·개념 차이 구별하기';
  } else {
    updated.recommendedNextGoal =
      '기억(Remember): 핵심 개념과 사상가 주장 확인하기';
  }

  const next = {
    ...current,
    [conceptName]: updated,
  };

  try {
    localStorage.setItem(BLOOM_MASTERY_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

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

/** v1 하위 호환용 헬퍼 */
export function getConceptReviewStatus(
  examId: string,
  conceptName: string,
  logs: import('../types/omr').ConceptReviewLog[],
  drafts: Record<string, import('../types/omr').ConceptReviewDraft>,
  completedMap: Record<string, boolean>
): import('../types/omr').ReviewProgressStatus {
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
