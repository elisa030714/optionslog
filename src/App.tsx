/**
 * @file src/App.tsx
 * @description 선지로그(SeonjiLog) — AI 기반 모의고사 오답 분석 및 맞춤 복습 웹앱 메인 컴포넌트입니다.
 *
 * [핵심 UX 원칙: "빠르게 체크하고, 짧게 돌아보고, 한눈에 복습한다."]
 * 1. 상단 모의고사 선택 (학년도 / 시험 회차: 6월·9월·수능 / 과목 선택)
 * 2. 화면 1 (OmrCheckStep): OMR 방식으로 헷갈린 선지 다중 체크
 * 3. 화면 2 (ReasonSelectStep): 선택한 선지에 대해 헷갈린 이유 드롭다운 선택 또는 200자 직접 입력
 * 4. 화면 3 (AnalysisReportStep): 공통 개념별 AI 오답 압축 리포트 및 복습 완료 체크
 */

import { useState } from 'react';
import type {
  AnalysisReportResult,
  ConceptReviewDraft,
  ConceptReviewLog,
  DifficultyReasonCode,
  OmrOptionData,
  StudentOptionInput,
  WorkflowStep,
} from './types/omr';
import {
  appendReviewLog,
  getAvailableSubjects,
  getAvailableYears,
  getExamRounds,
  getOptionsByExamId,
  loadAnalyzeMode,
  loadCompletedConceptsMap,
  loadReviewDraftsMap,
  loadReviewLogs,
  loadStudentInputsMap,
  saveAnalyzeMode,
  saveReviewDraft,
  saveStudentInputsMap,
  toggleConceptCompleted,
} from './utils/omrStorage';
import { analyzeConfusedOptions } from './services/analyzeService';
import { OmrCheckStep } from './components/OmrCheckStep';
import { ReasonSelectStep } from './components/ReasonSelectStep';
import { AnalysisReportStep } from './components/AnalysisReportStep';
import { MyPageView } from './components/MyPageView';

