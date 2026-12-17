/**
 * @file src/components/LogInputView.tsx
 * @description 선지로그 2.0 오답 등록 및 취약 개념 분석 화면
 * Sub-step A (OMR 선택): 깔끔한 OMR 번호 체크 + 하단 고정 '취약 개념 분석 →' 바
 * Sub-step B (취약 개념 분석): 순위별 취약 개념 카드 + 그룹화 근거 + '추천 개념부터 복습하기 →'
 */

import { useMemo, useState } from 'react';
import {
  BLOOM_REASON_OPTIONS,
  type ConceptCluster,
  type DifficultyReasonCode,
  type ExamRoundInfo,
  type OmrOptionData,
  type StudentOptionInput,
} from '../types/omr';

interface LogInputViewProps {
  availableYears: number[];
  selectedYear: number;
  selectedExamType: '6월 모의평가' | '9월 모의평가' | '수능';
  currentExam: ExamRoundInfo;
  examOptions: OmrOptionData[];
  inputsMap: Record<string, StudentOptionInput>;
  clusters: ConceptCluster[];
  onChangeYear: (year: number) => void;
  onChangeExamType: (type: '6월 모의평가' | '9월 모의평가' | '수능') => void;
  onToggleOption: (opt: OmrOptionData) => void;
  onChangeReason: (opt: OmrOptionData, reason: DifficultyReasonCode) => void;
  onClearExamSelections: () => void;
  onStartTutorForCluster: (cluster: ConceptCluster) => void;
}

const CIRCLE_NUMS = ['①', '②', '③', '④', '⑤'];

