/**
 * @file src/components/AnalysisReportStep.tsx
 * @description [화면 3 — AI 오답 압축 리포트]
 * 학생이 체크한 여러 선지를 공통 개념별로 묶어 한 페이지의 간결한 복습 리포트로 보여줍니다.
 *
 * [필수 구성 요소 준수]
 * - 리포트 상단: 실제 선택 선지 수와 실제 도출된 복습 개념 수를 계산하여 한 문장으로 요약
 *   (예: "7개 선지에서 3개 복습 주제를 찾았어요.")
 * - 개념별 분석 카드: 복습 우선순위 순 배치 (확정적 진단 대신 "반복해서 헷갈린 개념", "우선 복습하면 좋을 개념" 표현 사용)
 * - 각 카드 표시 항목: 개념명, 관련 선지 개수, 학생이 보고한 주요 어려움, AI 복습 포인트, 자기보고 반영 설명
 * - 관련 선지 확인: 클릭 시 선택한 선지 원문, 정오답, 출처(데모 명시), 검증된 해설 펼쳐보기
 * - 복습 완료 체크: localStorage 저장 ("복습 완료는 해당 내용을 확인했다는 의미이며, 개념을 완전히 숙달했다는 의미는 아닙니다" 안내 포함)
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
  // 개념 카드별 '관련 선지 확인' 아코디언 펼침 상태
  const [expandedCards, setExpandedCards] = useState<Record<string, boolean>>(
    () => {
      // 첫 번째 우선순위 카드만 기본으로 살짝 확인할 수 있게 하거나 모두 접힌 상태에서 클릭 시 펼침
      return {};
    }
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
      {/* 리포트 상단 한 문장 요약 헤더 */}
      <div className="report-hero-summary-card">
        <div className="report-top-badges">
          <span className="step-tag">STEP 3 · AI 오답 압축 리포트</span>
          <span
            className={`mode-status-badge ${
              report.mode === 'api' ? 'mode-api' : 'mode-mock'
            }`}
          >
            {report.mode === 'api'
              ? 'GPT API (/api/analyze) 분석 완료'
              : '데모용 Mock 분석 모드 (선택 선지·자기보고 연동)'}
          </span>
        </div>

        {/* 동적으로 계산된 한 줄 요약 */}
        <h2 className="report-headline">
          {report.totalSelectedOptions}개 선지에서 {report.totalConceptCount}개
          복습 주제를 찾았어요.
        </h2>

        <div className="report-metrics-row">
          <div className="metric-chip">
            선택한 선지 수 <strong>{report.totalSelectedOptions}개</strong>
          </div>
          <div className="metric-chip">
            분석된 주요 복습 개념 수{' '}
            <strong>{report.totalConceptCount}개</strong>
          </div>
          <div className="metric-chip">
            복습 확인 완료{' '}
            <strong>
              {completedCount} / {report.totalConceptCount}
            </strong>
          </div>
        </div>

        <p className="report-completion-disclaimer">
          ※ 복습 우선순위는 반복해서 체크된 선지 수와 자기보고한 어려움을 바탕으로 정렬되었습니다. '복습 완료' 체크는 해당 내용을 확인했다는 표시이며, 개념을 완전히 숙달했다는 확정적 진단은 아닙니다.
        </p>

        {report.fallbackNotice && (
          <div className="report-fallback-notice">{report.fallbackNotice}</div>
        )}
      </div>

      {/* 개념별 분석 카드 목록 (복습 우선순위 순) */}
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
              {/* 카드 상단: 우선순위 배지, 개념명, 관련 선지 개수, 복습 완료 체크 */}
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
                          : 'priority-normal'
                      }`}
                    >
                      {card.priorityLabel}
                    </span>
                    <span className="related-count-badge">
                      {card.selectedCount}개 선지
                    </span>
                  </div>
                  <h3 className="report-concept-name">{card.conceptName}</h3>
                </div>

                {/* 복습 완료 체크 버튼 (localStorage 연동) */}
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

              {/* 학생이 보고한 주요 어려움 */}
              <div className="reported-difficulty-row">
                <span className="field-inline-label">
                  내가 보고한 주요 어려움:
                </span>
                <div className="difficulty-tags-wrap">
                  {card.reportedDifficulties.map((diff, i) => (
                    <span key={i} className="difficulty-tag">
                      {diff}
                    </span>
                  ))}
                </div>
              </div>

              {/* AI 복습 포인트 */}
              <div className="ai-review-point-box">
                <div className="review-point-label">AI 복습 포인트</div>
                <p className="review-point-text">{card.reviewPoint}</p>
              </div>

              {/* 자기보고 내용이 복습 추천에 어떻게 반영되었는지 간결히 표시 */}
              <div className="recommendation-reason-line">
                <strong>분석 반영 내용:</strong> {card.recommendationReason}
              </div>

              {/* 관련 선지 및 해설 펼쳐보기 아코디언 */}
              <div className="related-options-accordion">
                <button
                  type="button"
                  className="btn-accordion-toggle"
                  onClick={() => toggleExpandCard(card.conceptName)}
                  aria-expanded={isExpanded}
                >
                  <span>
                    {isExpanded
                      ? `▲ 관련 선지(${card.selectedCount}개) 및 검증된 해설 접기`
                      : `▼ 관련 선지(${card.selectedCount}개) 원문 및 검증된 해설 확인`}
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
                              나의 기록: {reasonText}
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
                                  문항 정답: {CIRCLE_NUMS[opt.correctAnswerNumber - 1]}
                                </span>
                              )}
                              {opt.questionWrongRate !== undefined && (
                                <span className="rate-pill rate-pill-warn">
                                  문항 오답률 {opt.questionWrongRate}%
                                  {opt.wrongRateRank ? ` (TOP ${opt.wrongRateRank})` : ''}
                                </span>
                              )}
                              {opt.optionChoiceRate !== undefined && (
                                <span className="rate-pill">
                                  이 선지 선택률 {opt.optionChoiceRate}%
                                </span>
                              )}
                              {opt.topTrapChoice !== undefined && (
                                <span className="rate-pill">
                                  최다 오답 함정: {CIRCLE_NUMS[opt.topTrapChoice - 1]}
                                </span>
                              )}
                            </div>
                          )}

                          <div className="expanded-explanation-box">
                            <strong>핵심 해설:</strong> {opt.explanation}
                          </div>

                          <div className="expanded-source-footer">
                            출처: {opt.source} · 주제: {opt.questionTopic}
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
