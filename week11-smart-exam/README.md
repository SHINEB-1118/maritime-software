# 스마트공장 수준확인 심사원 모의시험

11주차 Claude 코딩 과제로 만든 모의시험 웹앱입니다. 코드와 문제 데이터 변환은 Claude Code가 작성했습니다.
순수 HTML/CSS/JavaScript만 사용하며 프레임워크·빌드 도구·서버·DB·외부 글꼴/이미지/CDN이 없습니다.

## 실행 방법

1. 이 폴더의 `index.html`을 더블클릭합니다(`file://`로 열림).
2. [모의고사 시작]을 누르면 220문제 중 25문제가 무작위로 출제됩니다.
3. 인터넷 연결이 필요하지 않습니다.

> 기록은 브라우저의 `localStorage`에 저장되므로 **기기·브라우저마다 따로 저장**됩니다.
> PC와 스마트폰, 또는 Chrome과 Edge의 기록은 합쳐지지 않습니다. 브라우저 데이터를 지우면 기록도 지워집니다.

## 필수 기능 대응표

| # | 요구사항 | 구현 위치 |
|---|---|---|
| 1 | 시작 화면, 220문제 중 중복 없는 25문제 Fisher-Yates 추출 | `index.html` `#startScreen`, `app.js` `sampleQuestions`, `startExam` |
| 2 | 한 번에 한 문제, 라디오 보기 4개(글자 클릭도 선택) / 단답형 입력 | `app.js` `renderQuestion` (보기 전체를 `<label>`로 감쌈) |
| 3 | 상단 왼쪽 `현재번호 / 25` + 진행 막대, 오른쪽 [답 확인][Next][모의종료], 문제 2/3·답 확인 1/3 각각 스크롤, 답 확인 시 정답·해설, Next 시 비움 | `index.html` `.topbar`, `style.css` `.exam-body`(`grid-template-rows: 2fr 1fr`), `app.js` `showAnswer`, `clearFeedback` |
| 4 | 미응답(공백만 포함) Next 차단, 가운데 알림창 "답을 하지 않으면 모의고사가 진행되지 않아요" + [확인] | `app.js` `onNext`, `isBlankResponse`, `openDialog` (`<dialog>`) |
| 5 | 25번째 응답 후 Next 시 채점, "25문제 중 OO문제 정답", 18 이상 pass / 17 이하 fail, [확인]으로 닫힘. 단답형은 공백 제거·대소문자 무시 후 accepted 완전 일치 | `app.js` `gradeExam`, `isCorrect`, `normalizeAnswer`, `onNext` |
| 6 | 채점 순간 날짜(로컬 YYYY-MM-DD)/회차/맞춘 개수/pass 여부를 한 번만 저장. 완료 후 [모의종료]는 저장 없이 기록 화면, 도중 [모의종료]는 확인/취소 후 미응답 오답 처리·저장·기록 화면. 기록표 최신순, [새 모의고사 시작], 시작 화면 [기록 보기]. 저장 불가/손상 시 안내 | `app.js` `finishExam`, `onEnd`, `appendRecord`, `loadRecords`, `parseRecords`, `createRecord`, `showRecords` |
| 공통 | 모바일 360px, `100dvh`, 키보드로 조작 가능한 가운데 알림창, 한국어 UI, 파랑 포인트 | `style.css` (`@media (max-width: 400px)`), `<dialog>` + `showModal()`, Esc 처리 |

자세한 코드 설명은 [docs/implementation.md](docs/implementation.md)를 보세요.

## 파일 구성

```
index.html            화면 구조 (시작 / 시험 / 기록 / 알림창)
style.css             스타일 (흰 배경, 파랑 포인트, 360px 대응)
app.js                순수 함수(ExamCore) + 화면 동작
questions.js          window.QUESTIONS = [...] 220문제
tests/exam.test.cjs   Node 내장 node:test 테스트
tests/fixtures/source-answer-keys.json  원문 PDF 정답표에서 별도 추출한 정답 기준(220개)
docs/source-notes.md  데이터 출처, 변환 기준, 원문 정답 차이
docs/claude-review.md 1차 구현 실패 재현·수정 기록
docs/implementation.md 실제 구현 설명과 코드 위치
docs/practice-guide.md 사용자 직접 연습용 1~7단계 프롬프트와 빈 기록 양식
.gitignore            source-private/, 개인 로그, 임시 파일 제외
```

`source-private/`(원문 추출 텍스트와 교안)는 `.gitignore`에 포함되어 있으며 배포 대상이 아닙니다.

## 테스트

별도 의존성 없이 Node.js 내장 테스트 러너를 사용합니다.

```
node --test tests/exam.test.cjs
```

