/**
 * @file src/components/AnalysisReportStep.tsx
 * @description [화면 3 — AI 오답 압축 리포트]
 * 학생이 체크한 선지들을 공통 개념별로 묶어, 다음 문제에서 무엇을 기준으로 구별해야 하는지 한눈에 정리합니다.
 *
 * [리포트 6대 구성 요소]
 * 1. 복습할 개념명 (반복 문항 vs 한 문항 집중 구분 및 근거 부족 시 '추가 확인 필요' 표시)
 * 2. AI가 찾은 공통 혼동 지점 (한 문장)
 * 3. 구별해야 할 핵심 개념 비교 (근거가 있을 때만 개념 A vs 개념 B + 결정적 기준, 단일 개념은 핵심 판단 기준)
 * 4. 다음 문제에서 확인할 판단 질문 (정오 판단의 전부가 아닌 핵심 확인 기준 안내)
 * 5. 관련 선지 및 근거 펼쳐보기 (선택 선지 원문·출처·오답률·자기보고 이유·검증 해설)
 * 6. 복습 완료 체크 (localStorage 저장)
 */

import { useState } from 'react';
import type {
  AnalysisReportResult,
  StudentOptionInput,
} from '../types/omr';
import {
  getDifficultyReasonLabel,
  getOmrOptionById,
} from '../utils/omrStorage';

interface AnalysisReportStepProps {
  report: AnalysisReportResult;
  inputsMap: Record<string, StudentOptionInput>;
  completedConceptsMap: Record<string, boolean>;
  onToggleConceptComplete: (conceptName: string) => void;
  onBackToStep2: () => void;
  onBackToStep1: () => void;
}

const CIRCLE_NUMS = ['①', '②', '③', '④', '⑤'];

