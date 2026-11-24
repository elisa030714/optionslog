/**
 * @file src/components/ReasonSelectStep.tsx
 * @description [화면 2 — 헷갈린 이유 선택]
 * 화면 1에서 선택한 선지만 간결한 한 줄 목록('7번 ② | 헷갈린 이유 선택 ▼')으로 보여줍니다.
 *
 * [필수 입력 조건 준수]
 * - 드롭다운 6개 선택지 제공 (이유 선택은 선택사항이므로 미선택 상태でも 분석 가능)
 * - '직접 입력하기' 선택 시에만 해당 선지 아래에 최대 200자 텍스트 입력창 표시
 * - 다른 항목을 선택하면 텍스트 입력창은 숨겨지되, 이미 작성한 텍스트(customReason)는 보존됨
 */

import { useState } from 'react';
import type {
  DifficultyReasonCode,
  OmrOptionData,
  StudentOptionInput,
} from '../types/omr';
import { DIFFICULTY_REASON_OPTIONS } from '../types/omr';

interface ReasonSelectStepProps {
  selectedOptions: OmrOptionData[];
  inputsMap: Record<string, StudentOptionInput>;
  isAnalyzing: boolean;
  onChangeDifficultyReason: (
    option: OmrOptionData,
    reason: DifficultyReasonCode
  ) => void;
  onChangeCustomReason: (option: OmrOptionData, customText: string) => void;
  onBackToStep1: () => void;
  onRunAnalysis: () => void;
}

const CIRCLE_NUMS = ['①', '②', '③', '④', '⑤'];

const CUSTOM_REASON_EXAMPLES = [
  '롤스랑 노직의 차등의 원칙과 소유 권리 개념이 계속 헷갈려요.',
  "개념은 아는데 '모든', '반드시' 같은 표현 때문에 틀리는 것 같아요.",
  '이 선지를 틀린 이유를 잘 모르겠어요. 해설을 봐도 이해가 안 돼요.',
];