검사 항목: 220문제 스키마(객관식 200/단답형 20), ID 순서·중복·누락, 보기 4개·정답 1~4, 잔여 문구,
원문 정답표 대조, 25문제 무작위 추출 중복 없음, 17개 fail / 18개 pass 경계,
미응답 오답 처리, 단답형 정규화와 부분 문자열 거부, 로컬 달력 날짜, 기록 회차·손상 처리.

**원문 정답 대조 방식:** 원문 대조를 없앤 것이 아니라, 원문 PDF 정답표(Gemini 15쪽, Claude 11~15쪽)에서
별도로 추출한 정답 기준 파일 `tests/fixtures/source-answer-keys.json`(220개 ID)과 `questions.js`를 비교합니다.
이 파일은 배포 저장소에 함께 들어가므로, `.gitignore`로 빠지는 `source-private/` 원문이 없어도
정답 대조 테스트가 건너뛰어지지 않고 항상 실행됩니다.

> 테스트 실행 기록: 1차 구현은 별도 담당자(Codex)가 실행해 26개 중 25개 통과, 1개 실패였습니다.
> 원인과 수정은 [docs/claude-review.md](docs/claude-review.md)에 있습니다. 수정 후 테스트는 Claude Code가 실행하지 않았으며,
> Codex가 수정 후 재실행한 결과는 **27개 통과 / 실패 0 / 건너뜀 0**입니다. [실제 검증 결과](docs/verification.md)를 참고하세요.

## 데이터 출처와 원문 차이

- G-001~G-100: Gemini 문제집(객관식 100), 정답은 원문 정답표. 해설 없음.
- C-001~C-100, S-001~S-020: Claude 예상문제집(객관식 100 + 단답형 20), 정답·해설은 원문 뒷부분.
- 각 문제에 `source`(`gemini-100` / `claude-120`)와 `sourcePage`(문제 시작 쪽)를 넣어 원문을 찾을 수 있습니다.
- 두 문제집의 정답이 서로 다른 항목(G-003/S-003, G-004/C-066/S-004, C-090)은 **고치지 않고 원문 정답을 보존**했습니다.
  내용은 [docs/source-notes.md](docs/source-notes.md)에 정리했습니다. 법규·교재 내용을 외부에서 조사하지 않았으므로
  최신 정답이라고 보장하지 않습니다. 교재로 확인하세요.

## AI 도움 개발과 개인 연습 증빙의 차이

- 이 폴더의 코드·데이터 변환·문서는 **Claude Code(AI)가 작성**했고, 검증(테스트 실행, 브라우저 QA,
  원본 PDF 대조)은 **별도 담당자(Codex)가 수행**했습니다. 이것은 AI 도움을 받아 만든 결과물입니다.
- 사용자 본인이 1~7단계를 직접 반복 연습했다는 증빙은 **이 폴더에 없습니다.**
  [docs/practice-guide.md](docs/practice-guide.md)의 기록 양식은 빈칸 그대로이며, 직접 연습한 뒤 본인이 채워야 합니다.
  Codex가 수행한 실제 개발 검증 화면은 `docs/screenshots/`에 있습니다. 이 화면은 사용자 개인의 반복 연습 이력으로 표시하지 않았습니다.

## 범위 밖

교안의 추가 추천 기능(이어 풀기, 오답노트, 타이머, 이전 버튼 등)과 Netlify 가입·배포는 이번 작업에 포함하지 않았습니다.


## 중요한 VS Code 화면

실제 Claude Code 구현 → 오류 전달·수정 → Codex 재검증 과정입니다. 원본 PDF 본문 220개·보기 800개·정답 220개 대조와 자동 테스트 27개를 통과했습니다. [검증 범위와 캡처 선택 이유](docs/verification.md)를 함께 확인하세요.

### 1. 실제 실패 원인 확인

다른 실행 환경의 배열을 직접 비교하면 데이터가 같아도 테스트가 실패합니다.

![VS Code 테스트 실패](docs/screenshots/01-vscode-test-failure.png)

### 2. Claude 수정 후 전체 테스트 통과

현재 실행 환경의 배열로 변환하여 순서·중복·누락 검증을 유지했습니다.

![수정 후 27개 통과](docs/screenshots/02-vscode-tests-passed.png)

### 3. 채점 기준 이해와 경계 검증

단답형 완전 일치와 `correct >= passMark`를 확인하고, 17개 fail·18개 pass를 실행했습니다.

![채점 코드와 경계 테스트](docs/screenshots/03-vscode-grading-boundary.png)

### 실행 화면

아래 회차는 기능 확인용 테스트 입력입니다.

![회차별 저장 기록](docs/screenshots/04-browser-history.png)

![정답 및 해설 확인](docs/screenshots/05-browser-answer.png)


VS Code 터미널에서 실제 Claude Code에 핵심 함수 설명을 요청한 결과도 [claude-cli-review.txt](docs/claude-cli-review.txt)에 보관했습니다. 코드 설명을 이해한 뒤 연습 안내의 질문에 직접 답해 보세요.