export function App() {
  const subjects = getAvailableSubjects();
  const examRounds = getExamRounds();
  const availableYears = getAvailableYears();

  // 1. 모의고사 선택 상태
  const [selectedYear, setSelectedYear] = useState<number>(
    availableYears[0] ?? 2025
  );
  const [selectedExamType, setSelectedExamType] = useState<
    '6월 모의평가' | '9월 모의평가' | '수능'
  >('6월 모의평가');
  const [selectedSubject, setSelectedSubject] =
    useState<string>('생활과 윤리');

  // 현재 선택된 시험 회차 정보 조회
  const currentExam =
    examRounds.find(
      (r) =>
        r.academicYear === selectedYear &&
        r.examType === selectedExamType &&
        r.subject === selectedSubject
    ) ?? examRounds[0];

  const examOptions = getOptionsByExamId(currentExam.examId);

  // 2. 학생 입력 상태 및 복습 완료 상태 (localStorage 연동)
  const [inputsMap, setInputsMap] = useState<
    Record<string, StudentOptionInput>
  >(() => loadStudentInputsMap());
  const [completedConceptsMap, setCompletedConceptsMap] = useState<
    Record<string, boolean>
  >(() => loadCompletedConceptsMap());
  const [reviewDraftsMap, setReviewDraftsMap] = useState<
    Record<string, ConceptReviewDraft>
  >(() => loadReviewDraftsMap());
  const [reviewLogs, setReviewLogs] = useState<ConceptReviewLog[]>(() =>
    loadReviewLogs()
  );

  // 3. 현재 뷰('home' | 'analyzer' | 'mypage'), 단계 및 AI 분석 리포트 상태
  const [activeView, setActiveView] = useState<'home' | 'analyzer' | 'mypage'>(
    'home'
  );
  const [step, setStep] = useState<WorkflowStep>('step1_omr');
  const [analyzeMode, setAnalyzeMode] = useState<'mock' | 'api'>(() =>
    loadAnalyzeMode()
  );
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [report, setReport] = useState<AnalysisReportResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const selectedOptions = examOptions.filter(
    (opt) => inputsMap[opt.optionId]?.selected
  );

  // 전체 회차에 걸쳐 누적 선택된 선지 개수
  const totalAccumulatedCount = Object.values(inputsMap).filter(
    (i) => i.selected
  ).length;

  // OMR 선지 체크 토글 (기존에 작성해 둔 이유/직접 입력은 그대로 보존)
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

  // 화면 2: 드롭다운 헷갈린 이유 변경 (customReason은 절대 지우지 않고 보존!)
  const handleChangeDifficultyReason = (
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

  // 화면 2: '직접 입력하기' 텍스트 업데이트 (최대 200자)
  const handleChangeCustomReason = (opt: OmrOptionData, customText: string) => {
    setInputsMap((prev) => {
      const existing = prev[opt.optionId];
      const nextItem: StudentOptionInput = {
        optionId: opt.optionId,
        examId: opt.examId,
        questionNumber: opt.questionNumber,
        optionNumber: opt.optionNumber,
        selected: existing?.selected ?? true,
        difficultyReason: existing?.difficultyReason ?? 'custom',
        customReason: customText.slice(0, 200),
      };
      const nextMap = { ...prev, [opt.optionId]: nextItem };
      saveStudentInputsMap(nextMap);
      return nextMap;
    });
  };

  // 시연용 예시 프리셋 적용 (현재 회차의 실제 문항에서 7개 선지 마킹)
  const handleApplyDemoPreset = () => {
    const presetConfig: Array<{
      qNum: number;
      optNum: number;
      reason: DifficultyReasonCode;
      custom: string;
    }> = [
      {
        qNum: 9,
        optNum: 1,
        reason: 'confused_similar',
        custom: '',
      },
      {
        qNum: 9,
        optNum: 3,
        reason: 'custom',
        custom: '사상가 간 입장이 비슷해 보여서 보기 ㄱ, ㄴ, ㄷ 구분이 헷갈려요.',
      },
      {
        qNum: 12,
        optNum: 2,
        reason: 'missed_condition',
        custom: '',
      },
      {
        qNum: 14,
        optNum: 1,
        reason: 'unsure_evidence',
        custom: '',
      },
      {
        qNum: 15,
        optNum: 2,
        reason: 'hard_to_apply',
        custom: '',
      },
      {
        qNum: 15,
        optNum: 4,
        reason: 'confused_similar',
        custom: '',
      },
      {
        qNum: 19,
        optNum: 2,
        reason: 'forgot_recall',
        custom: '',
      },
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
            customReason: item.custom,
          };
        }
      }

      saveStudentInputsMap(nextMap);
      return nextMap;
    });
  };

  // 현재 시험의 선택 초기화
  const handleClearAllSelections = () => {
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
    setReport(null);
  };

  // AI 분석하기 실행 (STEP 2 -> STEP 3)
  const handleRunAnalysis = async () => {
    if (selectedOptions.length === 0 || isAnalyzing) return;
    setIsAnalyzing(true);
    setErrorMsg(null);

    try {
      const result = await analyzeConfusedOptions({
        examId: currentExam.examId,
        inputsMap,
        mode: analyzeMode,
      });
      setReport(result);
      setStep('step3_report');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : '분석 중 오류가 발생했습니다.'
      );
    } finally {
      setIsAnalyzing(false);
    }
  };

  // 복습 완료 체크 토글
  const handleToggleConceptComplete = (conceptName: string) => {
    const next = toggleConceptCompleted(currentExam.examId, conceptName);
    setCompletedConceptsMap(next);
  };

  // 복습 초안 자동 보존
  const handleSaveReviewDraft = (draft: ConceptReviewDraft) => {
    const next = saveReviewDraft(draft);
    setReviewDraftsMap(next);
  };

  // 복습 로그 누적 저장
  const handleAppendReviewLog = (log: ConceptReviewLog) => {
    const next = appendReviewLog(log);
    setReviewLogs(next);
  };

  // 분석 모드 전환
  const handleChangeAnalyzeMode = (mode: 'mock' | 'api') => {
    setAnalyzeMode(mode);
    saveAnalyzeMode(mode);
  };

  // 마이페이지에서 특정 회차 OMR로 이동
  const handleGoToExamOmr = (examId: string) => {
    const targetRound = examRounds.find((r) => r.examId === examId);
    if (targetRound) {
      setSelectedYear(targetRound.academicYear);
      setSelectedExamType(targetRound.examType);
      setSelectedSubject(targetRound.subject);
    }
    setActiveView('analyzer');
    setStep('step1_omr');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // 전체 회차 누적 기록 초기화
  const handleClearAllHistory = () => {
    saveStudentInputsMap({});
    setInputsMap({});
    setReport(null);
  };

  return (
    <div className="omr-app-container">
      {/* ================================================================= */}
      {/* 단순한 상단 헤더: 좌측 '선지로그' 텍스트 로고 / 우측 '홈' · '내 기록' */}
      {/* ================================================================= */}
      <header className="omr-global-header">
        <div className="omr-header-inner">
          <div className="omr-brand-row">
            <button
              type="button"
              className="omr-text-logo-btn"
              onClick={() => setActiveView('home')}
            >
              선지로그
            </button>

            <nav className="top-view-tabs" aria-label="주요 메뉴">
              <button
                type="button"
                className={`top-view-tab-btn ${
                  activeView === 'home' || activeView === 'analyzer'
                    ? 'active'
                    : ''
                }`}
                onClick={() => setActiveView('home')}
              >
                홈
              </button>
              <button
                type="button"
                className={`top-view-tab-btn ${
                  activeView === 'mypage' ? 'active' : ''
                }`}
                onClick={() => setActiveView('mypage')}
              >
                <span>내 기록</span>
                {totalAccumulatedCount + reviewLogs.length > 0 && (
                  <span className="mypage-count-pill">
                    {reviewLogs.length > 0
                      ? reviewLogs.length
                      : totalAccumulatedCount}
                  </span>
                )}
              </button>
            </nav>
          </div>

          {activeView === 'analyzer' && (
            <div className="analyzer-subbar">
              <div className="selected-exam-context-bar">
                <span className="context-exam-label">
                  {currentExam.academicYear}학년도 {currentExam.examType} ·{' '}
                  {currentExam.subject}
                </span>
                <button
                  type="button"
                  className="btn-change-exam-link"
                  onClick={() => setActiveView('home')}
                >
                  시험 바꾸기
                </button>
              </div>

              <nav className="omr-step-nav" aria-label="오답 분석 단계">
                <button
                  type="button"
                  className={`step-nav-tab ${
                    step === 'step1_omr' ? 'active' : 'done'
                  }`}
                  onClick={() => setStep('step1_omr')}
                >
                  <span className="tab-step-num">1</span>
                  <span>OMR 선지 체크</span>
                  <span className="tab-count-badge">
                    {selectedOptions.length}개
                  </span>
                </button>

                <span className="step-nav-arrow">→</span>

                <button
                  type="button"
                  className={`step-nav-tab ${
                    step === 'step2_reason'
                      ? 'active'
                      : report
                      ? 'done'
                      : ''
                  }`}
                  disabled={selectedOptions.length === 0}
                  onClick={() => setStep('step2_reason')}
                >
                  <span className="tab-step-num">2</span>
                  <span>헷갈린 이유</span>
                </button>

                <span className="step-nav-arrow">→</span>

                <button
                  type="button"
                  className={`step-nav-tab ${
                    step === 'step3_report' ? 'active' : ''
                  }`}
                  disabled={!report || selectedOptions.length === 0}
                  onClick={() => {
                    if (report) setStep('step3_report');
                  }}
                >
                  <span className="tab-step-num">3</span>
                  <span>복습 리포트</span>
                </button>
              </nav>
            </div>
          )}
        </div>
      </header>

      {/* ================================================================= */}
      {/* 메인 화면 영역: 홈 / 분석(STEP 1~3) / 내 기록                      */}
      {/* ================================================================= */}
      <main className="omr-main-workspace">
        {errorMsg && <div className="global-error-banner">{errorMsg}</div>}

        {activeView === 'home' && (
          <section className="minimal-home-container">
            <div className="minimal-home-hero">
              <h1 className="minimal-home-title">선지로그.</h1>
              <p className="minimal-home-tagline">
                선지는 헷갈렸어도, 복습은 명확하게.
              </p>
            </div>

            <div className="home-exam-select-card">
              <div className="home-select-grid">
                <div className="home-select-field">
                  <label htmlFor="select-year">학년도</label>
                  <select
                    id="select-year"
                    value={selectedYear}
                    onChange={(e) => {
                      setSelectedYear(Number(e.target.value));
                      setReport(null);
                    }}
                  >
                    {availableYears.map((yr) => (
                      <option key={yr} value={yr}>
                        {yr}학년도
                      </option>
                    ))}
                  </select>
                </div>

                <div className="home-select-field">
                  <label htmlFor="select-exam-type">시험 회차</label>
                  <select
                    id="select-exam-type"
                    value={selectedExamType}
                    onChange={(e) => {
                      setSelectedExamType(
                        e.target.value as
                          | '6월 모의평가'
                          | '9월 모의평가'
                          | '수능'
                      );
                      setReport(null);
                    }}
                  >
                    <option value="6월 모의평가">6월 모의평가</option>
                    <option value="9월 모의평가">9월 모의평가</option>
                    <option value="수능">수능</option>
                  </select>
                </div>

                <div className="home-select-field">
                  <label htmlFor="select-subject">과목</label>
                  <select
                    id="select-subject"
                    value={selectedSubject}
                    onChange={(e) => {
                      setSelectedSubject(e.target.value);
                      setReport(null);
                    }}
                  >
                    {subjects.map((subj) => (
                      <option
                        key={subj.id}
                        value={subj.id}
                        disabled={!subj.isAvailable}
                      >
                        {subj.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="home-card-footer">
                <span className="home-selected-exam-meta">
                  {currentExam.title}
                </span>
                <button
                  type="button"
                  className="btn-primary-large"
                  onClick={() => {
                    setActiveView('analyzer');
                    setStep('step1_omr');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                >
                  선지 체크 시작하기 →
                </button>
              </div>
            </div>
          </section>
        )}

        {activeView === 'mypage' && (
          <MyPageView
            inputsMap={inputsMap}
            completedConceptsMap={completedConceptsMap}
            reviewLogs={reviewLogs}
            onGoToExamOmr={handleGoToExamOmr}
            onUncheckOption={handleToggleOption}
            onClearAllHistory={handleClearAllHistory}
          />
        )}

        {activeView === 'analyzer' && (
          <div>
            {step === 'step1_omr' && (
              <OmrCheckStep
                examOptions={examOptions}
                isDemo={currentExam.isDemo}
                inputsMap={inputsMap}
                onToggleOption={handleToggleOption}
                onApplyDemoPreset={handleApplyDemoPreset}
                onClearAllSelections={handleClearAllSelections}
                onProceedToStep2={() => {
                  if (selectedOptions.length > 0) {
                    setStep('step2_reason');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }
                }}
              />
            )}

            {step === 'step2_reason' && (
              <ReasonSelectStep
                selectedOptions={selectedOptions}
                inputsMap={inputsMap}
                isAnalyzing={isAnalyzing}
                onChangeDifficultyReason={handleChangeDifficultyReason}
                onChangeCustomReason={handleChangeCustomReason}
                onBackToStep1={() => {
                  setStep('step1_omr');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                onRunAnalysis={handleRunAnalysis}
              />
            )}

            {step === 'step3_report' && report && (
              <AnalysisReportStep
                report={report}
                subject={currentExam.subject}
                analyzeMode={analyzeMode}
                inputsMap={inputsMap}
                completedConceptsMap={completedConceptsMap}
                reviewDraftsMap={reviewDraftsMap}
                reviewLogs={reviewLogs}
                onSaveReviewDraft={handleSaveReviewDraft}
                onAppendReviewLog={handleAppendReviewLog}
                onToggleConceptComplete={handleToggleConceptComplete}
                onBackToStep2={() => {
                  setStep('step2_reason');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                onBackToStep1={() => {
                  setStep('step1_omr');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
              />
            )}
          </div>
        )}
      </main>

      {/* 하단 작은 개발자 설정 영역 (Mock / GPT API 전환) */}
      <footer className="dev-settings-footer">
        <div className="dev-settings-inner">
          <span className="dev-settings-label">개발자 설정 (AI 엔진):</span>
          <div className="dev-mode-toggle">
            <button
              type="button"
              className={`dev-mode-btn ${analyzeMode === 'mock' ? 'active' : ''}`}
              onClick={() => handleChangeAnalyzeMode('mock')}
            >
              Mock 데모
            </button>
            <button
              type="button"
              className={`dev-mode-btn ${analyzeMode === 'api' ? 'active' : ''}`}
              onClick={() => handleChangeAnalyzeMode('api')}
            >
              GPT API (/api/analyze)
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default App;
