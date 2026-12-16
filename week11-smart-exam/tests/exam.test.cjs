// 실행: node --test tests/exam.test.cjs  (Node 내장 node:test만 사용, 별도 의존성 없음)
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const core = require(path.join(ROOT, 'app.js'));

function loadQuestions() {
  const code = fs.readFileSync(path.join(ROOT, 'questions.js'), 'utf8');
  const sandbox = { window: {} };
  vm.runInNewContext(code, sandbox, { filename: 'questions.js' });
  return sandbox.window.QUESTIONS;
}

const QUESTIONS = loadQuestions();
const byId = new Map(QUESTIONS.map((q) => [q.id, q]));

// 결정적인 테스트용 의사난수 (mulberry32)
function seededRng(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function expectedIds(prefix, count) {
  return Array.from({ length: count }, (_, i) => `${prefix}-${String(i + 1).padStart(3, '0')}`);
}

// ---------------------------------------------------------------------------
// 데이터 스키마
// ---------------------------------------------------------------------------

test('Node 환경에서 app.js는 UI 없이 순수 함수만 내보낸다', () => {
  for (const name of ['sampleQuestions', 'normalizeAnswer', 'isCorrect', 'gradeExam', 'formatLocalDate']) {
    assert.equal(typeof core[name], 'function', name);
  }
});

test('전체 220문제: 객관식 200, 단답형 20', () => {
  assert.ok(Array.isArray(QUESTIONS));
  assert.equal(QUESTIONS.length, 220);
  assert.equal(QUESTIONS.filter((q) => q.type === 'choice').length, 200);
  assert.equal(QUESTIONS.filter((q) => q.type === 'short').length, 20);
});

test('ID는 G-001~G-100, C-001~C-100, S-001~S-020 순서이며 중복·누락이 없다', () => {
  // QUESTIONS는 vm의 별도 realm 배열이라 map 결과도 그 realm의 Array가 된다.
  // deepStrictEqual은 prototype까지 비교하므로 현재 realm 배열로 옮긴 뒤 비교한다.
  const ids = Array.from(QUESTIONS, (q) => q.id);
  assert.deepEqual(ids, [...expectedIds('G', 100), ...expectedIds('C', 100), ...expectedIds('S', 20)]);
  assert.equal(new Set(ids).size, ids.length);
});

test('객관식: 보기 정확히 4개, 빈 값 없음, answer는 1~4 정수', () => {
  for (const q of QUESTIONS.filter((item) => item.id[0] !== 'S')) {
    assert.equal(q.type, 'choice', q.id);
    assert.ok(Array.isArray(q.options) && q.options.length === 4, `${q.id} 보기 개수`);
    for (const option of q.options) {
      assert.equal(typeof option, 'string', q.id);
      assert.ok(option.trim().length > 0, `${q.id} 빈 보기`);
      assert.equal(option, option.trim(), `${q.id} 앞뒤 공백`);
    }
    assert.ok(Number.isInteger(q.answer) && q.answer >= 1 && q.answer <= 4, `${q.id} answer`);
  }
});

test('단답형: answer 문자열, accepted 배열(answer 포함), explanation 문자열', () => {
  for (const q of QUESTIONS.filter((item) => item.id[0] === 'S')) {
    assert.equal(q.type, 'short', q.id);
    assert.equal(typeof q.answer, 'string', q.id);
    assert.ok(q.answer.trim().length > 0, q.id);
    assert.ok(Array.isArray(q.accepted) && q.accepted.length > 0, q.id);
    assert.ok(q.accepted.every((a) => typeof a === 'string' && a.trim().length > 0), q.id);
    assert.ok(q.accepted.includes(q.answer), `${q.id} accepted에 원문 정답 포함`);
    assert.equal(q.options, undefined, q.id);
  }
});

test('모든 문제에 문제 문장, explanation, source, sourcePage가 있다', () => {
  for (const q of QUESTIONS) {
    assert.equal(typeof q.question, 'string', q.id);
    assert.ok(q.question.trim().length > 0, q.id);
    assert.equal(typeof q.explanation, 'string', q.id);
    const expectedSource = q.id[0] === 'G' ? 'gemini-100' : 'claude-120';
    assert.equal(q.source, expectedSource, q.id);
    assert.ok(Number.isInteger(q.sourcePage) && q.sourcePage >= 1, q.id);
  }
  // Gemini 원문에는 해설이 없다
  assert.ok(QUESTIONS.filter((q) => q.id[0] === 'G').every((q) => q.explanation === ''));
});

test('문제·보기·해설에 머리말/쪽번호/영역 제목/보기 기호 잔여 문구가 없다', () => {
  const banned = [/Page\s*\d/i, /PAGE/, /예상문제집/, /\[제\d영역\]/, /정답표/, /객관식 예상문제/, /단답형 예상문제/, /[①②③④]/, /\n/];
  for (const q of QUESTIONS) {
    const texts = [q.question, q.explanation, ...(q.options || [])];
    for (const text of texts) {
      for (const pattern of banned) {
        assert.ok(!pattern.test(text), `${q.id}: ${pattern} → ${text}`);
      }
    }
  }
});

// ---------------------------------------------------------------------------
// 원문 정답표와 대조
// tests/fixtures/source-answer-keys.json: 원문 PDF 정답표(Gemini 15쪽, Claude 11~15쪽)에서
// 별도로 추출한 정답 기준 파일. source-private/ 없이도 항상 실행된다.
// ---------------------------------------------------------------------------

const ANSWER_KEY = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'fixtures', 'source-answer-keys.json'), 'utf8')
).answers;

