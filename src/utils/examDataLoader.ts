/**
 * @file src/utils/examDataLoader.ts
 * @description src/data/ 아래 3개 폴더(문제지, 해설지, 오답률)에 업로드된
 * 실제 평가원 기출 JSON 파일들을 자동으로 읽어 통합하는 데이터 로더입니다.
 *
 * - 문제지: src/data/life_ethics_json_files/*_life_ethics.json
 * - 해설지: src/data/life_ethics_exp_json_files/*_life_ethics_exp.json
 * - 오답률: src/data/life_ethics_rates_json_files/*_life_ethics_rates.json
 */

import type { ExamRoundInfo, OmrOptionData } from '../types/omr';

interface RawQuestionPage {
  page: number;
  text: string;
  extraction?: string;
}

interface RawQuestionFile {
  source_file: string;
  year: number;
  month: string;
  subject: string;
  pages: RawQuestionPage[];
}

interface RawExpQuestion {
  question_no: number;
  topic: string;
  thinkers: string[];
  answer: number;
  key_point: string;
}

interface RawExpFile {
  exam_id: string;
  academic_year: number;
  exam_name: string;
  subject: string;
  source_file: string;
  questions: RawExpQuestion[];
}

interface RawRateQuestion {
  question_no: number;
  wrong_rate_rank?: number;
  wrong_rate?: number;
  score?: number;
  answer: number;
  choice_rates?: Record<string, number>;
  top_trap_choice?: number;
  top_trap_rate?: number;
}

interface RawRateFile {
  exam_id: string;
  academic_year: number;
  exam_name: string;
  subject: string;
  source_file: string;
  questions: RawRateQuestion[];
}

// Vite의 import.meta.glob을 사용하여 3개 폴더의 모든 JSON을 자동 로드
const questionModules = import.meta.glob<RawQuestionFile>(
  '../data/life_ethics_json_files/*_life_ethics.json',
  { eager: true, import: 'default' }
);

const expModules = import.meta.glob<RawExpFile>(
  '../data/life_ethics_exp_json_files/*_life_ethics_exp.json',
  { eager: true, import: 'default' }
);

const rateModules = import.meta.glob<RawRateFile>(
  '../data/life_ethics_rates_json_files/*_life_ethics_rates.json',
  { eager: true, import: 'default' }
);

/** 파일 경로에서 '2024_06' 같은 회차 키 추출 */
function extractExamKey(filePath: string): string {
  const fileName = filePath.split('/').pop() ?? '';
  const match = fileName.match(/^(\d{4}_\d{2})_/);
  return match ? match[1] : fileName;
}

function monthToExamType(
  month: string
): '6월 모의평가' | '9월 모의평가' | '수능' {
  if (month === '06') return '6월 모의평가';
  if (month === '09') return '9월 모의평가';
  return '수능';
}

/**
 * PDF 추출 텍스트에서 문항 번호(1~20)별 ①~⑤ 선지 텍스트를 파싱합니다.
 */
function parseOptionsFromPages(
  pages: RawQuestionPage[]
): Record<number, Record<number, string>> {
  const result: Record<number, Record<number, string>> = {};
  const isOcr = pages.some((p) => p.extraction === 'ocr');
  if (isOcr) {
    // 2단 OCR 텍스트는 좌우 칼럼이 가로로 섞여 있어 선지 원문 파싱을 생략하고 해설 데이터를 활용합니다.
    return result;
  }

  const fullText = pages.map((p) => p.text).join('\n');
  const qRegex = /(?:^|\n)(\d{1,2})\.\s+/g;
  const qPositions: Array<{ qNum: number; start: number }> = [];

  let m: RegExpExecArray | null;
  while ((m = qRegex.exec(fullText)) !== null) {
    const qNum = Number(m[1]);
    if (qNum >= 1 && qNum <= 20) {
      qPositions.push({ qNum, start: m.index });
    }
  }

  for (let i = 0; i < qPositions.length; i++) {
    const cur = qPositions[i];
    const nextStart =
      i + 1 < qPositions.length ? qPositions[i + 1].start : fullText.length;
    const block = fullText.slice(cur.start, nextStart);

    // ① ~ ⑤ 위치 찾기
    const markers = ['①', '②', '③', '④', '⑤'];
    const markerIndices: Array<{ optNum: number; idx: number }> = [];

    for (let k = 0; k < markers.length; k++) {
      // 문항 내 선지는 보통 줄바꿈 뒤 또는 공백 뒤에 나옴 (마지막 등장 우선이 안전)
      const idx = block.lastIndexOf(markers[k]);
      if (idx !== -1) {
        markerIndices.push({ optNum: k + 1, idx });
      }
    }

    markerIndices.sort((a, b) => a.idx - b.idx);

    if (markerIndices.length > 0) {
      const optsMap: Record<number, string> = {};
      for (let k = 0; k < markerIndices.length; k++) {
        const startIdx = markerIndices[k].idx + 1;
        const endIdx =
          k + 1 < markerIndices.length
            ? markerIndices[k + 1].idx
            : block.length;
        let rawOpt = block.slice(startIdx, endIdx);

        // 페이지 하단 저작권/헤더 문구 제거
        rawOpt = rawOpt
          .replace(/이 문제지에 관한 저작권은.*$/gs, '')
          .replace(/\d{4}학년도 대학수학능력시험.*$/gs, '')
          .replace(/사회탐구\s*영역.*$/gs, '')
          .replace(/\s+/g, ' ')
          .trim();

        optsMap[markerIndices[k].optNum] = rawOpt;
      }
      result[cur.qNum] = optsMap;
    }
  }

  return result;
}