export function ReasonSelectStep({
  selectedOptions,
  inputsMap,
  isAnalyzing,
  onChangeDifficultyReason,
  onChangeCustomReason,
  onBackToStep1,
  onRunAnalysis,
}: ReasonSelectStepProps) {
  const [showOptionTextMap, setShowOptionTextMap] = useState<
    Record<string, boolean>
  >({});

  const toggleShowText = (optionId: string) => {
    setShowOptionTextMap((prev) => ({
      ...prev,
      [optionId]: !prev[optionId],
    }));
  };

  return (
    <section className="reason-step-container">
      {/* 상단 안내 */}
      <div className="omr-top-info-card">
        <div className="omr-top-text">
          <div className="omr-step-badge-row">
            <span className="step-tag">STEP 2 · 헷갈린 이유 돌아보기 (선택사항)</span>
            <span className="count-tag">
              선택한 선지 {selectedOptions.length}개
            </span>
          </div>
          <h2 className="omr-section-title">
            각 선지가 왜 헷갈렸는지 가볍게 선택하거나 적어보세요
          </h2>
          <p className="omr-section-desc">
            이유를 선택하지 않고 바로 <strong>'AI 분석하기'</strong>를 눌러도 됩니다. 선택한 이유와 직접 입력한 고민은 AI 복습 포인트에 반영됩니다.
          </p>
        </div>

        <div className="omr-top-controls">
          <button
            type="button"
            className="btn-outline-sm"
            onClick={onBackToStep1}
            disabled={isAnalyzing}
          >
            ← OMR 선지 다시 체크
          </button>
          <button
            type="button"
            className="btn-primary-large"
            onClick={onRunAnalysis}
            disabled={isAnalyzing || selectedOptions.length === 0}
          >
            {isAnalyzing
              ? 'AI가 공통 개념을 분석 중...'
              : `AI 분석하기 (${selectedOptions.length}개 선지) →`}
          </button>
        </div>
      </div>

      {/* 선택한 선지 한 줄 목록 */}
      <div className="reason-list-card">
        {selectedOptions.map((opt) => {
          const stuInput = inputsMap[opt.optionId];
          const reasonCode = stuInput?.difficultyReason ?? '';
          const customText = stuInput?.customReason ?? '';
          const isCustomSelected = reasonCode === 'custom';
          const hasPreservedCustom =
            !isCustomSelected && customText.trim().length > 0;
          const isTextRevealed = Boolean(showOptionTextMap[opt.optionId]);

          return (
            <div key={opt.optionId} className="reason-item-wrapper">
              {/* 간결한 한 줄 행: '7번 ② | 헷갈린 이유 선택 ▼' */}
              <div className="reason-single-line-row">
                <div className="reason-option-label-group">
                  <span className="reason-q-badge">
                    {opt.questionNumber}번 {CIRCLE_NUMS[opt.optionNumber - 1]}
                  </span>
                  <button
                    type="button"
                    className="btn-text-peek"
                    onClick={() => toggleShowText(opt.optionId)}
                  >
                    {isTextRevealed ? '선지 원문 숨기기' : '선지 원문 보기'}
                  </button>
                  {hasPreservedCustom && (
                    <span
                      className="preserved-memo-badge"
                      title={`보관된 직접 입력: "${customText}"`}
                    >
                      직접 입력 내용 보관됨
                    </span>
                  )}
                </div>

                <div className="reason-dropdown-wrap">
                  <select
                    className={`reason-select-dropdown ${
                      reasonCode ? 'has-value' : ''
                    }`}
                    value={reasonCode}
                    onChange={(e) =>
                      onChangeDifficultyReason(
                        opt,
                        e.target.value as DifficultyReasonCode
                      )
                    }
                    aria-label={`${opt.questionNumber}번 ${opt.optionNumber}번 선지 헷갈린 이유 선택`}
                  >
                    <option value="">헷갈린 이유 선택 (선택사항) ▼</option>
                    {DIFFICULTY_REASON_OPTIONS.map((item) => (
                      <option key={item.code} value={item.code}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* 필요할 때만 펼쳐보는 선지 원문 */}
              {isTextRevealed && (
                <div className="reason-option-text-preview">
                  "{opt.optionText}"
                </div>
              )}

              {/* '직접 입력하기'를 선택한 경우에만 펼쳐지는 텍스트 입력창 (최대 200자) */}
              {isCustomSelected && (
                <div className="custom-reason-drawer">
                  <div className="custom-reason-input-row">
                    <input
                      type="text"
                      className="custom-reason-input"
                      maxLength={200}
                      placeholder="예: 롤스랑 노직의 차등의 원칙과 소유 권리 개념이 계속 헷갈려요. (최대 200자)"
                      value={customText}
                      onChange={(e) =>
                        onChangeCustomReason(opt, e.target.value.slice(0, 200))
                      }
                    />
                    <span className="char-counter">
                      {customText.length}/200자
                    </span>
                  </div>

                  <div className="custom-example-chips">
                    <span className="example-chip-label">예시 클릭:</span>
                    {CUSTOM_REASON_EXAMPLES.map((ex, i) => (
                      <button
                        key={i}
                        type="button"
                        className="btn-example-chip"
                        onClick={() => onChangeCustomReason(opt, ex)}
                      >
                        "{ex}"
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* 하단 액션 바 */}
      <div className="omr-bottom-action-bar">
        <button
          type="button"
          className="btn-outline-sm"
          onClick={onBackToStep1}
          disabled={isAnalyzing}
        >
          ← 이전: OMR 선지 체크로 돌아가기
        </button>

        <button
          type="button"
          className="btn-primary-large"
          onClick={onRunAnalysis}
          disabled={isAnalyzing || selectedOptions.length === 0}
        >
          {isAnalyzing
            ? 'AI 오답 압축 리포트 생성 중...'
            : `AI 분석하기 (${selectedOptions.length}개 선지) →`}
        </button>
      </div>
    </section>
  );
}
