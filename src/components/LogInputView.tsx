/**
 * @file src/components/LogInputView.tsx
 * @description [5-2. 오답 등록 (Log)]
 * 시험 연도·회차 선택 → OMR 빠른 선지 다중 체크 → 헷갈린 이유(Bloom 3단계 + 수준 진단) 선택 →
 * 공통 개념 자동 그룹화 및 복습 우선순위 추천 화면입니다.
 */

import { useState } from 'react';
import type {
  ConceptCluster,
  DifficultyReasonCode,
  ExamRoundInfo,
  OmrOptionData,
  StudentOptionInput,
} from '../types/omr';
import { BLOOM_REASON_OPTIONS } from '../types/omr';
import { ArrowRightIcon, CheckCircleIcon } from './Icons';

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
  onToggleOption: (option: OmrOptionData) => void;
  onChangeReason: (option: OmrOptionData, reason: DifficultyReasonCode) => void;
  onClearExamSelections: () => void;
  onLoadDemoSelections: () => void;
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
  onLoadDemoSelections,
  onStartTutorForCluster,
}: LogInputViewProps) {
  const [showTextMap, setShowTextMap] = useState<Record<number, boolean>>({});
  const [filterQuestion, setFilterQuestion] = useState<number | 'all'>('all');

  const questionNumbers = Array.from(
    new Set(examOptions.map((o) => o.questionNumber))
  ).sort((a, b) => a - b);

  const visibleQuestionNumbers =
    filterQuestion === 'all'
      ? questionNumbers
      : questionNumbers.filter((n) => n === filterQuestion);

  const selectedOptions = examOptions.filter(
    (o) => inputsMap[o.optionId]?.selected
  );

  return (
    <div className="v2-page-wrap">
      <header className="v2-page-header">
        <div>
          <p className="v2-eyebrow">오답 등록 · 생활과 윤리</p>
          <h1 className="v2-page-title">헷갈린 선지를 빠르게 체크하세요</h1>
        </div>
        <div className="v2-header-btns">
          <button
            type="button"
            className="v2-btn-outline"
            onClick={onLoadDemoSelections}
          >
            시연용 예시 체크
          </button>
          {selectedOptions.length > 0 && (
            <button
              type="button"
              className="v2-btn-ghost"
              onClick={onClearExamSelections}
            >
              선택 초기화
            </button>
          )}
        </div>
      </header>

      {/* 시험 연도 / 회차 / 문항 번호 필터 바 */}
      <section className="v2-card v2-exam-filter-bar">
        <div className="v2-filter-field">
          <label htmlFor="log-year">학년도</label>
          <select
            id="log-year"
            value={selectedYear}
            onChange={(e) => onChangeYear(Number(e.target.value))}
          >
            {availableYears.map((yr) => (
              <option key={yr} value={yr}>
                {yr}학년도
              </option>
            ))}
          </select>
        </div>

        <div className="v2-filter-field">
          <label htmlFor="log-exam">시험 회차</label>
          <select
            id="log-exam"
            value={selectedExamType}
            onChange={(e) =>
              onChangeExamType(
                e.target.value as '6월 모의평가' | '9월 모의평가' | '수능'
              )
            }
          >
            <option value="6월 모의평가">6월 모의평가</option>
            <option value="9월 모의평가">9월 모의평가</option>
            <option value="수능">수능</option>
          </select>
        </div>

        <div className="v2-filter-field">
          <label htmlFor="log-qnum">문항 번호</label>
          <select
            id="log-qnum"
            value={filterQuestion}
            onChange={(e) =>
              setFilterQuestion(
                e.target.value === 'all' ? 'all' : Number(e.target.value)
              )
            }
          >
            <option value="all">전체 1~{questionNumbers.length}번</option>
            {questionNumbers.map((num) => (
              <option key={num} value={num}>
                {num}번 문항
              </option>
            ))}
          </select>
        </div>

        <div className="v2-selected-count-pill">
          선택한 선지 <strong>{selectedOptions.length}개</strong>
        </div>
      </section>

      {/* OMR 다중 체크 표 */}
      <section className="v2-card">
        <div className="v2-card-head-row">
          <h2 className="v2-card-title">{currentExam.title}</h2>
          <span className="v2-card-sub">한 문항에서 여러 선지 선택 가능</span>
        </div>

        <div className="v2-omr-grid">
          {visibleQuestionNumbers.map((qNum) => {
            const qOpts = examOptions
              .filter((o) => o.questionNumber === qNum)
              .sort((a, b) => a.optionNumber - b.optionNumber);
            const hasSelection = qOpts.some(
              (o) => inputsMap[o.optionId]?.selected
            );
            const isTextOpen = Boolean(showTextMap[qNum]);

            return (
              <div
                key={qNum}
                className={`v2-omr-row-box ${
                  hasSelection ? 'has-selection' : ''
                }`}
              >
                <div className="v2-omr-row-main">
                  <div className="v2-omr-q-left">
                    <span className="v2-omr-qnum">
                      {String(qNum).padStart(2, '0')}번
                    </span>
                    <button
                      type="button"
                      className="v2-peek-text-btn"
                      onClick={() =>
                        setShowTextMap((prev) => ({
                          ...prev,
                          [qNum]: !prev[qNum],
                        }))
                      }
                    >
                      {isTextOpen ? '원문 접기' : '선지 보기'}
                    </button>
                  </div>

                  <div className="v2-omr-bubbles">
                    {qOpts.map((opt) => {
                      const marked = Boolean(inputsMap[opt.optionId]?.selected);
                      return (
                        <button
                          key={opt.optionId}
                          type="button"
                          className={`v2-omr-bubble ${marked ? 'marked' : ''}`}
                          onClick={() => onToggleOption(opt)}
                          aria-pressed={marked}
                        >
                          {CIRCLE_NUMS[opt.optionNumber - 1]}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {isTextOpen && (
                  <ul className="v2-omr-text-drawer">
                    {qOpts.map((opt) => (
                      <li key={opt.optionId}>
                        <strong>{CIRCLE_NUMS[opt.optionNumber - 1]}</strong>{' '}
                        {opt.optionText}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* 선택한 선지별 Bloom 헷갈린 이유 선택 */}
      {selectedOptions.length > 0 && (
        <section className="v2-card">
          <div className="v2-card-head-row">
            <h2 className="v2-card-title">
              어디에서 헷갈렸는지 알려주세요 (선택사항)
            </h2>
            <span className="v2-card-sub">
              선택한 이유에 맞춰 AI가 기억·이해·적용 단계별로 다르게 도와줍니다
            </span>
          </div>

          <div className="v2-reason-rows">
            {selectedOptions.map((opt) => {
              const curReason = inputsMap[opt.optionId]?.difficultyReason ?? '';
              return (
                <div key={opt.optionId} className="v2-reason-item">
                  <div className="v2-reason-opt-info">
                    <span className="v2-q-chip">
                      {opt.questionNumber}번 {CIRCLE_NUMS[opt.optionNumber - 1]}
                    </span>
                    <span className="v2-reason-opt-text">
                      {opt.optionText === '원문 확인 필요'
                        ? `${opt.questionTopic} (원문 확인 필요)`
                        : opt.optionText}
                    </span>
                  </div>

                  <select
                    className="v2-reason-select"
                    value={curReason}
                    onChange={(e) =>
                      onChangeReason(
                        opt,
                        e.target.value as DifficultyReasonCode
                      )
                    }
                    aria-label={`${opt.questionNumber}번 ${opt.optionNumber}번 헷갈린 이유`}
                  >
                    <option value="">이유 선택 (미선택 시 AI가 진단)</option>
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
        </section>
      )}

      {/* 공통 개념 자동 그룹화 및 복습 우선순위 추천 */}
      {clusters.length > 0 && (
        <section className="v2-card v2-clusters-card">
          <div className="v2-card-head-row">
            <h2 className="v2-card-title">
              공통 개념으로 묶인 복습 우선순위 ({clusters.length}개 개념)
            </h2>
            <span className="v2-card-sub">
              여러 문항에 흩어진 헷갈린 선지를 개념별로 자동 연결했어요
            </span>
          </div>

          <div className="v2-cluster-list">
            {clusters.map((cluster, idx) => (
              <div key={cluster.conceptName} className="v2-cluster-row">
                <div className="v2-cluster-main">
                  <div className="v2-cluster-badges">
                    <span className="v2-rank-badge">추천 {idx + 1}순위</span>
                    <span className="v2-pattern-chip">
                      {cluster.repeatPatternLabel} ({cluster.selectedCount}개
                      선지)
                    </span>
                  </div>
                  <h3 className="v2-cluster-name">{cluster.conceptName}</h3>
                  <p className="v2-cluster-reason">
                    {cluster.recommendationReason}
                  </p>
                  <p className="v2-cluster-diag">
                    <CheckCircleIcon size={14} />
                    <span>{cluster.diagnosisSummary}</span>
                  </p>
                </div>

                <button
                  type="button"
                  className="v2-btn-primary"
                  onClick={() => onStartTutorForCluster(cluster)}
                >
                  <span>AI 복습 시작</span>
                  <ArrowRightIcon size={15} />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