function answerKeyRange(prefix, count) {
  return expectedIds(prefix, count).map((id) => {
    assert.ok(Object.prototype.hasOwnProperty.call(ANSWER_KEY, id), `정답 기준 파일에 ${id} 없음`);
    assert.ok(byId.has(id), `questions.js에 ${id} 없음`);
    return [id, ANSWER_KEY[id], byId.get(id).answer];
  });
}

test('정답 기준 파일은 220개 ID를 빠짐없이, 여분 없이 담고 있다', () => {
  const keyIds = Object.keys(ANSWER_KEY).sort();
  const questionIds = Array.from(QUESTIONS, (q) => q.id).sort();
  assert.equal(keyIds.length, 220);
  assert.deepEqual(keyIds, questionIds);
});

test('G-001~G-100 정답이 Gemini 원문 정답표(기준 파일)와 같다', () => {
  for (const [id, expected, actual] of answerKeyRange('G', 100)) {
    assert.ok(Number.isInteger(expected) && expected >= 1 && expected <= 4, `${id} 기준값`);
    assert.equal(actual, expected, id);
  }
});

test('C-001~C-100 정답이 Claude 원문 정답·해설표(기준 파일)와 같다', () => {
  for (const [id, expected, actual] of answerKeyRange('C', 100)) {
    assert.ok(Number.isInteger(expected) && expected >= 1 && expected <= 4, `${id} 기준값`);
    assert.equal(actual, expected, id);
  }
});

test('S-001~S-020 정답이 Claude 원문 단답형 정답표(기준 파일)와 같다', () => {
  for (const [id, expected, actual] of answerKeyRange('S', 20)) {
    assert.equal(typeof expected, 'string', `${id} 기준값`);
    assert.equal(actual, expected, id);
    // 원문 정답 문자열 그대로 입력해도 정답 처리되어야 한다.
    assert.equal(core.isCorrect(byId.get(id), expected), true, `${id} 원문 정답 채점`);
  }
});

// ---------------------------------------------------------------------------
// 무작위 추출
// ---------------------------------------------------------------------------

test('sampleQuestions: 220문제에서 중복 없는 25문제를 뽑는다(여러 시드)', () => {
  for (let seed = 1; seed <= 300; seed++) {
    const picked = core.sampleQuestions(QUESTIONS, 25, seededRng(seed));
    assert.equal(picked.length, 25);
    const ids = picked.map((q) => q.id);
    assert.equal(new Set(ids).size, 25, `seed ${seed}`);
    assert.ok(picked.every((q) => byId.get(q.id) === q));
  }
});

