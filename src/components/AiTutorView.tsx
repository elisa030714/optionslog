/**
 * @file src/components/AiTutorView.tsx
 * @description 선지로그 2.0 AI 복습(AI Tutor) 화면
 * Mockup 4 기준: 상단 개념 헤더 + 4단계 진행 바(수준 진단 · 맞춤 학습 · 이해도 확인 · 완료) +
 * 중앙 대화 영역(최대 너비 780px, Markdown·상황 박스 렌더링, 세로형 선택 답변 버튼) + 우측 접이식 참고 패널
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  BloomLevel,
  ConceptBloomProgress,
  ConceptCluster,
  LearningStage,
  MainNavTab,
  OmrOptionData,
  TutorMessage,
  TutorSessionState,
} from '../types/omr';
import { getOptionsByExamId } from '../utils/omrStorage';
import { processTutorTurn } from '../services/tutorEngine';
import {
  BookOpenIcon,
  CheckCircleIcon,
  SendIcon,
  SparklesIcon,
} from './Icons';

interface AiTutorViewProps {
  session: TutorSessionState | null;
  clusters: ConceptCluster[];
  masteryMap: Record<string, ConceptBloomProgress>;
  analyzeMode: 'mock' | 'api';
  isInitializing?: boolean;
  onSelectClusterToStart: (cluster: ConceptCluster) => void;
  onUpdateSession: (
    updated: TutorSessionState,
    evaluationPassed?: boolean
  ) => void;
  onChallengeNextStage: (
    session: TutorSessionState,
    nextLevel: 'remember' | 'understand' | 'apply'
  ) => void;
  onNavigateTab: (tab: MainNavTab) => void;
}

const STAGE_STEPS: Array<{ key: LearningStage; label: string }> = [
  { key: 'diagnosis', label: '수준 진단' },
  { key: 'scaffolding', label: '맞춤 학습' },
  { key: 'evaluation', label: '이해도 확인' },
  { key: 'completed', label: '완료' },
];

const BLOOM_SUBTITLE: Record<BloomLevel, string> = {
  unknown: '수준 진단 중',
  remember: '기억 단계',
  understand: '이해 단계',
  apply: '적용 단계',
};

const CIRCLE_NUMS = ['①', '②', '③', '④', '⑤'];

/** 인라인 **bold** 및 *italic* 마크다운을 React 노드로 변환 */
function renderInlineMarkdown(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={idx}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <span key={idx} className="v2-md-muted">
          {part.slice(1, -1)}
        </span>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

/** 튜터 메시지용 경량 마크다운 + '생각해 볼 상황' 콜아웃 렌더러 */
function TutorRichMessage({ text }: { text: string }) {
  const lines = text.split('\n');
  const blocks: Array<{ type: 'paragraph' | 'callout'; content: string[] }> =
    [];

  let currentPara: string[] = [];
  let inCallout = false;
  let calloutLines: string[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trimEnd();
    if (
      line.startsWith('생각해 볼 상황:') ||
      line.startsWith('[생각해 볼 상황]') ||
      line.startsWith('> ')
    ) {
      if (currentPara.length > 0) {
        blocks.push({ type: 'paragraph', content: currentPara });
        currentPara = [];
      }
      inCallout = true;
      const cleaned = line
        .replace(/^생각해 볼 상황:\s*/, '')
        .replace(/^\[생각해 볼 상황\]\s*/, '')
        .replace(/^>\s*/, '');
      if (cleaned) calloutLines.push(cleaned);
    } else if (inCallout && line.trim() === '') {
      blocks.push({ type: 'callout', content: calloutLines });
      calloutLines = [];
      inCallout = false;
    } else if (inCallout) {
      calloutLines.push(line);
    } else {
      currentPara.push(line);
    }
  }

  if (calloutLines.length > 0) {
    blocks.push({ type: 'callout', content: calloutLines });
  }
  if (currentPara.length > 0) {
    blocks.push({ type: 'paragraph', content: currentPara });
  }

  return (
    <div className="v2-md-body">
      {blocks.map((blk, bIdx) => {
        if (blk.type === 'callout') {
          return (
            <div key={bIdx} className="v2-tutor-callout">
              <div className="v2-tutor-callout-title">생각해 볼 상황</div>
              <div className="v2-tutor-callout-text">
                {blk.content.map((l, lIdx) => (
                  <p key={lIdx}>{renderInlineMarkdown(l)}</p>
                ))}
              </div>
            </div>
          );
        }
        return (
          <div key={bIdx} className="v2-md-para-group">
            {blk.content.map((l, lIdx) =>
              l.trim() === '' ? (
                <div key={lIdx} className="v2-md-spacer" />
              ) : (
                <p key={lIdx} className="v2-md-p">
                  {renderInlineMarkdown(l)}
                </p>
              )
            )}
          </div>
        );
      })}
    </div>
  );
}

export function AiTutorView({
  session,
  clusters,
  masteryMap,
  analyzeMode,
  isInitializing = false,
  onSelectClusterToStart,
  onUpdateSession,
  onChallengeNextStage,
  onNavigateTab,
}: AiTutorViewProps) {
  const [inputValue, setInputValue] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [showRefPanel, setShowRefPanel] = useState(false);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const relatedOptions = useMemo(() => {
    if (!session) return [] as OmrOptionData[];
    const allExamOpts = getOptionsByExamId(session.examId);
    const idSet = new Set(session.relatedOptionIds);
    return allExamOpts.filter((o) => idSet.has(o.optionId));
  }, [session]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [session?.messages.length, isSending, isInitializing]);

  if (!session) {
    return (
      <div className="v2-page-container">
        <header className="v2-page-header">
          <p className="v2-eyebrow">AI 복습 튜터</p>
          <h1 className="v2-page-title">복습할 개념을 선택해 주세요</h1>
          <p className="v2-page-subtitle">
            오답 등록에서 헷갈린 선지를 체크하면 AI가 취약 개념을 자동으로 묶어드려요.
          </p>
        </header>

        {clusters.length > 0 ? (
          <section className="v2-card">
            <h2 className="v2-section-title">바로 시작할 수 있는 복습 개념</h2>
            <div className="v2-rank-list" style={{ marginTop: '14px' }}>
              {clusters.map((cluster, idx) => (
                <button
                  key={cluster.conceptName}
                  type="button"
                  className="v2-rank-item"
                  onClick={() => onSelectClusterToStart(cluster)}
                >
                  <div className="v2-rank-top">
                    <div className="v2-rank-left">
                      <span className="v2-rank-badge">{idx + 1}</span>
                      <div className="v2-rank-titles">
                        <div className="v2-rank-name">{cluster.conceptName}</div>
                        <div className="v2-rank-topic">
                          {cluster.diagnosisSummary}
                        </div>
                      </div>
                    </div>
                    <span className="v2-rank-count">
                      선지 {cluster.selectedCount}개 →
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </section>
        ) : (
          <section className="v2-card v2-empty-card">
            <p>아직 등록된 헷갈린 선지가 없습니다.</p>
            <button
              type="button"
              className="v2-btn-primary"
              onClick={() => onNavigateTab('log')}
            >
              오답 등록하러 가기 →
            </button>
          </section>
        )}
      </div>
    );
  }

  const lastAiMsg = [...session.messages]
    .reverse()
    .find((m) => m.sender === 'ai');
  const lastMeta = lastAiMsg?.turnMeta;

  // 최신 질문과 선택형 답변 항상 동기화
  const stackedChoices = (() => {
    if (session.status === '평가 통과' || lastMeta?.isCompleted) return [];
    const quick = lastMeta?.quickReplies ?? [];
    if (lastMeta?.interactiveActivity?.type === 'self_teaching') {
      return quick;
    }
    const activityChoices = lastMeta?.interactiveActivity?.choices ?? [];
    const merged = [...quick];
    for (const c of activityChoices) {
      if (!merged.includes(c)) merged.push(c);
    }
    return merged;
  })();

  const conceptMastery: ConceptBloomProgress = masteryMap[session.conceptName] ?? {
    conceptName: session.conceptName,
    remember: '미평가',
    understand: '미평가',
    apply: '미평가',
    updatedAt: '',
  };

  // 현재 완료한 단계보다 상위 단계(기억 → 이해 → 적용)만 다음 도전으로 제시 (절대 하위 단계로 되돌아가지 않음)
  const nextChallengeLevel: 'remember' | 'understand' | 'apply' | null = (() => {
    const cur = session.currentBloomLevel;
    if (cur === 'apply') {
      return null;
    }
    if (cur === 'understand') {
      return conceptMastery.apply !== '평가 통과' ? 'apply' : null;
    }
    if (cur === 'remember') {
      if (conceptMastery.understand !== '평가 통과') return 'understand';
      if (conceptMastery.apply !== '평가 통과') return 'apply';
      return null;
    }
    return null;
  })();

  const nextChallengeLabel =
    nextChallengeLevel === 'understand'
      ? '이해'
      : nextChallengeLevel === 'apply'
        ? '적용'
        : '';

  const currentStage: LearningStage =
    session.status === '평가 통과'
      ? 'completed'
      : session.learningStage ??
        lastMeta?.learningStage ??
        (session.currentBloomLevel === 'unknown' ? 'diagnosis' : 'scaffolding');

  const currentStageIdx = STAGE_STEPS.findIndex((s) => s.key === currentStage);

  const handleSend = async (textToSend: string) => {
    const rawTrimmed = textToSend.trim();
    if (!rawTrimmed || isSending || isInitializing) return;

    // 사용자가 1, 2, 3 등 번호만 입력해도 현재 선택지 버튼과 정확히 매칭
    let trimmed = rawTrimmed;
    const numMatch = rawTrimmed.match(/^(?:([1-9])(?:번)?|([①②③④⑤]))$/);
    const circleIdx: Record<string, number> = {
      '①': 0,
      '②': 1,
      '③': 2,
      '④': 3,
      '⑤': 4,
    };
    if (numMatch && stackedChoices.length > 0) {
      const idx = numMatch[1]
        ? Number(numMatch[1]) - 1
        : (circleIdx[numMatch[2]] ?? -1);
      if (idx >= 0 && idx < stackedChoices.length) {
        trimmed = stackedChoices[idx];
      }
    }

    const userMsg: TutorMessage = {
      id: `msg_user_${Date.now()}`,
      sender: 'student',
      text: trimmed,
      timestamp: new Date().toLocaleTimeString('ko-KR', {
        hour: '2-digit',
        minute: '2-digit',
      }),
    };

    const withUser: TutorSessionState = {
      ...session,
      messages: [...session.messages, userMsg],
      updatedAt: new Date().toISOString(),
    };
    onUpdateSession(withUser);
    setInputValue('');
    setIsSending(true);

    try {
      const resp = await processTutorTurn({
        session: withUser,
        userMessage: trimmed,
        mode: analyzeMode,
      });

      const aiMsg: TutorMessage = {
        id: `msg_ai_${Date.now()}`,
        sender: 'ai',
        text: resp.message,
        timestamp: new Date().toLocaleTimeString('ko-KR', {
          hour: '2-digit',
          minute: '2-digit',
        }),
        turnMeta: resp,
      };

      const nextPresentedIds = Array.from(
        new Set([
          ...(withUser.presentedOptionIds ?? []),
          ...(resp.interactiveActivity?.relatedOptionId
            ? [resp.interactiveActivity.relatedOptionId]
            : []),
        ])
      );
      const nextPresentedPrompts = Array.from(
        new Set([
          ...(withUser.presentedPrompts ?? []),
          ...(resp.interactiveActivity?.prompt
            ? [resp.interactiveActivity.prompt]
            : []),
        ])
      );

      const nextStatus = resp.isCompleted ? '평가 통과' : '학습 중';
      const updatedSession: TutorSessionState = {
        ...withUser,
        currentBloomLevel: resp.bloomLevel,
        learningStage: resp.learningStage,
        scaffoldingIntensity: resp.scaffoldingIntensity,
        messages: [...withUser.messages, aiMsg],
        status: nextStatus,
        presentedOptionIds: nextPresentedIds,
        presentedPrompts: nextPresentedPrompts,
        finalEvaluationNote: resp.evaluationResult
          ? `${resp.evaluationResult.wellUnderstood} / ${resp.evaluationResult.toSupplement}`
          : withUser.finalEvaluationNote,
        updatedAt: new Date().toISOString(),
      };

      const evalPassed = resp.evaluationResult?.passed;
      onUpdateSession(updatedSession, evalPassed);
    } finally {
      setIsSending(false);
    }
  };

  const stageGoalMap: Record<BloomLevel, string> = {
    unknown: '현재 이해 수준 파악',
    remember: '핵심 개념·주장 식별',
    understand: '유사 입장 구별·설명',
    apply: '새 기출·사례 적용',
  };

  const bloomText =
    session.currentBloomLevel === 'unknown'
      ? BLOOM_SUBTITLE.unknown
      : `${BLOOM_SUBTITLE[session.currentBloomLevel]} ${
          session.status === '평가 통과' ? '완료' : '학습 중'
        } · ${stageGoalMap[session.currentBloomLevel]}`;

  const anotherCluster = clusters.find(
    (c) => c.conceptName !== session.conceptName
  );

  const fallbackReason =
    analyzeMode === 'api' && lastMeta?.isMock ? lastMeta.apiFallbackReason : undefined;

  return (
    <div className="v2-tutor-shell">
      {/* 중앙 튜터 카드 (최대 너비 780px 중심) */}
      <div className={`v2-tutor-main ${showRefPanel ? 'with-panel' : ''}`}>
        <div className="v2-tutor-card">
          {/* 상단 개념 헤더 */}
          <header className="v2-tutor-header">
            <div className="v2-tutor-header-left">
              <div className="v2-tutor-sparkle-box">
                <SparklesIcon size={18} />
              </div>
              <div>
                <h1 className="v2-tutor-title">{session.conceptName}</h1>
                <p className="v2-tutor-subtitle">
                  생활과 윤리 · {bloomText}
                </p>
              </div>
            </div>

            <div className="v2-tutor-header-actions">
              {clusters.length > 1 && (
                <select
                  className="v2-concept-switcher"
                  value={session.conceptName}
                  onChange={(e) => {
                    const target = clusters.find(
                      (c) => c.conceptName === e.target.value
                    );
                    if (target) onSelectClusterToStart(target);
                  }}
                  aria-label="다른 복습 개념으로 이동"
                >
                  {clusters.map((c) => (
                    <option key={c.conceptName} value={c.conceptName}>
                      {c.conceptName}
                    </option>
                  ))}
                </select>
              )}

              <button
                type="button"
                className={`v2-ref-toggle-btn ${showRefPanel ? 'active' : ''}`}
                onClick={() => setShowRefPanel((prev) => !prev)}
                title="관련 선지 및 해설 보기"
                aria-label="관련 선지 및 해설 보기"
              >
                <BookOpenIcon size={18} />
              </button>
            </div>
          </header>

          {/* 4단계 학습 진행 상태 바 (수준 진단 · 맞춤 학습 · 이해도 확인 · 완료) */}
          <div className="v2-stage-bar" aria-label="복습 진행 단계">
            {STAGE_STEPS.map((st, idx) => {
              const isDone = idx < currentStageIdx;
              const isCurrent = idx === currentStageIdx;
              return (
                <div
                  key={st.key}
                  className={`v2-stage-step ${
                    isCurrent ? 'is-current' : isDone ? 'is-done' : ''
                  }`}
                >
                  <div className="v2-stage-line" />
                  <span className="v2-stage-label">{st.label}</span>
                </div>
              );
            })}
          </div>

          {fallbackReason && (
            <div className="v2-fallback-notice" role="status">
              GPT API 연결에 일시적 문제가 있어 로컬 튜터로 이어서 진행합니다. (사유:{' '}
              {fallbackReason})
            </div>
          )}

          {/* 대화 메시지 영역 */}
          <div className="v2-chat-scroll">
            {isInitializing ? (
              <div className="v2-msg-row ai">
                <div className="v2-msg-avatar">
                  <SparklesIcon size={15} />
                </div>
                <div className="v2-msg-bubble ai">
                  <span className="v2-typing-text">
                    GPT 튜터가 선지와 오답 데이터를 분석해 첫 질문을 준비하고 있어요...
                  </span>
                </div>
              </div>
            ) : (
              session.messages.map((msg) => {
                const isAi = msg.sender === 'ai';
                return (
                  <div
                    key={msg.id}
                    className={`v2-msg-row ${isAi ? 'ai' : 'user'}`}
                  >
                    {isAi && (
                      <div className="v2-msg-avatar" aria-hidden="true">
                        <SparklesIcon size={15} />
                      </div>
                    )}
                    <div className={`v2-msg-bubble ${isAi ? 'ai' : 'user'}`}>
                      {isAi ? (
                        <TutorRichMessage text={msg.text} />
                      ) : (
                        <p className="v2-user-text">{msg.text}</p>
                      )}

                      {/* 활성화된 연습/평가 문항 카드 */}
                      {isAi && msg.turnMeta?.interactiveActivity?.prompt && (
                        <div className="v2-activity-box">
                          {msg.turnMeta.interactiveActivity.sourceLabel && (
                            <span className="v2-activity-source">
                              {msg.turnMeta.interactiveActivity.sourceLabel}
                            </span>
                          )}
                          <p className="v2-activity-prompt">
                            {msg.turnMeta.interactiveActivity.prompt}
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}

            {isSending && (
              <div className="v2-msg-row ai">
                <div className="v2-msg-avatar">
                  <SparklesIcon size={15} />
                </div>
                <div className="v2-msg-bubble ai">
                  <span className="v2-typing-text">생각을 정리하고 있어요...</span>
                </div>
              </div>
            )}

            {/* 학습 목표 도달 복습 결과 화면 */}
            {session.status === '평가 통과' && (
              <div className="v2-complete-banner">
                <div className="v2-complete-head">
                  <CheckCircleIcon size={20} />
                  <strong>복습 완료 · 이해도 재평가 통과</strong>
                </div>

                <div className="v2-result-grid">
                  <div className="v2-result-row">
                    <span className="v2-result-label">복습한 개념</span>
                    <span className="v2-result-val">{session.conceptName}</span>
                  </div>
                  <div className="v2-result-row">
                    <span className="v2-result-label">초기 진단 결과</span>
                    <span className="v2-result-val">
                      {session.initialDiagnosisNote || '오답 선지 기반 진단'}
                    </span>
                  </div>
                  <div className="v2-result-row">
                    <span className="v2-result-label">재평가 결과</span>
                    <span className="v2-result-val">
                      {lastMeta?.evaluationResult?.wellUnderstood ||
                        '확인 문항을 정확히 해결했습니다.'}
                    </span>
                  </div>
                  <div className="v2-result-row">
                    <span className="v2-result-label">개선 및 확인 기준</span>
                    <span className="v2-result-val">
                      {lastMeta?.evaluationResult?.toSupplement ||
                        '공식 해설의 핵심 조건을 스스로 적용했습니다.'}
                    </span>
                  </div>
                  <div className="v2-result-row">
                    <span className="v2-result-label">다음 학습 목표</span>
                    <span className="v2-result-val">
                      {conceptMastery.recommendedNextGoal ||
                        (nextChallengeLevel
                          ? `${nextChallengeLabel} 단계 이해도 확인하기`
                          : '기억·이해·적용 3단계 평가 모두 통과')}
                    </span>
                  </div>
                </div>

                {/* 기억·이해·적용 단계별 실제 평가 상태 */}
                <div className="v2-result-bloom-row">
                  {(
                    [
                      { key: 'remember', label: '기억' },
                      { key: 'understand', label: '이해' },
                      { key: 'apply', label: '적용' },
                    ] as const
                  ).map((st) => {
                    const statusVal = conceptMastery[st.key];
                    return (
                      <div
                        key={st.key}
                        className={`v2-result-bloom-pill ${
                          statusVal === '평가 통과' ? 'is-pass' : ''
                        }`}
                      >
                        <span>{st.label}</span>
                        <strong>
                          {statusVal === '평가 통과' ? '통과' : statusVal}
                        </strong>
                      </div>
                    );
                  })}
                </div>

                <div className="v2-complete-actions">
                  {nextChallengeLevel && (
                    <button
                      type="button"
                      className="v2-btn-primary"
                      onClick={() =>
                        onChallengeNextStage(session, nextChallengeLevel)
                      }
                    >
                      {nextChallengeLabel} 단계 도전하기 →
                    </button>
                  )}
                  {anotherCluster && (
                    <button
                      type="button"
                      className="v2-btn-secondary"
                      onClick={() => onSelectClusterToStart(anotherCluster)}
                    >
                      다른 개념 복습하기
                    </button>
                  )}
                  <button
                    type="button"
                    className="v2-btn-secondary"
                    onClick={() => onNavigateTab('learning')}
                  >
                    오늘 학습 종료하기
                  </button>
                </div>
              </div>
            )}

            <div ref={chatEndRef} />
          </div>

          {/* 세로형 선택 답변 버튼 (최신 질문과 동기화) */}
          {!isInitializing && !isSending && stackedChoices.length > 0 && (
            <div className="v2-stacked-choices">
              {stackedChoices.map((choice) => (
                <button
                  key={choice}
                  type="button"
                  className="v2-choice-card-btn"
                  onClick={() => handleSend(choice)}
                >
                  {choice}
                </button>
              ))}
            </div>
          )}

          {/* 하단 자유 입력창 */}
          <form
            className="v2-chat-input-bar"
            onSubmit={(e) => {
              e.preventDefault();
              handleSend(inputValue);
            }}
          >
            <input
              type="text"
              className="v2-chat-input"
              placeholder={
                session.status === '평가 통과'
                  ? '추가로 궁금한 점을 질문할 수 있어요.'
                  : '직접 답변을 입력해도 좋아요.'
              }
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              disabled={isSending || isInitializing}
            />
            <button
              type="submit"
              className="v2-chat-send-btn"
              disabled={!inputValue.trim() || isSending || isInitializing}
              aria-label="답변 전송"
            >
              <SendIcon size={17} />
            </button>
          </form>
        </div>

        {/* 우측 접이식 참고 패널 (관련 선지 & 검증된 해설) */}
        {showRefPanel && (
          <aside className="v2-ref-panel" aria-label="관련 선지 및 해설">
            <div className="v2-ref-panel-head">
              <h2>체크한 선지 및 해설</h2>
              <button
                type="button"
                className="v2-modal-close"
                onClick={() => setShowRefPanel(false)}
                aria-label="패널 닫기"
              >
                ✕
              </button>
            </div>

            <div className="v2-ref-list">
              {relatedOptions.map((opt) => (
                <div key={opt.optionId} className="v2-ref-item">
                  <div className="v2-ref-meta">
                    <span>
                      {opt.questionNumber}번 {CIRCLE_NUMS[opt.optionNumber - 1]}
                    </span>
                    <span
                      className={`v2-ox-badge ${
                        opt.correctJudgment ? 'is-o' : 'is-x'
                      }`}
                    >
                      {opt.correctJudgment ? 'O' : 'X'}
                    </span>
                  </div>
                  <p className="v2-ref-text">{opt.optionText}</p>
                  <p className="v2-ref-exp">{opt.explanation}</p>
                  {(opt.questionWrongRate !== undefined ||
                    opt.optionChoiceRate !== undefined) && (
                    <div className="v2-ref-stats">
                      {opt.questionWrongRate !== undefined && (
                        <span>문항 오답률 {opt.questionWrongRate}%</span>
                      )}
                      {opt.optionChoiceRate !== undefined && (
                        <span>선지 선택률 {opt.optionChoiceRate}%</span>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
