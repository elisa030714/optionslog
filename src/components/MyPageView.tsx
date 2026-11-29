/**
 * @file src/components/MyPageView.tsx
 * @description [마이페이지 — 다회차 누적 오답 및 취약 개념 분석]
 * 여러 모의고사 회차(2025·2026·2027학년도 6월·9월·수능)에서 학생이 체크한 선지와
 * 헷갈린 이유·직접 입력 내용을 모두 모아, 어떤 사상가·개념이 반복적으로 취약한지 한눈에 보여줍니다.
 */

import { useMemo, useState } from 'react';
import type {
  ConceptReviewLog,
  ExamRoundInfo,
  OmrOptionData,
  StudentOptionInput,
} from '../types/omr';
import {
  getAvailableYears,
  getDifficultyReasonLabel,
  getExamRounds,
  getOmrOptionById,
} from '../utils/omrStorage';

interface MyPageViewProps {
  inputsMap: Record<string, StudentOptionInput>;
  completedConceptsMap: Record<string, boolean>;
  reviewLogs: ConceptReviewLog[];
  onGoToExamOmr: (examId: string) => void;
  onUncheckOption: (option: OmrOptionData) => void;
  onClearAllHistory: () => void;
}

interface AggregatedWeakConcept {
  conceptName: string;
  items: Array<{
    option: OmrOptionData;
    input: StudentOptionInput;
    examLabel: string;
  }>;
  examLabels: string[];
  reasonCounts: Array<{ label: string; count: number }>;
  customNotes: Array<{ examLabel: string; qLabel: string; note: string }>;
  avgWrongRate: number;
  weaknessScore: number;
}

const CIRCLE_NUMS = ['①', '②', '③', '④', '⑤'];

