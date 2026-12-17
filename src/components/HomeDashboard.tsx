/**
 * @file src/components/HomeDashboard.tsx
 * @description 선지로그 2.0 홈(Dashboard) 화면
 * Mockup 1 기준: 생활과 윤리 · 나의 학습 대시보드 / 헷갈림을 이해로. / 오늘의 추천 복습 히어로 카드 /
 * 3열 상태 카드(복습 대기 · 학습 중 · 복습 완료) / 선지로그 학습 방법 3단계 가이드
 */

import type {
  ConceptBloomProgress,
  ConceptCluster,
  MainNavTab,
  TutorSessionState,
} from '../types/omr';
import {
  BookOpenIcon,
  CheckCircleIcon,
  EditIcon,
  FileTextIcon,
  MessageSquareIcon,
} from './Icons';

interface HomeDashboardProps {
  clusters: ConceptCluster[];
  masteryMap: Record<string, ConceptBloomProgress>;
  sessionsMap: Record<string, TutorSessionState>;
  onStartTutorForCluster: (cluster: ConceptCluster) => void;
  onNavigateTab: (tab: MainNavTab) => void;
}

export function HomeDashboard({
  clusters,
  masteryMap,
  sessionsMap,
  onStartTutorForCluster,
  onNavigateTab,
}: HomeDashboardProps) {
  const sessionValues = Object.values(sessionsMap);

  const isConceptCompleted = (conceptName: string) => {
    const mastery = masteryMap[conceptName];
    if (
      mastery &&
      (mastery.remember === '평가 통과' ||
        mastery.understand === '평가 통과' ||
        mastery.apply === '평가 통과')
    ) {
      return true;
    }
    return sessionValues.some(
      (s) => s.conceptName === conceptName && s.status === '평가 통과'
    );
  };

  const isConceptInProgress = (conceptName: string) => {
    if (isConceptCompleted(conceptName)) return false;
    return sessionValues.some(
      (s) => s.conceptName === conceptName && s.status === '학습 중'
    );
  };

  const completedCount = clusters.filter((c) =>
    isConceptCompleted(c.conceptName)
  ).length;
  const inProgressCount = clusters.filter((c) =>
    isConceptInProgress(c.conceptName)
  ).length;
  const waitingCount = Math.max(
    0,
    clusters.length - completedCount - inProgressCount
  );

  // 오늘의 추천 복습 개념 (완료되지 않은 최우선 순위 개념 우선)
  const recommendedCluster =
    clusters.find((c) => !isConceptCompleted(c.conceptName)) ?? clusters[0];

  const hasRecommendation = Boolean(recommendedCluster);

  return (
    <div className="v2-page-container">
      {/* 상단 인사말 */}
      <header className="v2-page-header">
        <p className="v2-eyebrow">
          생활과 윤리 · Bloom&apos;s Taxonomy 기반 AI 맞춤 복습
        </p>
        <h1 className="v2-page-title">헷갈림을 이해로.</h1>
        <p className="v2-page-subtitle">
          헷갈린 선지를 모아 나에게 필요한 개념만 복습해요.
        </p>
      </header>

      {/* 오늘의 추천 복습 히어로 카드 */}
      <section
        className="v2-hero-card v2-hero-card--split"
        aria-label="오늘의 추천 복습"
      >
        <div className="v2-hero-left">
          <div className="v2-hero-label">오늘의 추천 복습</div>
          {hasRecommendation && recommendedCluster ? (
            <>
              <h2 className="v2-hero-title">{recommendedCluster.conceptName}</h2>
              <p className="v2-hero-desc">
                관련 선지 {recommendedCluster.selectedCount}개에서 헷갈림이 발견됐어요.
              </p>
              <div className="v2-hero-actions">
                <button
                  type="button"
                  className="v2-btn-white"
                  onClick={() => onStartTutorForCluster(recommendedCluster)}
                >
                  AI 복습 시작하기 →
                </button>
                <button
                  type="button"
                  className="v2-btn-hero-outline"
                  onClick={() => onNavigateTab('log')}
                >
                  새로운 오답 등록
                </button>
              </div>
            </>
          ) : (
            <>
              <h2 className="v2-hero-title">헷갈린 선지를 먼저 등록해 보세요</h2>
              <p className="v2-hero-desc">
                모의고사에서 헷갈렸던 선지를 체크하면 AI가 복습 개념을 정리해 드려요.
              </p>
              <div className="v2-hero-actions">
                <button
                  type="button"
                  className="v2-btn-white"
                  onClick={() => onNavigateTab('log')}
                >
                  오답 등록 시작하기 →
                </button>
              </div>
            </>
          )}
        </div>

        <div className="v2-hero-chart" aria-hidden="true">
          <svg
            width="108"
            height="84"
            viewBox="0 0 108 84"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <rect
              x="6"
              y="44"
              width="24"
              height="34"
              rx="7"
              fill="rgba(255,255,255,0.42)"
            />
            <rect
              x="42"
              y="26"
              width="24"
              height="52"
              rx="7"
              fill="rgba(255,255,255,0.68)"
            />
            <rect
              x="78"
              y="10"
              width="24"
              height="68"
              rx="7"
              fill="#FFFFFF"
            />
          </svg>
        </div>
      </section>

      {/* 3열 핵심 학습 상태 카드 */}
      <section className="v2-stat-row-3" aria-label="복습 진행 현황">
        <div className="v2-stat-card-icon">
          <div className="v2-stat-icon-box">
            <BookOpenIcon size={18} />
          </div>
          <div className="v2-stat-value">{waitingCount}개</div>
          <div className="v2-stat-label">복습 대기</div>
        </div>

        <div className="v2-stat-card-icon">
          <div className="v2-stat-icon-box">
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="12" cy="12" r="10" />
              <polyline points="12 6 12 12 16 14" />
            </svg>
          </div>
          <div className="v2-stat-value">{inProgressCount}개</div>
          <div className="v2-stat-label">학습 중</div>
        </div>

        <div className="v2-stat-card-icon">
          <div className="v2-stat-icon-box">
            <CheckCircleIcon size={18} />
          </div>
          <div className="v2-stat-value">{completedCount}개</div>
          <div className="v2-stat-label">복습 완료</div>
        </div>
      </section>

      {/* 우선 복습 개념 목록 */}
      {clusters.length > 0 && (
        <section className="v2-card v2-priority-card" aria-label="우선 복습 개념">
          <div className="v2-priority-head">
            <h2 className="v2-section-title">우선 복습 개념</h2>
            <button
              type="button"
              className="v2-link-muted"
              onClick={() => onNavigateTab('log')}
            >
              오답 더 등록하기 →
            </button>
          </div>
          <div className="v2-priority-list">
            {clusters.slice(0, 4).map((c) => {
              const done = isConceptCompleted(c.conceptName);
              const inProgress = isConceptInProgress(c.conceptName);
              return (
                <button
                  key={c.conceptName}
                  type="button"
                  className="v2-priority-row"
                  onClick={() => onStartTutorForCluster(c)}
                >
                  <div className="v2-priority-left">
                    <span className="v2-priority-name">{c.conceptName}</span>
                    {done ? (
                      <span className="v2-priority-badge is-done">평가 통과</span>
                    ) : inProgress ? (
                      <span className="v2-priority-badge is-progress">
                        학습 중
                      </span>
                    ) : (
                      <span className="v2-priority-badge is-wait">복습 대기</span>
                    )}
                  </div>
                  <span className="v2-priority-right">
                    {inProgress
                      ? '이어서 복습하기 ›'
                      : `${c.selectedCount}개 선지 ›`}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* 선지로그 학습 방법 3단계 가이드 */}
      <section className="v2-card v2-guide-card" aria-label="선지로그 학습 방법">
        <h2 className="v2-section-title">선지로그 학습 방법</h2>
        <div className="v2-guide-steps">
          <button
            type="button"
            className="v2-guide-step"
            onClick={() => onNavigateTab('log')}
          >
            <div className="v2-guide-icon-box">
              <EditIcon size={20} />
            </div>
            <span className="v2-guide-step-title">선지 선택</span>
          </button>

          <span className="v2-guide-arrow" aria-hidden="true">
            ›
          </span>

          <button
            type="button"
            className="v2-guide-step"
            onClick={() =>
              recommendedCluster
                ? onStartTutorForCluster(recommendedCluster)
                : onNavigateTab('tutor')
            }
          >
            <div className="v2-guide-icon-box">
              <MessageSquareIcon size={20} />
            </div>
            <span className="v2-guide-step-title">AI 맞춤 복습</span>
          </button>

          <span className="v2-guide-arrow" aria-hidden="true">
            ›
          </span>

          <button
            type="button"
            className="v2-guide-step"
            onClick={() => onNavigateTab('learning')}
          >
            <div className="v2-guide-icon-box">
              <FileTextIcon size={20} />
            </div>
            <span className="v2-guide-step-title">이해도 확인</span>
          </button>
        </div>
      </section>
    </div>
  );
}
