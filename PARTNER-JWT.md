# NEAR 1Click 파트너 JWT 발급·연동 체크리스트

2026년 12월 31일 08:49 UTC에 [파트너 키 단독 검증](evidence/near-partner-only.json)을 마쳤습니다. BSC에서 Arbitrum으로 1 USDC를 보내는 조건으로 `dry: true`를 설정했습니다. 기본 견적은 816ms, 고급 견적은 640ms에 모두 HTTP 201을 반환했습니다. 두 견적의 예상 수령액은 0.994398 USDC, 최소 수령액은 0.984454 USDC였습니다. 영수증은 각각 25개 검사를 통과하고 HOLD를 유지했습니다. 입금이나 정산은 없었습니다.

12월 30일 [사용자 세션 단독 검증](docs/NEAR-SESSION.md)에서는 로그인은 두 번 모두 201, 기본 기밀 견적은 두 번 모두 401이었습니다. 파트너 키와 사용자 세션을 함께 쓰는 방식은 모의 응답으로만 검사했습니다.

## 인증 방식 선택 · 2026-12-31

[공식 대시보드](https://partners.near-intents.org/)에 로그인한 뒤 해당 프로젝트의 1Click 키를 확인합니다. 기존 키가 있으면 새 키를 중복 발급하거나 교체하지 않습니다. 아래 명령은 독립된 검증 방법입니다. 한 번에 하나만 실행합니다.

| 목적 | 로컬 명령 | 저장되는 요약 |
|---|---|---|
| 파트너 키만 사용 | `node scripts/near-session.mjs --partner-only` | `out/near-partner-only.json` |
| 파트너 키와 잔액 없는 임시 사용자 세션 함께 사용 | `npm run near:partner` | `out/near-partner.json` |

숨김 입력란은 JWT 모양인지 로컬에서만 검사합니다. 형식 검사만으로 유효성을 확인할 수 없습니다. 기본 기밀 견적 검증에 성공한 경우에만 고급 기밀 견적을 요청합니다. 401·403·429, 응답 필드 불일치 또는 통신 오류가 있으면 그 자리에서 멈춥니다. 모드 간 자동 재시도와 공개 견적 대체는 없습니다. 견적이 성공해도 영수증은 HOLD입니다.

아래 PDF와 기존 기록은 최초 무인증 대조 시점 자료입니다.

[한 페이지 PDF](PARTNER-JWT.pdf) · [원본 경로 실측](evidence/live-probes.json)에서 일반 201, 기밀 basic과 advanced 모두 401을 확인했다.

**12월 27일 별도 무인증 대조**  100 USDT 경로의 [일반 견적](evidence/quote-standard.json)은 201, [기본 기밀 견적](evidence/quote-basic.json)은 401이었습니다. 두 요청 모두 `dry: true`였습니다.

## 1. 발급과 보관

- [x] [Partner Dashboard](https://partners.near-intents.org/)에서 1Click Swap API용 파트너 키를 발급받아 단독 견적 검증에 사용했습니다.
- [ ] 서버 비밀 저장소에 환경별로 분리한다. 예시 이름은 `NEAR_INTENTS_JWT`다. 담당자, 발급일, 만료일과 교체일만 관리대장에 남긴다.
- [ ] 프런트엔드, 공개 환경변수, 저장소, 명령 인수, 원문 HTTP 로그, 오류 추적, 영상에 키와 세션을 남기지 않는다. 노출 시 폐기하고 교체한다.

## 2. 서버에서만 연결

- [ ] 이 패키지의 무인증 수집기는 원본 대조용으로 유지한다. 별도 서버에서 호스트를 `1click.chaindefuser.com`으로 고정하고 `POST /v0/quote`, `dry: true`만 허용한다. 리디렉션과 서명, 입금, 실행을 차단한다.
- [ ] [공식 인증 문서](https://docs.near-intents.org/integration/distribution-channels/1click-api/authentication)에 따라 파트너 JWT는 `X-API-Key`로 전달한다. 파트너 단독 호출에는 Bearer도 지원한다. 사용자 세션이 필요한 경우 `Authorization: Bearer`에는 사용자 토큰을 구분해 사용한다.
- [ ] 사용자 세션은 별도 권한이다. [공식 절차](https://docs.near-intents.org/integration/distribution-channels/1click-api/authentication)에 따라 소유자가 서명하는 인증 흐름과 만료·갱신 정책을 확인한다. 초기 무인증 대조 후, 후속 검증에서 임시 계정이 빈 의도에만 서명해 사용자 세션을 발급받았다.

## 3. 승인 기준

- [ ] 새 만료시각과 합성 주소로 [일반 견적](https://docs.near-intents.org/integration/distribution-channels/1click-api/quickstart/making-a-request)을 재검증한다. 서버에서 파트너 인증을 확인하고 201과 `dry` 응답, 예상 자산·수량, 입금 주소 부재를 확인한다. 일반 201만으로 인증 성공을 판단할 수 없다.
- [x] [기밀 견적](https://docs.near-intents.org/integration/distribution-channels/1click-api/quickstart/confidential-swaps)은 파트너 키만 사용해 기본·고급 두 단계에서 요청 일치 여부, 수량과 입금 안내 부재를 확인했습니다.
- [ ] 결과에는 UTC, 인증 유형, 상태 코드, 비식별 견적 요약만 남긴다. 201이어도 견적 단계로 표시한다. 실자금·입금·정산은 계속 비활성화한다.
