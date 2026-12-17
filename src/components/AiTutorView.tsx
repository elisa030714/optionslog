/**
 * @file src/components/AiTutorView.tsx
 * @description [5-3. AI 복습 (AI Tutor)]
 * ChatGPT와 같은 대화형 인터페이스를 중심으로:
 * - 현재 복습 중인 개념, Bloom 단계(기억·이해·적용), 스캐폴딩 강도 표시
 * - 한 번에 하나의 핵심 질문 + 선택형/자유형 응답 + '모르겠어요', '힌트 주세요' 빠른 버튼
 * - 대화 중간 인터랙티브 퀴즈(OX / 용어 선택 / Self-teaching / 유사 기출)
 * - 우측 접이식 보조 패널(모바일 토글): 관련 선지 원문, 오답률/선택률, 검증된 해설 근거
 * - 목표 도달 시 학습 완료 카드 및 Bloom Mastery Map 자동 반영
 */

import { useEffect, useRef, useState } from 'react';
import type {
  BloomLevel,
  ConceptCluster,
  MainNavTab,
  OmrOptionData,
  TutorMessage,
  TutorSessionState,
} from '../types/omr';
import { getOmrOptionById } from '../utils/omrStorage';
import { processTutorTurn } from '../services/tutorEngine';
import {
  ArrowRightIcon,
  BookOpenIcon,
  CheckCircleIcon,
  SendIcon,
  SparklesIcon,
} from './Icons';

interface AiTutorViewProps {
  session: TutorSessionState | null;
  clusters: ConceptCluster[];
  analyzeMode: 'mock' | 'api';
  onSelectClusterToStart: (cluster: ConceptCluster) => void;
  onUpdateSession: (
    updated: TutorSessionState,
    evaluationPassed?: boolean
  ) => void;
  onNavigateTab: (tab: MainNavTab) => void;
}

const CIRCLE_NUMS = ['①', '②', '③', '④', '⑤'];

const BLOOM_LABELS: Record<Exclude<BloomLevel, 'unknown'>, string> = {
  remember: 'Level 1 · 기억 (Remember)',
  understand: 'Level 2 · 이해 (Understand)',
  apply: 'Level 3 · 적용 (Apply)',
};

