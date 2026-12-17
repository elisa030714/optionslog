# 선지로그 (SeonjiLog) 2.0

> **부제:** Bloom's Taxonomy 기반 AI 맞춤형 오답 복습 서비스  
> **슬로건:** 헷갈림을 이해로.

---

## 1. 서비스 개요

**선지로그(SeonjiLog) 2.0**은 수능 생활과 윤리를 준비하는 수험생(핵심 타깃: 3~4등급 중위권)이 모의고사에서 헷갈린 선지를 체크하면, AI가 취약 개념과 현재 인지 수준(기억·이해·적용)을 진단하고 **적응적 스캐폴딩(Soft Scaffolding)**과 **Self-teaching·재평가**를 통해 같은 유형의 실수를 반복하지 않도록 돕는 AI 복습 튜터 서비스입니다.

---

## 2. 핵심 교육공학적 설계

1. **Bloom's Taxonomy (하위 3단계 집중 + 진단 분기)**
   - **Level 1. 기억 (Remember)**: `"개념의 뜻을 잘 모르겠어요."` → 쉬운 정의·사례·선택형 질문·OX 확인
   - **Level 2. 이해 (Understand)**: `"비슷한 개념이나 주장이 헷갈려요."` → 개념 비교·판단 근거 탐색·Self-teaching
   - **Level 3. 적용 (Apply)**: `"개념을 문제에 적용하기 어려웠어요."` → 최소 힌트·유사 기출 선지 전이 풀이
   - **수준 진단**: `"어디서 헷갈렸는지 잘 모르겠어요."` → 1~2턴 진단 질문으로 인지 단계 판별
2. **Adaptive Soft Scaffolding (Contingency · Fading · Transfer of Responsibility)**
   - `"모르겠어요"`/`"힌트 주세요"` 요청 또는 재평가 오답 시 지원 강도를 상향(`high`)하고, 이해도가 높아지면 힌트를 줄여 독립적 해결로 이행합니다.
3. **문항 데이터(오답률·선지 선택률) 기반 진단**
   - `2025·2026·2027학년도` 6월·9월·수능 실제 평가원 기출 27개 JSON(문제지·해설지·오답률) 데이터를 연동하여, 오답률 및 대표 함정 선지 선택률을 진단에 반영합니다.
4. **Bloom Mastery Map**
   - 개념(행) × `기억 · 이해 · 적용`(열)의 4가지 상태(`미평가`, `학습 필요`, `학습 중`, `평가 통과`)를 기록합니다. (상위 단계 통과 시 하위 단계 자동 통과 처리 없음)

---

## 3. 화면 구성 (4개 좌측 사이드바 메뉴)

1. **홈 (`HomeDashboard.tsx`)**: 오늘의 추천 학습 카드(`#4263EB`), 복습 대기/목표 도달 요약, 우선 복습 개념 TOP 3, 최근 학습 기록
2. **오답 등록 (`LogInputView.tsx`)**: 시험 연도·회차 선택, OMR 빠른 다중 체크, Bloom 헷갈린 이유 선택, 공통 개념 자동 그룹화 및 복습 우선순위 추천
3. **AI 복습 (`AiTutorView.tsx`)**: 대화형 AI 튜터 (1턴 1질문, 빠른 선택형 응답, 인라인 OX/용어/Self-teaching/유사 기출 퀴즈, 우측 접이식 선지·해설 패널)
4. **학습 기록 (`MyLearningView.tsx`)**: Bloom Mastery Map 매트릭스, 최초 진단 ↔ 재평가 결과 비교, 다음 학습 목표 추천

---

## 4. 로컬 실행 및 빌드

```bash
npm install
npm run dev      # 로컬 개발 서버 실행
npm run build    # TypeScript 검사 및 Vite 프로덕션 빌드
npm run lint     # oxlint 코드 검사
```

Vercel 환경변수(`OPENAI_API_KEY`, `OPENAI_MODEL`) 설정 시 [api/analyze.ts](./api/analyze.ts)를 통해 실제 GPT API가 작동하며, 미설정 시 데모용 Mock 적응형 튜터 모드로 전체 흐름을 체험할 수 있습니다.
