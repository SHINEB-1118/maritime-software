# 구현 설명

이 문서는 실제로 작성된 코드와 위치만 설명합니다. 코드는 Claude Code가 작성했습니다.

## 1. 파일과 로딩 순서

- `index.html`이 `style.css`를 불러오고, 본문 끝에서 `questions.js` → `app.js` 순서로 일반 `<script>`를 불러옵니다.
  ES 모듈이나 `fetch`를 쓰지 않으므로 `file://`에서 더블클릭해도 동작하도록 설계했습니다.
- `questions.js`는 `window.QUESTIONS = [...]` 한 개의 배열만 정의합니다.
- `app.js` 전체는 즉시 실행 함수 하나로 감싸 전역 변수는 `window.ExamCore`만 남깁니다.

## 2. 순수 함수 (`app.js` 앞부분, ExamCore)

| 함수 | 위치 | 역할 |
|---|---|---|
| `sampleQuestions(pool, count = 25, rng = Math.random)` | `app.js:16` | 배열 복사본을 Fisher-Yates로 섞은 뒤 앞에서 `count`개를 반환. 원본은 바꾸지 않으며 문제가 부족하면 `RangeError` |
| `normalizeAnswer(value)` | `app.js:31` | NFC 정규화 → 모든 공백(`\s`, 전각 공백 포함) 제거 → 영문 소문자 |
| `isBlankResponse(value)` | `app.js:36` | 정규화 결과가 빈 문자열이면 미응답 |
| `isCorrect(question, response)` | `app.js:41` | 객관식은 `Number(response) === answer`. 단답형은 정규화한 입력이 `accepted`(+`answer`) 중 하나의 정규화 값과 **완전히 같을 때만** 정답. `includes` 같은 부분 일치는 쓰지 않음 |
| `gradeExam(questions, responses, passMark = 18)` | `app.js:55` | 맞춘 개수, 총 문제 수, `correct >= 18` 여부를 반환. `responses`의 빈 칸(null·공백)은 오답 |
| `formatLocalDate(date = new Date())` | `app.js:66` | `getFullYear/getMonth/getDate`로 로컬 달력 기준 `YYYY-MM-DD`. UTC인 `toISOString`은 쓰지 않음 |
| `parseRecords(raw)` | `app.js:83` | localStorage 문자열을 `{ records, corrupted }`로 해석. JSON 오류·배열 아님·잘못된 항목이 있으면 `corrupted: true`, 올바른 항목만 남김 |
| `createRecord(existing, result, date)` | `app.js:97` | `{ date, round, correct, total, passed }` 생성. `round = 기존 기록 수 + 1` |
| `sortRecordsNewestFirst(records)` | `app.js:109` | 회차 내림차순 복사본 |

내보내기(`app.js:113~134`):

- `module.exports`가 있으면(Node) `ExamCore`를 내보냅니다.
- `window`가 있으면 `window.ExamCore`에 둡니다.
- `document`가 없으면 그 자리에서 함수를 빠져나가므로 Node에서는 UI 코드가 실행되지 않습니다.

## 3. 기록 저장 (`app.js`의 `store`, `getStorage`, `loadRecords`, `appendRecord`)

- 키: `smartExamRecords.v1`. 값은 기록 객체 배열(JSON)입니다.
- `getStorage`는 `localStorage` 접근과 시험용 쓰기/삭제를 `try/catch`로 확인합니다. 실패하면 `store.available = false`가 되고
  기록은 메모리(`store.memory`)에만 유지하며 안내 문구(`store.notice`)를 채점 알림창과 기록 화면에 보여 줍니다.
- `loadRecords`는 손상된 값을 발견하면 원본 문자열을 `smartExamRecords.v1.corrupt`에 보관하고, 읽을 수 있는 기록만 다시 저장합니다.
- `appendRecord`는 `finishExam`에서만 호출됩니다. `setItem` 실패(용량 초과 등) 시에도 예외를 밖으로 던지지 않고 메모리로 전환합니다.

## 4. 화면 상태와 동작

상태 객체 `state = { questions, responses, index, finished }`.

