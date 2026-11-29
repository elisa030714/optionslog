/**
 * @file src/components/AnalysisReportStep.tsx
 * @description [화면 3 — AI 오답 압축 리포트 & 메타인지 복습 기록]
 *
 * [핵심 설계]
 * 1. 상단 인사이트 중심 재설계: 핵심 학습 인사이트(1문장) + 먼저 확인할 개념 1개 + [내 생각으로 정리해 보기 →] 행동 버튼 + 보조 통계(작은 배지)
 * 2. '내 생각으로 정리해 보기': 학생이 AI 설명을 보기 전에 먼저 생각 → AI와 비교(3항목) → 내 말로 다시 정리 → localStorage 기록 저장
 * 3. 개념 카드 기본 상태 간결화: 개념명·반복여부·복습상태('복습 전'|'정리 중'|'기록 완료') + 공통 혼동 지점 + 다음 판단 기준 + [내 생각으로 정리하기] 버튼
 *    (자세한 비교표와 선지 원문·해설은 펼쳐보기 또는 AI 피드백 이후 확인)
 */

import { useRef, useState } from 'react';
import type {
  AnalysisReportResult,
  ConceptAnalysisCard,
  ConceptReviewDraft,
  ConceptReviewLog,
  StudentOptionInput,
} from '../types/omr';
import {
  getConceptReviewStatus,
  getDifficultyReasonLabel,
  getOmrOptionById,
} from '../utils/omrStorage';
import { compareStudentReflection } from '../services/analyzeService';

interface AnalysisReportStepProps {
  report: AnalysisReportResult;
  subject: string;
  analyzeMode: 'mock' | 'api';
  inputsMap: Record<string, StudentOptionInput>;
  completedConceptsMap: Record<string, boolean>;
  reviewDraftsMap: Record<string, ConceptReviewDraft>;
  reviewLogs: ConceptReviewLog[];
  onSaveReviewDraft: (draft: ConceptReviewDraft) => void;
  onAppendReviewLog: (log: ConceptReviewLog) => void;
  onToggleConceptComplete: (conceptName: string) => void;
  onBackToStep2: () => void;
  onBackToStep1: () => void;
}

const CIRCLE_NUMS = ['①', '②', '③', '④', '⑤'];

