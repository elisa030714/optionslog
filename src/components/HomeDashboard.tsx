/**
 * @file src/components/HomeDashboard.tsx
 * @description [5-1. 홈 (Dashboard)]
 * 디자인 레퍼런스(깔끔한 블루 추천 카드 + 2단 요약 지표 + 우선 복습 개념 TOP 3)를 반영한 홈 화면입니다.
 */

import type {
  ConceptBloomProgress,
  ConceptCluster,
  MainNavTab,
  TutorSessionState,
} from '../types/omr';
import { ArrowRightIcon, CheckCircleIcon, EditIcon } from './Icons';

interface HomeDashboardProps {
  clusters: ConceptCluster[];
  masteryMap: Record<string, ConceptBloomProgress>;
  sessionsMap: Record<string, TutorSessionState>;
  onStartTutorForCluster: (cluster: ConceptCluster) => void;
  onNavigateTab: (tab: MainNavTab) => void;
  onLoadDemoSelections: () => void;
}

export function HomeDashboard({
  clusters,
  masteryMap,
  sessionsMap,
  onStartTutorForCluster,
  onNavigateTab,
  onLoadDemoSelections,
}: HomeDashboardProps) {
  const masteryList = Object.values(masteryMap);
  const completedCount = masteryList.filter(
    (m) =>
      m.remember === '평가 통과' ||
      m.understand === '평가 통과' ||
      m.apply === '평가 통과'
  ).length;

  const pendingClusters = clusters.filter((c) => {
    const sess = Object.values(sessionsMap).find(
      (s) => s.conceptName === c.conceptName
    );
    return sess?.status !== '평가 통과';
  });

  const topCluster = pendingClusters[0] ?? clusters[0];
  const top3Clusters = clusters.slice(0, 3);
  const recentSessions = Object.values(sessionsMap)
    .sort(
      (a, b) =>
        new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    )
    .slice(0, 3);

  return (
    <div className="v2-page-wrap">
      <header className="v2-dash-header">
        <div>
          <p className="v2-eyebrow">
            나의 학습 대시보드 · 오늘도 한 개념씩, 확실하게.
          </p>
          <h1 className="v2-dash-title">오늘은 무엇을 복습할까요?</h1>
        </div>
        <button
          type="button"
          className="v2-btn-outline"
          onClick={() => onNavigateTab('log')}
        >
          <EditIcon size={15} />
          <span>새로운 오답 등록</span>
        </button>
      </header>

      {/* 오늘의 추천 학습 블루 히어로 카드 (#4263EB) */}
      {topCluster ? (
        <section className="v2-hero-recommend-card">
          <div className="v2-hero-label">오늘의 추천 학습</div>
          <h2 className="v2-hero-concept-title">{topCluster.conceptName}</h2>
          <p className="v2-hero-sub">
            {topCluster.recommendationReason} (연결된 헷갈린 선지{' '}
            {topCluster.selectedCount}개)
          </p>
          <div className="v2-hero-actions">
            <button
              type="button"
              className="v2-btn-white-primary"
              onClick={() => onStartTutorForCluster(topCluster)}
            >
              <span>복습 시작</span>
              <ArrowRightIcon size={16} />
            </button>
          </div>
        </section>
      ) : (
        <section className="v2-hero-recommend-card">
          <div className="v2-hero-label">시작하기</div>
          <h2 className="v2-hero-concept-title">
            헷갈린 모의고사 선지를 등록해 보세요
          </h2>
          <p className="v2-hero-sub">
            문항에서 헷갈렸던 선지를 체크하면 AI가 공통 개념을 묶고 맞춤형 복습을 시작합니다.
          </p>
          <div className="v2-hero-actions">
            <button
              type="button"
              className="v2-btn-white-primary"
              onClick={() => onNavigateTab('log')}
            >
              <span>새로운 오답 등록</span>
              <ArrowRightIcon size={16} />
            </button>
            <button
              type="button"
              className="v2-btn-white-ghost"
              onClick={onLoadDemoSelections}
            >
              시연용 예시 오답 불러오기
            </button>
          </div>
        </section>
      )}

      {/* 2단 요약 통계 카드 */}
      <section className="v2-stats-two-col">
        <div className="v2-stat-card">
          <span className="v2-stat-label">복습 대기</span>
          <strong className="v2-stat-number">{pendingClusters.length}개</strong>
        </div>
        <div className="v2-stat-card">
          <span className="v2-stat-label">학습 목표 도달</span>
          <strong className="v2-stat-number">{completedCount}개</strong>
        </div>
      </section>

      {/* 우선 복습 개념 TOP 3 */}
      <section className="v2-list-section">
        <div className="v2-section-title-row">
          <h3 className="v2-section-heading">우선 복습 개념</h3>
          {clusters.length > 0 && (
            <button
              type="button"
              className="v2-link-btn"
              onClick={() => onNavigateTab('log')}
            >
              오답 목록 수정
            </button>
          )}
        </div>

        {top3Clusters.length === 0 ? (
          <div className="v2-empty-row">
            등록된 오답이 없습니다. '새로운 오답 등록'에서 선지를 체크해 주세요.
          </div>
        ) : (
          <div className="v2-priority-list">
            {top3Clusters.map((c) => (
              <button
                key={c.conceptName}
                type="button"
                className="v2-priority-row-btn"
                onClick={() => onStartTutorForCluster(c)}
              >
                <span className="v2-priority-row-name">{c.conceptName}</span>
                <span className="v2-priority-row-meta">
                  {c.selectedCount}개 선지 ›
                </span>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* 최근 학습 기록 */}
      {recentSessions.length > 0 && (
        <section className="v2-list-section">
          <div className="v2-section-title-row">
            <h3 className="v2-section-heading">최근 학습 기록</h3>
            <button
              type="button"
              className="v2-link-btn"
              onClick={() => onNavigateTab('learning')}
            >
              전체 학습 기록 보기 ›
            </button>
          </div>
          <div className="v2-recent-cards">
            {recentSessions.map((sess) => (
              <div key={sess.sessionId} className="v2-recent-item">
                <div className="v2-recent-left">
                  <span
                    className={`v2-status-tag ${
                      sess.status === '평가 통과'
                        ? 'tag-success'
                        : 'tag-progress'
                    }`}
                  >
                    {sess.status === '평가 통과' && (
                      <CheckCircleIcon size={13} />
                    )}
                    <span>{sess.status}</span>
                  </span>
                  <strong>{sess.conceptName}</strong>
                </div>
                <span className="v2-recent-date">
                  {new Date(sess.updatedAt).toLocaleDateString('ko-KR')}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