export function LogInputView({
  availableYears,
  selectedYear,
  selectedExamType,
  currentExam,
  examOptions,
  inputsMap,
  clusters,
  onChangeYear,
  onChangeExamType,
  onToggleOption,
  onChangeReason,
  onClearExamSelections,
  onStartTutorForCluster,
}: LogInputViewProps) {
  const [subStep, setSubStep] = useState<'omr' | 'analysis'>('omr');
  const [expandedDetailQNum, setExpandedDetailQNum] = useState<number | null>(
    null
  );

  // 문항별 그룹핑 (01번 ~ 20번)
  const questionGroups = useMemo(() => {
    const map = new Map<number, OmrOptionData[]>();
    for (const opt of examOptions) {
      const arr = map.get(opt.questionNumber) ?? [];
      arr.push(opt);
      map.set(opt.questionNumber, arr);
    }
    return Array.from(map.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([qNum, opts]) => ({
        questionNumber: qNum,
        options: opts.sort((a, b) => a.optionNumber - b.optionNumber),
      }));
  }, [examOptions]);

  const selectedOptionsInExam = useMemo(
    () => examOptions.filter((opt) => inputsMap[opt.optionId]?.selected),
    [examOptions, inputsMap]
  );

  // Sub-step B: 취약 개념 분석 결과 화면 (Mockup 3)
  if (subStep === 'analysis') {
    const topCluster = clusters[0];
    return (
      <div className="v2-page-container">
        <div className="v2-analysis-card">
          <div className="v2-analysis-head">
            <div>
              <h1 className="v2-analysis-title">나의 취약 개념 분석</h1>
              <p className="v2-analysis-subtitle">
                선택한 {selectedOptionsInExam.length}개 선지를 분석하여{' '}
                {clusters.length}개의 관련 복습 주제를 찾았어요.
              </p>
            </div>
            <button
              type="button"
              className="v2-link-muted"
              onClick={() => setSubStep('omr')}
            >
              ← 선지 다시 선택하기
            </button>
          </div>

          <div className="v2-rank-list">
            {clusters.map((cluster, idx) => {
              const firstOpt = examOptions.find(
                (o) => o.optionId === cluster.relatedOptionIds[0]
              );
              const subTopic =
                firstOpt?.questionTopic ||
                firstOpt?.conceptTags?.slice(0, 2).join(' · ') ||
                `${firstOpt?.thinkers?.join(', ') || cluster.conceptName} 핵심 개념`;

              const reasonText =
                cluster.distinctQuestionCount >= 2
                  ? `서로 다른 ${cluster.distinctQuestionCount}개 문항에서 반복적으로 헷갈림이 나타나 우선 복습을 추천해요.`
                  : cluster.selectedCount >= 2
                    ? `관련 선지 ${cluster.selectedCount}개에서 헷갈림이 모여 우선 복습을 추천해요.`
                    : cluster.diagnosisSummary;

              return (
                <button
                  key={cluster.conceptName}
                  type="button"
                  className={`v2-rank-item ${idx === 0 ? 'is-top' : ''}`}
                  onClick={() => onStartTutorForCluster(cluster)}
                >
                  <div className="v2-rank-top">
                    <div className="v2-rank-left">
                      <span className="v2-rank-badge">{idx + 1}</span>
                      <div className="v2-rank-titles">
                        <div className="v2-rank-name">{cluster.conceptName}</div>
                        <div className="v2-rank-topic">{subTopic}</div>
                      </div>
                    </div>
                    <span className="v2-rank-count">
                      선지 {cluster.selectedCount}개
                    </span>
                  </div>

                  {idx === 0 && (
                    <div className="v2-rank-reason">{reasonText}</div>
                  )}
                </button>
              );
            })}
          </div>

          {topCluster && (
            <button
              type="button"
              className="v2-btn-primary v2-btn-full v2-analysis-cta"
              onClick={() => onStartTutorForCluster(topCluster)}
            >
              추천 개념부터 복습하기 →
            </button>
          )}
        </div>
      </div>
    );
  }

  // Sub-step A: OMR 선지 체크 화면 (Mockup 2)
  return (
    <div className="v2-page-container v2-page-container--with-sticky">
      {/* 시험 회차 선택 바 */}
      <section className="v2-card v2-exam-selector-bar">
        <div className="v2-selector-group">
          <div className="v2-field">
            <label htmlFor="v2-year-select">학년도</label>
            <select
              id="v2-year-select"
              value={selectedYear}
              onChange={(e) => onChangeYear(Number(e.target.value))}
            >
              {availableYears.map((y) => (
                <option key={y} value={y}>
                  {y}학년도
                </option>
              ))}
            </select>
          </div>

          <div className="v2-field">
            <label htmlFor="v2-exam-type-select">시험 회차</label>
            <select
              id="v2-exam-type-select"
              value={selectedExamType}
              onChange={(e) =>
                onChangeExamType(
                  e.target.value as '6월 모의평가' | '9월 모의평가' | '수능'
                )
              }
            >
              <option value="6월 모의평가">6월 모의평가</option>
              <option value="9월 모의평가">9월 모의평가</option>
              <option value="수능">대학수학능력시험</option>
            </select>
          </div>

          <div className="v2-field">
            <label>과목</label>
            <div className="v2-subject-pill">{currentExam.subject}</div>
          </div>
        </div>

        {selectedOptionsInExam.length > 0 && (
          <button
            type="button"
            className="v2-btn-ghost"
            onClick={onClearExamSelections}
          >
            선택 초기화
          </button>
        )}
      </section>

      {/* OMR 카드 본문 */}
      <section className="v2-card v2-omr-sheet">
        <div className="v2-omr-head">
          <div>
            <h1 className="v2-omr-title">
              {selectedYear}학년도 {selectedExamType}
            </h1>
            <p className="v2-omr-subtitle">
              {currentExam.subject} · 헷갈린 선지 선택
            </p>
          </div>
          <span className="v2-omr-selected-count">
            {selectedOptionsInExam.length}개 선택됨
          </span>
        </div>

        <div className="v2-omr-rows v2-omr-rows--2col">
          {questionGroups.map((group) => {
            const selectedInQ = group.options.filter(
              (o) => inputsMap[o.optionId]?.selected
            );
            const isRowSelected = selectedInQ.length > 0;
            const isDetailOpen = expandedDetailQNum === group.questionNumber;

            return (
              <div
                key={group.questionNumber}
                className={`v2-omr-row ${isRowSelected ? 'has-selection' : ''}`}
              >
                <div className="v2-omr-row-main">
                  <div className="v2-omr-q-info">
                    <span className="v2-omr-q-num">
                      {String(group.questionNumber).padStart(2, '0')}번
                    </span>
                    {isRowSelected && (
                      <button
                        type="button"
                        className="v2-omr-text-toggle"
                        onClick={() =>
                          setExpandedDetailQNum(
                            isDetailOpen ? null : group.questionNumber
                          )
                        }
                      >
                        {isDetailOpen
                          ? '상세 닫기'
                          : `이유·원문 (${selectedInQ.length})`}
                      </button>
                    )}
                  </div>

                  <div
                    className="v2-omr-bubbles"
                    role="group"
                    aria-label={`${group.questionNumber}번 선지 선택`}
                  >
                    {group.options.map((opt) => {
                      const isSelected = Boolean(
                        inputsMap[opt.optionId]?.selected
                      );
                      return (
                        <button
                          key={opt.optionId}
                          type="button"
                          className={`v2-omr-bubble ${
                            isSelected ? 'selected' : ''
                          }`}
                          onClick={() => onToggleOption(opt)}
                          aria-pressed={isSelected}
                        >
                          {opt.optionNumber}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 접이식 상세 설정: 헷갈린 이유(선택사항) + 선지 원문 */}
                {isRowSelected && isDetailOpen && (
                  <div className="v2-omr-detail-drawer">
                    <div className="v2-omr-reasons">
                      {selectedInQ.map((opt) => {
                        const currentReason =
                          inputsMap[opt.optionId]?.difficultyReason ?? '';
                        return (
                          <div
                            key={opt.optionId}
                            className="v2-omr-reason-item"
                          >
                            <span className="v2-omr-reason-badge">
                              {CIRCLE_NUMS[opt.optionNumber - 1]}번 선지
                            </span>
                            <select
                              className="v2-reason-select"
                              value={currentReason}
                              onChange={(e) =>
                                onChangeReason(
                                  opt,
                                  e.target.value as DifficultyReasonCode
                                )
                              }
                              aria-label={`${group.questionNumber}번 ${opt.optionNumber}번 선지 헷갈린 이유`}
                            >
                              <option value="">
                                헷갈린 이유 선택 (선택사항)
                              </option>
                              {BLOOM_REASON_OPTIONS.map((r) => (
                                <option key={r.code} value={r.code}>
                                  {r.label}
                                </option>
                              ))}
                            </select>
                          </div>
                        );
                      })}
                    </div>

                    <div className="v2-omr-expanded-texts">
                      {selectedInQ.map((opt) => (
                        <div key={opt.optionId} className="v2-omr-opt-preview">
                          <span className="v2-opt-num">
                            {CIRCLE_NUMS[opt.optionNumber - 1]}
                          </span>
                          <span>{opt.optionText}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* 하단 고정 액션 바 */}
      <div className="v2-sticky-bottom-bar">
        <div className="v2-sticky-inner">
          <div className="v2-sticky-copy">
            <strong>헷갈린 선지 {selectedOptionsInExam.length}개</strong>
            <span>AI가 관련 개념을 분석해 드려요.</span>
          </div>
          <button
            type="button"
            className="v2-btn-primary"
            disabled={selectedOptionsInExam.length === 0 || clusters.length === 0}
            onClick={() => {
              setSubStep('analysis');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          >
            취약 개념 분석 →
          </button>
        </div>
      </div>
    </div>
  );
}