export function AnalysisReportStep({
  report,
  inputsMap,
  completedConceptsMap,
  onToggleConceptComplete,
  onBackToStep2,
  onBackToStep1,
}: AnalysisReportStepProps) {
  const [expandedCards, setExpandedCards] = useState<Record<string, boolean>>(
    {}
  );

  const toggleExpandCard = (conceptName: string) => {
    setExpandedCards((prev) => ({
      ...prev,
      [conceptName]: !prev[conceptName],
    }));
  };

  const completedCount = report.conceptCards.filter(
    (card) => completedConceptsMap[`${report.examId}__${card.conceptName}`]
  ).length;

  return (
    <section className="report-step-container">
      {/* 리포트 상단 요약 헤더 */}
      <div className="report-hero-summary-card">
        <div className="report-top-badges">
          <span className="step-tag">STEP 3 · AI 오답 압축 리포트</span>
          <span
            className={`mode-status-badge ${
              report.mode === 'api' ? 'mode-api' : 'mode-mock'
            }`}
          >
            {report.mode === 'api'
              ? '실제 GPT API (/api/analyze) 분석 완료'
              : 'Mock 데모 분석 (사전 규칙·자기보고 기반)'}
          </span>
        </div>

        <h2 className="report-headline">
          {report.totalSelectedOptions}개 선지에서 {report.totalConceptCount}개
          복습 주제를 찾았어요.
        </h2>

        <div className="report-metrics-row">
          <div className="metric-chip">
            선택한 선지 <strong>{report.totalSelectedOptions}개</strong>
          </div>
          <div className="metric-chip">
            복습 개념 주제 <strong>{report.totalConceptCount}개</strong>
          </div>
          <div className="metric-chip">
            복습 확인 완료{' '}
            <strong>
              {completedCount} / {report.totalConceptCount}
            </strong>
          </div>
        </div>

        <p className="report-completion-disclaimer">
          ※ 복습 우선순위는 반복 등장 문항과 자기보고 어려움을 반영한 참고 순서이며, '복습 완료' 체크는 해당 내용을 확인했다는 표시입니다.
        </p>

        {report.fallbackNotice && (
          <div className="report-fallback-notice">{report.fallbackNotice}</div>
        )}
      </div>

      {/* 개념별 분석 카드 목록 */}
      <div className="concept-cards-list">
        {report.conceptCards.map((card, index) => {
          const isCompleted = Boolean(
            completedConceptsMap[`${report.examId}__${card.conceptName}`]
          );
          const isExpanded = Boolean(expandedCards[card.conceptName]);

          const relatedOptions = card.relatedOptionIds
            .map((oid) => getOmrOptionById(oid))
            .filter((o): o is NonNullable<typeof o> => Boolean(o));

          return (
            <article
              key={card.conceptName}
              className={`report-concept-card ${
                isCompleted ? 'card-completed' : ''
              }`}
            >
              {/* 1. 복습할 개념명 & 상태 배지 & 복습 완료 체크 */}
              <div className="concept-card-top-bar">
                <div className="concept-title-area">
                  <div className="concept-priority-row">
                    <span className="priority-rank-badge">
                      복습 순서 {index + 1}
                    </span>
                    <span
                      className={`priority-type-badge ${
                        card.priorityLabel === '반복해서 헷갈린 개념'
                          ? 'priority-high'
                          : card.priorityLabel === '추가 확인 필요'
                          ? 'priority-warn'
                          : 'priority-normal'
                      }`}
                    >
                      {card.priorityLabel}
                    </span>
                    <span className="pattern-badge">
                      {card.repeatPatternLabel} ({card.selectedCount}개 선지)
                    </span>
                  </div>
                  <h3 className="report-concept-name">{card.conceptName}</h3>
                </div>

                {/* 6. 복습 완료 체크 */}
                <label className="review-complete-checkbox">
                  <input
                    type="checkbox"
                    checked={isCompleted}
                    onChange={() => onToggleConceptComplete(card.conceptName)}
                  />
                  <span className="checkbox-label-text">
                    {isCompleted ? '✓ 복습 완료됨' : '복습 완료 체크'}
                  </span>
                </label>
              </div>

              {/* 2. AI가 찾은 공통 혼동 지점 (한 문장) */}
              <div className="common-confusion-box">
                <div className="section-mini-label">
                  AI가 발견한 공통 혼동 지점
                </div>
                <p className="common-confusion-text">
                  {card.commonConfusionPoint}
                </p>
              </div>

              {/* 3. 구별해야 할 핵심 개념 비교 (근거가 있을 때만 비교 카드, 아니면 핵심 판단 기준) */}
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

              {/* 4. 다음 문제에서 확인할 판단 질문 */}
              <div className="next-check-question-box">
                <div className="next-check-header">
                  <span className="next-check-badge">
                    다음에 선지를 볼 때 확인할 것
                  </span>
                  <span className="next-check-disclaimer">
                    (정오 판단의 전부가 아닌 핵심 확인 기준)
                  </span>
                </div>
                <p className="next-check-question-text">
                  "{card.nextCheckQuestion}"
                </p>
              </div>

              {/* 자기보고 반영 요약 (간결한 1줄 메타) */}
              <div className="recommendation-reason-line">
                <strong>분석 근거:</strong> {card.recommendationReason}
              </div>

              {/* 5. 관련 선지 및 근거 펼쳐보기 (접기/펼치기) */}
              <div className="related-options-accordion">
                <button
                  type="button"
                  className="btn-accordion-toggle"
                  onClick={() => toggleExpandCard(card.conceptName)}
                  aria-expanded={isExpanded}
                >
                  <span>
                    {isExpanded
                      ? `▲ 관련 선지(${card.selectedCount}개) 원문 및 판단 근거 접기`
                      : `▼ 관련 선지(${card.selectedCount}개) 원문·출처·자기보고·해설 근거 확인`}
                  </span>
                </button>

                {isExpanded && (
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
                              {opt.topTrapChoice !== undefined && (
                                <span className="rate-pill">
                                  최다 오답 함정:{' '}
                                  {CIRCLE_NUMS[opt.topTrapChoice - 1]}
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
                )}
              </div>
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