export function AnalysisReportStep({
  report,
  subject,
  analyzeMode,
  inputsMap,
  completedConceptsMap,
  reviewDraftsMap,
  reviewLogs,
  onSaveReviewDraft,
  onAppendReviewLog,
  onToggleConceptComplete,
  onBackToStep2,
  onBackToStep1,
}: AnalysisReportStepProps) {
  // '내 생각으로 정리해 보기' 열림 상태 (개념명 기준)
  const [openReflectCards, setOpenReflectCards] = useState<
    Record<string, boolean>
  >({});
  // '관련 선지·비교·해설 펼쳐보기' 열림 상태
  const [expandedDetailCards, setExpandedDetailCards] = useState<
    Record<string, boolean>
  >({});
  // AI 설명과 비교하기 로딩 상태
  const [comparingCard, setComparingCard] = useState<string | null>(null);
  const [compareErrorMap, setCompareErrorMap] = useState<
    Record<string, string>
  >({});
  // 방금 저장 완료 메시지 표시 상태
  const [justSavedMap, setJustSavedMap] = useState<Record<string, boolean>>({});

  const cardRefs = useRef<Record<string, HTMLElement | null>>({});

  const topCard = report.conceptCards[0];

  const handleStartTopReflection = () => {
    if (!topCard) return;
    setOpenReflectCards((prev) => ({ ...prev, [topCard.conceptName]: true }));
    setTimeout(() => {
      cardRefs.current[topCard.conceptName]?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    }, 60);
  };

  const toggleReflectCard = (conceptName: string) => {
    setOpenReflectCards((prev) => ({
      ...prev,
      [conceptName]: !prev[conceptName],
    }));
  };

  const toggleDetailCard = (conceptName: string) => {
    setExpandedDetailCards((prev) => ({
      ...prev,
      [conceptName]: !prev[conceptName],
    }));
  };

  // 현재 초안 조회 (없으면 빈 초안 반환)
  const getDraftForCard = (conceptName: string): ConceptReviewDraft => {
    const key = `${report.examId}__${conceptName}`;
    return (
      reviewDraftsMap[key] ?? {
        examId: report.examId,
        conceptName,
        initialExplanation: '',
        finalSummary: '',
        updatedAt: new Date().toISOString(),
      }
    );
  };

  // ② 최초 생각 입력 (자동 보존)
  const handleChangeInitialThought = (conceptName: string, text: string) => {
    const current = getDraftForCard(conceptName);
    onSaveReviewDraft({
      ...current,
      initialExplanation: text.slice(0, 300),
      updatedAt: new Date().toISOString(),
    });
    setJustSavedMap((prev) => ({ ...prev, [conceptName]: false }));
  };

  // ③ AI 설명과 비교하기 실행
  const handleCompareWithAI = async (card: ConceptAnalysisCard) => {
    const draft = getDraftForCard(card.conceptName);
    if (!draft.initialExplanation.trim() || comparingCard) return;

    setComparingCard(card.conceptName);
    setCompareErrorMap((prev) => ({ ...prev, [card.conceptName]: '' }));

    try {
      const feedback = await compareStudentReflection({
        examId: report.examId,
        card,
        studentExplanation: draft.initialExplanation,
        mode: analyzeMode,
      });

      onSaveReviewDraft({
        ...draft,
        aiFeedback: feedback,
        updatedAt: new Date().toISOString(),
      });
    } catch (err) {
      setCompareErrorMap((prev) => ({
        ...prev,
        [card.conceptName]:
          err instanceof Error
            ? err.message
            : '피드백 생성 중 오류가 발생했습니다.',
      }));
    } finally {
      setComparingCard(null);
    }
  };

  // ④ 최종 한 줄 정리 입력 (자동 보존)
  const handleChangeFinalSummary = (conceptName: string, text: string) => {
    const current = getDraftForCard(conceptName);
    onSaveReviewDraft({
      ...current,
      finalSummary: text.slice(0, 300),
      updatedAt: new Date().toISOString(),
    });
  };

  // ⑤ 내 복습 기록 저장하기 (누적 로그 추가)
  const handleSaveConceptLog = (card: ConceptAnalysisCard) => {
    const draft = getDraftForCard(card.conceptName);
    if (!draft.aiFeedback || !draft.finalSummary.trim()) return;

    const reportedReasons = Array.from(
      new Set(
        card.relatedOptionIds
          .map((oid) => inputsMap[oid]?.difficultyReason)
          .filter((r): r is NonNullable<typeof r> => Boolean(r))
          .map((r) => getDifficultyReasonLabel(r))
      )
    );

    const customReasons = card.relatedOptionIds
      .map((oid) => inputsMap[oid])
      .filter(
        (inp) =>
          inp?.difficultyReason === 'custom' && inp.customReason.trim().length > 0
      )
      .map((inp) => inp.customReason.trim());

    const newLog: ConceptReviewLog = {
      logId: `rlog_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      examId: report.examId,
      subject,
      conceptId: card.conceptName,
      relatedOptionIds: card.relatedOptionIds,
      reportedReasons,
      customReasons,
      initialExplanation: draft.initialExplanation.trim(),
      aiFeedback: draft.aiFeedback,
      finalSummary: draft.finalSummary.trim(),
      savedAt: new Date().toISOString(),
      completed: true,
    };

    onAppendReviewLog(newLog);
    // 다음 회독/새 기록 작성을 위해 완료 메시지 띄우고 초안은 초기화하지 않고 유지하거나 새 작성 가능하도록 안내
    setJustSavedMap((prev) => ({ ...prev, [card.conceptName]: true }));
  };

  // 새 복습 기록 다시 쓰기 (이전 기록은 덮어쓰지 않고 유지)
  const handleStartNewReflection = (conceptName: string) => {
    onSaveReviewDraft({
      examId: report.examId,
      conceptName,
      initialExplanation: '',
      aiFeedback: undefined,
      finalSummary: '',
      updatedAt: new Date().toISOString(),
    });
    setJustSavedMap((prev) => ({ ...prev, [conceptName]: false }));
  };

  // 기록 완료된 개념 수 집계
  const recordedConceptCount = report.conceptCards.filter(
    (c) =>
      getConceptReviewStatus(
        report.examId,
        c.conceptName,
        reviewLogs,
        reviewDraftsMap,
        completedConceptsMap
      ) === '기록 완료'
  ).length;

  return (
    <section className="report-step-container">
      {/* ================================================================= */}
      {/* STEP 3 상단: 의미 있는 학습 인사이트 + 먼저 확인할 개념 + 행동 버튼 1개 */}
      {/* ================================================================= */}
      <div className="insight-hero-card">
        <div className="insight-top-meta">
          <span className="step-tag">STEP 3 · AI 분석 및 복습 기록</span>
          <span
            className={`mode-status-badge ${
              report.mode === 'api' ? 'mode-api' : 'mode-mock'
            }`}
          >
            {report.mode === 'api'
              ? '실제 GPT API 분석'
              : 'Mock 데모 분석'}
          </span>
        </div>

        {/* A. 핵심 학습 인사이트 (가장 먼저 읽히는 한 문장) */}
        <h2 className="insight-headline">{report.learningInsight}</h2>

        {/* B. 가장 먼저 복습할 내용 + C. 행동 버튼 1개 강조 */}
        {topCard && (
          <div className="priority-action-banner">
            <div className="priority-action-text">
              <div className="priority-focus-title">
                먼저 확인할 개념: <strong>{topCard.conceptName}</strong>
              </div>
              <p className="priority-focus-reason">{report.topPriorityReason}</p>
            </div>
            <button
              type="button"
              className="btn-primary-large"
              onClick={handleStartTopReflection}
            >
              내 생각으로 정리해 보기 →
            </button>
          </div>
        )}

        {/* D. 보조 통계 (시각적 우선순위를 낮춘 작은 텍스트) */}
        <div className="subtle-stats-row">
          <span>선택한 선지 {report.totalSelectedOptions}개</span>
          <span className="stat-dot-sep">·</span>
          <span>복습 주제 {report.totalConceptCount}개</span>
          <span className="stat-dot-sep">·</span>
          <span>여러 문항 반복 개념 {report.repeatedConceptCount}개</span>
          <span className="stat-dot-sep">·</span>
          <span>
            복습 기록 완료 {recordedConceptCount}/{report.totalConceptCount}
          </span>
        </div>

        {report.fallbackNotice && (
          <div className="report-fallback-notice">{report.fallbackNotice}</div>
        )}
      </div>

      {/* ================================================================= */}
      {/* 개념별 분석 카드 목록                                              */}
      {/* ================================================================= */}
      <div className="concept-cards-list">
        {report.conceptCards.map((card, index) => {
          const status = getConceptReviewStatus(
            report.examId,
            card.conceptName,
            reviewLogs,
            reviewDraftsMap,
            completedConceptsMap
          );
          const isReflectOpen = Boolean(openReflectCards[card.conceptName]);
          const isDetailOpen = Boolean(expandedDetailCards[card.conceptName]);
          const draft = getDraftForCard(card.conceptName);
          const isComparing = comparingCard === card.conceptName;
          const compareError = compareErrorMap[card.conceptName];
          const justSaved = Boolean(justSavedMap[card.conceptName]);

          // 이 시험과 개념에 저장된 복습 로그 목록 (최신순)
          const savedLogsForCard = reviewLogs.filter(
            (l) => l.examId === report.examId && l.conceptId === card.conceptName
          );

          const relatedOptions = card.relatedOptionIds
            .map((oid) => getOmrOptionById(oid))
            .filter((o): o is NonNullable<typeof o> => Boolean(o));

          return (
            <article
              key={card.conceptName}
              ref={(el) => {
                cardRefs.current[card.conceptName] = el;
              }}
              className={`report-concept-card ${
                status === '기록 완료' ? 'card-recorded' : ''
              }`}
            >
              {/* 1. 개념명 + 반복 여부 + 복습 상태('복습 전'|'정리 중'|'기록 완료') */}
              <div className="concept-card-top-bar">
                <div className="concept-title-area">
                  <div className="concept-priority-row">
                    <span className="priority-rank-badge">
                      우선순위 {index + 1}
                    </span>
                    <span className="pattern-badge">
                      {card.repeatPatternLabel} ({card.selectedCount}개 선지)
                    </span>
                    {card.needsFurtherCheck && (
                      <span className="priority-type-badge priority-warn">
                        추가 확인 필요
                      </span>
                    )}
                  </div>
                  <h3 className="report-concept-name">{card.conceptName}</h3>
                </div>

                {/* 복습 상태 배지 + (선택 시) 단순 확인 체크 */}
                <div className="card-status-actions">
                  <span
                    className={`review-status-pill ${
                      status === '기록 완료'
                        ? 'status-done'
                        : status === '정리 중'
                        ? 'status-progress'
                        : 'status-todo'
                    }`}
                    title={
                      status === '기록 완료'
                        ? '복습 기록이 저장된 상태입니다 (완전한 숙달을 의미하지는 않습니다).'
                        : undefined
                    }
                  >
                    {status}
                  </span>
                </div>
              </div>

              {/* 2. 학생이 실제로 체크한 선지의 원문 + 3. 헷갈린 이유 및 직접 입력한 고민 (가장 먼저 눈에 띄게) */}
              <div className="checked-options-spotlight">
                <div className="spotlight-header-label">
                  내가 체크한 선지 원문 ({relatedOptions.length}개)
                </div>
                <div className="spotlight-options-stack">
                  {relatedOptions.map((opt) => {
                    const stuInput = inputsMap[opt.optionId];
                    const hasCustom =
                      stuInput?.difficultyReason === 'custom' &&
                      stuInput.customReason.trim().length > 0;
                    const reasonLabel = stuInput?.difficultyReason
                      ? getDifficultyReasonLabel(stuInput.difficultyReason)
                      : '이유 미선택';

                    return (
                      <div key={opt.optionId} className="spotlight-option-item">
                        <div className="spotlight-opt-top">
                          <span className="spotlight-q-badge">
                            {opt.questionNumber}번{' '}
                            {CIRCLE_NUMS[opt.optionNumber - 1]}
                          </span>
                          <span className="spotlight-reason-chip">
                            {hasCustom
                              ? `내 메모: "${stuInput.customReason.trim()}"`
                              : reasonLabel}
                          </span>
                        </div>
                        <p className="spotlight-opt-text">
                          {opt.optionText === '원문 확인 필요'
                            ? '원문 확인 필요 (문제지 PDF를 함께 확인해 주세요)'
                            : `"${opt.optionText}"`}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* 4. AI가 제공하는 짧은 핵심 힌트 ('이 선지들이 연결되는 이유' + '다음에는 이것부터 확인하세요') */}
              <div className="ai-hints-compact-box">
                <div className="hint-block">
                  <div className="section-mini-label">
                    {relatedOptions.length >= 2
                      ? '이 선지들이 연결되는 이유'
                      : '이 선지에서 핵심이 되는 부분'}
                  </div>
                  <p className="common-confusion-text">
                    {card.commonConfusionPoint}
                  </p>
                </div>

                <div className="next-check-compact-row">
                  <span className="next-check-label">
                    다음에는 이것부터 확인하세요:
                  </span>
                  <span className="next-check-inline-q">
                    {card.nextCheckQuestion}
                  </span>
                </div>
              </div>

              {/* 5. 행동 버튼: [내 생각으로 정리하기] + 보조 [비교·상세 해설 보기] */}
              <div className="card-primary-actions-row">
                <button
                  type="button"
                  className={`btn-reflect-cta ${isReflectOpen ? 'open' : ''}`}
                  onClick={() => toggleReflectCard(card.conceptName)}
                >
                  {isReflectOpen
                    ? '▲ 생각 정리 닫기'
                    : savedLogsForCard.length > 0
                    ? '내 생각 다시 정리하기 →'
                    : '내 생각으로 정리하기 →'}
                </button>

                <button
                  type="button"
                  className="btn-accordion-toggle"
                  onClick={() => toggleDetailCard(card.conceptName)}
                  aria-expanded={isDetailOpen}
                >
                  {isDetailOpen
                    ? '▲ 비교·상세 해설 접기'
                    : '▼ 비교·상세 해설 보기'}
                </button>
              </div>

              {/* ============================================================= */}
              {/* 신규 핵심 기능: '내 생각으로 정리해 보기' (학생 주도 5단계)     */}
              {/* ============================================================= */}
              {isReflectOpen && (
                <div className="reflection-workspace">
                  {/* ① AI가 짧은 질문 제시 */}
                  <div className="reflect-step-block">
                    <div className="reflect-step-header">
                      <span className="reflect-step-num">STEP 1 · 질문</span>
                      <span className="reflect-step-hint">
                        AI 설명을 보기 전에 먼저 떠올려 보세요
                      </span>
                    </div>
                    <p className="reflect-question-prompt">
                      "{card.selfReflectQuestion}"
                    </p>
                  </div>

                  {/* ② 학생이 자신의 생각 작성 (최대 300자, 자동 보존) */}
                  <div className="reflect-step-block student-thought-block">
                    <label
                      htmlFor={`init-${card.conceptName}`}
                      className="reflect-input-label"
                    >
                      AI 설명을 보기 전에, 지금 알고 있는 내용을 한두 문장으로 적어보세요.
                    </label>
                    <textarea
                      id={`init-${card.conceptName}`}
                      className="reflect-textarea"
                      rows={2}
                      maxLength={300}
                      placeholder="내가 이해한 개념의 차이는..."
                      value={draft.initialExplanation}
                      onChange={(e) =>
                        handleChangeInitialThought(
                          card.conceptName,
                          e.target.value
                        )
                      }
                    />
                    <div className="reflect-input-footer">
                      <span className="char-counter">
                        {draft.initialExplanation.length}/300자 (자동 저장됨)
                      </span>
                      <button
                        type="button"
                        className="btn-compare-ai"
                        disabled={
                          !draft.initialExplanation.trim() || isComparing
                        }
                        onClick={() => handleCompareWithAI(card)}
                      >
                        {isComparing
                          ? '검증된 해설과 비교 중...'
                          : 'AI 설명과 비교하기 →'}
                      </button>
                    </div>
                    {compareError && (
                      <div className="compare-error-msg">{compareError}</div>
                    )}
                  </div>

                  {/* ③ AI 설명과 비교하기 (학생 작성 후에만 노출) */}
                  {draft.aiFeedback && (
                    <div className="reflect-step-block ai-feedback-block">
                      <div className="reflect-step-header">
                        <span className="reflect-step-num">
                          STEP 2 · AI 설명과 비교
                        </span>
                        {draft.aiFeedback.isMock && (
                          <span className="mock-feedback-badge">
                            데모용 예시 피드백 (실제 GPT 평가 아님)
                          </span>
                        )}
                      </div>

                      {draft.aiFeedback.fallbackNotice && (
                        <div className="feedback-fallback-note">
                          {draft.aiFeedback.fallbackNotice}
                        </div>
                      )}

                      <div className="feedback-three-grid">
                        <div className="fb-item fb-good">
                          <div className="fb-title">잘 이해한 부분</div>
                          <p>{draft.aiFeedback.wellUnderstood}</p>
                        </div>
                        <div className="fb-item fb-improve">
                          <div className="fb-title">보완하면 좋은 부분</div>
                          <p>{draft.aiFeedback.toSupplement}</p>
                        </div>
                        <div className="fb-item fb-criterion">
                          <div className="fb-title">다음 선지에서 확인할 기준</div>
                          <p>{draft.aiFeedback.nextCriterion}</p>
                        </div>
                      </div>

                      {/* AI 피드백 확인 후 비교표/핵심 기준 참고용으로 함께 제공 */}
                      {card.comparisonPair ? (
                        <div className="comparison-pair-box inline-ref-box">
                          <div className="section-mini-label">
                            참고: 핵심 개념 비교
                          </div>
                          <div className="comparison-two-col">
                            <div className="compare-side-card">
                              <div className="compare-side-title">
                                {card.comparisonPair.conceptAName}
                              </div>
                              <p className="compare-side-summary">
                                {card.comparisonPair.conceptASummary}
                              </p>
                            </div>
                            <div className="compare-vs-divider">vs</div>
                            <div className="compare-side-card">
                              <div className="compare-side-title">
                                {card.comparisonPair.conceptBName}
                              </div>
                              <p className="compare-side-summary">
                                {card.comparisonPair.conceptBSummary}
                              </p>
                            </div>
                          </div>
                          <div className="decisive-criterion-bar">
                            <strong>결정적 구분 기준:</strong>{' '}
                            {card.comparisonPair.decisiveCriterion}
                          </div>
                        </div>
                      ) : (
                        <div className="single-criterion-box inline-ref-box">
                          <div className="section-mini-label">
                            참고: 검증된 핵심 판단 기준
                          </div>
                          <p className="single-criterion-text">
                            {card.singleConceptCriterion || card.reviewPoint}
                          </p>
                        </div>
                      )}

                      {/* ④ 내 생각 다시 정리하기 (학생 직접 작성) */}
                      <div className="final-summary-block">
                        <label
                          htmlFor={`final-${card.conceptName}`}
                          className="final-summary-title"
                        >
                          이제 내 말로 다시 정리해 볼까요?
                        </label>
                        <textarea
                          id={`final-${card.conceptName}`}
                          className="reflect-textarea"
                          rows={2}
                          maxLength={300}
                          placeholder="다음에는 이것만 기억하자."
                          value={draft.finalSummary}
                          onChange={(e) =>
                            handleChangeFinalSummary(
                              card.conceptName,
                              e.target.value
                            )
                          }
                        />
                        <div className="reflect-input-footer">
                          <span className="char-counter">
                            {draft.finalSummary.length}/300자
                          </span>
                          {/* ⑤ 복습 기록 저장 */}
                          <button
                            type="button"
                            className="btn-save-log"
                            disabled={!draft.finalSummary.trim()}
                            onClick={() => handleSaveConceptLog(card)}
                          >
                            내 복습 기록 저장하기
                          </button>
                        </div>
                      </div>

                      {justSaved && (
                        <div className="log-saved-toast">
                          <div>
                            <strong>내 생각을 정리하고 기록했어요.</strong>
                            <span>
                              {' '}
                              다음에 이 개념을 복습할 때 다시 확인할 수 있어요.
                            </span>
                          </div>
                          <button
                            type="button"
                            className="btn-outline-sm"
                            onClick={() =>
                              handleStartNewReflection(card.conceptName)
                            }
                          >
                            새 기록 추가 작성
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* ============================================================= */}
              {/* 저장된 '나의 개념 복습 기록' (기존 기록 다시 보기)            */}
              {/* ============================================================= */}
              {savedLogsForCard.length > 0 && (
                <div className="saved-concept-logs-box">
                  <div className="saved-logs-header">
                    <span className="saved-logs-title">
                      나의 개념 복습 기록 ({savedLogsForCard.length}건)
                    </span>
                    <span className="saved-logs-sub">
                      내가 직접 작성하고 수정한 학습 로그
                    </span>
                  </div>
                  <div className="saved-logs-stack">
                    {savedLogsForCard.map((log) => (
                      <div key={log.logId} className="saved-log-card">
                        <div className="saved-log-row">
                          <span className="log-row-label">
                            처음에는 이렇게 생각했어요.
                          </span>
                          <p className="log-row-val">
                            → {log.initialExplanation}
                          </p>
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
                        <div className="saved-log-date">
                          날짜:{' '}
                          {new Date(log.savedAt).toLocaleDateString('ko-KR', {
                            year: 'numeric',
                            month: '2-digit',
                            day: '2-digit',
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* ============================================================= */}
              {/* 접기/펼치기: 개념 비교·관련 선지 원문·출처·해설 근거           */}
              {/* ============================================================= */}
              {isDetailOpen && (
                <div className="expanded-details-drawer">
                  {/* 비교 카드 또는 핵심 판단 기준 */}
                  {card.comparisonPair ? (
                    <div className="comparison-pair-box">
                      <div className="section-mini-label">
                        구별해야 할 핵심 개념 비교
                      </div>
                      <div className="comparison-two-col">
                        <div className="compare-side-card">
                          <div className="compare-side-title">
                            {card.comparisonPair.conceptAName}
                          </div>
                          <p className="compare-side-summary">
                            {card.comparisonPair.conceptASummary}
                          </p>
                        </div>
                        <div className="compare-vs-divider">vs</div>
                        <div className="compare-side-card">
                          <div className="compare-side-title">
                            {card.comparisonPair.conceptBName}
                          </div>
                          <p className="compare-side-summary">
                            {card.comparisonPair.conceptBSummary}
                          </p>
                        </div>
                      </div>
                      <div className="decisive-criterion-bar">
                        <strong>결정적 구분 기준:</strong>{' '}
                        {card.comparisonPair.decisiveCriterion}
                      </div>
                    </div>
                  ) : (
                    <div className="single-criterion-box">
                      <div className="section-mini-label">핵심 판단 기준</div>
                      <p className="single-criterion-text">
                        {card.singleConceptCriterion || card.reviewPoint}
                      </p>
                    </div>
                  )}

                  <div className="recommendation-reason-line">
                    <strong>분석 근거:</strong> {card.recommendationReason}
                  </div>

                  {/* 연결된 선택 선지 및 검증된 해설 목록 */}
                  <div className="expanded-options-list">
                    {relatedOptions.map((opt) => {
                      const stuInput = inputsMap[opt.optionId];
                      const reasonText =
                        stuInput?.difficultyReason === 'custom' &&
                        stuInput.customReason.trim()
                          ? `직접 입력: "${stuInput.customReason.trim()}"`
                          : stuInput?.difficultyReason
                          ? getDifficultyReasonLabel(stuInput.difficultyReason)
                          : '이유 미선택';

                      return (
                        <div
                          key={opt.optionId}
                          className="expanded-option-item"
                        >
                          <div className="expanded-opt-header">
                            <span className="expanded-q-num">
                              {opt.questionNumber}번{' '}
                              {CIRCLE_NUMS[opt.optionNumber - 1]}
                            </span>
                            <span
                              className={`judgment-pill ${
                                opt.correctJudgment
                                  ? 'judgment-true'
                                  : 'judgment-false'
                              }`}
                            >
                              {opt.correctJudgment
                                ? '옳은 선지 (O)'
                                : '틀린 선지 (X)'}
                            </span>
                            <span className="student-reason-note">
                              학생 자기보고: {reasonText}
                            </span>
                          </div>

                          <p className="expanded-opt-text">
                            "{opt.optionText}"
                          </p>

                          {(opt.questionWrongRate !== undefined ||
                            opt.optionChoiceRate !== undefined ||
                            opt.correctAnswerNumber !== undefined) && (
                            <div className="expanded-rate-badges">
                              {opt.correctAnswerNumber !== undefined && (
                                <span className="rate-pill">
                                  문항 정답:{' '}
                                  {CIRCLE_NUMS[opt.correctAnswerNumber - 1]}
                                </span>
                              )}
                              {opt.questionWrongRate !== undefined && (
                                <span className="rate-pill rate-pill-warn">
                                  문항 오답률 {opt.questionWrongRate}%
                                  {opt.wrongRateRank
                                    ? ` (TOP ${opt.wrongRateRank})`
                                    : ''}
                                </span>
                              )}
                              {opt.optionChoiceRate !== undefined && (
                                <span className="rate-pill">
                                  이 선지 선택률 {opt.optionChoiceRate}%
                                </span>
                              )}
                            </div>
                          )}

                          <div className="expanded-explanation-box">
                            <strong>검증된 해설 판단 근거:</strong>{' '}
                            {opt.explanation}
                          </div>

                          <div className="expanded-source-footer">
                            문항 출처: {opt.source} · 주제: {opt.questionTopic}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* 기존 단순 확인용 체크 (로그 작성 없이 확인만 남기고 싶을 때) */}
                  <div className="detail-footer-check-row">
                    <label className="review-complete-checkbox">
                      <input
                        type="checkbox"
                        checked={Boolean(
                          completedConceptsMap[
                            `${report.examId}__${card.conceptName}`
                          ]
                        )}
                        onChange={() =>
                          onToggleConceptComplete(card.conceptName)
                        }
                      />
                      <span className="checkbox-label-text">
                        해설 확인 완료로 표시
                      </span>
                    </label>
                  </div>
                </div>
              )}
            </article>
          );
        })}
      </div>

      {/* 하단 네비게이션 */}
      <div className="omr-bottom-action-bar">
        <button
          type="button"
          className="btn-outline-sm"
          onClick={onBackToStep2}
        >
          ← 이전: 헷갈린 이유 수정하기
        </button>
        <button
          type="button"
          className="btn-outline-sm"
          onClick={onBackToStep1}
        >
          OMR 선지 체크 화면으로 돌아가기
        </button>
      </div>
    </section>
  );
}
