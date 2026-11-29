/**
 * @file src/components/ReasonSelectStep.tsx
 * @description [화면 2 — 헷갈린 이유 선택]
 * 7가지 헷갈린 이유를 드롭다운으로 제공합니다.
 * - 선택 메뉴를 펼쳤을 때만 각 이유의 상황 예시(보조 문장)를 함께 보여줍니다.
 * - 선택 후 닫힌 상태에서는 간결한 이유 문구만 표시합니다.
 * - '직접 입력하기' 선택 시 최대 200자 입력창이 열리며, 다른 항목으로 변경해도 작성 내용은 보존됩니다.
 */

import { useEffect, useRef, useState } from 'react';
import type {
  DifficultyReasonCode,
  OmrOptionData,
  StudentOptionInput,
} from '../types/omr';
import { DIFFICULTY_REASON_OPTIONS } from '../types/omr';
import { getDifficultyReasonLabel } from '../utils/omrStorage';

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

/**
 * 선택 메뉴 안에서만 보조 문장(예시)을 보여주고, 선택 후에는 간결한 이유 문구만 표시하는 커스텀 드롭다운
 */
function ReasonDropdown({
  value,
  onChange,
  ariaLabel,
}: {
  value: DifficultyReasonCode;
  onChange: (code: DifficultyReasonCode) => void;
  ariaLabel: string;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setIsOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [isOpen]);

  const currentLabel = value
    ? getDifficultyReasonLabel(value)
    : '헷갈린 이유 선택 (선택사항)';

  return (
    <div className="custom-dropdown-wrap" ref={containerRef}>
      <button
        type="button"
        className={`reason-dropdown-trigger ${value ? 'has-value' : ''}`}
        onClick={() => setIsOpen((prev) => !prev)}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-label={ariaLabel}
      >
        <span className="dropdown-trigger-text">{currentLabel}</span>
        <span className="dropdown-caret">{isOpen ? '▲' : '▼'}</span>
      </button>

      {isOpen && (
        <ul className="reason-dropdown-menu" role="listbox">
          {value !== '' && (
            <li
              role="option"
              aria-selected={false}
              className="reason-menu-item item-clear"
              onClick={() => {
                onChange('');
                setIsOpen(false);
              }}
            >
              <span className="menu-item-title">선택 안 함</span>
            </li>
          )}
          {DIFFICULTY_REASON_OPTIONS.map((item) => {
            const isSelected = value === item.code;
            return (
              <li
                key={item.code}
                role="option"
                aria-selected={isSelected}
                className={`reason-menu-item ${isSelected ? 'selected' : ''}`}
                onClick={() => {
                  onChange(item.code);
                  setIsOpen(false);
                }}
              >
                <span className="menu-item-title">{item.label}</span>
                <span className="menu-item-example">{item.example}</span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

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
            <span className="step-tag">STEP 2 · 헷갈린 이유 선택 (선택사항)</span>
            <span className="count-tag">
              선택한 선지 {selectedOptions.length}개
            </span>
          </div>
          <h2 className="omr-section-title">
            어디에서 막혔는지 선택하면, 그 이유에 맞춘 AI 질문을 받을 수 있어요
          </h2>
          <p className="omr-section-desc">
            이유를 고르지 않고 바로 <strong>'AI 분석하기'</strong>를 눌러도 됩니다.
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
              ? '맞춤 복습 질문 구성 중...'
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
                  <ReasonDropdown
                    value={reasonCode}
                    onChange={(code) => onChangeDifficultyReason(opt, code)}
                    ariaLabel={`${opt.questionNumber}번 ${opt.optionNumber}번 선지 헷갈린 이유 선택`}
                  />
                </div>
              </div>

              {isTextRevealed && (
                <div className="reason-option-text-preview">
                  {opt.optionText === '원문 확인 필요'
                    ? '원문 확인 필요 (문제지 PDF를 함께 확인해 주세요)'
                    : `"${opt.optionText}"`}
                </div>
              )}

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
