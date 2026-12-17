/**
 * @file src/App.tsx
 * @description 선지로그(SeonjiLog) 2.0 — Bloom's Taxonomy 기반 AI 맞춤형 오답 복습 서비스
 * 좌측 사이드바 4메뉴(홈 / 오답 등록 / AI 복습 / 학습 기록)와 전체 학습 상태를 관리합니다.
 */

import { useMemo, useState } from 'react';
import type {
  ConceptBloomProgress,
  ConceptCluster,
  DifficultyReasonCode,
  MainNavTab,
  OmrOptionData,
  StudentOptionInput,
  TutorSessionState,
} from './types/omr';
import {
  getAvailableYears,
  getExamRounds,
  getOptionsByExamId,
  loadAnalyzeMode,
  loadBloomMasteryMap,
  loadStudentInputsMap,
  loadTutorSessionsMap,
  saveAnalyzeMode,
  saveStudentInputsMap,
  saveTutorSession,
  updateConceptBloomMastery,
} from './utils/omrStorage';
import {
  clusterOptionsIntoConcepts,
  createInitialTutorSession,
  initTutorSessionAsync,
} from './services/tutorEngine';
import { V2Sidebar } from './components/V2Sidebar';
import { HomeDashboard } from './components/HomeDashboard';
import { LogInputView } from './components/LogInputView';
import { AiTutorView } from './components/AiTutorView';
import { MyLearningView } from './components/MyLearningView';

