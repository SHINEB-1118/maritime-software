# 1차 구현 검토 기록 (실패 재현 → 수정)

이 문서는 Claude Code가 작성한 1차 구현을 별도 담당자(Codex)가 검증한 결과와,
그 결과를 바탕으로 Claude Code가 수정한 내용을 기록합니다.
사용자 본인의 반복 연습 기록이 아닙니다.

## 1. 누가 무엇을 했는가

| 구분 | 수행자 | 실행 여부 |
|---|---|---|
| 1차 구현 (코드, `questions.js` 변환, 문서) | Claude Code | — |
| 원본 PDF 추출 대조, `node --test` 실행, 브라우저 QA | **Codex가 실행한 검증** | 실행함 |
| 테스트 수정, `app.js` 결함 검토, 이 문서 작성 | Claude Code | **수정 후 테스트는 실행하지 않음** (이 세션에는 명령 실행 권한이 없음) |
| 수정 후 재실행 | 별도 담당자 예정 | 미실행 |

## 2. Codex가 실행한 검증 (1차 구현 기준)

### 2-1. 데이터 대조
- 원본 PDF를 따로 추출해 대조한 결과, 본문 220개, 보기 800개, 객관식 정답 200개, 단답형 정답 20개가 모두 일치했습니다.
- 데이터 자체에는 문제가 없었습니다. 이번 수정에서 `questions.js`는 바꾸지 않았습니다.

### 2-2. 테스트 실행 결과
- 명령: `node --test tests/exam.test.cjs`
- 결과: 26개 중 25개 통과, **1개 실패**
- 실패 위치: `tests/exam.test.cjs:58`의 `assert.deepEqual`(strict 모드라서 `deepStrictEqual`)
- 메시지: `Values have same structure but are not reference-equal`

### 2-3. 브라우저 QA (Codex 실행)
- 25문제를 끝까지 풀었고, 25개 ID가 모두 달랐습니다.
- 답 없이 [Next]를 누르면 진행이 막혔습니다.
- [답 확인]을 누르면 정답과 해설이 나왔고, 다음 문제로 넘어가면 답 확인 영역이 비워졌습니다.
- 25번째 문제를 끝내자 채점됐습니다. 테스트 입력은 5/25로 fail이었습니다.
- 채점 후 [모의종료]를 눌러도 기록은 1회만 저장됐습니다.
- 새로고침 후에도 기록이 유지됐습니다.
- 도중 종료 알림에서 [취소]를 누르면 시험이 계속 진행됐습니다.
- 360×800 화면에서 상단 버튼이 잘리지 않았습니다.
- 콘솔에 error/warn이 없었습니다.

## 3. 실패 원인

테스트는 `questions.js`를 `vm.runInNewContext`로 실행해 `window.QUESTIONS`를 얻습니다.
그래서 이 배열은 **테스트 파일과 다른 realm(전역 환경)** 의 `Array`입니다.

- `QUESTIONS.map(...)`은 Array species 규칙 때문에 결과 배열도 **vm realm의 Array**로 만듭니다.
- `node:assert/strict`의 `deepEqual`은 `deepStrictEqual`이며, 값뿐 아니라 `[[Prototype]]`도 비교합니다.
- 비교 대상인 기대값 배열(`[...expectedIds(...)]`)은 현재 realm의 `Array.prototype`을 씁니다.
- 결국 내용은 같아도 prototype이 달라서 실패했습니다. 데이터 오류가 아니라 **테스트 코드의 비교 방식 문제**입니다.

## 4. 수정 내용

### 4-1. realm 차이로 생긴 실패 수정
- 위치: `tests/exam.test.cjs`의 테스트 `ID는 G-001~G-100, C-001~C-100, S-001~S-020 순서이며 중복·누락이 없다`
- 변경 전: `const ids = QUESTIONS.map((q) => q.id);`
- 변경 후: `const ids = Array.from(QUESTIONS, (q) => q.id);`
  - `Array.from`은 호출한 쪽, 즉 현재 realm의 `Array`로 새 배열을 만듭니다.
  - 순서·중복·누락을 엄격하게 비교하는 검증은 그대로이고, 범위도 줄이지 않았습니다.
- 다른 `deepEqual` 비교도 확인했습니다. 나머지는 `app.js`가 현재 realm에서 만든 객체(`gradeExam`, `parseRecords`, `sortRecordsNewestFirst`의 결과)이거나 문자열 비교라서 같은 문제가 없습니다.
  - `sampleQuestions(QUESTIONS)`의 결과는 vm realm 배열이지만, 길이·ID·참조 동일성만 검사하므로 영향이 없습니다.

### 4-2. 원문 정답 대조를 기준 파일(fixture) 방식으로 전환
- 문제: 1차 테스트는 `source-private/*.txt`를 직접 읽어 정답표를 파싱했고, 파일이 없으면 **skip**했습니다.
  `source-private/`는 `.gitignore` 대상이라 제출 저장소에서는 가장 중요한 정답 대조가 실행되지 않습니다.
- 변경: `tests/fixtures/source-answer-keys.json`을 기준으로 비교합니다. 이 파일은 별도 담당자가 원문 PDF 정답표에서 독립적으로 추출했고, 220개 key가 있습니다.
- 위치: `tests/exam.test.cjs`의 `원문 정답표와 대조` 구역
  - 새 테스트 `정답 기준 파일은 220개 ID를 빠짐없이, 여분 없이 담고 있다`: 기준 파일의 ID 집합과 `questions.js`의 ID 집합이 정확히 같아야 합니다.
  - `G-001~G-100 …(기준 파일)과 같다`, `C-001~C-100 …`: 기준값이 1~4 정수인지 확인한 뒤 `answer`와 일치하는지 검사합니다.
  - `S-001~S-020 …`: 기준 문자열과 `answer`가 같아야 하고, 원문 정답 문자열을 그대로 입력하면 `isCorrect`가 정답으로 판정해야 합니다.