export function AiTutorView({
  session,
  clusters,
  analyzeMode,
  onSelectClusterToStart,
  onUpdateSession,
  onNavigateTab,
}: AiTutorViewProps) {
  const [inputText, setInputText] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isRefOpen, setIsRefOpen] = useState(false);
  const [showExpMap, setShowExpMap] = useState<Record<string, boolean>>({});
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [session?.messages.length, isLoading]);

  if (!session) {
    return (
      <div className="v2-page-wrap">
        <div className="v2-empty-tutor-card">
          <SparklesIcon size={28} />
          <h2>복습할 개념을 선택해 주세요</h2>
          <p>
            오답을 등록한 뒤 개념을 선택하면, 기억·이해·적용 단계에 맞춘 1:1 AI 복습 대화가 시작됩니다.
          </p>
          {clusters.length > 0 ? (
            <div className="v2-pick-cluster-list">
              {clusters.slice(0, 4).map((c) => (
                <button
                  key={c.conceptName}
                  type="button"
                  className="v2-priority-row-btn"
                  onClick={() => onSelectClusterToStart(c)}
                >
                  <span className="v2-priority-row-name">{c.conceptName}</span>
                  <span className="v2-priority-row-meta">
                    {c.selectedCount}개 선지 · 복습 시작 ›
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <button
              type="button"
              className="v2-btn-primary"
              onClick={() => onNavigateTab('log')}
            >
              <span>오답 등록하러 가기</span>
              <ArrowRightIcon size={16} />
            </button>
          )}
        </div>
      </div>
    );
  }

  const relatedOptions = session.relatedOptionIds
    .map((id) => getOmrOptionById(id))
    .filter((o): o is OmrOptionData => Boolean(o));

  const lastAiMsg = [...session.messages]
    .reverse()
    .find((m) => m.sender === 'ai');
  const lastMeta = lastAiMsg?.turnMeta;

  const handleSendReply = async (textToSend?: string) => {
    const clean = (textToSend ?? inputText).trim();
    if (!clean || isLoading) return;

    const studentMsg: TutorMessage = {
      id: `msg_stu_${Date.now()}`,
      sender: 'student',
      text: clean,
      timestamp: new Date().toLocaleTimeString('ko-KR', {
        hour: '2-digit',
        minute: '2-digit',
      }),
    };

    const nextMessages = [...session.messages, studentMsg];
    const optimisticSession: TutorSessionState = {
      ...session,
      messages: nextMessages,
      updatedAt: new Date().toISOString(),
    };
    onUpdateSession(optimisticSession);

    if (!textToSend) setInputText('');
    setIsLoading(true);

    try {
      const turnRes = await processTutorTurn({
        session: optimisticSession,
        userMessage: clean,
        mode: analyzeMode,
      });

      const aiMsg: TutorMessage = {
        id: `msg_ai_${Date.now()}`,
        sender: 'ai',
        text: turnRes.message,
        timestamp: new Date().toLocaleTimeString('ko-KR', {
          hour: '2-digit',
          minute: '2-digit',
        }),
        turnMeta: {
          bloomLevel: turnRes.bloomLevel,
          diagnosisReason: turnRes.diagnosisReason,
          supportType: turnRes.supportType,
          scaffoldingIntensity: turnRes.scaffoldingIntensity,
          quickReplies: turnRes.quickReplies,
          interactiveActivity: turnRes.interactiveActivity,
          nextAction: turnRes.nextAction,
          evaluationResult: turnRes.evaluationResult,
          isCompleted: turnRes.isCompleted,
          isMock: turnRes.isMock,
        },
      };

      const nextStatus = turnRes.isCompleted
        ? '평가 통과'
        : turnRes.evaluationResult && !turnRes.evaluationResult.passed
        ? '학습 필요'
        : '학습 중';

      const finalSession: TutorSessionState = {
        ...optimisticSession,
        currentBloomLevel: turnRes.bloomLevel,
        scaffoldingIntensity: turnRes.scaffoldingIntensity,
        messages: [...nextMessages, aiMsg],
        status: nextStatus,
        finalEvaluationNote: turnRes.evaluationResult
          ? `${turnRes.evaluationResult.wellUnderstood} (${turnRes.evaluationResult.toSupplement})`
          : optimisticSession.finalEvaluationNote,
        updatedAt: new Date().toISOString(),
      };

      onUpdateSession(
        finalSession,
        turnRes.evaluationResult ? turnRes.evaluationResult.passed : undefined
      );
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="v2-tutor-layout">
      {/* 중앙 대화형 튜터 영역 */}
      <div className="v2-tutor-main">
        {/* 상단 현재 학습 상태 바 */}
        <header className="v2-tutor-topbar">
          <div className="v2-tutor-top-left">
            <span className="v2-bloom-pill">
              {BLOOM_LABELS[session.currentBloomLevel]}
            </span>
            <h1 className="v2-tutor-concept-title">{session.conceptName}</h1>
            <span className="v2-scaffold-pill">
              지원 강도:{' '}
              {session.scaffoldingIntensity === 'high'
                ? '높음 (자세한 힌트)'
                : session.scaffoldingIntensity === 'medium'
                ? '보통 (유도 질문)'
                : '낮음 (독립 해결)'}
            </span>
          </div>

          <button
            type="button"
            className="v2-btn-outline-sm"
            onClick={() => setIsRefOpen((prev) => !prev)}
          >
            <BookOpenIcon size={15} />
            <span>
              {isRefOpen
                ? '선지·해설 패널 닫기'
                : `연결 선지·해설 보기 (${relatedOptions.length})`}
            </span>
          </button>
        </header>

        {/* 대화 메시지 스크롤 영역 */}
        <div className="v2-chat-scroll">
          {session.messages.map((msg) => (
            <div
              key={msg.id}
              className={`v2-msg-row ${
                msg.sender === 'student' ? 'row-student' : 'row-ai'
              }`}
            >
              {msg.sender === 'ai' && (
                <div className="v2-ai-avatar">
                  <SparklesIcon size={16} />
                </div>
              )}

              <div
                className={`v2-msg-bubble ${
                  msg.sender === 'student' ? 'bubble-student' : 'bubble-ai'
                }`}
              >
                {msg.sender === 'ai' && msg.turnMeta?.isMock && (
                  <div className="v2-mock-caption">
                    데모용 Mock 튜터 (GPT API 미연결 시 작동)
                  </div>
                )}

                <div className="v2-msg-text">
                  {msg.text.split('\n').map((line, idx) => (
                    <p key={idx}>{line}</p>
                  ))}
                </div>

                {/* 인라인 인터랙티브 퀴즈 / Self-teaching / 유사 기출 카드 */}
                {msg.sender === 'ai' && msg.turnMeta?.interactiveActivity && (
                  <div className="v2-inline-activity-card">
                    <div className="v2-activity-head">
                      <span className="v2-activity-type">
                        {msg.turnMeta.interactiveActivity.type === 'ox_quiz'
                          ? 'OX 개념 확인'
                          : msg.turnMeta.interactiveActivity.type ===
                            'transfer_option'
                          ? '유사 기출 선지 적용'
                          : msg.turnMeta.interactiveActivity.type ===
                            'self_teaching'
                          ? 'Self-teaching (내가 선생님 되어 설명하기)'
                          : '핵심 개념 선택'}
                      </span>
                      {msg.turnMeta.interactiveActivity.sourceLabel && (
                        <span className="v2-activity-source">
                          {msg.turnMeta.interactiveActivity.sourceLabel}
                        </span>
                      )}
                    </div>
                    <p className="v2-activity-prompt">
                      "{msg.turnMeta.interactiveActivity.prompt}"
                    </p>
                  </div>
                )}

                {/* 평가 결과 피드백 박스 */}
                {msg.sender === 'ai' && msg.turnMeta?.evaluationResult && (
                  <div
                    className={`v2-eval-box ${
                      msg.turnMeta.evaluationResult.passed
                        ? 'eval-pass'
                        : 'eval-retry'
                    }`}
                  >
                    <div>
                      <strong>잘 이해한 점:</strong>{' '}
                      {msg.turnMeta.evaluationResult.wellUnderstood}
                    </div>
                    <div>
                      <strong>보완할 점:</strong>{' '}
                      {msg.turnMeta.evaluationResult.toSupplement}
                    </div>
                  </div>
                )}

                {/* 목표 도달 시 학습 완료 카드 */}
                {msg.sender === 'ai' && msg.turnMeta?.isCompleted && (
                  <div className="v2-complete-card">
                    <div className="v2-complete-title">
                      <CheckCircleIcon size={18} />
                      <span>
                        목표 도달! '{session.conceptName}' 복습이 학습 기록에 저장되었습니다.
                      </span>
                    </div>
                    <div className="v2-complete-actions">
                      <button
                        type="button"
                        className="v2-btn-primary-sm"
                        onClick={() => onNavigateTab('learning')}
                      >
                        학습 기록 (Mastery Map) 확인 →
                      </button>
                      <button
                        type="button"
                        className="v2-btn-outline-sm"
                        onClick={() => onNavigateTab('home')}
                      >
                        홈으로 돌아가기
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ))}

          {isLoading && (
            <div className="v2-msg-row row-ai">
              <div className="v2-ai-avatar">
                <SparklesIcon size={16} />
              </div>
              <div className="v2-msg-bubble bubble-ai v2-loading-bubble">
                응답을 분석해 다음 질문을 준비하고 있어요...
              </div>
            </div>
          )}
          <div ref={chatEndRef} />
        </div>

        {/* 빠른 선택형 응답 + 자유 입력창 */}
        {session.status !== '평가 통과' && (
          <div className="v2-chat-composer">
            {lastMeta?.quickReplies && lastMeta.quickReplies.length > 0 && (
              <div className="v2-quick-replies-row">
                {lastMeta.quickReplies.map((qr, i) => (
                  <button
                    key={i}
                    type="button"
                    className="v2-quick-chip"
                    disabled={isLoading}
                    onClick={() => handleSendReply(qr)}
                  >
                    {qr}
                  </button>
                ))}
              </div>
            )}

            <form
              className="v2-chat-form"
              onSubmit={(e) => {
                e.preventDefault();
                handleSendReply();
              }}
            >
              <input
                type="text"
                className="v2-chat-input"
                placeholder="생각한 내용을 짧게 입력하거나 위 선택지를 눌러보세요..."
                value={inputText}
                disabled={isLoading}
                onChange={(e) => setInputText(e.target.value)}
              />
              <button
                type="submit"
                className="v2-btn-primary"
                disabled={isLoading || !inputText.trim()}
              >
                <SendIcon size={16} />
                <span>전송</span>
              </button>
            </form>
          </div>
        )}
      </div>

      {/* 우측 접이식 참고 패널 (연결된 선지 원문·오답률·검증 해설) */}
      {isRefOpen && (
        <aside className="v2-tutor-ref-panel">
          <div className="v2-ref-panel-head">
            <h3>연결된 선지 및 해설 근거</h3>
            <button
              type="button"
              className="v2-btn-ghost"
              onClick={() => setIsRefOpen(false)}
            >
              닫기
            </button>
          </div>

          <div className="v2-ref-options-list">
            {relatedOptions.map((opt) => {
              const isExpOpen = Boolean(showExpMap[opt.optionId]);
              return (
                <div key={opt.optionId} className="v2-ref-option-card">
                  <div className="v2-ref-meta-row">
                    <span className="v2-q-chip">
                      {opt.questionNumber}번 {CIRCLE_NUMS[opt.optionNumber - 1]}
                    </span>
                    {opt.questionWrongRate !== undefined && (
                      <span className="v2-rate-badge">
                        오답률 {opt.questionWrongRate}%
                      </span>
                    )}
                    {opt.optionChoiceRate !== undefined && (
                      <span className="v2-rate-badge">
                        선택률 {opt.optionChoiceRate}%
                      </span>
                    )}
                  </div>
                  <p className="v2-ref-opt-text">"{opt.optionText}"</p>
                  <button
                    type="button"
                    className="v2-link-btn"
                    onClick={() =>
                      setShowExpMap((prev) => ({
                        ...prev,
                        [opt.optionId]: !prev[opt.optionId],
                      }))
                    }
                  >
                    {isExpOpen ? '▲ 해설 접기' : '▼ 정답 및 해설 보기'}
                  </button>
                  {isExpOpen && (
                    <div className="v2-ref-exp-box">
                      <div>
                        <strong>판단:</strong>{' '}
                        {opt.correctJudgment ? '옳은 선지 (O)' : '틀린 선지 (X)'}
                      </div>
                      <p>{opt.explanation}</p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </aside>
      )}
    </div>
  );
}