test('sampleQuestions: 기본값은 25문제이며 원본 배열을 바꾸지 않는다', () => {
  const before = QUESTIONS.map((q) => q.id).join(',');
  const picked = core.sampleQuestions(QUESTIONS);
  assert.equal(picked.length, 25);
  assert.equal(new Set(picked.map((q) => q.id)).size, 25);
  assert.equal(QUESTIONS.map((q) => q.id).join(','), before);
});

test('sampleQuestions: 여러 번 뽑으면 220문제 전체가 고르게 등장한다', () => {
  const rng = seededRng(2026);
  const seen = new Set();
  for (let i = 0; i < 200; i++) {
    core.sampleQuestions(QUESTIONS, 25, rng).forEach((q) => seen.add(q.id));
  }
  assert.equal(seen.size, 220);
});

test('sampleQuestions: 문제가 부족하면 오류', () => {
  assert.throws(() => core.sampleQuestions(QUESTIONS.slice(0, 10), 25), RangeError);
});

// ---------------------------------------------------------------------------
// 채점
// ---------------------------------------------------------------------------

function makeChoiceExam(correctCount, total = 25) {
  const questions = Array.from({ length: total }, (_, i) => ({
    id: `T-${i + 1}`, type: 'choice', question: 'q', options: ['a', 'b', 'c', 'd'], answer: 1
  }));
  const responses = questions.map((_, i) => (i < correctCount ? 1 : 2));
  return { questions, responses };
}

test('gradeExam: 17문제 정답은 fail', () => {
  const { questions, responses } = makeChoiceExam(17);
  assert.deepEqual(core.gradeExam(questions, responses), { correct: 17, total: 25, passed: false });
});

test('gradeExam: 18문제 정답은 pass', () => {
  const { questions, responses } = makeChoiceExam(18);
  assert.deepEqual(core.gradeExam(questions, responses), { correct: 18, total: 25, passed: true });
});

test('gradeExam: 0개 / 25개 경계', () => {
  assert.equal(core.gradeExam(...Object.values(makeChoiceExam(0))).passed, false);
  assert.equal(core.gradeExam(...Object.values(makeChoiceExam(25))).correct, 25);
});

test('gradeExam: 도중 종료 시 미응답(null/공백)은 오답으로 처리', () => {
  const { questions } = makeChoiceExam(0);
  const responses = new Array(25).fill(null);
  for (let i = 0; i < 10; i++) responses[i] = 1;
  responses[10] = '   ';
  assert.deepEqual(core.gradeExam(questions, responses), { correct: 10, total: 25, passed: false });
  assert.equal(core.gradeExam(questions, []).correct, 0);
});

test('isCorrect: 객관식은 번호(숫자/문자열)로 비교', () => {
  const q = byId.get('G-001'); // 원문 정답 ②
  assert.equal(core.isCorrect(q, 2), true);
  assert.equal(core.isCorrect(q, '2'), true);
  assert.equal(core.isCorrect(q, 1), false);
  assert.equal(core.isCorrect(q, null), false);
});

// ---------------------------------------------------------------------------
// 단답형 정규화
// ---------------------------------------------------------------------------

test('normalizeAnswer: 모든 공백 제거 + 영문 소문자', () => {
  assert.equal(core.normalizeAnswer('  5 명 '), '5명');
  assert.equal(core.normalizeAnswer('ENVIRONMENT'), 'environment');
  assert.equal(core.normalizeAnswer('디지털\t트윈\n'), '디지털트윈');
  assert.equal(core.normalizeAnswer('AI　기능'), 'ai기능');
  assert.equal(core.normalizeAnswer(null), '');
  assert.equal(core.normalizeAnswer(undefined), '');
  assert.equal(core.normalizeAnswer('   '), '');
});

test('isBlankResponse: 공백만 입력하면 미응답', () => {
  assert.equal(core.isBlankResponse(''), true);
  assert.equal(core.isBlankResponse('  \t '), true);
  assert.equal(core.isBlankResponse(null), true);
  assert.equal(core.isBlankResponse(3), false);
  assert.equal(core.isBlankResponse(' 3년 '), false);
});

