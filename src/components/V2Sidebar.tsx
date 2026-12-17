/**
 * @file src/components/V2Sidebar.tsx
 * @description 선지로그 2.0 좌측 사이드바 네비게이션 (홈 / 오답 등록 / AI 복습 / 학습 기록)
 * 학생 화면에서 개발자용 Mock/GPT API 전환 및 시연용 버튼을 숨기고 별도 개발자 설정 모달로 분리합니다.
 */

import { useState } from 'react';
import type { MainNavTab } from '../types/omr';
import {
  HomeIcon,
  EditIcon,
  MessageSquareIcon,
  FileTextIcon,
} from './Icons';

interface V2SidebarProps {
  activeTab: MainNavTab;
  onChangeTab: (tab: MainNavTab) => void;
  analyzeMode: 'mock' | 'api';
  onChangeAnalyzeMode: (mode: 'mock' | 'api') => void;
  onLoadDemoSelections: () => void;
  pendingCount: number;
}

export function V2Sidebar({
  activeTab,
  onChangeTab,
  analyzeMode,
  onChangeAnalyzeMode,
  onLoadDemoSelections,
  pendingCount,
}: V2SidebarProps) {
  const [devModalOpen, setDevModalOpen] = useState(false);

  const navItems: Array<{
    id: MainNavTab;
    label: string;
    icon: React.ReactNode;
    badge?: number;
  }> = [
    { id: 'home', label: '홈', icon: <HomeIcon size={18} /> },
    { id: 'log', label: '오답 등록', icon: <EditIcon size={18} /> },
    {
      id: 'tutor',
      label: 'AI 복습',
      icon: <MessageSquareIcon size={18} />,
      badge: pendingCount > 0 ? pendingCount : undefined,
    },
    { id: 'learning', label: '학습 기록', icon: <FileTextIcon size={18} /> },
  ];

  return (
    <>
      <aside className="v2-sidebar">
        <div className="v2-sidebar-top">
          <button
            type="button"
            className="v2-brand-logo"
            onClick={() => onChangeTab('home')}
          >
            선지로그
          </button>

          <nav className="v2-sidebar-nav" aria-label="선지로그 주요 메뉴">
            {navItems.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`v2-nav-item ${isActive ? 'active' : ''}`}
                  onClick={() => onChangeTab(item.id)}
                >
                  <span className="v2-nav-icon">{item.icon}</span>
                  <span className="v2-nav-label">{item.label}</span>
                  {item.badge !== undefined && (
                    <span className="v2-nav-badge">{item.badge}</span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* 학생 화면을 방해하지 않는 하단 개발자 설정 진입점 */}
        <div className="v2-sidebar-footer">
          <button
            type="button"
            className="v2-dev-trigger"
            onClick={() => setDevModalOpen(true)}
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
            </svg>
            <span>개발자 설정</span>
          </button>
        </div>
      </aside>

      {devModalOpen && (
        <div
          className="v2-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="dev-settings-title"
          onClick={() => setDevModalOpen(false)}
        >
          <div
            className="v2-modal-card"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="v2-modal-head">
              <h2 id="dev-settings-title">개발자 설정</h2>
              <button
                type="button"
                className="v2-modal-close"
                onClick={() => setDevModalOpen(false)}
                aria-label="닫기"
              >
                ✕
              </button>
            </div>

            <div className="v2-modal-section">
              <div className="v2-modal-label">AI 엔진 모드</div>
              <p className="v2-modal-desc">
                실제 OpenAI GPT API 호출 또는 로컬 데모 Mock 튜터 전환
              </p>
              <div className="v2-engine-toggle">
                <button
                  type="button"
                  className={`v2-engine-btn ${
                    analyzeMode === 'mock' ? 'active' : ''
                  }`}
                  onClick={() => onChangeAnalyzeMode('mock')}
                >
                  Mock 데모
                </button>
                <button
                  type="button"
                  className={`v2-engine-btn ${
                    analyzeMode === 'api' ? 'active' : ''
                  }`}
                  onClick={() => onChangeAnalyzeMode('api')}
                >
                  GPT API
                </button>
              </div>
            </div>

            <div className="v2-modal-section">
              <div className="v2-modal-label">시연용 데이터</div>
              <p className="v2-modal-desc">
                발표·테스트용으로 현재 회차에 예시 오답 선지 7개를 자동 체크합니다.
              </p>
              <button
                type="button"
                className="v2-btn-secondary"
                onClick={() => {
                  onLoadDemoSelections();
                  setDevModalOpen(false);
                  onChangeTab('log');
                }}
              >
                시연용 예시 체크 불러오기
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
