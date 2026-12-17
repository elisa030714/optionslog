/**
 * @file src/components/MyLearningView.tsx
 * @description [5-4. 학습 기록 (My Learning)]
 * - Bloom Mastery Map: 행(사상가/핵심 개념) × 열(기억 · 이해 · 적용)
 * - 4가지 상태(미평가 / 학습 필요 / 학습 중 / 평가 통과)를 아이콘과 텍스트로 병행 표시
 * - 상위 단계 통과 시 하위 단계 자동 통과 처리 금지
 * - 최초 진단과 재평가 결과 비교, 다음 학습 목표 및 추천 활동 제공
 */

import type {
  ConceptBloomProgress,
  ConceptCluster,
  MasteryStatus,
  TutorSessionState,
} from '../types/omr';
import {
  AlertCircleIcon,
  ArrowRightIcon,
  CheckCircleIcon,
  HelpCircleIcon,
  RefreshIcon,
} from './Icons';

interface MyLearningViewProps {
  masteryMap: Record<string, ConceptBloomProgress>;
  sessionsMap: Record<string, TutorSessionState>;
  clusters: ConceptCluster[];
  onStartTutorForCluster: (cluster: ConceptCluster) => void;
  onResumeSession: (session: TutorSessionState) => void;
}

function MasteryStatusCell({ status }: { status: MasteryStatus }) {
  const icon =
    status === '평가 통과' ? (
      <CheckCircleIcon size={14} />
    ) : status === '학습 필요' ? (
      <AlertCircleIcon size={14} />
    ) : status === '학습 중' ? (
      <RefreshIcon size={14} />
    ) : (
      <HelpCircleIcon size={14} />
    );

  const cls =
    status === '평가 통과'
      ? 'cell-pass'
      : status === '학습 필요'
      ? 'cell-need'
      : status === '학습 중'
      ? 'cell-progress'
      : 'cell-untested';

  return (
    <span className={`v2-mastery-pill ${cls}`}>
      {icon}
      <span>{status}</span>
    </span>
  );
}

export function MyLearningView({
  masteryMap,
  sessionsMap,
  clusters,
  onStartTutorForCluster,
  onResumeSession,
}: MyLearningViewProps) {
  const sessionsList = Object.values(sessionsMap).sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
  );

  // Mastery Map 행 구성: masteryMap에 기록된 개념 + 등록된 clusters 합집합
  const conceptNames = Array.from(
    new Set([
      ...Object.keys(masteryMap),
      ...clusters.map((c) => c.conceptName),
    ])
  );

  return (
    <div className="v2-page-wrap">
      <header className="v2-page-header">
        <div>
          <p className="v2-eyebrow">학습 기록 · Bloom Mastery Map</p>
          <h1 className="v2-page-title">개념별 이해 수준과 학습 이력</h1>
        </div>
      </header>

      {/* 1. Bloom Mastery Map (개념 × 기억·이해·적용) */}
      <section className="v2-card">
        <div className="v2-card-head-row">
          <h2 className="v2-card-title">개념별 학습 지도 (Bloom Mastery Map)</h2>
          <span className="v2-card-sub">
            실제 진단·재평가 결과만 반영됩니다 (상위 단계 통과 시 하위 단계 자동 통과 없음)
          </span>
        </div>

        {conceptNames.length === 0 ? (
          <div className="v2-empty-row">
            아직 등록된 개념이 없습니다. '오답 등록'에서 헷갈린 선지를 체크해 보세요.
          </div>
        ) : (
          <div className="v2-mastery-table-wrap">
            <table className="v2-mastery-table">
              <thead>
                <tr>
                  <th>사상가 / 핵심 개념</th>
                  <th>기억 (Remember)</th>
                  <th>이해 (Understand)</th>
                  <th>적용 (Apply)</th>
                  <th>다음 학습 목표</th>
                </tr>
              </thead>
              <tbody>
                {conceptNames.map((name) => {
                  const row: ConceptBloomProgress = masteryMap[name] ?? {
                    conceptName: name,
                    remember: '미평가',
                    understand: '미평가',
                    apply: '미평가',
                    initialDiagnosis: '평가 전',
                    latestResultSummary: '복습 대기 중',
                    recommendedNextGoal: 'AI 복습 시작하기',
                    updatedAt: '',
                  };
                  const matchedCluster = clusters.find(
                    (c) => c.conceptName === name
                  );

                  return (
                    <tr key={name}>
                      <td className="v2-mastery-concept-cell">
                        <strong>{name}</strong>
                      </td>
                      <td>
                        <MasteryStatusCell status={row.remember} />
                      </td>
                      <td>
                        <MasteryStatusCell status={row.understand} />
                      </td>
                      <td>
                        <MasteryStatusCell status={row.apply} />
                      </td>
                      <td className="v2-mastery-goal-cell">
                        <span>{row.recommendedNextGoal}</span>
                        {matchedCluster && (
                          <button
                            type="button"
                            className="v2-link-btn"
                            onClick={() =>
                              onStartTutorForCluster(matchedCluster)
                            }
                          >
                            복습하기 →
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 2. 최초 진단 vs 재평가 결과 비교 및 최근 학습 이력 */}
      <section className="v2-card">
        <div className="v2-card-head-row">
          <h2 className="v2-card-title">
            최근 AI 복습 이력 (최초 진단 ↔ 재평가 비교)
          </h2>
        </div>

        {sessionsList.length === 0 ? (
          <div className="v2-empty-row">
            진행한 AI 복습 대화가 아직 없습니다.
          </div>
        ) : (
          <div className="v2-history-cards">
            {sessionsList.map((sess) => (
              <article key={sess.sessionId} className="v2-history-card">
                <div className="v2-history-top">
                  <div className="v2-history-title-group">
                    <MasteryStatusCell status={sess.status} />
                    <strong>{sess.conceptName}</strong>
                    <span className="v2-bloom-mini">
                      {sess.currentBloomLevel === 'remember'
                        ? '기억'
                        : sess.currentBloomLevel === 'understand'
                        ? '이해'
                        : '적용'}{' '}
                      단계
                    </span>
                  </div>
                  <span className="v2-recent-date">
                    {new Date(sess.updatedAt).toLocaleDateString('ko-KR')}
                  </span>
                </div>

                <div className="v2-compare-before-after">
                  <div className="v2-ba-box">
                    <span className="v2-ba-label">최초 진단</span>
                    <p>{sess.initialDiagnosisNote}</p>
                  </div>
                  <div className="v2-ba-box">
                    <span className="v2-ba-label">재평가 결과</span>
                    <p>
                      {sess.finalEvaluationNote ??
                        '아직 재평가 전입니다 (대화 이어하기 가능).'}
                    </p>
                  </div>
                </div>

                <div className="v2-history-actions">
                  <button
                    type="button"
                    className="v2-btn-outline-sm"
                    onClick={() => onResumeSession(sess)}
                  >
                    <span>
                      {sess.status === '평가 통과'
                        ? '복습 대화 다시 보기'
                        : '복습 이어서 하기'}
                    </span>
                    <ArrowRightIcon size={14} />
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

