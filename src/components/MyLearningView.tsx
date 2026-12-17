/**
 * @file src/components/MyLearningView.tsx
 * @description 선지로그 2.0 학습 기록(My Learning) 화면
 * Mockup 5 기준: 나의 개념 학습 지도(Bloom Mastery Map: 통과 솔리드 블루 / 학습 중 연블루 / 학습 필요 앰버 / 미평가 그레이) +
 * 하단 '다음 학습 목표' 연블루 카드 + 학습 전후(최초 진단 vs 재평가) 이력
 */

import type {
  ConceptBloomProgress,
  ConceptCluster,
  MasteryStatus,
  TutorSessionState,
} from '../types/omr';

interface MyLearningViewProps {
  masteryMap: Record<string, ConceptBloomProgress>;
  sessionsMap: Record<string, TutorSessionState>;
  clusters: ConceptCluster[];
  onStartTutorForCluster: (cluster: ConceptCluster) => void;
  onResumeSession: (session: TutorSessionState) => void;
}

function renderCellContent(status: MasteryStatus) {
  if (status === '평가 통과') {
    return (
      <>
        <span className="v2-map-cell-icon" aria-hidden="true">
          ✓
        </span>
        <span className="v2-map-cell-label">통과</span>
      </>
    );
  }
  if (status === '학습 중') {
    return (
      <>
        <span className="v2-map-cell-icon" aria-hidden="true">
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="12" cy="12" r="10" />
            <polyline points="12 6 12 12 16 14" />
          </svg>
        </span>
        <span className="v2-map-cell-label">학습 중</span>
      </>
    );
  }
  if (status === '학습 필요') {
    return (
      <>
        <span className="v2-map-cell-icon" aria-hidden="true">
          !
        </span>
        <span className="v2-map-cell-label">학습 필요</span>
      </>
    );
  }
  return (
    <>
      <span className="v2-map-cell-icon" aria-hidden="true">
        –
      </span>
      <span className="v2-map-cell-label">미평가</span>
    </>
  );
}

function getStatusClass(status: MasteryStatus): string {
  if (status === '평가 통과') return 'is-passed';
  if (status === '학습 중') return 'is-in-progress';
  if (status === '학습 필요') return 'is-needs-study';
  return 'is-untested';
}