test('isCorrect(단답형): accepted와 정규화 후 완전 일치만 정답', () => {
  const s008 = byId.get('S-008'); // 5명(5인)
  assert.equal(core.isCorrect(s008, '5'), true);
  assert.equal(core.isCorrect(s008, ' 5 인 '), true);
  assert.equal(core.isCorrect(s008, '5명(5인)'), true);
  assert.equal(core.isCorrect(s008, '15'), false, '부분 문자열 허용 금지');
  assert.equal(core.isCorrect(s008, '5명이상'), false, '부분 문자열 허용 금지');
  assert.equal(core.isCorrect(s008, ''), false);
  assert.equal(core.isCorrect(s008, '   '), false);

  const s013 = byId.get('S-013'); // Environment
  assert.equal(core.isCorrect(s013, 'environment'), true);
  assert.equal(core.isCorrect(s013, ' ENVIRONMENT '), true);
  assert.equal(core.isCorrect(s013, 'Environ'), false);

  const s020 = byId.get('S-020'); // AI(인공지능) 기능
  assert.equal(core.isCorrect(s020, 'ai 기능'), true);
  assert.equal(core.isCorrect(s020, '인공지능기능'), true);
  assert.equal(core.isCorrect(s020, 'AI 기능 평가'), false);

  const s009 = byId.get('S-009'); // 1,000점
  assert.equal(core.isCorrect(s009, '1000'), true);
  assert.equal(core.isCorrect(s009, '1 000점'), true);
  assert.equal(core.isCorrect(s009, '100'), false);
});

// ---------------------------------------------------------------------------
// 날짜와 기록
// ---------------------------------------------------------------------------

test('formatLocalDate: 로컬 달력 기준 YYYY-MM-DD (0 채움)', () => {
  assert.equal(core.formatLocalDate(new Date(2026, 0, 5)), '2026-01-05');
  assert.equal(core.formatLocalDate(new Date(2026, 11, 31, 23, 59, 59)), '2026-12-31');
  // 자정 직후: UTC 기준(toISOString)이라면 시간대에 따라 전날이 될 수 있는 시각
  assert.equal(core.formatLocalDate(new Date(2027, 0, 1, 0, 30)), '2027-01-01');
  assert.equal(core.formatLocalDate(new Date(2028, 1, 29, 12)), '2028-02-29');
  assert.match(core.formatLocalDate(), /^\d{4}-\d{2}-\d{2}$/);
});

test('createRecord: 회차는 저장된 기록 수 + 1, 항목은 날짜/회차/맞춘 개수/pass 여부', () => {
  const existing = [
    { date: '2026-12-01', round: 1, correct: 15, total: 25, passed: false },
    { date: '2026-12-02', round: 2, correct: 20, total: 25, passed: true }
  ];
  const record = core.createRecord(existing, { correct: 18, total: 25, passed: true }, new Date(2026, 11, 16, 9));
  assert.deepEqual(record, { date: '2026-12-16', round: 3, correct: 18, total: 25, passed: true });
  assert.equal(core.createRecord([], { correct: 0, total: 25, passed: false }, new Date(2026, 0, 1)).round, 1);
});

test('parseRecords: 비어 있음/손상/일부 손상 처리', () => {
  assert.deepEqual(core.parseRecords(null), { records: [], corrupted: false });
  assert.deepEqual(core.parseRecords(''), { records: [], corrupted: false });
  assert.deepEqual(core.parseRecords('{not json'), { records: [], corrupted: true });
  assert.deepEqual(core.parseRecords('{"a":1}'), { records: [], corrupted: true });
  const good = { date: '2026-12-16', round: 1, correct: 18, total: 25, passed: true };
  const mixed = JSON.stringify([good, { date: 'x' }, null, { ...good, round: 2, correct: 30 }]);
  assert.deepEqual(core.parseRecords(mixed), { records: [good], corrupted: true });
  assert.deepEqual(core.parseRecords(JSON.stringify([good])), { records: [good], corrupted: false });
});

test('sortRecordsNewestFirst: 최신 회차가 위로', () => {
  const records = [1, 3, 2].map((round) => ({ date: '2026-12-16', round, correct: 18, total: 25, passed: true }));
  assert.deepEqual(core.sortRecordsNewestFirst(records).map((r) => r.round), [3, 2, 1]);
  assert.deepEqual(records.map((r) => r.round), [1, 3, 2], '원본 유지');
});