- 기존의 텍스트 파싱 함수(`readSourceLines`, `parseCircleAnswers`)와 skip 조건은 지웠습니다. 테스트는 이제 `source-private/`를 전혀 읽지 않습니다.
- 테스트 수: 26개 → 27개(기준 파일 ID 집합 검사 1개 추가). 기존 검증 항목은 하나도 지우거나 완화하지 않았습니다.

### 4-3. `app.js` 결함 검토 (필수 기능 관련)
코드를 읽고 아래 항목을 검토했습니다. **수정이 필요한 실제 결함은 찾지 못해 `app.js`는 바꾸지 않았습니다.**

| 항목 | 검토 내용 | 결론 |
|---|---|---|
| 중복 저장 | `appendRecord`는 `finishExam`에서만 호출됩니다. `onNext`는 `state.finished`이면 바로 반환하고, 채점 후 [Next]는 비활성화됩니다. 채점 후 `onEnd`는 저장 없이 `showRecords`만 호출합니다. 도중 종료 확인창은 `state.finished`가 아닐 때만 열립니다. `closeDialog`는 핸들러를 먼저 `null`로 만들어 [확인]을 두 번 눌러도 동작은 한 번만 실행됩니다 | 결함 없음 (Codex QA의 "1회만 저장"과 일치) |
| 미응답 | 객관식은 선택이 없으면 `null`, 단답형은 `isBlankResponse`가 공백(전각 공백 포함)만 있는 입력을 미응답으로 봅니다. 도중 종료 시 미응답은 `null`이라 `gradeExam`에서 오답입니다 | 결함 없음 |
| 키보드 | 라디오는 기본 화살표 키로 이동합니다. 알림창은 `showModal()`로 열리고, 처음 초점은 [확인] 또는 [취소]에 둡니다. Esc는 `cancel` 이벤트에서 [취소]/[확인]과 같은 처리로 연결되고, 닫힌 뒤 초점이 돌아갑니다 | 결함 없음. 단답형 입력칸에서 Enter로 [Next]를 누르는 기능은 요구사항에 없어 추가하지 않았습니다 |
| 단답형 채점 | `normalizeAnswer`는 NFC 정규화 → `\s+` 제거 → 소문자 변환을 합니다. `isCorrect`는 `===` 완전 일치로만 비교하고 부분 문자열은 허용하지 않습니다 | 결함 없음 |

## 5. 회귀 검증 명령

수정 후 아래 명령을 다시 실행해야 합니다. **Claude Code는 이 명령을 실행하지 않았습니다.**

```
node --test tests/exam.test.cjs
```

기대 결과:
- 27개 모두 통과
- `source-private/`를 임시로 다른 이름으로 바꿔도 skip 없이 27개가 실행되어야 함(정답 대조가 fixture 기준인지 확인)

브라우저 회귀 확인: 2-3의 QA 항목 중 기록 저장 관련 항목(완료 후 [모의종료] 1회 저장, 새로고침 후 유지)을 다시 확인합니다.
이번 수정에서 `app.js`는 바뀌지 않았으므로 브라우저 동작은 달라지지 않을 것으로 예상하지만, 다시 확인하지는 않았습니다.

## 6. 직접 연습할 질문

사용자가 직접 답해 보며 이해를 확인하는 질문입니다. 답은 적어 두지 않았습니다.

1. `vm.runInNewContext`로 만든 배열과 테스트 파일의 배열은 왜 `deepStrictEqual`에서 다르게 취급될까요? `deepEqual`(비엄격)이었다면 결과가 달랐을까요?
2. `QUESTIONS.map()`과 `Array.from(QUESTIONS, fn)`은 결과 배열의 realm이 왜 다를까요?
3. 원문 파일이 없을 때 테스트를 skip하는 방식은 왜 제출 저장소에서 위험할까요? "통과"와 "건너뜀"을 결과 화면에서 어떻게 구분할 수 있을까요?
4. 정답 기준 파일(fixture)을 `questions.js`와 같은 사람이 같은 방법으로 만들었다면, 대조 테스트의 의미는 어떻게 달라질까요?
5. 기준 파일의 ID 집합 검사가 없다면, 기준 파일에서 한 문제가 빠졌을 때 어떤 일이 생길까요?
6. 채점 후 [모의종료]를 여러 번 눌러도 저장이 한 번만 되는 이유를 `app.js`의 어떤 조건문으로 설명할 수 있나요?
7. 단답형 `S-008`에 `15`를 입력하면 왜 오답일까요? `includes`로 비교했다면 어떻게 됐을까요?
8. 직접 `node --test tests/exam.test.cjs`를 실행해 실패 메시지를 읽고, 실패한 테스트 이름과 줄 번호를 찾아낼 수 있나요?


## 후속 실제 실행 결과 (Codex 기록)

2026-12-16 수정 완료 후 `node --test tests/exam.test.cjs`를 다시 실행하여 27개 통과, 실패 0, 건너뜀 0을 확인했습니다. VS Code 터미널에서도 재실행했고 실제 화면은 `screenshots/02-vscode-tests-passed.png`에 있습니다. 전체 검증 범위는 [verification.md](verification.md)를 참고하세요.