export function MyPageView({
  inputsMap,
  completedConceptsMap,
  reviewLogs,
  onGoToExamOmr,
  onUncheckOption,
  onClearAllHistory,
}: MyPageViewProps) {
  const examRounds = getExamRounds();
  const availableYears = getAvailableYears();
  const examMap = useMemo(() => {
    const map = new Map<string, ExamRoundInfo>();
    for (const r of examRounds) map.set(r.examId, r);
    return map;
  }, [examRounds]);

  const [expandedConcept, setExpandedConcept] = useState<Record<string, boolean>>({});
  const [selectedExamFilter, setSelectedExamFilter] = useState<string>('all');
  // 나의 개념 복습 기록 전용 필터 (전체 기출 / 연도별 / 개념별)
  const [logExamFilter, setLogExamFilter] = useState<string>('all');
  const [logYearFilter, setLogYearFilter] = useState<string>('all');
  const [logConceptFilter, setLogConceptFilter] = useState<string>('all');
  const [confirmReset, setConfirmReset] = useState(false);

  // 1. 모든 회차에서 선택된 선지 수집
  const allSelectedEntries = useMemo(() => {
    const entries: Array<{
      option: OmrOptionData;
      input: StudentOptionInput;
      examLabel: string;
    }> = [];

    for (const input of Object.values(inputsMap)) {
      if (!input.selected) continue;
      const opt = getOmrOptionById(input.optionId);
      if (!opt) continue;

      const examInfo = examMap.get(opt.examId);
      const examLabel = examInfo
        ? `${examInfo.academicYear}학년도 ${examInfo.examType}`
        : `${opt.academicYear}학년도 ${opt.examType}`;

      entries.push({ option: opt, input, examLabel });
    }

    // 최신 학년도 -> 문항 번호 -> 선지 번호 순 정렬
    entries.sort((a, b) => {
      if (b.option.academicYear !== a.option.academicYear) {
        return b.option.academicYear - a.option.academicYear;
      }
      if (a.option.examId !== b.option.examId) {
        return a.option.examId.localeCompare(b.option.examId);
      }
      if (a.option.questionNumber !== b.option.questionNumber) {
        return a.option.questionNumber - b.option.questionNumber;
      }
      return a.option.optionNumber - b.option.optionNumber;
    });

    return entries;
  }, [inputsMap, examMap]);

  // 참여한 회차 목록
  const participatedExams = useMemo(() => {
    const seen = new Map<string, string>();
    for (const entry of allSelectedEntries) {
      if (!seen.has(entry.option.examId)) {
        seen.set(entry.option.examId, entry.examLabel);
      }
    }
    return Array.from(seen.entries()).map(([examId, label]) => ({
      examId,
      label,
    }));
  }, [allSelectedEntries]);

  // 2. 다회차 통합 취약 개념 집계 (사상가 빈도 기반 클러스터링)
  const weakConcepts = useMemo<AggregatedWeakConcept[]>(() => {
    const thinkerFreq = new Map<string, number>();
    for (const { option } of allSelectedEntries) {
      const uniqueThinkers = new Set(option.thinkers ?? []);
      for (const t of uniqueThinkers) {
        thinkerFreq.set(t, (thinkerFreq.get(t) ?? 0) + 1);
      }
    }

    const bucketMap = new Map<
      string,
      Array<{ option: OmrOptionData; input: StudentOptionInput; examLabel: string }>
    >();

    for (const entry of allSelectedEntries) {
      const thinkers = entry.option.thinkers ?? [];
      let conceptName = entry.option.questionTopic;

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
          bestCount >= 2 ? `${bestThinker} 핵심 개념` : entry.option.questionTopic;
      }

      const list = bucketMap.get(conceptName) ?? [];
      list.push(entry);
      bucketMap.set(conceptName, list);
    }

    const aggregated: AggregatedWeakConcept[] = [];

    for (const [conceptName, items] of bucketMap.entries()) {
      const examLabelSet = new Set(items.map((i) => i.examLabel));
      const reasonMap = new Map<string, number>();
      const customNotes: Array<{ examLabel: string; qLabel: string; note: string }> = [];

      for (const item of items) {
        if (item.input.difficultyReason === 'custom' && item.input.customReason.trim()) {
          reasonMap.set('직접 입력한 고민', (reasonMap.get('직접 입력한 고민') ?? 0) + 1);
          customNotes.push({
            examLabel: item.examLabel,
            qLabel: `${item.option.questionNumber}번 ${CIRCLE_NUMS[item.option.optionNumber - 1]}`,
            note: item.input.customReason.trim(),
          });
        } else if (item.input.difficultyReason) {
          const label = getDifficultyReasonLabel(item.input.difficultyReason);
          reasonMap.set(label, (reasonMap.get(label) ?? 0) + 1);
        }
      }

      const reasonCounts = Array.from(reasonMap.entries())
        .map(([label, count]) => ({ label, count }))
        .sort((a, b) => b.count - a.count);

      const ratedItems = items.filter((i) => i.option.questionWrongRate !== undefined);
      const avgWrongRate =
        ratedItems.length > 0
          ? Math.round(
              (ratedItems.reduce((s, i) => s + (i.option.questionWrongRate ?? 0), 0) /
                ratedItems.length) *
                10
            ) / 10
          : 0;

      // 취약도 점수: 누적 선지 수 * 10 + 등장 회차 수 * 8 + 직접 입력 수 * 3
      const weaknessScore =
        items.length * 10 + examLabelSet.size * 8 + customNotes.length * 3;

      aggregated.push({
        conceptName,
        items,
        examLabels: Array.from(examLabelSet),
        reasonCounts,
        customNotes,
        avgWrongRate,
        weaknessScore,
      });
    }

    aggregated.sort((a, b) => b.weaknessScore - a.weaknessScore);
    return aggregated;
  }, [allSelectedEntries]);

  // 전체 헷갈린 이유 통계
  const overallReasonStats = useMemo(() => {
    const map = new Map<string, number>();
    for (const { input } of allSelectedEntries) {
      const label = input.difficultyReason
        ? getDifficultyReasonLabel(input.difficultyReason)
        : '이유 미선택';
      map.set(label, (map.get(label) ?? 0) + 1);
    }
    return Array.from(map.entries())
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => b.count - a.count);
  }, [allSelectedEntries]);

  // 복습 완료 체크 및 저장된 개념 복습 로그 수
  const totalCompletedCount = Object.values(completedConceptsMap).filter(Boolean).length;

  // 복습 로그에서 고유 개념 목록 추출
  const logConceptOptions = useMemo(() => {
    return Array.from(new Set(reviewLogs.map((l) => l.conceptId))).sort();
  }, [reviewLogs]);

  // 필터링된 나의 개념 복습 기록 (전체 기출 / 연도별 / 개념별)
  const filteredReviewLogs = useMemo(() => {
    return reviewLogs.filter((log) => {
      const examInfo = examMap.get(log.examId);
      if (logExamFilter !== 'all' && log.examId !== logExamFilter) return false;
      if (
        logYearFilter !== 'all' &&
        String(examInfo?.academicYear ?? '') !== logYearFilter
      ) {
        return false;
      }
      if (logConceptFilter !== 'all' && log.conceptId !== logConceptFilter) {
        return false;
      }
      return true;
    });
  }, [reviewLogs, examMap, logExamFilter, logYearFilter, logConceptFilter]);

  const filteredArchiveEntries =
    selectedExamFilter === 'all'
      ? allSelectedEntries
      : allSelectedEntries.filter((e) => e.option.examId === selectedExamFilter);

  const maxConceptItems = Math.max(1, ...weakConcepts.map((w) => w.items.length));

  if (allSelectedEntries.length === 0 && reviewLogs.length === 0) {
    return (
      <section className="mypage-container">
        <div className="mypage-empty-card">
          <span className="step-tag">마이페이지 · 누적 취약 개념 분석</span>
          <h2>아직 여러 회차에서 체크한 선지가 없습니다.</h2>
          <p>
            상단의 <strong>[모의고사 오답 분석]</strong> 탭에서 학년도·시험 회차를 선택하고
            틀렸거나 헷갈렸던 선지를 체크하면, 이곳에 모든 회차의 취약 개념과 오답 기록이 자동으로 누적됩니다.
          </p>
          <button
            type="button"
            className="btn-primary-large"
            onClick={() => onGoToExamOmr(examRounds[0]?.examId ?? '')}
          >
            OMR 선지 체크하러 가기 →
          </button>
        </div>
      </section>
    );
  }

  const topWeakConcept = weakConcepts[0];

  return (
    <section className="mypage-container">
      {/* 1. 마이페이지 상단 누적 요약 카드 */}
      <div className="mypage-hero-card">
        <div className="mypage-hero-top">
          <div>
            <div className="omr-step-badge-row">
              <span className="step-tag">마이페이지 · 다회차 누적 분석</span>
              <span className="count-tag">
                {participatedExams.length}개 회차 데이터 통합
              </span>
            </div>
            <h2 className="mypage-headline">
              {topWeakConcept
                ? `여러 회차에서 '${topWeakConcept.conceptName}' 관련 선지를 가장 자주 체크했어요.`
                : '나의 누적 오답 및 취약 개념 현황'}
            </h2>
          </div>

          <div className="mypage-reset-wrap">
            {!confirmReset ? (
              <button
                type="button"
                className="btn-ghost-sm"
                onClick={() => setConfirmReset(true)}
              >
                누적 기록 초기화
              </button>
            ) : (
              <div className="reset-confirm-group">
                <span>전체 삭제할까요?</span>
                <button
                  type="button"
                  className="btn-danger-sm"
                  onClick={() => {
                    onClearAllHistory();
                    setConfirmReset(false);
                  }}
                >
                  확인
                </button>
                <button
                  type="button"
                  className="btn-outline-sm"
                  onClick={() => setConfirmReset(false)}
                >
                  취소
                </button>
              </div>
            )}
          </div>
        </div>

        {/* 4대 누적 지표 */}
        <div className="mypage-stats-grid">
          <div className="mypage-stat-box">
            <span className="stat-label">누적 체크 선지</span>
            <strong className="stat-value">{allSelectedEntries.length}개</strong>
          </div>
          <div className="mypage-stat-box">
            <span className="stat-label">참여 모의고사 회차</span>
            <strong className="stat-value">{participatedExams.length}개 회차</strong>
          </div>
          <div className="mypage-stat-box">
            <span className="stat-label">누적 취약 개념 주제</span>
            <strong className="stat-value">{weakConcepts.length}개</strong>
          </div>
          <div className="mypage-stat-box">
            <span className="stat-label">저장한 복습 로그</span>
            <strong className="stat-value">
              {reviewLogs.length}건
              {totalCompletedCount > 0 ? ` (확인 ${totalCompletedCount})` : ''}
            </strong>
          </div>
        </div>

        {/* 전체 헷갈린 이유 분포 */}
        <div className="mypage-reasons-summary">
          <span className="field-inline-label">내가 주로 보고한 어려움:</span>
          <div className="difficulty-tags-wrap">
            {overallReasonStats.map((r) => (
              <span key={r.label} className="difficulty-tag">
                {r.label} ({r.count}건)
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* 2. 나의 개념 복습 기록 한눈에 모아보기 (전체기출 · 연도별 · 개념별 필터) */}
      <div className="mypage-section-block">
        <div className="mypage-section-header archive-header-row">
          <div>
            <h3>나의 개념 복습 기록 ({filteredReviewLogs.length}건)</h3>
            <p>
              내가 직접 정리한 생각과 AI 피드백, 최종 한 줄 정리를 전체 기출·연도별·개념별로 모아보세요.
            </p>
          </div>

          <div className="mypage-log-filters">
            <select
              className="archive-filter-select"
              value={logExamFilter}
              onChange={(e) => setLogExamFilter(e.target.value)}
              aria-label="복습 기록 기출 회차 필터"
            >
              <option value="all">전체 기출</option>
              {examRounds.map((r) => (
                <option key={r.examId} value={r.examId}>
                  {r.academicYear}학년도 {r.examType}
                </option>
              ))}
            </select>

            <select
              className="archive-filter-select"
              value={logYearFilter}
              onChange={(e) => setLogYearFilter(e.target.value)}
              aria-label="복습 기록 연도별 필터"
            >
              <option value="all">전체 연도</option>
              {availableYears.map((yr) => (
                <option key={yr} value={String(yr)}>
                  {yr}학년도
                </option>
              ))}
            </select>

            <select
              className="archive-filter-select"
              value={logConceptFilter}
              onChange={(e) => setLogConceptFilter(e.target.value)}
              aria-label="복습 기록 개념별 필터"
            >
              <option value="all">전체 개념 ({logConceptOptions.length})</option>
              {logConceptOptions.map((cName) => (
                <option key={cName} value={cName}>
                  {cName}
                </option>
              ))}
            </select>
          </div>
        </div>

        {filteredReviewLogs.length === 0 ? (
          <div className="mypage-logs-empty-box">
            {reviewLogs.length === 0
              ? "아직 저장된 복습 기록이 없습니다. STEP 3에서 '내 생각으로 정리하기 →'를 통해 첫 복습 로그를 남겨보세요!"
              : '선택한 필터 조건에 해당하는 복습 기록이 없습니다.'}
          </div>
        ) : (
          <div className="mypage-saved-logs-grid">
            {filteredReviewLogs.map((log) => {
              const examInfo = examMap.get(log.examId);
              const examLabel = examInfo
                ? `${examInfo.academicYear}학년도 ${examInfo.examType}`
                : log.examId;

              return (
                <article key={log.logId} className="saved-log-card mypage-log-card">
                  <div className="mypage-log-card-header">
                    <div className="mypage-log-badges">
                      <span className="exam-chip-sm">{examLabel}</span>
                      <span className="log-concept-chip">{log.conceptId}</span>
                      {log.aiFeedback.isMock && (
                        <span className="mock-feedback-badge">데모 예시 피드백</span>
                      )}
                    </div>
                    <span className="saved-log-date">
                      {new Date(log.savedAt).toLocaleDateString('ko-KR', {
                        year: 'numeric',
                        month: '2-digit',
                        day: '2-digit',
                      })}
                    </span>
                  </div>

                  <div className="saved-log-row">
                    <span className="log-row-label">
                      처음에는 이렇게 생각했어요.
                    </span>
                    <p className="log-row-val">→ {log.initialExplanation}</p>
                  </div>

                  <div className="saved-log-row">
                    <span className="log-row-label">
                      AI 피드백으로 확인했어요.
                    </span>
                    <p className="log-row-val">
                      → {log.aiFeedback.wellUnderstood} /{' '}
                      {log.aiFeedback.toSupplement}
                    </p>
                  </div>

                  <div className="saved-log-row log-row-highlight">
                    <span className="log-row-label">
                      다음에는 이렇게 기억할게요.
                    </span>
                    <p className="log-row-val">→ {log.finalSummary}</p>
                  </div>

                  <div className="archive-item-actions">
                    <button
                      type="button"
                      className="btn-outline-sm"
                      onClick={() => onGoToExamOmr(log.examId)}
                    >
                      이 회차로 이동 →
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* 3. 다회차 누적 취약 개념 TOP 랭킹 */}
      <div className="mypage-section-block">
        <div className="mypage-section-header">
          <div>
            <h3>내가 자주 헷갈리는 취약 개념 순위</h3>
            <p>
              여러 회차에서 반복적으로 체크한 개념을 우선순위로 모았습니다. 클릭하면 어느 회차의 몇 번 선지였는지 펼쳐볼 수 있습니다.
            </p>
          </div>
        </div>

        <div className="weak-concepts-list">
          {weakConcepts.map((wc, idx) => {
            const isExpanded = Boolean(expandedConcept[wc.conceptName]);
            const barWidth = Math.max(
              14,
              Math.round((wc.items.length / maxConceptItems) * 100)
            );

            return (
              <article key={wc.conceptName} className="weak-concept-card">
                <div className="weak-card-top">
                  <div className="weak-card-title-group">
                    <div className="weak-badges-row">
                      <span className="priority-rank-badge">
                        취약 {idx + 1}순위
                      </span>
                      <span className="related-count-badge">
                        누적 {wc.items.length}개 선지
                      </span>
                      {wc.examLabels.length >= 2 && (
                        <span className="multi-exam-badge">
                          {wc.examLabels.length}개 회차 반복 등장
                        </span>
                      )}
                      {wc.avgWrongRate > 0 && (
                        <span className="rate-pill rate-pill-warn">
                          평균 문항 오답률 {wc.avgWrongRate}%
                        </span>
                      )}
                    </div>
                    <h4 className="weak-concept-title">{wc.conceptName}</h4>
                  </div>

                  <button
                    type="button"
                    className="btn-accordion-toggle"
                    onClick={() =>
                      setExpandedConcept((prev) => ({
                        ...prev,
                        [wc.conceptName]: !prev[wc.conceptName],
                      }))
                    }
                  >
                    {isExpanded
                      ? '▲ 누적 선지 접기'
                      : `▼ 누적 선지 ${wc.items.length}개 및 해설 보기`}
                  </button>
                </div>

                {/* 시각적 빈도 막대 */}
                <div className="weak-frequency-bar-wrap">
                  <div
                    className="weak-frequency-bar-fill"
                    style={{ width: `${barWidth}%` }}
                  />
                </div>

                {/* 등장 회차 & 주요 어려움 */}
                <div className="weak-meta-details">
                  <div className="weak-meta-row">
                    <span className="meta-mini-title">등장 회차:</span>
                    {wc.examLabels.map((lbl) => (
                      <span key={lbl} className="exam-chip-sm">
                        {lbl}
                      </span>
                    ))}
                  </div>
                  {wc.reasonCounts.length > 0 && (
                    <div className="weak-meta-row">
                      <span className="meta-mini-title">보고된 어려움:</span>
                      {wc.reasonCounts.map((rc) => (
                        <span key={rc.label} className="difficulty-tag">
                          {rc.label} ({rc.count})
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* 직접 입력한 고민 모음 */}
                {wc.customNotes.length > 0 && (
                  <div className="weak-custom-notes-box">
                    <div className="section-mini-label">
                      이 개념에 대해 내가 직접 남긴 메모
                    </div>
                    {wc.customNotes.map((cn, i) => (
                      <div key={i} className="custom-note-item">
                        <span className="note-source">
                          [{cn.examLabel} {cn.qLabel}]
                        </span>{' '}
                        "{cn.note}"
                      </div>
                    ))}
                  </div>
                )}

                {/* 펼쳐보기: 해당 개념에 속한 모든 회차의 선지 원문 및 해설 */}
                {isExpanded && (
                  <div className="expanded-options-list">
                    {wc.items.map(({ option, input, examLabel }) => {
                      const reasonText =
                        input.difficultyReason === 'custom' &&
                        input.customReason.trim()
                          ? `직접 입력: "${input.customReason.trim()}"`
                          : input.difficultyReason
                          ? getDifficultyReasonLabel(input.difficultyReason)
                          : '이유 미선택';

                      return (
                        <div
                          key={option.optionId}
                          className="expanded-option-item"
                        >
                          <div className="expanded-opt-header">
                            <span className="exam-chip-sm">{examLabel}</span>
                            <span className="expanded-q-num">
                              {option.questionNumber}번{' '}
                              {CIRCLE_NUMS[option.optionNumber - 1]}
                            </span>
                            <span
                              className={`judgment-pill ${
                                option.correctJudgment
                                  ? 'judgment-true'
                                  : 'judgment-false'
                              }`}
                            >
                              {option.correctJudgment
                                ? '옳은 선지 (O)'
                                : '틀린 선지 (X)'}
                            </span>
                            <span className="student-reason-note">
                              나의 기록: {reasonText}
                            </span>
                          </div>
                          <p className="expanded-opt-text">
                            "{option.optionText}"
                          </p>
                          <div className="expanded-explanation-box">
                            <strong>핵심 해설:</strong> {option.explanation}
                          </div>
                          <div className="archive-item-actions">
                            <button
                              type="button"
                              className="btn-outline-sm"
                              onClick={() => onGoToExamOmr(option.examId)}
                            >
                              이 회차 OMR로 이동 →
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      </div>

      {/* 3. 회차별 누적 선지 아카이브 */}
      <div className="mypage-section-block">
        <div className="mypage-section-header archive-header-row">
          <div>
            <h3>전체 누적 선지 아카이브 ({filteredArchiveEntries.length}건)</h3>
            <p>회차별로 내가 체크했던 선지를 한눈에 모아보고 정리할 수 있습니다.</p>
          </div>

          <select
            className="archive-filter-select"
            value={selectedExamFilter}
            onChange={(e) => setSelectedExamFilter(e.target.value)}
            aria-label="회차 필터"
          >
            <option value="all">
              전체 회차 ({allSelectedEntries.length}개)
            </option>
            {participatedExams.map((pe) => (
              <option key={pe.examId} value={pe.examId}>
                {pe.label}
              </option>
            ))}
          </select>
        </div>

        <div className="archive-list-card">
          {filteredArchiveEntries.map(({ option, input, examLabel }) => {
            const reasonText =
              input.difficultyReason === 'custom' && input.customReason.trim()
                ? `직접 입력: "${input.customReason.trim()}"`
                : input.difficultyReason
                ? getDifficultyReasonLabel(input.difficultyReason)
                : '이유 미선택';

            return (
              <div key={option.optionId} className="archive-row-item">
                <div className="archive-row-main">
                  <div className="archive-row-badges">
                    <span className="exam-chip-sm">{examLabel}</span>
                    <span className="expanded-q-num">
                      {option.questionNumber}번{' '}
                      {CIRCLE_NUMS[option.optionNumber - 1]}
                    </span>
                    <span className="topic-chip-sm">{option.questionTopic}</span>
                    {option.questionWrongRate !== undefined && (
                      <span className="rate-pill rate-pill-warn">
                        오답률 {option.questionWrongRate}%
                      </span>
                    )}
                  </div>
                  <p className="archive-opt-text">"{option.optionText}"</p>
                  <div className="archive-reason-sub">
                    나의 기록: {reasonText}
                  </div>
                </div>

                <div className="archive-row-buttons">
                  <button
                    type="button"
                    className="btn-outline-sm"
                    onClick={() => onGoToExamOmr(option.examId)}
                  >
                    회차 보기
                  </button>
                  <button
                    type="button"
                    className="btn-ghost-sm"
                    onClick={() => onUncheckOption(option)}
                    title="체크 목록에서 제외"
                  >
                    체크 해제
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
