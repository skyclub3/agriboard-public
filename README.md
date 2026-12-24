# 밭값 (agriboard)

농산물 도매시장의 가격과 거래량을 비교하는 웹앱입니다. 참고용이며 출하 결정을 대신하지 않습니다.
개인이 만든 비상업 프로젝트로, 어떤 기관의 공식 서비스도 아닙니다.

- 화면: React 19 + Vite (`src/`)
- 서버: Node (`server/`) — 외부 API는 모두 서버가 호출하므로 화면 코드에 인증키가 들어가지 않습니다.

## 화면

| 홈 | 가격 차트 | 시장비교 | 가격 흐름 |
|:---:|:---:|:---:|:---:|
| <img src="docs/images/home.png" alt="품목별 가격과 전주·평년 대비 등락을 보여주는 홈 화면" width="200"> | <img src="docs/images/chart.png" alt="양배추 최근 6개월 주간 가격 차트와 평년선" width="200"> | <img src="docs/images/markets.png" alt="양배추 등급별 시세와 도매시장별 가격 비교" width="200"> | <img src="docs/images/price-flow.png" alt="한 해 중 지금 가격 위치와 이 달 가격 달력" width="200"> |
| 품목별 가격과 전주·평년 대비 | 5일~5년 시세와 평년선 | 등급별·도매시장별 가격 | 연중 가격 위치와 가격 달력 |

그림이 보이지 않으면 회사·기관 네트워크가 GitHub 이미지 서버를 막고 있을 수 있습니다. 여기서 볼 수 있습니다: [홈](https://cdn.jsdelivr.net/gh/skyclub3/agriboard-public@main/docs/images/home.png) · [가격 차트](https://cdn.jsdelivr.net/gh/skyclub3/agriboard-public@main/docs/images/chart.png) · [시장비교](https://cdn.jsdelivr.net/gh/skyclub3/agriboard-public@main/docs/images/markets.png) · [가격 흐름](https://cdn.jsdelivr.net/gh/skyclub3/agriboard-public@main/docs/images/price-flow.png)

2026년 12월 23일 자료로 찍은 화면입니다(자료: aT, 차트: [TradingView Lightweight Charts™](https://www.tradingview.com/)). 작물 사진은 AI로 만든 이미지입니다.

## 내 API 키로 실행하기

저장소에는 인증키와 수집 데이터가 들어 있지 않습니다. 각자 키를 발급받아 본인 PC의 `.env.local`에 넣습니다.

### 1. 키 발급

| `.env.local` 이름 | 발급처 | 쓰이는 화면 |
|---|---|---|
| `AT_REALTIME_KEY` (필수) | [공공데이터포털](https://www.data.go.kr) — 한국농수산식품유통공사(B552845) `katOrigin`·`katRealTime2`·`originTrialHall` 활용신청 후 **일반 인증키(Decoding)** | 홈·목록·등급·청양 상세·산지공판장 |
| `KAMIS_CERT_KEY`, `KAMIS_CERT_ID` (선택) | [KAMIS](https://www.kamis.or.kr) Open API | 상세의 소비자가 탭 |
| `FLOWER_API_KEY` (선택) | [aT 화훼유통정보](https://flower.at.or.kr) | 장미·국화·거베라 |

### 2. 설치와 키 입력

```powershell
npm install
Copy-Item .env.example .env.local
notepad .env.local      # 키를 붙여 넣고 저장
npm run check:keys      # 키마다 정상/실패/없음 표시(키 값은 출력하지 않음)
```

### 3. 첫 수집과 실행

홈과 목록은 PC에 모아 둔 자료(`.cache/`)를 읽으므로 처음 한 번은 수집해야 합니다.

```powershell
node --use-system-ca server/collect-daily.js (Get-Date -Format yyyy-MM-dd) 10   # 최근 10영업일
npm run dev
```

- 전주 대비를 계산하려면 7일 전 자료가 필요해 10영업일을 받습니다. 이후에는 같은 명령을 `3`으로 매일 실행하면 됩니다.
- 평년 대비는 과거 2개년 이상의 자료가 있어야 표시됩니다. 품목별로 `npm run collect:grades -- 2026-07-14 1300 tomato --newest`처럼 받습니다.
- 공공데이터포털에는 일일 호출 한도가 있습니다. 한도에 걸리면 다음 날 같은 명령을 다시 실행합니다. 이미 받은 날짜는 대부분 건너뜁니다.
- 자료가 없는 품목은 `예시` 값으로 표시됩니다.
- **시장비교 화면은 따로 수집합니다.** `npm run collect:markets -- 2026-07-14 5 tomato`처럼 품목별로 받습니다(본인 aT 키 사용). 시장 32곳을 날짜별로 부르므로 5영업일이면 품목당 160회 이상 호출합니다.

실행하면 화면은 `http://localhost:5175`, API 상태는 `http://localhost:8787/api/health`에서 볼 수 있습니다.
테스트는 `npm test`로 실행합니다.

## 데이터 출처

- 한국농수산식품유통공사(aT) 공영도매시장 경매·산지공판장 정보 — 공공데이터포털
- KAMIS 농산물유통정보 소매가격
- aT 화훼유통정보

수집한 데이터는 저장소에 넣지 않았습니다. 데이터를 다시 배포하려면 각 제공처의 이용 조건을 확인해 주세요.

## 라이선스

직접 작성한 코드는 [MIT](LICENSE)입니다. 아래 항목은 MIT가 적용되지 않으며 각각의 조건을 따릅니다. 자세한 내용은 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)에 있습니다.

- **캐릭터 그림** (`src/mts/splash-poses.js`): 농촌진흥청, 공공누리 제4유형(출처표시·상업적 이용금지·변경금지)
- **앱인토스 SDK** (`@apps-in-toss/web-framework`): 패키지에 GPLv3 라이선스가 들어 있습니다. SDK를 포함해 빌드한 결과물을 배포할 때는 GPLv3 조건을 확인해 주세요.