export function App() {
  const examRounds = getExamRounds();
  const availableYears = getAvailableYears();

  const [activeTab, setActiveTab] = useState<MainNavTab>('home');
  const [selectedYear, setSelectedYear] = useState<number>(
    availableYears[0] ?? 2025
  );
  const [selectedExamType, setSelectedExamType] = useState<
    '6월 모의평가' | '9월 모의평가' | '수능'
  >('6월 모의평가');

  const currentExam =
    examRounds.find(
      (r) =>
        r.academicYear === selectedYear && r.examType === selectedExamType
    ) ?? examRounds[0];

  const examOptions = getOptionsByExamId(currentExam.examId);

  const [inputsMap, setInputsMap] = useState<
    Record<string, StudentOptionInput>
  >(() => loadStudentInputsMap());
  const [sessionsMap, setSessionsMap] = useState<
    Record<string, TutorSessionState>
  >(() => loadTutorSessionsMap());
  const [masteryMap, setMasteryMap] = useState<
    Record<string, ConceptBloomProgress>
  >(() => loadBloomMasteryMap());
  const [analyzeMode, setAnalyzeMode] = useState<'mock' | 'api'>(() =>
    loadAnalyzeMode()
  );

  const [activeSessionKey, setActiveSessionKey] = useState<string | null>(null);
  const [isTutorInitializing, setIsTutorInitializing] = useState(false);

  // 전체 회차에 걸쳐 선택된 선지들을 공통 개념별로 자동 그룹화
  const allClusters = useMemo(
    () => clusterOptionsIntoConcepts('ALL', inputsMap),
    [inputsMap]
  );

  // 현재 선택된 시험 회차의 개념 클러스터
  const currentExamClusters = useMemo(
    () => clusterOptionsIntoConcepts(currentExam.examId, inputsMap),
    [currentExam.examId, inputsMap]
  );

  const pendingCount = allClusters.filter((c) => {
    const sess = Object.values(sessionsMap).find(
      (s) => s.conceptName === c.conceptName
    );
    return sess?.status !== '평가 통과';
  }).length;

  const activeSession = activeSessionKey ? sessionsMap[activeSessionKey] ?? null : null;

  // OMR 선지 체크 토글
  const handleToggleOption = (opt: OmrOptionData) => {
    setInputsMap((prev) => {
      const existing = prev[opt.optionId];
      const nextItem: StudentOptionInput = {
        optionId: opt.optionId,
        examId: opt.examId,
        questionNumber: opt.questionNumber,
        optionNumber: opt.optionNumber,
        selected: !existing?.selected,
        difficultyReason: existing?.difficultyReason ?? '',
        customReason: existing?.customReason ?? '',
      };
      const nextMap = { ...prev, [opt.optionId]: nextItem };
      saveStudentInputsMap(nextMap);
      return nextMap;
    });
  };

  // Bloom 헷갈린 이유 선택
  const handleChangeReason = (
    opt: OmrOptionData,
    reason: DifficultyReasonCode
  ) => {
    setInputsMap((prev) => {
      const existing = prev[opt.optionId];
      const nextItem: StudentOptionInput = {
        optionId: opt.optionId,
        examId: opt.examId,
        questionNumber: opt.questionNumber,
        optionNumber: opt.optionNumber,
        selected: existing?.selected ?? true,
        difficultyReason: reason,
        customReason: existing?.customReason ?? '',
      };
      const nextMap = { ...prev, [opt.optionId]: nextItem };
      saveStudentInputsMap(nextMap);
      return nextMap;
    });
  };

  // 현재 회차 선택 초기화
  const handleClearExamSelections = () => {
    setInputsMap((prev) => {
      const nextMap = { ...prev };
      for (const opt of examOptions) {
        if (nextMap[opt.optionId]) {
          nextMap[opt.optionId] = {
            ...nextMap[opt.optionId],
            selected: false,
          };
        }
      }
      saveStudentInputsMap(nextMap);
      return nextMap;
    });
  };

  // 시연용 예시 오답 불러오기 (Bloom 3단계 + 진단용 이유 골고루 배치)
  const handleLoadDemoSelections = () => {
    const presetConfig: Array<{
      qNum: number;
      optNum: number;
      reason: DifficultyReasonCode;
    }> = [
      { qNum: 9, optNum: 1, reason: 'understand_similar' },
      { qNum: 9, optNum: 3, reason: 'understand_similar' },
      { qNum: 12, optNum: 2, reason: 'apply_problem' },
      { qNum: 14, optNum: 1, reason: 'remember_concept' },
      { qNum: 15, optNum: 2, reason: 'understand_similar' },
      { qNum: 15, optNum: 4, reason: 'apply_problem' },
      { qNum: 19, optNum: 2, reason: 'unknown_reason' },
    ];

    setInputsMap((prev) => {
      const nextMap = { ...prev };
      for (const opt of examOptions) {
        if (nextMap[opt.optionId]) {
          nextMap[opt.optionId] = {
            ...nextMap[opt.optionId],
            selected: false,
          };
        }
      }

      for (const item of presetConfig) {
        const targetOpt =
          examOptions.find(
            (o) =>
              o.questionNumber === item.qNum && o.optionNumber === item.optNum
          ) ?? examOptions[item.qNum - 1];
        if (targetOpt) {
          nextMap[targetOpt.optionId] = {
            optionId: targetOpt.optionId,
            examId: targetOpt.examId,
            questionNumber: targetOpt.questionNumber,
            optionNumber: targetOpt.optionNumber,
            selected: true,
            difficultyReason: item.reason,
            customReason: '',
          };
        }
      }
      saveStudentInputsMap(nextMap);
      return nextMap;
    });
  };

  // 특정 개념 클러스터로 AI 복습 세션 시작 또는 이어하기
  const handleStartTutorForCluster = async (cluster: ConceptCluster) => {
    const firstOptId = cluster.relatedOptionIds[0];
    const targetExamId =
      examOptions.find((o) => o.optionId === firstOptId)?.examId ??
      currentExam.examId;
    const key = `${targetExamId}__${cluster.conceptName}`;

    const existingSession = sessionsMap[key];
    if (existingSession) {
      setActiveSessionKey(key);
      setActiveTab('tutor');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    if (analyzeMode === 'mock') {
      const targetSession = createInitialTutorSession(targetExamId, cluster);
      const nextSessions = saveTutorSession(targetSession);
      setSessionsMap(nextSessions);

      if (targetSession.currentBloomLevel !== 'unknown') {
        const nextMastery = updateConceptBloomMastery({
          conceptName: cluster.conceptName,
          level: targetSession.currentBloomLevel,
          status: '학습 중',
          initialDiagnosis: cluster.diagnosisSummary,
          latestResultSummary: 'AI 복습 시작',
        });
        setMasteryMap(nextMastery);
      }

      setActiveSessionKey(key);
      setActiveTab('tutor');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    // GPT API 모드: 첫 질문도 실제 /api/analyze를 호출해 생성
    const placeholder = createInitialTutorSession(targetExamId, cluster);
    setSessionsMap((prev) => ({ ...prev, [key]: placeholder }));
    setActiveSessionKey(key);
    setActiveTab('tutor');
    setIsTutorInitializing(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });

    try {
      const apiSession = await initTutorSessionAsync(
        targetExamId,
        cluster,
        'api'
      );
      const nextSessions = saveTutorSession(apiSession);
      setSessionsMap(nextSessions);

      if (apiSession.currentBloomLevel !== 'unknown') {
        const nextMastery = updateConceptBloomMastery({
          conceptName: cluster.conceptName,
          level: apiSession.currentBloomLevel,
          status: '학습 중',
          initialDiagnosis: cluster.diagnosisSummary,
          latestResultSummary: 'AI 복습 시작',
        });
        setMasteryMap(nextMastery);
      }
    } finally {
      setIsTutorInitializing(false);
    }
  };

  // 기존 세션 이어하기
  const handleResumeSession = (sess: TutorSessionState) => {
    const key = `${sess.examId}__${sess.conceptName}`;
    setActiveSessionKey(key);
    setActiveTab('tutor');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // AI 튜터 턴 업데이트 & Bloom Mastery Map 반영
  const handleUpdateSession = (
    updated: TutorSessionState,
    evaluationPassed?: boolean
  ) => {
    const nextSessions = saveTutorSession(updated);
    setSessionsMap(nextSessions);

    if (evaluationPassed !== undefined) {
      const nextMastery = updateConceptBloomMastery({
        conceptName: updated.conceptName,
        level: updated.currentBloomLevel,
        status: evaluationPassed ? '평가 통과' : '학습 필요',
        initialDiagnosis: updated.initialDiagnosisNote,
        latestResultSummary:
          updated.finalEvaluationNote ??
          (evaluationPassed ? '재평가 통과' : '추가 스캐폴딩 필요'),
      });
      setMasteryMap(nextMastery);
    }
  };

  const handleChangeAnalyzeMode = (mode: 'mock' | 'api') => {
    setAnalyzeMode(mode);
    saveAnalyzeMode(mode);
  };

  // 다음 Bloom 단계 도전하기
  const handleChallengeNextStage = (
    sess: TutorSessionState,
    nextLevel: 'remember' | 'understand' | 'apply'
  ) => {
    const levelLabel =
      nextLevel === 'remember'
        ? '기억'
        : nextLevel === 'understand'
          ? '이해'
          : '적용';
    const nextMsg = {
      id: `msg_ai_${Date.now()}`,
      sender: 'ai' as const,
      text: `좋아요! 이제 **${sess.conceptName}**의 **${levelLabel} 단계**에 도전해 볼게요.\n\n${
        nextLevel === 'understand'
          ? '방금 확인한 개념을 바탕으로, **이 입장과 다른 사상가(또는 반대 주장)가 구분되는 핵심 기준**을 한두 문장으로 설명해 볼까요?'
          : nextLevel === 'apply'
            ? '이제 개념 이해를 바탕으로 실제 기출 선지에 적용해 볼게요. 준비되셨나요?'
            : '핵심 용어와 사상가의 기본 주장을 먼저 떠올려 볼까요?'
      }`,
      timestamp: new Date().toLocaleTimeString('ko-KR', {
        hour: '2-digit',
        minute: '2-digit',
      }),
      turnMeta: {
        bloomLevel: nextLevel,
        learningStage: 'scaffolding' as const,
        diagnosisReason: `학습자가 ${levelLabel} 단계 도전을 선택함`,
        supportType:
          nextLevel === 'understand'
            ? ('comparison' as const)
            : ('hint' as const),
        scaffoldingIntensity:
          nextLevel === 'apply' ? ('low' as const) : ('medium' as const),
        quickReplies:
          nextLevel === 'apply'
            ? ['네, 적용 문제 풀어볼게요!', '힌트 먼저 볼래요']
            : ['힌트 먼저 볼래요'],
        nextAction: 'continue_scaffolding' as const,
        isCompleted: false,
        isMock: analyzeMode === 'mock',
      },
    };

    const nextSession: TutorSessionState = {
      ...sess,
      currentBloomLevel: nextLevel,
      learningStage: 'scaffolding',
      status: '학습 중',
      messages: [...sess.messages, nextMsg],
      updatedAt: new Date().toISOString(),
    };
    const nextSessions = saveTutorSession(nextSession);
    setSessionsMap(nextSessions);

    const nextMastery = updateConceptBloomMastery({
      conceptName: sess.conceptName,
      level: nextLevel,
      status: '학습 중',
      initialDiagnosis: sess.initialDiagnosisNote,
      latestResultSummary: `${levelLabel} 단계 도전 시작`,
    });
    setMasteryMap(nextMastery);
  };

  return (
    <div className="v2-app-shell">
      <V2Sidebar
        activeTab={activeTab}
        onChangeTab={(tab) => {
          setActiveTab(tab);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        analyzeMode={analyzeMode}
        onChangeAnalyzeMode={handleChangeAnalyzeMode}
        onLoadDemoSelections={handleLoadDemoSelections}
        pendingCount={pendingCount}
      />

      <main className="v2-main-canvas">
        {activeTab === 'home' && (
          <HomeDashboard
            clusters={allClusters}
            masteryMap={masteryMap}
            sessionsMap={sessionsMap}
            onStartTutorForCluster={handleStartTutorForCluster}
            onNavigateTab={setActiveTab}
          />
        )}

        {activeTab === 'log' && (
          <LogInputView
            availableYears={availableYears}
            selectedYear={selectedYear}
            selectedExamType={selectedExamType}
            currentExam={currentExam}
            examOptions={examOptions}
            inputsMap={inputsMap}
            clusters={currentExamClusters}
            onChangeYear={setSelectedYear}
            onChangeExamType={setSelectedExamType}
            onToggleOption={handleToggleOption}
            onChangeReason={handleChangeReason}
            onClearExamSelections={handleClearExamSelections}
            onStartTutorForCluster={handleStartTutorForCluster}
          />
        )}

        {activeTab === 'tutor' && (
          <AiTutorView
            session={activeSession}
            clusters={allClusters}
            masteryMap={masteryMap}
            analyzeMode={analyzeMode}
            isInitializing={isTutorInitializing}
            onSelectClusterToStart={handleStartTutorForCluster}
            onUpdateSession={handleUpdateSession}
            onChallengeNextStage={handleChallengeNextStage}
            onNavigateTab={setActiveTab}
          />
        )}

        {activeTab === 'learning' && (
          <MyLearningView
            masteryMap={masteryMap}
            sessionsMap={sessionsMap}
            clusters={allClusters}
            onStartTutorForCluster={handleStartTutorForCluster}
            onResumeSession={handleResumeSession}
          />
        )}
      </main>
    </div>
  );
}

export default App;
