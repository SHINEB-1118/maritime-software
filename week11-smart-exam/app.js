// 스마트공장 수준확인 심사원 모의시험 앱
// - 순수 함수(ExamCore)는 브라우저에서는 window.ExamCore, Node에서는 module.exports로 내보낸다.
// - DOM이 없는 환경(Node 테스트)에서는 UI를 초기화하지 않는다.
(function () {
  'use strict';

  const EXAM_SIZE = 25;
  const PASS_MARK = 18;
  const STORAGE_KEY = 'smartExamRecords.v1';

  // ---------------------------------------------------------------------------
  // 순수 함수
  // ---------------------------------------------------------------------------

  // Fisher-Yates 셔플로 pool에서 중복 없이 count개를 뽑는다. pool은 변경하지 않는다.
  function sampleQuestions(pool, count = EXAM_SIZE, rng = Math.random) {
    if (!Array.isArray(pool)) throw new TypeError('문제 목록이 배열이 아닙니다.');
    if (!Number.isInteger(count) || count < 0) throw new RangeError('뽑을 문제 수가 올바르지 않습니다.');
    if (pool.length < count) throw new RangeError('문제 수가 부족합니다.');
    const copy = pool.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy.slice(0, count);
  }

  // 단답형 비교용: 모든 공백 제거 + 영문 소문자화 (한글 조합형 입력은 NFC로 통일)
  function normalizeAnswer(value) {
    if (value === null || value === undefined) return '';
    return String(value).normalize('NFC').replace(/\s+/g, '').toLowerCase();
  }

  function isBlankResponse(value) {
    return normalizeAnswer(value) === '';
  }

  // 객관식: 보기 번호 일치 / 단답형: 정규화 후 accepted 중 하나와 완전히 같을 때만 정답
  function isCorrect(question, response) {
    if (!question || isBlankResponse(response)) return false;
    if (question.type === 'choice') {
      return Number(response) === question.answer;
    }
    if (question.type === 'short') {
      const given = normalizeAnswer(response);
      const candidates = (Array.isArray(question.accepted) ? question.accepted : []).concat(question.answer);
      return candidates.some((candidate) => normalizeAnswer(candidate) !== '' && normalizeAnswer(candidate) === given);
    }
    return false;
  }

  // responses[i]가 비어 있으면(미응답) 오답으로 처리한다.
  function gradeExam(questions, responses, passMark = PASS_MARK) {
    const list = Array.isArray(questions) ? questions : [];
    const answers = Array.isArray(responses) ? responses : [];
    let correct = 0;
    list.forEach((question, index) => {
      if (isCorrect(question, answers[index])) correct += 1;
    });
    return { correct, total: list.length, passed: correct >= passMark };
  }

  // 로컬 시간 기준 YYYY-MM-DD (toISOString은 UTC라 사용하지 않음)
  function formatLocalDate(date = new Date()) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function isValidRecord(record) {
    return Boolean(record) &&
      typeof record.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(record.date) &&
      Number.isInteger(record.round) && record.round > 0 &&
      Number.isInteger(record.correct) && record.correct >= 0 &&
      Number.isInteger(record.total) && record.total > 0 && record.correct <= record.total &&
      typeof record.passed === 'boolean';
  }

  // localStorage 원본 문자열을 기록 배열로 해석한다. 손상된 경우 corrupted=true.
  function parseRecords(raw) {
    if (raw === null || raw === undefined || raw === '') return { records: [], corrupted: false };
    let data;
    try {
      data = JSON.parse(raw);
    } catch (error) {
      return { records: [], corrupted: true };
    }
    if (!Array.isArray(data)) return { records: [], corrupted: true };
    const records = data.filter(isValidRecord);
    return { records, corrupted: records.length !== data.length };
  }

  // 회차는 저장된 기록 수 + 1
  function createRecord(existingRecords, result, date = new Date()) {
    const count = Array.isArray(existingRecords) ? existingRecords.length : 0;
    return {
      date: formatLocalDate(date),
      round: count + 1,
      correct: result.correct,
      total: result.total,
      passed: result.passed
    };
  }

  // 최신 기록이 위로 오도록 회차 역순 정렬
  function sortRecordsNewestFirst(records) {
    return records.slice().sort((a, b) => b.round - a.round);
  }

  const ExamCore = {
    EXAM_SIZE,
    PASS_MARK,
    STORAGE_KEY,
    sampleQuestions,
    normalizeAnswer,
    isBlankResponse,
    isCorrect,
    gradeExam,
    formatLocalDate,
    parseRecords,
    createRecord,
    sortRecordsNewestFirst
  };

  if (typeof module === 'object' && module && module.exports) {
    module.exports = ExamCore;
  }
  if (typeof window !== 'undefined') {
    window.ExamCore = ExamCore;
  }
  if (typeof document === 'undefined') return;

  // ---------------------------------------------------------------------------
  // 기록 저장소 (localStorage 사용 불가 시 메모리로 대체)
  // ---------------------------------------------------------------------------

  const store = {
    available: true,
    memory: [],
    notice: ''
  };

  function getStorage() {
    try {
      const storage = window.localStorage;
      const probe = '__smartExamProbe__';
      storage.setItem(probe, '1');
      storage.removeItem(probe);
      return storage;
    } catch (error) {
      return null;
    }
  }

  function loadRecords() {
    // 이번 세션에서 저장에 실패한 적이 있으면 메모리 기록을 계속 사용한다.
    if (!store.available && store.memory.length) return store.memory.slice();
    const storage = getStorage();
    if (!storage) {
      store.available = false;
      store.notice = '이 브라우저에서는 기록을 저장할 수 없어, 기록은 이 창을 닫기 전까지만 유지됩니다.';
      return store.memory.slice();
    }
    store.available = true;
    let raw = null;
    try {
      raw = storage.getItem(STORAGE_KEY);
    } catch (error) {
      raw = null;
    }
    const parsed = parseRecords(raw);
    if (parsed.corrupted) {
      // 손상된 원본은 지우지 않고 별도 키에 보관한 뒤, 읽을 수 있는 기록만 사용한다.
      try {
        storage.setItem(STORAGE_KEY + '.corrupt', raw);
        storage.setItem(STORAGE_KEY, JSON.stringify(parsed.records));
        store.notice = '저장된 기록 일부를 읽을 수 없어 제외했습니다. 원본은 "' + STORAGE_KEY + '.corrupt" 항목에 보관했습니다.';
      } catch (error) {
        // 보관에 실패해도 앱은 계속 동작한다.
        store.notice = '저장된 기록 일부를 읽을 수 없어 제외했습니다.';
      }
    }
    return parsed.records;
  }

  // 새 기록을 만들어 저장하고, 만든 기록을 반환한다. 채점 시 한 번만 호출된다.
  function appendRecord(result) {
    const records = loadRecords();
    const record = createRecord(records, result, new Date());
    records.push(record);
    if (store.available) {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
        return record;
      } catch (error) {
        store.available = false;
        store.notice = '기록을 저장하지 못했습니다(저장 공간 부족 또는 브라우저 설정). 이번 기록은 이 창을 닫기 전까지만 유지됩니다.';
      }
    }
    store.memory = records;
    return record;
  }

  // ---------------------------------------------------------------------------
  // 화면 상태와 렌더링
  // ---------------------------------------------------------------------------

  const CIRCLED = ['①', '②', '③', '④'];

  const state = {
    questions: [],
    responses: [],
    index: 0,
    finished: false
  };

  const el = {};

  function $(id) {
    return document.getElementById(id);
  }

  function showScreen(name) {
    ['start', 'exam', 'records'].forEach((screen) => {
      el[screen + 'Screen'].hidden = screen !== name;
    });
  }

  function currentQuestion() {
    return state.questions[state.index];
  }

  function readCurrentResponse() {
    const question = currentQuestion();
    if (!question) return null;
    if (question.type === 'choice') {
      const checked = el.questionBody.querySelector('input[name="choice"]:checked');
      return checked ? Number(checked.value) : null;
    }
    const input = el.questionBody.querySelector('#shortAnswer');
    return input ? input.value : null;
  }

  function renderQuestion() {
    const question = currentQuestion();
    const number = state.index + 1;
    el.progressText.textContent = number + ' / ' + EXAM_SIZE;
    el.progressBar.style.width = (number / EXAM_SIZE * 100) + '%';
    el.progressTrack.setAttribute('aria-valuenow', String(number));

    el.questionMeta.textContent = question.id + ' · ' + (question.type === 'choice' ? '객관식' : '단답형');
    el.questionText.textContent = question.question;
    el.questionBody.replaceChildren();

    const saved = state.responses[state.index];
    if (question.type === 'choice') {
      const group = document.createElement('div');
      group.className = 'options';
      group.setAttribute('role', 'radiogroup');
      group.setAttribute('aria-labelledby', 'questionText');
      question.options.forEach((text, i) => {
        const label = document.createElement('label');
        label.className = 'option';
        const input = document.createElement('input');
        input.type = 'radio';
        input.name = 'choice';
        input.value = String(i + 1);
        input.checked = saved === i + 1;
        input.disabled = state.finished;
        const mark = document.createElement('span');
        mark.className = 'option-mark';
        mark.textContent = CIRCLED[i];
        const span = document.createElement('span');
        span.className = 'option-text';
        span.textContent = text;
        label.append(input, mark, span);
        group.append(label);
      });
      el.questionBody.append(group);
    } else {
      const label = document.createElement('label');
      label.className = 'short-label';
      label.htmlFor = 'shortAnswer';
      label.textContent = '답 입력';
      const input = document.createElement('input');
      input.type = 'text';
      input.id = 'shortAnswer';
      input.className = 'short-input';
      input.autocomplete = 'off';
      input.spellcheck = false;
      input.value = typeof saved === 'string' ? saved : '';
      input.disabled = state.finished;
      el.questionBody.append(label, input);
    }

    el.questionPane.scrollTop = 0;
    clearFeedback();
    updateExamButtons();
  }

  function clearFeedback() {
    el.feedback.replaceChildren();
    const hint = document.createElement('p');
    hint.className = 'feedback-hint';
    hint.textContent = state.finished
      ? '채점이 끝났습니다. [모의종료]를 누르면 기록 화면으로 이동합니다.'
      : '[답 확인]을 누르면 이곳에 정답과 해설이 표시됩니다.';
    el.feedback.append(hint);
    el.feedbackPane.scrollTop = 0;
  }

  function showAnswer() {
    const question = currentQuestion();
    el.feedback.replaceChildren();

    const answerLine = document.createElement('p');
    answerLine.className = 'feedback-answer';
    const strong = document.createElement('strong');
    strong.textContent = '정답 ';
    answerLine.append(strong);
    if (question.type === 'choice') {
      answerLine.append(CIRCLED[question.answer - 1] + ' ' + question.options[question.answer - 1]);
    } else {
      answerLine.append(question.answer);
    }
    el.feedback.append(answerLine);

    if (question.explanation) {
      const exp = document.createElement('p');
      exp.className = 'feedback-explanation';
      const label = document.createElement('strong');
      label.textContent = '해설 ';
      exp.append(label, question.explanation);
      el.feedback.append(exp);
    }
    el.feedbackPane.scrollTop = 0;
  }

  function updateExamButtons() {
    el.nextBtn.disabled = state.finished;
  }

  function focusQuestion() {
    el.questionText.focus({ preventScroll: true });
  }

  // ---------------------------------------------------------------------------
  // 가운데 알림창 (<dialog>)
  // ---------------------------------------------------------------------------

  let dialogHandlers = null;

  function openDialog(options) {
    // options: { title, lines: [...], confirmText?, cancelText?, onConfirm?, onCancel? }
    el.dialogTitle.textContent = options.title || '알림';
    el.dialogMessage.replaceChildren();
    options.lines.forEach((line) => {
      const p = document.createElement('p');
      if (typeof line === 'string') {
        p.textContent = line;
      } else {
        p.textContent = line.text;
        if (line.className) p.className = line.className;
      }
      el.dialogMessage.append(p);
    });
    el.dialogConfirm.textContent = options.confirmText || '확인';
    el.dialogCancel.hidden = !options.cancelText;
    el.dialogCancel.textContent = options.cancelText || '취소';

    dialogHandlers = {
      confirm: options.onConfirm || null,
      cancel: options.cancelText ? (options.onCancel || null) : (options.onConfirm || null),
      returnFocus: document.activeElement
    };

    if (typeof el.dialog.showModal === 'function') {
      if (!el.dialog.open) el.dialog.showModal();
    } else {
      el.dialog.setAttribute('open', '');
    }
    // 되돌리기 어려운 동작(도중 종료)은 [취소]에, 단순 알림은 [확인]에 초점
    (options.cancelText ? el.dialogCancel : el.dialogConfirm).focus();
  }

  function closeDialog(kind) {
    const handlers = dialogHandlers;
    dialogHandlers = null;
    if (typeof el.dialog.close === 'function') {
      if (el.dialog.open) el.dialog.close();
    } else {
      el.dialog.removeAttribute('open');
    }
    if (handlers && handlers.returnFocus && document.contains(handlers.returnFocus) &&
        typeof handlers.returnFocus.focus === 'function') {
      // 채점 후 [Next]가 비활성화되면 [모의종료]로 초점을 옮긴다.
      (handlers.returnFocus.disabled ? el.endBtn : handlers.returnFocus).focus();
    }
    const action = handlers ? handlers[kind] : null;
    if (action) action();
  }

  // ---------------------------------------------------------------------------
  // 동작
  // ---------------------------------------------------------------------------

  function startExam() {
    let picked;
    try {
      picked = sampleQuestions(window.QUESTIONS, EXAM_SIZE);
    } catch (error) {
      openDialog({ title: '문제를 불러올 수 없음', lines: ['문제 데이터(questions.js)를 확인해 주세요.'] });
      return;
    }
    state.questions = picked;
    state.responses = new Array(EXAM_SIZE).fill(null);
    state.index = 0;
    state.finished = false;
    showScreen('exam');
    renderQuestion();
    focusQuestion();
  }

  function finishExam() {
    const result = gradeExam(state.questions, state.responses);
    state.finished = true;
    appendRecord(result);
    return result;
  }

  function onNext() {
    if (state.finished) return;
    const response = readCurrentResponse();
    if (isBlankResponse(response)) {
      openDialog({ title: '알림', lines: ['답을 하지 않으면 모의고사가 진행되지 않아요'] });
      return;
    }
    state.responses[state.index] = response;

    if (state.index < EXAM_SIZE - 1) {
      state.index += 1;
      renderQuestion();
      focusQuestion();
      return;
    }

    const result = finishExam();
    renderQuestion();
    openDialog({
      title: '채점 결과',
      lines: [
        EXAM_SIZE + '문제 중 ' + result.correct + '문제 정답',
        { text: result.passed ? 'pass' : 'fail', className: result.passed ? 'result pass' : 'result fail' }
      ].concat(store.notice ? [{ text: store.notice, className: 'dialog-note' }] : [])
    });
  }

  function onEnd() {
    if (state.finished) {
      showRecords();
      return;
    }
    openDialog({
      title: '모의종료',
      lines: ['지금 종료하면 안 푼 문제는 오답으로 기록됩니다'],
      confirmText: '확인',
      cancelText: '취소',
      onConfirm: () => {
        const response = readCurrentResponse();
        if (!isBlankResponse(response)) state.responses[state.index] = response;
        finishExam();
        showRecords();
      }
    });
  }

  function showRecords() {
    const records = sortRecordsNewestFirst(loadRecords());
    el.recordsBody.replaceChildren();
    records.forEach((record) => {
      const tr = document.createElement('tr');
      const cells = [
        record.date,
        record.round + '회',
        record.correct + '/' + record.total
      ];
      cells.forEach((text) => {
        const td = document.createElement('td');
        td.textContent = text;
        tr.append(td);
      });
      const resultCell = document.createElement('td');
      const badge = document.createElement('span');
      badge.className = 'badge ' + (record.passed ? 'pass' : 'fail');
      badge.textContent = record.passed ? 'pass' : 'fail';
      resultCell.append(badge);
      tr.append(resultCell);
      el.recordsBody.append(tr);
    });
    el.recordsTable.hidden = records.length === 0;
    el.recordsEmpty.hidden = records.length !== 0;
    el.recordsNotice.hidden = !store.notice;
    el.recordsNotice.textContent = store.notice;
    showScreen('records');
    el.recordsTitle.focus({ preventScroll: true });
  }

  function init() {
    [
      'startScreen', 'examScreen', 'recordsScreen',
      'startBtn', 'startRecordsBtn', 'startError',
      'progressText', 'progressTrack', 'progressBar',
      'checkBtn', 'nextBtn', 'endBtn',
      'questionPane', 'questionMeta', 'questionText', 'questionBody',
      'feedbackPane', 'feedback',
      'recordsTitle', 'recordsTable', 'recordsBody', 'recordsEmpty', 'recordsNotice', 'newExamBtn',
      'dialog', 'dialogTitle', 'dialogMessage', 'dialogConfirm', 'dialogCancel'
    ].forEach((id) => { el[id] = $(id); });

    const ready = Array.isArray(window.QUESTIONS) && window.QUESTIONS.length >= EXAM_SIZE;
    if (!ready) {
      el.startBtn.disabled = true;
      el.startError.hidden = false;
      el.startError.textContent = '문제 데이터(questions.js)를 불러오지 못했습니다. 파일이 index.html과 같은 폴더에 있는지 확인해 주세요.';
    }

    el.startBtn.addEventListener('click', startExam);
    el.startRecordsBtn.addEventListener('click', showRecords);
    el.newExamBtn.addEventListener('click', startExam);
    el.checkBtn.addEventListener('click', showAnswer);
    el.nextBtn.addEventListener('click', onNext);
    el.endBtn.addEventListener('click', onEnd);

    el.dialogConfirm.addEventListener('click', () => closeDialog('confirm'));
    el.dialogCancel.addEventListener('click', () => closeDialog('cancel'));
    // Esc: 확인/취소 알림은 [취소], 단순 알림은 [확인]과 같게 처리
    el.dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      closeDialog('cancel');
    });

    showScreen('start');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
