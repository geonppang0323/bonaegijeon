# 보내기 전

보내기 망설여지는 메시지를 **받는 사람 입장에서 먼저 읽어 보고**, 할 말은 지키면서 다듬어 주는 웹앱.

- 받는 분 + 용건 두 번 고르고 붙여 넣으면 끝 (질문을 잘 쓸 필요 없음)
- 판정 도장(발송 가능 / 재검토 / 반송 권장) + 걸리는 부분 밑줄
- 받는 분 속마음, 예상 답장, 성향별(예민·무던·바쁜) 반응
- 부드럽게 ↔ 분명하게 슬라이더로 고쳐 쓴 문장 3단계, 바뀐 부분 표시
- 안드로이드: 홈 화면에 추가하면 카톡 '공유하기'에서 바로 열림
- 메시지는 저장하지 않음. AI 연결이 안 되면 간단 점검(규칙)으로 대체

## 실행
1. `.env.example`을 복사해 `.env`로 만들고 `GEMINI_API_KEY` 입력
2. `node dev-server.mjs` → http://localhost:3000
- 키 없이 화면만 보기: `MOCK=1 node dev-server.mjs`

## 배포 (Vercel)
Environment Variables에 `GEMINI_API_KEY` (선택: `GEMINI_MODEL`) 추가.
`.env` 파일은 GitHub에 올리지 않는다.

## 구조
- `index.html`, `style.css`, `script.js` — 화면
- `api/check.js` — 점검 API (프롬프트, 결과 검증, 호출 제한)
- `api/_gemini.js` — Gemini 호출, 모델 자동 대체
- `api/_rules.js` — AI 실패 시 간단 점검
- `manifest.webmanifest`, `sw.js` — 앱 설치·공유 대상