export function MyLearningView({
  masteryMap,
  sessionsMap,
  clusters,
  onStartTutorForCluster,
  onResumeSession,
}: MyLearningViewProps) {
  const sessionList = Object.values(sessionsMap).sort((a, b) =>
    b.updatedAt.localeCompare(a.updatedAt)
  );

  // Mastery Map에 표시할 개념 목록 (실제 기록된 개념 + 현재 분석된 클러스터 개념 통합)
  const conceptNames = Array.from(
    new Set([
      ...Object.keys(masteryMap),
      ...clusters.map((c) => c.conceptName),
    ])
  );

  // 다음 학습 목표 계산
  const inProgressSession = sessionList.find((s) => s.status !== '평가 통과');
  const nextCluster =
    clusters.find((c) => {
      const m = masteryMap[c.conceptName];
      return !m || m.apply !== '평가 통과';
    }) ?? clusters[0];

  let goalTitle = '새로운 오답을 등록하고 학습 목표를 세워보세요';
  let goalDesc =
    '모의고사에서 헷갈렸던 선지를 체크하면 기억·이해·적용 단계별 성취도를 확인할 수 있어요.';
  if (inProgressSession) {
    goalTitle = `${inProgressSession.conceptName} 복습 이어서 완료하기`;
    goalDesc =
      inProgressSession.initialDiagnosisNote ||
      '진행 중인 AI 복습 대화를 마치고 이해도 확인 평가를 통과해 보세요.';
  } else if (nextCluster) {
    const m = masteryMap[nextCluster.conceptName];
    if (m && m.understand === '평가 통과' && m.apply !== '평가 통과') {
      goalTitle = `${nextCluster.conceptName}를 새로운 문제에 적용하기`;
      goalDesc =
        '개념 이해 평가를 통과했어요. 이제 적용 단계에 도전해 보세요.';
    } else if (m && m.remember === '평가 통과' && m.understand !== '평가 통과') {
      goalTitle = `${nextCluster.conceptName}의 핵심 입장 구별하기`;
      goalDesc =
        '기초 기억 확인을 마쳤어요. 유사 개념과의 차이를 이해하고 직접 설명해 보세요.';
    } else {
      goalTitle = `${nextCluster.conceptName} 핵심 개념 복습하기`;
      goalDesc =
        nextCluster.diagnosisSummary ||
        '헷갈렸던 선지들의 공통 기준을 AI 튜터와 함께 정리해 보세요.';
    }
  }

  return (
    <div className="v2-page-container">
      {/* 메인 Bloom Mastery Map 카드 */}
      <section className="v2-card v2-mastery-card">
        <header className="v2-mastery-head">
          <h1 className="v2-mastery-title">나의 개념 학습 지도</h1>
          <p className="v2-mastery-subtitle">Bloom Mastery Map</p>
        </header>

        {conceptNames.length === 0 ? (
          <div className="v2-empty-inline">
            아직 평가되거나 등록된 개념이 없습니다. 오답 등록에서 헷갈린 선지를 먼저 체크해 보세요.
          </div>
        ) : (
          <div className="v2-map-grid-wrap">
            <div className="v2-map-header-row">
              <span className="v2-map-col-head is-left">핵심 개념</span>
              <div className="v2-map-col-head">
                <div>기억</div>
                <span className="v2-map-col-sub">핵심 개념 식별</span>
              </div>
              <div className="v2-map-col-head">
                <div>이해</div>
                <span className="v2-map-col-sub">입장 구별·설명</span>
              </div>
              <div className="v2-map-col-head">
                <div>적용</div>
                <span className="v2-map-col-sub">새 문항 적용</span>
              </div>
            </div>

            <div className="v2-map-rows">
              {conceptNames.map((name) => {
                const progress: ConceptBloomProgress = masteryMap[name] ?? {
                  conceptName: name,
                  remember: '미평가',
                  understand: '미평가',
                  apply: '미평가',
                  updatedAt: '',
                };
                const matchingCluster = clusters.find(
                  (c) => c.conceptName === name
                );
                const matchingSession = sessionList.find(
                  (s) => s.conceptName === name
                );

                const handleClickRow = () => {
                  if (matchingSession) {
                    onResumeSession(matchingSession);
                  } else if (matchingCluster) {
                    onStartTutorForCluster(matchingCluster);
                  }
                };

                return (
                  <div key={name} className="v2-map-row">
                    <button
                      type="button"
                      className="v2-map-concept-btn"
                      onClick={handleClickRow}
                      disabled={!matchingSession && !matchingCluster}
                    >
                      {name}
                    </button>

                    {(['remember', 'understand', 'apply'] as const).map(
                      (lvl) => {
                        const st = progress[lvl];
                        return (
                          <button
                            key={lvl}
                            type="button"
                            className={`v2-map-cell ${getStatusClass(st)}`}
                            onClick={handleClickRow}
                            disabled={!matchingSession && !matchingCluster}
                          >
                            {renderCellContent(st)}
                          </button>
                        );
                      }
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* 하단 다음 학습 목표 연블루 박스 */}
        <div className="v2-next-goal-box">
          <div className="v2-next-goal-eyebrow">다음 학습 목표</div>
          <h2 className="v2-next-goal-title">{goalTitle}</h2>
          <p className="v2-next-goal-desc">{goalDesc}</p>
          {(inProgressSession || nextCluster) && (
            <button
              type="button"
              className="v2-btn-primary"
              onClick={() => {
                if (inProgressSession) {
                  onResumeSession(inProgressSession);
                } else if (nextCluster) {
                  onStartTutorForCluster(nextCluster);
                }
              }}
            >
              이어서 복습하기 →
            </button>
          )}
        </div>
      </section>

      {/* 최근 학습 이력 (최초 진단 vs 재평가 변화) */}
      {sessionList.length > 0 && (
        <section className="v2-card" style={{ marginTop: '20px' }}>
          <h2 className="v2-section-title">최근 학습 이력</h2>
          <div className="v2-history-list">
            {sessionList.slice(0, 5).map((sess) => (
              <div key={sess.sessionId} className="v2-history-item">
                <div className="v2-history-main">
                  <div className="v2-history-top">
                    <strong>{sess.conceptName}</strong>
                    <span
                      className={`v2-status-pill ${
                        sess.status === '평가 통과' ? 'is-pass' : 'is-active'
                      }`}
                    >
                      {sess.status}
                    </span>
                  </div>
                  {sess.finalEvaluationNote && (
                    <p className="v2-history-note">
                      <span>재평가 결과:</span> {sess.finalEvaluationNote}
                    </p>
                  )}
                  <details className="v2-evidence-details">
                    <summary>진단 근거 상세 보기</summary>
                    <p className="v2-history-note">
                      <span>최초 진단:</span>{' '}
                      {sess.initialDiagnosisNote || '오답 선지 기반 분석'}
                    </p>
                  </details>
                </div>
                <button
                  type="button"
                  className="v2-btn-secondary"
                  onClick={() => onResumeSession(sess)}
                >
                  {sess.status === '평가 통과' ? '기록 보기' : '이어하기'}
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
