/**
 * @file src/components/V2Sidebar.tsx
 * @description 선지로그 2.0 좌측 사이드바 네비게이션 (홈 / 오답 등록 / AI 복습 / 학습 기록)
 * 업로드된 디자인 레퍼런스의 깔끔한 화이트 사이드바와 #4263EB 블루 포인트를 반영합니다.
 */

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
  pendingCount: number;
}

export function V2Sidebar({
  activeTab,
  onChangeTab,
  analyzeMode,
  onChangeAnalyzeMode,
  pendingCount,
}: V2SidebarProps) {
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

      {/* 하단 작은 개발자/엔진 설정 영역 */}
      <div className="v2-sidebar-footer">
        <div className="v2-engine-label">AI 엔진 모드</div>
        <div className="v2-engine-toggle">
          <button
            type="button"
            className={`v2-engine-btn ${
              analyzeMode === 'mock' ? 'active' : ''
            }`}
            onClick={() => onChangeAnalyzeMode('mock')}
          >
            Mock
          </button>
          <button
            type="button"
            className={`v2-engine-btn ${analyzeMode === 'api' ? 'active' : ''}`}
            onClick={() => onChangeAnalyzeMode('api')}
          >
            GPT API
          </button>
        </div>
      </div>
    </aside>
  );
}

