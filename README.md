# maritime-software
<details>
  <summary>Homework09</summary>
  <img width="1536" height="864" alt="01_SQLite_테이블_설계" src="https://github.com/user-attachments/assets/5f27caab-5eae-47ea-a4cc-69d47d94be63" />
<img width="1536" height="864" alt="02_검색_SQL_바인딩" src="https://github.com/user-attachments/assets/c062b7ce-b678-48cd-a9ea-40258f3c9639" />
<img width="1536" height="864" alt="03_Claude_반복개선_응답" src="https://github.com/user-attachments/assets/105a30bd-57d6-4fd6-b4f1-5b068516609a" />
<img width="1536" height="864" alt="04_주소록_완성화면_확인" src="https://github.com/user-attachments/assets/eb28cd8f-9c57-401b-8c94-3b121af2eed6" />
<img width="1536" height="864" alt="05_테스트_실패_원인확인" src="https://github.com/user-attachments/assets/2ea4256d-520d-441a-9f1b-9387eb13b4c6" />
<img width="1536" height="864" alt="06_수정후_52개_테스트_통과" src="https://github.com/user-attachments/assets/755e2629-ff5d-4794-beab-43b632fb0724" />
<img width="1536" height="864" alt="07_단계별_Git_완료이력" src="https://github.com/user-attachments/assets/14b31f3c-010b-48f6-9a0b-cd471ac5087b" />
</details>


## Homework11 · 시험문제 연습 웹프로젝트

[프로젝트 코드와 실행 방법](week11-smart-exam/) · [실제 검증 결과](week11-smart-exam/docs/verification.md) · [직접 반복 연습할 프롬프트와 기록 양식](week11-smart-exam/docs/practice-guide.md)

Claude Code로 220문제 웹앱을 구현하고, 실제 오류를 전달해 수정한 뒤 Codex가 검증했습니다. 자동 테스트 27개 통과, 원본 정답 220개 대조, 25문제 완주·기록 저장·모바일 폭 360px를 확인했습니다. 아래는 실제 VS Code 개발 검증 캡처이며, 사용자 개인의 반복 연습을 대신 증명하는 자료로 표시하지 않았습니다.

### 1. 실패 원인 확인

VM에서 읽은 배열을 비교하던 테스트의 실제 실패 화면입니다.

![Homework11 실제 테스트 실패](week11-smart-exam/docs/screenshots/01-vscode-test-failure.png)

### 2. Claude 수정 후 전체 테스트 통과

`Array.from`으로 배열을 정규화하여 비교하고, 원문 정답 기준 파일 검증을 포함한 27개 테스트를 통과했습니다.

![Homework11 수정 후 전체 통과](week11-smart-exam/docs/screenshots/02-vscode-tests-passed.png)

### 3. 채점 기준과 경계값 검증

단답형은 정규화 후 완전 일치로 채점하며, 17개 fail·18개 pass를 실제 실행해 확인했습니다.

![Homework11 채점 경계값](week11-smart-exam/docs/screenshots/03-vscode-grading-boundary.png)
