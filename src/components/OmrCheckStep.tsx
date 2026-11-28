/**
 * @file src/components/OmrCheckStep.tsx
 * @description [화면 1 — OMR형 선지 체크]
 * 실제 모의고사 OMR 채점표를 연상시키는 간결하고 직관적인 레이아웃입니다.
 *
 * [필수 UX 조건 준수]
 * - 문항 번호별로 ① ② ③ ④ ⑤ 버튼을 가로로 배치
 * - 한 문항에서 여러 선지를 동시에 선택 가능, 재클릭 시 선택 취소
 * - 한 문항에서 반드시 하나를 선택할 필요 없음
 * - 선지 원문을 기본 화면에 노출하지 않고 문항 번호와 선지 번호만 보여주어 입력 속도 극대화
 * - 선택한 선지 원문은 필요할 때만 하단 접기/펼치기 패널로 확인 가능
 * - 상단 및 하단에 현재 선택한 선지 개수 표시
 * - 선택한 선지가 0개이면 다음 단계 진행 버튼 비활성화
 */

import { useState } from 'react';
import type { OmrOptionData, StudentOptionInput } from '../types/omr';

interface OmrCheckStepProps {
  examOptions: OmrOptionData[];
  isDemo?: boolean;
  inputsMap: Record<string, StudentOptionInput>;
  onToggleOption: (option: OmrOptionData) => void;
  onApplyDemoPreset: () => void;
  onClearAllSelections: () => void;
  onProceedToStep2: () => void;
}

const CIRCLE_NUMS = ['①', '②', '③', '④', '⑤'];

export function OmrCheckStep({
  examOptions,
  isDemo = false,
  inputsMap,
  onToggleOption,
  onApplyDemoPreset,
  onClearAllSelections,
  onProceedToStep2,
}: OmrCheckStepProps) {
  const [showSelectedPreview, setShowSelectedPreview] = useState(false);

  // 문항 번호별로 5개 선지 그룹화
  const questionNumbers = Array.from(
    new Set(examOptions.map((o) => o.questionNumber))
  ).sort((a, b) => a - b);

  const selectedOptions = examOptions.filter(
    (o) => inputsMap[o.optionId]?.selected
  );
  const selectedCount = selectedOptions.length;

  return (
    <section className="omr-step-container">
      {/* 상단 안내 및 빠른 컨트롤 바 */}
      <div className="omr-top-info-card">
        <div className="omr-top-text">
          <div className="omr-step-badge-row">
            <span className="step-tag">STEP 1 · OMR 선지 체크</span>
            <span className={isDemo ? 'demo-tag' : 'count-tag'}>
              {isDemo
                ? '데모용 자체 제작 모의고사 데이터'
                : `실제 평가원 기출 ${questionNumbers.length}문항 · 오답률 연동`}
            </span>
          </div>
          <h2 className="omr-section-title">
            시험지를 보면서 틀렸거나 헷갈렸던 선지 번호만 빠르게 체크하세요
          </h2>
          <p className="omr-section-desc">
            한 문항에서 여러 선지를 동시에 체크할 수 있으며, 맞힌 문제라도 헷갈렸던 선지가 있다면 함께 체크해 주세요.
          </p>
        </div>

        <div className="omr-top-controls">
          <div className="selected-counter-pill">
            현재 선택한 선지 <strong>{selectedCount}</strong>개
          </div>
          <div className="omr-quick-actions">
            <button
              type="button"
              className="btn-outline-sm"
              onClick={onApplyDemoPreset}
              title="시연용으로 7개 선지와 예시 이유를 빠르게 채웁니다"
            >
              시연용 예시 체크 (7개 선지)
            </button>
            {selectedCount > 0 && (
              <button
                type="button"
                className="btn-ghost-sm"
                onClick={onClearAllSelections}
              >
                선택 초기화
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 메인 OMR 마킹 카드 */}
      <div className="omr-sheet-card">
        <div className="omr-sheet-header">
          <span className="omr-sheet-title">OMR 선지 체크표</span>
          <span className="omr-sheet-hint">
            클릭하여 마킹 · 다시 클릭하면 해제 (문항당 복수 선택 가능)
          </span>
        </div>

        <div className="omr-questions-grid">
          {questionNumbers.map((qNum) => {
            const qOptions = examOptions
              .filter((o) => o.questionNumber === qNum)
              .sort((a, b) => a.optionNumber - b.optionNumber);

            const hasAnySelectedInQuestion = qOptions.some(
              (o) => inputsMap[o.optionId]?.selected
            );

            return (
              <div
                key={qNum}
                className={`omr-question-row ${
                  hasAnySelectedInQuestion ? 'has-selection' : ''
                }`}
              >
                <div className="omr-q-number">
                  {String(qNum).padStart(2, '0')}번
                </div>
                <div className="omr-bubbles-row">
                  {qOptions.map((opt) => {
                    const isSelected = Boolean(
                      inputsMap[opt.optionId]?.selected
                    );
                    return (
                      <button
                        key={opt.optionId}
                        type="button"
                        className={`omr-bubble-btn ${
                          isSelected ? 'marked' : ''
                        }`}
                        onClick={() => onToggleOption(opt)}
                        aria-pressed={isSelected}
                        aria-label={`${qNum}번 문항 ${opt.optionNumber}번 선지`}
                      >
                        {CIRCLE_NUMS[opt.optionNumber - 1]}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        {/* 선택한 선지 원문은 기본 화면에 노출하지 않고 필요할 때만 펼쳐서 확인 */}
        {selectedCount > 0 && (
          <div className="omr-optional-preview-box">
            <button
              type="button"
              className="btn-preview-toggle"
              onClick={() => setShowSelectedPreview((prev) => !prev)}
            >
              <span>
                {showSelectedPreview
                  ? '▲ 선택한 선지 원문 접기'
                  : `▼ 선택한 선지(${selectedCount}개) 원문 확인하기 (선택사항)`}
              </span>
            </button>

            {showSelectedPreview && (
              <ul className="omr-preview-list">
                {selectedOptions.map((opt) => (
                  <li key={opt.optionId} className="omr-preview-item">
                    <span className="preview-q-num">
                      {String(opt.questionNumber).padStart(2, '0')}번{' '}
                      {CIRCLE_NUMS[opt.optionNumber - 1]}
                    </span>
                    <span className="preview-opt-text">{opt.optionText}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      {/* 하단 고정 액션 바 */}
      <div className="omr-bottom-action-bar">
        <div className="bottom-count-status">
          {selectedCount === 0 ? (
            <span className="status-empty-text">
              헷갈렸던 선지를 1개 이상 체크하면 다음 단계로 넘어갈 수 있습니다.
            </span>
          ) : (
            <span className="status-active-text">
              총 <strong>{selectedCount}개</strong>의 선지가 체크되었습니다.
            </span>
          )}
        </div>

        <button
          type="button"
          className="btn-primary-large"
          disabled={selectedCount === 0}
          onClick={onProceedToStep2}
        >
          다음: 헷갈린 이유 선택하기 ({selectedCount}개) →
        </button>
      </div>
    </section>
  );
}