/**
 * 로드된 27개 JSON 파일을 결합하여 ExamRoundInfo[]와 OmrOptionData[] 생성
 */
function buildIntegratedExamData(): {
  examRounds: ExamRoundInfo[];
  optionsByExam: Record<string, OmrOptionData[]>;
} {
  const qByKey: Record<string, RawQuestionFile> = {};
  const expByKey: Record<string, RawExpFile> = {};
  const rateByKey: Record<string, RawRateFile> = {};

  for (const [path, mod] of Object.entries(questionModules)) {
    qByKey[extractExamKey(path)] = mod;
  }
  for (const [path, mod] of Object.entries(expModules)) {
    expByKey[extractExamKey(path)] = mod;
  }
  for (const [path, mod] of Object.entries(rateModules)) {
    rateByKey[extractExamKey(path)] = mod;
  }

  const keys = Object.keys(expByKey).sort();
  const examRounds: ExamRoundInfo[] = [];
  const optionsByExam: Record<string, OmrOptionData[]> = {};

  for (const key of keys) {
    const expFile = expByKey[key];
    const qFile = qByKey[key];
    const rateFile = rateByKey[key];

    const month = key.split('_')[1] ?? '06';
    const examType = monthToExamType(month);
    const examId = `${key}_life_ethics`;

    examRounds.push({
      examId,
      academicYear: expFile.academic_year,
      examType,
      subject: expFile.subject || '생활과 윤리',
      title: `${expFile.exam_name} · ${expFile.subject} (실제 기출 20문항 · 오답률 연동)`,
      questionCount: expFile.questions.length,
      isDemo: false,
    });

    const parsedOptionsMap = qFile ? parseOptionsFromPages(qFile.pages) : {};
    const rateMap = new Map<number, RawRateQuestion>();
    if (rateFile) {
      for (const rq of rateFile.questions) {
        rateMap.set(rq.question_no, rq);
      }
    }

    const examOptions: OmrOptionData[] = [];

    for (const expQ of expFile.questions) {
      const qNum = expQ.question_no;
      const rateQ = rateMap.get(qNum);
      const parsedOpts = parsedOptionsMap[qNum] ?? {};

      // 대표 개념 태그 구성: 주제(topic)와 사상가(thinkers) 결합
      const thinkers = expQ.thinkers ?? [];
      const primaryTag =
        thinkers.length > 0
          ? `${thinkers.join(' · ')} (${expQ.topic})`
          : expQ.topic;
      const conceptTags = [primaryTag, ...thinkers];

      for (let optNum = 1; optNum <= 5; optNum++) {
        const optionId = `${examId}_q${String(qNum).padStart(2, '0')}_opt${optNum}`;
        const choiceRate = rateQ?.choice_rates?.[String(optNum)];
        const parsedText = parsedOpts[optNum];

        const optionText =
          parsedText && parsedText.length > 1
            ? parsedText
            : `[${qNum}번 ${optNum}번 선지] ${expQ.topic} (${thinkers.join(', ')}) — OCR 문항은 문제지 원문과 함께 확인해 주세요.`;

        examOptions.push({
          optionId,
          examId,
          academicYear: expFile.academic_year,
          examType,
          subject: expFile.subject || '생활과 윤리',
          questionNumber: qNum,
          questionTopic: expQ.topic,
          optionNumber: optNum,
          optionText,
          correctJudgment: optNum === expQ.answer,
          conceptTags,
          explanation: expQ.key_point,
          source: `${expFile.exam_name} ${qNum}번 (${qFile?.source_file ?? expFile.source_file})`,
          isDemo: false,
          thinkers,
          questionWrongRate: rateQ?.wrong_rate,
          wrongRateRank: rateQ?.wrong_rate_rank,
          optionChoiceRate: choiceRate,
          topTrapChoice: rateQ?.top_trap_choice,
          questionScore: rateQ?.score,
          correctAnswerNumber: expQ.answer,
        });
      }
    }

    optionsByExam[examId] = examOptions;
  }

  return { examRounds, optionsByExam };
}

export const INTEGRATED_EXAM_DATA = buildIntegratedExamData();