| 동작 | 함수 | 내용 |
|---|---|---|
| 시작 | `startExam` | `sampleQuestions(window.QUESTIONS, 25)`로 25문제를 뽑고 응답 배열을 `null` 25칸으로 초기화 |
| 문제 표시 | `renderQuestion` | 진행 텍스트 `n / 25`와 진행 막대 갱신. 객관식은 `<label class="option">` 안에 라디오·기호·보기 글자를 넣어 글자를 눌러도 선택됨. 단답형은 `<label for>` + `<input type="text">`. 모든 데이터는 `textContent`로 넣음 |
| 답 확인 | `showAnswer` | 답 확인 영역에 `정답 ② 보기 내용`(단답형은 원문 정답)과 해설(있을 때만) 표시 |
| 해설 비우기 | `clearFeedback` | `renderQuestion`이 호출할 때마다 답 확인 영역을 안내 문구로 되돌림 |
| Next | `onNext` | `readCurrentResponse` → `isBlankResponse`면 알림창 "답을 하지 않으면 모의고사가 진행되지 않아요"를 띄우고 멈춤. 1~24번은 다음 문제로, 25번은 `finishExam` 후 "25문제 중 OO문제 정답"과 pass/fail 알림창 |
| 채점·저장 | `finishExam` | `gradeExam` → `state.finished = true` → `appendRecord` 한 번. 이후 `onNext`는 `state.finished`이면 바로 반환하고 [Next] 버튼은 비활성화되어 중복 저장이 없음 |
| 모의종료 | `onEnd` | 채점이 끝났으면 저장 없이 `showRecords`. 도중이면 확인/취소 알림창 "지금 종료하면 안 푼 문제는 오답으로 기록됩니다". [확인] 시 현재 화면의 답(비어 있지 않을 때)까지 반영해 `finishExam` 후 기록 화면 |
| 기록 화면 | `showRecords` | `loadRecords` → 회차 내림차순으로 날짜 / 회차 / `맞춘개수/25` / pass·fail 표. 기록이 없으면 빈 안내. 하단 [새 모의고사 시작]은 `startExam` |

## 5. 알림창 (`openDialog`, `closeDialog`)

- `index.html`의 `<dialog id="dialog">` 하나를 재사용하며 `showModal()`로 화면 가운데에 띄웁니다(배경 클릭 비활성, 포커스 가둠).
- 단순 알림은 [확인]에, 도중 종료 확인은 되돌리기 어려운 동작이므로 [취소]에 처음 초점을 둡니다.
- Esc(`cancel` 이벤트)는 기본 닫기를 막고, 확인/취소 알림에서는 [취소], 단순 알림에서는 [확인]과 같게 처리합니다.
- 닫힌 뒤 원래 초점 위치로 돌아가며, 그 버튼이 비활성화됐으면(채점 후 [Next]) [모의종료]로 이동합니다.
- `showModal`이 없는 브라우저에서는 `open` 속성만 붙이는 대체 경로가 있습니다(이 경우 모달 동작은 보장되지 않음).

## 6. 레이아웃 (`style.css`)

- 시험 화면 `.exam-screen`: `height: 100vh; height: 100dvh;` + `grid-template-rows: auto minmax(0, 1fr)`.
- 본문 `.exam-body`: `grid-template-rows: minmax(0, 2fr) minmax(0, 1fr)` → 문제 영역 2/3, 답 확인 영역 1/3.
  각 `.pane`은 `overflow-y: auto`로 따로 스크롤됩니다.
- 상단 바 `.topbar-row`: 왼쪽 진행 텍스트, 오른쪽 버튼 3개(`white-space: nowrap`, 최소 높이 44px).
  `@media (max-width: 400px)`에서 여백과 글자 크기를 줄이고, `@media (max-width: 339px)`에서는 버튼 줄을 아래로 내려 잘림을 막습니다.
- 글꼴은 시스템 글꼴(맑은 고딕, Apple SD Gothic Neo 등)만 지정하며 외부 리소스를 불러오지 않습니다.
- 긴 문장은 `word-break: keep-all; overflow-wrap: anywhere;`로 줄바꿈합니다.

## 7. 테스트 (`tests/exam.test.cjs`)

- `require('../app.js')`로 ExamCore를 불러오고, `questions.js`는 `vm.runInNewContext`로 `{ window: {} }` 안에서 실행해 배열을 얻습니다.
  이 배열은 별도 realm에 속하므로, `deepStrictEqual`로 비교할 배열은 `Array.from(QUESTIONS, …)`으로 현재 realm 배열로 옮긴 뒤 비교합니다.
- 원문 정답 대조는 `tests/fixtures/source-answer-keys.json`(원문 PDF 정답표에서 별도 추출한 220개 정답)을 기준으로 하며,
  `source-private/`가 없어도 항상 실행됩니다. 기준 파일의 ID 집합이 `questions.js`와 정확히 같은지도 검사합니다.
- 무작위 추출은 시드 고정 난수(mulberry32)로 결정적으로 검사합니다.
