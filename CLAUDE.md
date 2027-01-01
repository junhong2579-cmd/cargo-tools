# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 프로젝트 개요

평택항 카페리 선사의 **화물 업무 도구**. GitHub `junhong2579-cmd/cargo-tools` → Vercel 자동 배포, 데이터·로그인은 Supabase.
사용자는 비개발자이며 바이브 코딩으로 기능 추가·디자인 수정을 이어 갑니다. 설명은 한국어로, 쉬운 말로 합니다.

## 구조

- **Next.js 는 로그인 관문 역할만 합니다.** 화면 본체는 거대한 단일 HTML 입니다.
  - `middleware.js`: 모든 페이지 요청에서 로그인 · 승인(`profiles.is_approved`, 관리자 이메일) · 3시간 비활동을 검사합니다. `/api/*`는 검사하지 않습니다.
  - `pages/index.js`: 승인된 사용자에게 `private/cargo-tool.html`을 읽어 응답합니다. `__USER_EMAIL__`·`__SERVER_SESSION_TOKENS__` 자리에 값을 넣어 줍니다.
  - `pages/api/auth/refresh.js`: 세션 연장. `pages/api/auth/token.js`: 대시보드용 접근 토큰.
- **`private/cargo-tool.html`** (약 1만 2천 줄, CRLF 줄바꿈 유지): 탭(메인 · 체크리스트 · To Do · 기타 드롭다운)과 모든 기능이 들어 있습니다.
  - 기타 그룹 탭 목록 배열이 3곳에 있습니다(`setupDropdownTabs`, `switchTab` 2곳). 탭을 추가할 때는 세 곳 모두 고쳐야 합니다.
  - 운임 엑셀 업로드: `freightFileInput` → `freightDataList`(getVal 로 헤더 매핑) → `syncFreightDataToSupabase()` → `freight_records` 에 500건씩 upsert(`bl_no` 기준)합니다. 엑셀 80개 컬럼 중 41개만 저장하며, **값은 모두 SheetJS `raw:false` 문자열**입니다(날짜 `4/2/26`, 숫자 `3614.25`).
  - **화물시스템 엑셀 열 순서**(`column-order-v1`, 2026-11-17 `입금증여부` 추가 · 열 이동): 엑셀 파일은 모두 열 이름으로 읽어 순서와 무관합니다. **칸 순서로 읽는 곳은 운임 체크 [화면 복사] 붙여넣기뿐**(`FC_BASE_HEADERS` 새 80칸 · `FC_BASE_HEADERS_OLD` 예전 79칸, `fcPickPasteLayout` 이 B/L · 입항일 · 숫자 칸으로 맞는 순서를 고르고 없으면 안내). 순서가 또 바뀌면 새 목록을 `FC_PASTE_LAYOUTS` 맨 앞에 넣고 `node scripts/dash-test/column_order.mjs`(파일 경로 인자) 로 확인. `입금증여부` 는 저장하지 않음.
  - **메인 탭 안내 문구 카드**(2026-11-29 사용자 확정): 문구마다 제목, 기본 접힘(제목 누르면 펼침, 접힌 채로 [복사] = 문구 전체). **공통 문구 = 코드 `noticeGuides`**(`{ title, tpl }`, 사용자가 코드로 관리, 화면에서 수정 불가). **내 문구 = 화면 맨 아래 더하기 아이콘(마우스 올리면 '문구 추가')**, 이 브라우저 `localStorage` `myNoticeGuides`(`[{ id, title, body }]`, 다른 PC · 직원과 공유 안 함, 사용자 결정 B안)에만 저장, 공통 문구 뒤에 '내 문구' 표시와 함께 나옴. 펼친 문구 더블클릭 → 편집(제목 · 내용 · 삭제 확인 창, Ctrl+Enter 저장 · Esc 취소). 순서는 추가한 순서(위아래 화살표는 쓰지 않아 뺌, 사용자 결정). 편집칸이 열려 있으면 `updateSentences` 가 이 카드를 다시 그리지 않음(`noticeGuideEditing`).
- **Fluent 2 디자인 전환** (2027-01-01 시험 중, 관리자만 · 기본은 원래 디자인, 되돌리기 이름표 `before-fluent`): `pages/index.js` 가 관리자에게만 `private/theme-fluent.css` · `theme-fluent.js` 를 `</head>` 앞에 끼워 넣음(직원 응답은 원본과 같아야 함). 전환 = 사용자 메뉴 [기존 | Fluent 2], `localStorage` `uiDesign`.
  - 기능 코드(`cargo-tool.html`)에는 Fluent 전용 코드를 넣지 않음. 색 · 크기는 css 위쪽 토큰(Figma "Microsoft Fluent 2 Web" 값), 선택자는 원본과 똑같이 써서 우선순위를 유지. 불일치 · 미입력 등 뜻이 있는 칸 색은 덮지 않음. 이모지는 지우지 않고 js 가 감싸 아이콘으로 보이게만 함(새 이모지는 `MAP` 에 추가).
  - 대시보드: `public/dash/theme.js`(index.html 의 style.css 뒤 · echarts 뒤 두 곳에서 부름)가 켜졌을 때만 `theme-fluent.css` 를 불러오고 차트 색을 바꿔 그림(`COLOR` 표: 원래 색 → Fluent 색. app.js 에 **새 차트 색을 쓰면 여기에도 추가**). iframe 은 바깥 화면을 따라가고, 새 창은 관리자(`canUpload`)일 때만. 로그인: `lib/loginFluentCss.js`(로그인 전이라 그 브라우저의 `uiDesign` 으로 정함).
  - 강조 기준(fluent2.microsoft.design): 파랑은 주된 버튼 · 고른 상태 · 핵심 숫자에만. **카드 제목 아이콘은 회색**(2027-01-02 사용자 결정, 파랑으로 바꾸지 않음).
  - 화면을 고치면 두 디자인 모두 확인: `scripts/dash-test` 에서 `DASH_DB=pgall DASH_ADMIN=1 node serve_fluent.mjs`(5180 `/tool` 관리자 · `/old` 직원) → `fluent_switch.mjs`(전환 · 되돌리기 그림 비교) · `fluent_shots.mjs` · `fluent_results.mjs`(결과 표 내용 · 칸 색) · `fluent_dash.mjs [IN|OUT|ALL|customers|report|IN_m|switch]`(대시보드, 한 번에 하나씩 돌리면 10초 안팎) · `fluent_sheet.mjs [앞 글자]`(나란히 그림).
- **대시보드** (기타 → 대시보드 탭, iframe으로 `/dash/index.html`을 엽니다)
  - `public/dash/api.js`: `/api/auth/token`에서 토큰을 받아 Supabase RPC 를 fetch 로 호출합니다. 브라우저에서 refresh token 을 쓰지 않으므로 본 화면 세션과 충돌하지 않습니다.
  - `public/dash/app.js`: 조회 조건(`state`, URL 해시에 저장) → `dash_summary` → 차트(ECharts) · 표. `update()` 하나가 전체를 다시 그립니다.
  - `public/dash/report.js`: 보고서 → A4 미리보기 → `window.print()`. `dash:ready` 이벤트 뒤 `window.Dash` 를 재사용합니다.
  - `public/dash/style.css`: 색상 · 폰트 토큰이 `:root`에 있습니다. 디자인을 바꿀 때는 여기부터 봅니다.
- **`supabase/dashboard.sql`**: `freight_records` → 트리거 → `dash_rows`(정규화) → RPC `dash_meta` · `dash_options` · `dash_summary` · `dash_totals` · `dash_detail`. 여러 번 실행해도 안전하며, 고친 뒤에는 Supabase SQL Editor 에서 전체를 다시 실행합니다.
  - 지표 정의(TEU, 원화/USD 등)는 이 SQL 의 `dash_transform` 에 있습니다. 화면에는 계산 로직이 없습니다.
  - `supabase/dashboard_rollback.sql`: 대시보드 DB 객체를 모두 제거합니다. `freight_records` 데이터는 건드리지 않습니다.
- **`supabase/existing/`**: Supabase 에만 있던 표 정의 · RLS 정책 · 가입 트리거(`handle_new_user`) 원문 보관용(2026-11-16, 실행용 아님). 다시 받는 조회문은 `평택데이터/supabase_원문_조회.sql`. 관리자 이메일은 `container_cache` · `freight_cache` 쓰기 정책에도 있음.
- **`freight_records` 보안 규칙**: `supabase/freight_records_rls.sql`(읽기 = 승인 · 관리자, 쓰기 = 관리자, 다른 함수에 기대지 않음) · 되돌리기 `freight_records_rls_rollback.sql`(운영 원문 4개 규칙). 검증 `node scripts/dash-test/rls_freight.mjs`. `freight_filter_types` · `get_past_freight_since` 는 security invoker 라 이 규칙을 그대로 따름.
- **외부 라이브러리 버전 고정**(`hardening-v1`): cargo-tool.html 은 SheetJS 를 대시보드와 같은 `/dash/vendor/xlsx.full.min.js`(0.20.3) 로 씀, Supabase JS `@2.119.0`, Pretendard `@v1.3.9`, pdf.js 3.11.174. **SheetJS 를 바꾸면 운임 저장 문자열 형식이 달라질 수 있으므로** 바꿀 때는 같은 엑셀을 예전 · 새 버전으로 `sheet_to_json(raw:false)` 해 결과가 같은지 확인. `package-lock.json` 저장소에 포함.
- **수출 (대시보드 전용, `export-v1` 운영 반영, 시작점 이름표 `before-export`)**
  - **수출 관련 작업은 대시보드(`public/dash/`, `supabase/`)에만 합니다. `private/cargo-tool.html` · `pages/` · `middleware.js` 는 고치지 않습니다(사용자 확정, 화물 도구는 수입 중심).** 커밋 전 `git diff --stat before-export -- private/ pages/ middleware.js` 가 비어 있어야 합니다.
  - 대시보드 [데이터 올리기](관리자, `upload.js`, SheetJS 는 `vendor/xlsx.full.min.js` 를 창 열 때만 로드): B/L 번호로 수입 · 수출 자동 판별. **수입은 `freight_records` 에 화물 도구 [클라우드 동기화]와 같은 변환**(`toFreightItems` · `toFreightRecords` 는 cargo-tool.html 코드를 옮긴 것, 화물 도구 쪽이 바뀌면 같이 맞추고 `export.mjs` 로 같은지 확인. `freight_cache` 는 쓰지 않음). 수출은 `export_records` → 트리거 → `dash_rows`(`dir`='OUT'). 수입은 `dir`='IN'. B/L 번호 `…W0001`(수출) / `…E1001`(수입), `export_records` 는 DB 제약으로 W 형식만 받습니다.
  - 모든 RPC 는 조회 조건 `f.dir` 가 없으면 수입만(`'OUT'` 수출, `'ALL'` 전체). `dash_meta` · `dash_options` 는 수입 기준이고, `byDir.OUT/ALL`(= `dash_meta_of` · `dash_options_of`), `dash_meta.export`(수출 현황) · `canUpload`(관리자) 를 함께 줍니다. 결과에 새 칸은 **끝에만 덧붙여** 수입 화면 · 예전 화면이 그대로 동작하게 합니다.
  - 수출 행의 `notify` 칸 = Forwarder (두 번째 업체 축을 그대로 씀), `ckey` = Shipper 사업자번호, `partner` = 중국 쪽 업체. 화면 `state.dir`(URL 해시) 를 바꾸면 목록을 다시 받으려고 새로고침합니다. 축 이름은 `cAx()`/`nAx()`(수입 Consignee/Notify · 수출 Shipper/Forwarder · 전체 업체/Notify · Forwarder).
  - 컨테이너 칸(`cntrCols()`): 수출 보기 = 20' · 40' · 45' · 20RF · 40RF 따로(`dry()`), 수입 · 전체 = 20' · 40' · 45'(수출 RF 포함). 어느 보기든 20' + 20RF + (40' + 40RF + 45') × 2 = TEU.
  - 수출 · 전체 전용: KPI(공컨 이송 · 한국 금액 · 중국 금액), 추이 막대 수입/수출 쌓기, 한국 · 중국 금액 · 공컨 이송 카드, 보고서 13~16절. 수출에서는 특송 · 배정 장소 숨김, [시험] 탭은 수입 보기에서만.
  - 되돌리기: `supabase/export_rollback.sql` 한 파일(수출 객체 제거 + before-export 시점 SQL 원문 포함). 검증: `node export.mjs "<수출엑셀>"`.

## 업무 규칙 (사용자 확정 · 데이터로 검증)

- **항차 · B/L 번호 규칙** (2026-12-30 사용자 확정): 2027-01-01 밤 웨이하이 출항 항차부터 항차 = 연도 두 자리 + 순번 세 자리(`27001E/W`), B/L 앞 글자 `JDSNGP` → **`JDNGP`**(글자 수를 맞추려고 S 를 뺌). 예 `JDNGP27001E1001`. **끝 번호 규칙은 그대로**(E12 냉동 · E15 특송 · E3000 · E4000 · W0001 · 끝 영문 = 파트 B/L)라 검증 · 대시보드 · SQL 은 바꾸지 않음. 평택 수입 MRN = 5자리 `27001` → `27SDPF1001I`(해마다 1001 부터), 4자리 → `26SDPF` + (항차 − 53) + `I`. 인천 = `27SDIC2701I`(연도 + SDIC + 항차 + I).
  - 화물 도구 메일 문구는 항차 자릿수로 옛 · 새 번호를 구분(`isNewVoyage` · `blPrefix` · `ptkMrn`). B/L 앞 글자를 문구에 직접 쓰지 않음.
  - 캘린더 항차는 `VOYAGE_ERAS`(새 번호가 시작하는 날, 2027-01-02 = 27001E) · `OLD_VOYAGE_BASE`(2026-11-17 = 1186). **2028년에는 첫 항차가 정해지면 `VOYAGE_ERAS` 에 한 줄 추가**(안 하면 27xxx 로 이어짐). 휴항은 같은 번호 체계 안에서만 뺌.
- **TEU** = 20'×1 + 40'×2 + **45'×2**. 단 **B/L Type E**(여객 수화물 · 엠티 컨테이너 운송)는 실제 화물이 아니므로 TEU 0 이고, **물동량 화면의 컨테이너 개수에서도 빼고 셉니다**(2026-10-21 사용자 확정, 화면 `stripE()`. B/L 상세는 B/L 원래 값). B/L Type E 를 TEU 로 세는 곳은 수출 **공컨 이송**(`mt_teu`)뿐입니다. **Cargo**: F=FCL, L=LCL, E=Empty, B=Bulk. **ITEM** 은 코드(RA, EL 등)를 그대로 표시합니다.
- 금액은 모두 Collect 기준입니다. **원화** = THC+DOC+WFG+CCF+TSF+PSC, **USD** = FRT+BAF+CAF+CRS+LSS+PSS+**ESC**(ESC 는 달러 항목).
  `Collect TTL` = 원화 + USD × 적용환율이며 전 건에서 이 식이 맞습니다. 엑셀의 `원화발생금액(C)` 컬럼은 일부 행에서 0이라 쓰지 않습니다.
- **냉동** = B/L 번호에 `E12` 가 있는 B/L(선어 · 활어 포함). 그중 REMARK 에 `선어`가 있으면 선어, `활어`가 있으면 활어(둘 다면 선어 우선), 나머지는 냉동입니다(`dash_rows.rf` = R/S/L). REMARK 의 "냉동 컨테이너"는 Bulk 로 컨테이너를 들여오는 건이라 냉동이 아닙니다.
- **특송 도착지**(2026-10-25 사용자 확정): 특송(B/L Type X)을 평택 · ACT자가 · 부산 · 인천으로 나눕니다(`dash_rows.exd` = P/A/B/I, SQL `dash_ex_dest`). REMARK 에 `인천` → 인천, `부산` → 부산(**REMARK 가 ACT 목록보다 우선**), ACT 자가 장치장 목록(`ex_act_bl`)에 있으면 ACT자가, 나머지 평택. 목록을 올리지 않은 달의 ACT 화물은 평택. 배정장소(에이씨티 보세창고)는 나중에 바뀔 수 있어 쓰지 않습니다. 목록 = 대시보드 [데이터 올리기]에 취합 엑셀(`B/L NO` 머리글 없음, 수입 B/L 번호 열)을 올리면 **통째로 바꿈**(`dash_ex_act_replace`, 관리자만, 건수가 줄면 확인 창). 특송 카드 표 = 평택 · ACT자가 · 부산 · 인천 · 특송 합계(TEU) · 전체 TEU · 증감률 · 점유율(특송 B/L 열 없음). 검증 `node scripts/dash-test/ex_dest.mjs`.
- **수출**(사용자 확정 · 9월 수출 엑셀로 검증): TEU 는 20RF · 40RF 를 20' · 40' 에 더해 같은 식(B/L Type E 는 0). 냉동 = RF 수량 있음(수입은 지금 방식 유지). **공컨** = B/L Type E 이고 B/L 끝 번호 `1000` → `mt_teu` 로 따로 집계. 금액 = Prepaid TTL(한국 지불) + Collect TTL(중국 지불). **한국 금액 = 수입 CC + 수출 PP, 중국 금액 = 수출 CC 만**(수입 PP 는 저장하지 않으므로 "수입 PP 미집계" 표시). 업체 = Shipper(사업자번호), Forwarder(한글 이름, 사업자번호 없음)는 연결에 쓰지 않고 조회 · 통계 축. 수출입 업체 연결 = 수입 Consignee 사업자번호 또는 수입 Notify 이름 ↔ 수출 Shipper(+ 수동 연결표). 선복량 313TEU, 실무 최대 304TEU. B/L 번호대 구분(8000번대 등)은 하지 않습니다.
- **파트 B/L**(2026-10-22 사용자 확정): PART 열에 값이 있으면 그 모 B/L(메인)의 파트 B/L 이고, 컨테이너는 모 B/L 에만 있으므로 **파트 B/L 의 컨테이너 수량 0 은 정상**(데이터 점검 '컨테이너 수량 0' 에서 뺌, `dash_rows.part`). 수입 `…1158E1072B` 의 PART = `1072A`(끝이 영문, PART 는 저장 안 함 → B/L 끝 영문 + 컨테이너 0 으로 판단, 2025-10 ~ 2026-09 엑셀 1,733건 일치), 수출 `…W0312` 의 PART = `311`(숫자라 번호로 못 가림 → `export_records.part` 저장).
- 업체는 Consignee(사업자번호로 구분)와 Notify(이름) 두 축입니다. AND/OR 조건을 지원하며, Notify 가 없으면 `''`입니다. 수입 Notify 없음은 정상(데이터 점검에서 세지 않음), **수출 Forwarder 없음은 오류**(점검 'Forwarder 미지정', 2026-10-22 사용자 확정).
- 기간은 `I/O Date`(입항일) 기준입니다. 비교 기간은 달 단위로 골랐으면 직전 같은 개월 수, 아니면 직전 같은 일수입니다.
- **운항 기준 항차 · 개월**(2026-12-10 사용자 확정): KPI 월 평균 · 항차 평균, 월별 추이 표의 항차 · 항차 평균 TEU, 선복 대비의 분모는 **조회 기간 · 수입/수출 구분만 보고 업체 · 환적 · 냉동 등 조건은 무시한 운항 항차 · 개월**(SQL `dash_sailing` → `dash_totals.opVoyages` · `opMonths`, `dash_summary.sailMonths`, 화면 `opV` · `opM` · `capLegs`). 예전에는 조건에 맞는 화물이 실린 항차 · 달로 나눠 계절 화물(선어 등) · 가끔 싣는 화주의 평균이 부풀려졌음. 실린 항차(`voyages`)는 조건 때문에 적을 때만 '실린 항차 n (비율)' = 선적 빈도로 함께 표시(전체 보기 제외). 항차 번호 = 끝 영문 뗀 값(수입 1158E · 수출 1158W = 1항차), 월 = 그 항차의 기간 안 첫 입항 달. 전체 보기 선복 대비 = TEU ÷ (운항 항차 × 304 × 2). 월별 추이 표: 월 뒤 항차(· 실린 항차), TEU 뒤 항차 평균 TEU(월별 보기만, 보고서 같음). 검증 `node scripts/dash-test/sailing.mjs <DB 폴더>`(HEAD SQL 대비 예전 칸 불변 · 조건 무관 · 되돌리기).
- 엑셀 헤더의 `FRT(＄)`, `BAF(＄)`는 전각 `＄`(U+FF04)입니다. 배정장소 `동방 cfs`는 `동방 CFS`로 합칩니다.
- `Insert by`/`Update by`(작업자 이름)는 개인정보이므로 저장 · 표시하지 않습니다. 실제 업체명 · 사업자번호가 든 엑셀/CSV 는 저장소에 올리지 않습니다(`.gitignore`).

## 작업 방식 (안전하게)

- 사용자용 수정 · 배포 절차(테스트 주소, Supabase SQL 실행법, 요청 문구, 변경 기록)는 `작업가이드.md`에 있습니다. 배포할 때마다 9장 변경 기록과 6장 이름표 표를 갱신합니다.

- **`main` = 운영(푸시하면 Vercel 이 바로 배포합니다).** 기능 · 디자인 작업은 `dev` 같은 브랜치에서 하고, Vercel 미리보기 주소에서 확인한 뒤 main 에 합칩니다.
- 올리는 방법은 git 하나로 통일합니다(GitHub 웹 업로드와 섞으면 로컬과 GitHub 이 어긋납니다). 커밋 · 푸시는 사용자가 요청할 때만 합니다.
- 큰 작업이 끝나면 이름표(태그)를 답니다: `git tag -a dashboard-v2 -m "..." && git push origin dashboard-v2`.
  - 현재 이름표: `before-dashboard`(대시보드 이전), `dashboard-v1`(대시보드 첫 버전), `dashboard-v2`(B/L 타입 · 특송 조건, KPI 개편, 추이 차트 · 표), `dashboard-v3`(조회 조건 스크롤 분리), `dashboard-v4`(Notify · 누적 비중 열, 냉동 · 환적 · 특송 카드, 인보이스 차액 메일 양식), `dashboard-v5`(냉동 · 환적 · 특송 막대 · 도넛 · 표 전환, 상위 10 표, 보고서 구성 · B/L 상세 목록), `dashboard-v5.1`(보고서 차트 쪽 잘림 수정), `freight-check-v1`(운임 체크 4/1 이전 입항분 비교 제외), `freight-table-v1`(기본 운임표 1원 오차 수정 · 할인 행 숨김 · 디자인, 전체 공지 중량), `teu-empty-v1`(B/L Type E TEU 0), `before-stats`(시험 탭 직전), `stats-test-v1`([시험] 보기 전환 · 고객 변화 · Shipper 연결), `todo-v1`(To Do 고치기 · 순서 바꾸기 · 중요 표시 · 완료 기록), `freight-rates-v1`(요율 이력표 한 곳 관리, 운임 체크 입항일 요율), `table-edi-v1`(결과 표 너비 · 머리글/왼쪽 열 고정, 과거 불일치 다른 항목만 보기, EDI 내부오류 보강), `past-data-v1`(운임 체크 4/1 이후만 서버에서 받기, 대시보드 상세 목록 1,000건 제한), `checklist-deposit-v1`(체크리스트 입금내역), `before-export`(수출 대시보드 직전), `export-v1`(대시보드 수출 · 데이터 올리기 · 공컨 · 선복 대비), `freight-check-dedup-v1`(운임 체크 같은 운임 한 건만 받기 복구), `dashboard-v6`(기본 기간 최근 12개월, 파트 B/L · 수출 Forwarder 점검, 컨테이너 규격 카드, 보고서 표 정리, 로그인 스크롤 바), `freight-types-v1`(운임 필터 운임 종류 보기, 무비용 B/L 1710 + 우정사업본부), `discharge-v1`(양하 계산기 4자리 부분 조회 · 중복 조회, 크게 보기 1,860px, 아이콘 버튼), `discharge-v1.1`(크게 보기 1,420px), `express-dest-v1`(대시보드 특송 도착지 평택 · ACT자가 · 부산 · 인천, ACT 자가 장치장 목록 올리기), `avg-line-v1`(냉동 · 환적 · 특송 막대 기간 평균 점선, 컨테이너 대량 검색 중복 표시, 글로비스 메일 제목), `frt-increase-v1`(운임 체크 11/1 FRT 인상 보정, 3대 화주 제외), `edi-extra-v1`(화물 검증 EDI 추가검증), `free-time-v1`(프리타임 검색 반출기한 · 반납기한 계산), `hardening-v1`(외부 라이브러리 버전 고정, package-lock, Supabase 원문 보관, freight_records 보안 규칙), `column-order-v1`(운임 엑셀 입금증여부 · 열 순서 변경, 운임 체크 붙여넣기 순서 자동 구분), `notice-guide-v1`(안내 문구 제목 · 접기, 내 문구 추가 · 수정), `dem-det-cost-v1`(프리타임 검색 DEM · DET 예상 비용, 카드 화면 정리), `china-ts-v1`(운임 체크 중국 T/S 목록 비교, 문제 있는 탭 먼저), `voyage-avg-v1`(대시보드 운항 항차 기준 평균 · 선복 대비, 추이 표 항차 · 항차 평균 TEU, 누적 비중 순서), `closing-v1`(기타 → 수입 월 마감, PART 칸 저장), `closing-v1.1`(월 마감 기간 날짜칸 DEM · DET 방식, 업무용 표 디자인 · 합계 줄), `express-perf-v1`(월 마감 탭 특송 실적 조회 · 엑셀 칸 복사), `before-fluent`(Fluent 2 전환 직전), `fluent-v1`(관리자 전용 Fluent 2 디자인 전환).
- **결과 표 공통**: `.sticky-cols-2` 클래스 = 왼쪽 두 열 고정(두 번째 열 위치는 파일 끝 `setupStickyColumns`가 `--sticky-left-2`로 넣음). 표 상자(`.edi-table-container` · `.fc-table-container` · `#freightTableScroll`)는 `max-height: calc(100vh - 120px)`.
- **EDI 내부오류**(`checkExcelInternalErrors`): `{ errors, notices }`를 돌려주고 `notices`는 `#ediInternalCheckNotice`에 표시. E3000=수화물(컨테이너 영문4+숫자7, 씰 `1`은 임시값), E4000=공샤시. 둘 다 엑셀 전용 B/L(EDI에 없어야 정상).
- **EDI 추가검증** (2026-11-01 사용자 확정, `ediExtraChecks` · `ediVoyagePairNotice`): **기존 비교(PKG · 중량 · 용적 · 컨테이너 · 씰 · 엑셀 내부오류)는 절대 바꾸지 않고** 문구 `[추가검증]` 으로 뒤에 덧붙임. 불일치/오류로 함께 표시(빨간색). 기존에 걸린 것이 없는 B/L 은 상태를 내용대로(규격 불일치 · 업체명 불일치 · 품명 불일치 · 컨테이너 번호 오류 · 사업자번호 오류 · 씰 · 규격 불일치, 여러 가지면 불일치), 탭 '추가검증만'. 항목: 파일 짝(EDI `10:` 항차 · 선박 · 호출부호 · 입항일 ↔ 엑셀 '운항' 시트, 안내 상자), 컨테이너 규격(EDI `51:` ↔ CNTR_2), 송하인 · 수하인 · 통지처(EDI `16/17/18:` ↔ M-BL 상호, 엑셀은 35자에서 잘려 앞부분 비교), 품명(화물시스템은 EDI 품명 줄마다 70자까지만 가져와 이어 붙이고 50자씩 품명1~4 → 같은 방식으로 만든 EDI 품명의 앞부분이 엑셀 품명이어야 함, `EDI_DESC_LINE_MAX`), 컨테이너 번호 검증 숫자(ISO 6346), 수하인 사업자번호 검증 숫자(빈칸 · 자리수, P+12자리 개인통관부호는 제외), 같은 컨테이너가 여러 B/L 일 때 씰 · 규격. EDI 는 `?` 가 다음 글자를 그대로 쓰라는 표시(`ediSplitEscaped`). 컨테이너별 포장개수 · 하역구분은 검사하지 않음(사용자 결정, 총 포장개수는 기존 PKG). 1179E 실제 파일로 기존 결과 158건 불변 확인.
- **프리타임 검색 반출기한 · 반납기한** (2026-11-07 사용자 확정, `cargo-tool.html` `freeTimeRule` · `freeTimeCalc` · `freeTimeLookup`): 항차가 들어간 B/L(`\d{3,5}E\d{4}[A-Z]?`)이면 계산 카드, 아니면 예전 FREE TIME 시트 목록 검색. 입항일 = `freight_records.io_date`(없으면 직접 입력, 같은 항차 다른 B/L 입항일은 참고 표시만). 기본 = 일반 7+3 · 냉동(`E12`) 2+2, **시트 값이 기본과 같으면 기본**. 반출기한 = 입항일 + DEM − 1, 반납기한 = 반출일 + DET − 1(포함 계산, 주말 · 공휴일 셈, 공휴일 연장 없음). **기본만** 예외: 토요일 입항 DEM +1(무조건), 반납기한이 일요일이면 **월요일 반납일 때만** 초과 0일(화요일 반납부터는 일요일 기준 초과, 반납기한 자체는 일요일로 둠). 추가 프리타임은 예외 없음. 날짜칸은 텍스트(포커스 → 숫자 8자리, 엔터 · blur → `YYYY-MM-DD`) + 달력 아이콘(숨은 `input[type=date]` `showPicker`). 디자인은 무채색, 강조는 초과 빨강 · 예외 테두리 표식 · 추가 프리타임 청회색만(사용자 요청).
  - **DEM · DET 예상 비용**(`dem-det-cost-v1`, 2026-11-29): 카드에 반납일 · 컨테이너 수량(20' · 40'+45', 운임 데이터 `twenty` · `forty` · `forty_five` 로 채우고 고칠 수 있음) → `freeTimeCost` · `freeTimeCostHtml`. 요율은 **`FT_RATES` 한 곳**(Storage Charge 요율표, 컨테이너 · 1일 원화). DEM 일반 = **초과 일수 구간**(반출기한 다음 날이 초과 1일, 1~13 · 14~23 · 24~53 · 54~83 · 84~)별 단가(사용자 확정 · 화물시스템 CNTR SURCHARGE: FREE 7, 11-03 ~ 11-23 초과 14일 = 13 × 10,000 + 1 × 20,000 = 150,000). 토요일 +1 · 추가 프리타임은 반출기한만 늦추고 구간표는 같음. 카드 화면 = 머리(B/L · 냉동 · 프리타임 배지: 기본 무채색 / 추가 청회색) → 입항일 · 컨테이너 → DEM(반출) · DET(반납) 두 칸(프리타임 일수 · 기한 · 날짜 입력 · 상태) → 예상 비용, 600px 이하 한 줄씩. DEM 냉동 · DET 는 하루 단가 한 가지. DET 초과 일수 = `freeTimeDetOver`(월요일 반납 무료 그대로). 45' = 40' 요율, 냉동 = B/L `E12`.
- **업무 원본 자료** `평택데이터/` 폴더 전체는 `.gitignore`(EDI 텍스트 · 화주 목록에 업체명 · 주소 · 사업자번호).
- **요율**: `cargo-tool.html`의 `FREIGHT_RATE_BASE`(가장 오래된 요율) + `FREIGHT_RATE_CHANGES`(변경일별 바뀐 항목) → `freightRatesOn(입항일)`. 기본 운임표 · 운임 체크가 모두 이것만 씁니다. 45' THC 계약 할인(210,000)은 `FREIGHT_THC45_DISCOUNT_END`(2026-10-02 종료) · **`FREIGHT_THC45_DISCOUNT_RESTART`(2027-01-01 일부 화주 재개, 2027-01-01 사용자 확정)** 로 따로 관리합니다. 입항일별 자체 오류: 10/2 이전 검사 안 함 · 10/2 ~ 12/31 정상가만 · 2027-01-01부터 정상가 또는 할인가(그 밖의 금액만 오류, **할인 대상이 맞는지는 중국 THC21 목록 비교로만 확인**). 과거 비교는 재개일을 사이에 두면 135,000원 뺀 금액도 일치, 재개일은 `p_breaks` 에도 들어감. 요율 숫자를 다른 곳에 직접 쓰지 않습니다.
- **운임 체크 중국 THC21 목록 비교** (2027-01-01 사용자 확정, `china-thc-v1`): 아래 중국 T/S 비교를 THC21(45' 할인 대상)에도 똑같이 적용. 탭 이름 = [🚢 중국 T/S · THC21 목록], 엑셀 **두 열을 그대로 붙여넣음(첫 열 T/S · 둘째 열 THC21)**. 저장 `fcChinaTsList` = `{ keys, thcKeys, savedAt }`(한 열만 붙여넣거나 예전에 저장한 목록은 `thcKeys` 없음 → T/S 만 비교, 둘째 열이 비어 있으면 0건으로 비교, 세 열 이상은 거부). THC21 건 판단은 추출과 같은 `fcIsThc21Row`. 상태 = 일치 · 중국 목록에 없음 · 할인 누락?(B/L 은 있는데 할인 THC 아님) · 아직 미입력. 결과 표 = 왼쪽 T/S 3열 | 오른쪽 THC21 3열(서로 다른 목록, `fcExtractRows`), 탭 배지 `THC21 불일치 n`, 미입력은 두 목록 합쳐 같은 B/L 한 번만 셈. 비교 함수 = `fcCompareChina`(`fcCompareChinaList` 를 두 번).
- **운임 체크 중국 T/S 목록 비교** (2026-12-06 사용자 확정, `fcCompareChina` · `renderFcChinaTs`): **2. 비교 대상 운임 데이터 카드의 [☁️ 과거 운임 데이터 | 🚢 중국 T/S 목록] 탭**(`switchFcPastMode`, 1번 카드의 붙여넣기 · 엑셀 탭과 같은 모양) 중 중국 T/S 목록에 중국에서 받은 T/S B/L 끝 4자리 한 열을 붙여넣으면, 결과 T/S & THC21 화면 위에서 붙여넣은 운임 데이터의 T/S = 1 건과 비교. 목록은 이 브라우저 `localStorage` `fcChinaTsList`(`{ keys, savedAt }`)에 저장하고 **[초기화]로는 지우지 않음**(카드의 ✕ + 확인 창으로만 지움, 새로 붙여넣으면 확인 후 통째로 바꿈, 저장돼 있으면 카드 제목에 `중국 T/S n건` 배지). 비교 기준 = B/L 끝 숫자 4자리(`fcTsKey`, 파트 B/L 1072A · B → 1072, 앞 0 채움, 머리글 · 중복 무시). 결과 = 일치 · 화물시스템에만 · T/S 표시 누락?(중국에만 + 데이터에 B/L 있음) · 아직 미입력(중국에만 + B/L 없음, 불일치로 세지 않음). 결과 탭에 `T/S 불일치 n`(빨강, `fcTabChinaMismatch`) · `미입력 n`(노랑, `fcTabChinaNotYet`). 아직 미입력 줄은 노란 배경 · 갈색 굵은 글씨(사용자 요청: 중요한 정보). 결과 화면은 **한 표**(`fcExtractRows`): 중국 목록이 있으면 비교 줄(불일치 → 미입력 → 일치, 4자리 하나에 한 줄), 없으면 예전 T/S 추출 순서. [복사]는 예전 그대로 T/S · THC21 두 열. 검증 뒤 처음 여는 탭 = 문제가 있는 탭 왼쪽부터(자체 오류 → 과거 불일치 → T/S 중국 목록 불일치 **또는 아직 미입력**, 2026-12-06 사용자 확정: 미입력도 먼저 보여 줌), 없으면 전체 B/L. 불일치 건수(`counts.mismatch`)에는 미입력을 넣지 않고 따로 셈.
- **FRT 변경 보정** (2026-10-31 사용자 확정): `cargo-tool.html` 의 `FRT_CHANGES`(적용 입항일 · 화주 그룹별 컨테이너당 USD [20', 40', 45'], 냉동도 같은 금액) + `FRT_SHIPPER_GROUPS`(3대 화주). 첫 기록 = 2026-11-01 입항 수입 FRT +100 / +200 / +200, 3대 화주 제외. FRT 는 화주마다 달라 요율표로 계산하지 않고 `fcCompareHistory` 과거 비교에서만 보정합니다.
  - 3대 화주: 현대글로비스 = Notify 이름 `현대글로비스 주식회사`, LG = Consignee 사업자번호, 삼성 = **Consignee 사업자번호 + Notify 이름 조합**이 목록과 똑같을 때만(Notify 없음 `''` 도 하나의 조합). 엑셀에 Notify 사업자번호가 없어 Notify 는 이름(띄어쓰기 무시, `㈜`=`(주)`). 새 삼성 조합은 불일치("삼성 목록에 없는 Notify 조합")를 사용자가 확인한 뒤 추가. 원본 목록 `평택데이터/3대화주 리스트.xlsx`(저장소에 올리지 않음).
  - 보정은 **엄격**: 과거 건 입항일 < 변경일 ≤ 이번 입항일, 과거 FRT Collect > 0(Prepaid 는 엑셀에 FRT 없음), 컨테이너 수량 같음 → 과거 FRT(+ESC 통합분) + 인상분만 일치. 3대 화주는 과거 그대로만 일치(인상했으면 "인상 제외 화주인데 인상됨"). THC 처럼 "과거 그대로도 일치"로 하면 인상 누락을 못 잡음(THC 는 45' 자체 오류 검사가 따로 있어 괜찮음).
  - ESC 는 2026-06-13 입항분부터 FRT 에 통합(20' $150, 40' $300). 통합 판단 = 이번 FRT = 과거 FRT + 과거 ESC (+ 인상분, 인상 누락도 통합으로 보고 FRT 칸에만 표시).
  - 변경일은 `get_past_freight_since` 의 `p_breaks` 에 자동으로 들어감(SQL 변경 불필요). 내년 인상 · 3대 화주 계약 변경은 `FRT_CHANGES` 에 한 줄 추가(그룹별 금액). 금액별로 다르게 바뀌는 계약(833 → ○, 1,050 → ○)은 "이전 금액 → 새 금액" 형식이 필요하며 아직 없음.
- **운임 체크 과거 기록 (바꿀 때 반드시 지킬 것)**
  - 흐름: 검증 엑셀의 Consignee 목록 → RPC `get_past_freight_since(화주 목록, 기준일, 요율 경계일)`(`supabase/freight_check_past.sql`) → 화면 `fcCompareHistory`가 B/L 마다 같은 화주의 과거 건 중 **차이가 가장 적은 한 건**과 비교. 수입(`freight_records`)만 봅니다.
  - 서버에서 하는 일: ① 기준일(`FC_BASELINE_FROM`, 2026-04-01) **이전 입항분을 먼저 뺌**(입항일 해석 `dash_date`) ② **비교에 쓰는 24개 칸**(consignee · cargo · bt · ts · consignee_code · notify · actual_shipper · a_shipper_code · twenty · forty · forty_five · crs_c · lss_c · pss_c · frt_c · esc · caf · baf_c · thc · ccf · doc · wfg · tsf · psc)이 모두 같은 건은 **한 건만**(가장 최근 입항) ③ 단, **요율 구간**(화면이 넘기는 `FREIGHT_RATE_CHANGES` 날짜 + `FREIGHT_THC45_DISCOUNT_END` · `FREIGHT_THC45_DISCOUNT_RESTART` + `FRT_CHANGES` 날짜)이 다르면 따로 남김 — 과거 건 입항일로 THC 요율 · 45' 할인 종료 차액을 보정하기 때문 ④ 업체명은 띄어쓰기를 무시하고도 찾음.
  - 이렇게 해야 결과가 "모두 받은 경우"와 같고 받는 양은 약 1/15 (2026-10-21 검증: 51항차 × 2경우 102회 결과 완전 일치, 항차당 6,661건 → 557건, 5.4MB → 0.35MB). 화면 안내: "○건 (타겟 화주 ○개사 연동, 같은 운임 ○건 합침, 4/1 이전 ○건 제외)".
  - `fcCompareHistory`가 과거 건에서 새로 쓰는 칸(예: 다른 날짜 판단 · Weight)이 생기면 **합치는 기준(24개 칸 · 요율 구간)에도 넣어야** 합니다. 고친 뒤에는 "모두 받기 vs 합쳐 받기" 결과가 같은지 확인합니다(화면 함수는 `/tool` 페이지 전역이라 puppeteer 로 바로 부를 수 있음).
  - 예비: 새 함수가 없거나 오류면 예전 `get_past_freight_by_consignees`(원문 `supabase/legacy_get_past_freight_by_consignees.sql`, 같은 24개 칸 합침) 로 받고 화면에서 4/1 이전을 거릅니다.
  - **교훈 (2026-10-21)**: `past-data-v1`에서 예전 함수 내용을 확인하지 않고 "전체 기록을 보낸다"고 가정해 새 함수를 만들어, 합치기(사용량 최적화)가 빠졌었음. **Supabase 에만 있는 함수 · 정책을 대체하거나 고칠 때는 먼저 사용자에게 `select pg_get_functiondef('public.함수명'::regproc);` 결과를 받아 원문을 확인하고, 저장소에 원문을 남긴 뒤 진행**합니다.
- **운임 필터 [전체 기록 | 운임 종류]** (2026-10-23 사용자 확정)
  - 전체 기록 = 지금처럼 `freight_records` 직접 조회(최대 500건, 기본값). 운임 종류 = RPC `freight_filter_types`(`supabase/freight_filter_types.sql`, 새 함수만)가 **26칸**(cargo · bt · consignee_code · consignee · notify · actual_shipper · a_shipper_code · item · remark + 컨테이너 3 · T/S · 운임 12항목)이 같은 B/L 을 묶어 가장 최근 1건 + `same_count` · `first_date` · `last_date` 를 보냄. 순서 = **같은 운임 건수 많은 순 → 최근 입항 순**(최대 500종류도 이 순서로 자름, 화면 `compareFreightTypes`). ITEM 도 기준에 넣음(3월 코드 변경으로 종류가 늘어나는 것은 감수).
  - 같은 운임 기준은 서버 `freight_type_key` 와 화면 `freightTypeKey`(서버 함수가 없을 때 최근 500건을 화면에서 합침) 두 곳에 있으며 **같아야** 함. 바꾸면 `node scripts/dash-test/freight_types.mjs` 로 확인(모든 B/L 기준 일치 · 검색 결과 = 모두 받아 합친 결과).
  - 화면(사용자 확정: 줄을 늘리지 않는 미니멀 디자인): 전환은 입력창 오른쪽 아이콘(`#freightTypesBtn`, 항목 표시 · 초기화 아이콘 다음), 기간(전체 · 6개월 · 1년 · `FC_BASELINE_FROM` 이후)은 그 옆 작은 ▾(`#freightPeriodBtn` → `#freightPeriodPanel`, 운임 종류 보기에서만 보임), 요약은 입력창 위 상태 줄의 `#freightModeInfo`. 전체 기록에는 안내 문구를 띄우지 않음.
  - 열 "같은 운임"은 B/L NO 뒤 3번째 열이며 운임 종류 보기에서만 보임(`#freightTable.fr-types`). 색 · 박스 없이 글자만 `28건 ▾`(누르면 `freight_filter_type_bls` 로 B/L 목록 펼치기 `tr.fr-detail`, `▴`), 처음 ~ 최근 입항일은 마우스를 올리면 보임(별도 열 없음). 열을 더할 때는 thead · `freightColumns` · `freightCols` · `renderFreightRow` 네 곳을 같은 순서로 고침.
- **양하 시간 계산기 컨테이너 조회** (2026-10-24 사용자 확정): 영문이 섞이면 전체 번호 일치, **숫자만 4자리 이상**이면 부분 조회(`dischargeFindContainers`) — 끝자리 일치 먼저 → 가운데 포함, 여러 건이면 "N건 중 i" 표시(사용자가 번호를 더 물어 다시 조회). 3자리 이하는 "4자리 이상 입력" 안내. 이미 위 줄에서 나온 컨테이너는 "중복 조회"(복사 · 그림에서 뺌). 선박 그림은 입력이 멈춘 뒤 그리고 그리는 중 바뀌면 다시 그림(`dischargeRequestDraw`). 실제 PDF(XYA1087E, 155개) 기준 끝 4자리 중복 2쌍, 끝 5자리 중복 없음. 크게 보기 카드 최대 **1420px**(`.card.discharge-wide`, 2026-10-24 사용자 조정: 1860px 은 너무 큼).
- **수입 월 마감** (2026-12-12 사용자 확정, 기타 → 월 마감 탭 `closing`, 관리자 전용 · 메뉴도 관리자만): 예전 PERSONAL.XLSB 월마감 매크로(`../click/월마감VBA/월마감_통합매크로.bas` · `월마감_설정.xlsx` · `사용설명서.md`)를 옮긴 것. 원본 = `freight_records`(RPC `closing_rows(f)` · `closing_meta()`, `supabase/closing.sql`, 관리자만 · `dash_date` · `dash_is_admin` 사용). 사용자는 마감 전에 최근 두 달 운임 엑셀을 [클라우드 동기화]로 다시 올림(화면에 마지막 올린 시각 · 입항일 범위).
  - **업체 설정 = 코드 `CLOSING_COMPANIES`**(설정표 한 줄 = 한 항목: cons · notify '포함' 조건, start/end 규칙 `당월1일`/`당월말일`/`전월25일` 또는 `입력`, title · file 형식 `{월}{차수}{년}`, cols(`|`), calc, sumStart, stamp, invoice). 머리글 → 칸 = `CL_FIELDS`. 사용 여부 · `입력` 날짜(HRS · 레오니) = localStorage `closingPrefs`(다음 달 시작일 = 지난달 종료일 + 1 미리 채움). 차수: 2차 실행 = 차수 2차 · 빈칸, 1차 = 1차만.
  - **청구서 양식 · 명판 이미지 = IndexedDB `cargoClosing`**(이 브라우저만, 회사 계좌 · 명판이므로 저장소 · 서버에 올리지 않음).
  - 엑셀 = **ExcelJS 4.4.0** `/dash/vendor/exceljs.min.js`(처음 쓸 때만 로드, 시험 폴더 devDependency 에서 복사). 서식은 매크로와 같게: 열 숫자 형식 = 첫 행 원본 표시 문자열로 추정(`clFmtOf`), 날짜 `mm-dd-yy`, 합계 행 회계 서식(숫자 열만), 계산 열 = 붙은 열이면 `SUM(J4:O4)`, 같은 날짜는 B/L 순. 청구서 = 양식 로드 → 11행부터 내역, 합계 행(A열 '합계') 수식 범위 · USD `#,##0.0#`, 12건보다 많으면 줄 복제 + 한 장 맞춤, 명판은 인쇄 범위 아래. **ExcelJS 는 줄을 지우거나 끼울 때 병합을 옮기지 못하고 병합을 풀거나 묶으면 테두리를 바꾸므로** `clShiftRows` 가 병합 · 병합 칸 서식을 저장했다가 옮긴 자리에 되돌림. 불러온 양식 칸은 서식 객체를 같이 쓰므로 `clSetNumFmt` 로 복사 후 변경.
  - 화면(2026-12-12 사용자 확정 `closing-v1.1`): 업무용 표 디자인(칸마다 선 · 회색 머리글 · 각진 버튼 · 짙은 남색 `#1e3a5f` 실행 버튼 하나, 색 박스 · 알약 모양 쓰지 않음 — 사용자: "AI 느낌" 싫음), 표 아래 합계 줄, 검증 · 양식 파일은 "항목 | 결과" 표. `입력` 기간 칸 = 프리타임 날짜칸과 같은 방식(`clDateInput` · `clBindDates`, `ftInputDay` · `ftYmd` · `.ft-datebox` 재사용), 값은 엔터 · 바깥 클릭 · 달력 선택 때만 저장하고 표를 다시 그린 뒤 Tab 으로 옮긴 칸에 포커스를 되살림.
  - PDF = 채운 시트를 HTML 표로 그려(`clSheetHtml`: 병합 · 테마 색 · 세로 쓰기 · 테두리) iframe 인쇄(A3 · 양식 배율 90 · 파일 이름 = 청구서 이름). 엑셀이 직접 PDF 를 만들 수 없어서이며 사용자가 'PDF로 저장' 선택.
  - 검증(2026-12-12): 8 · 9 · 10월 수입으로 만든 시험 DB(`DASH_DB=pgclose`) → 화면 조작(`serve.mjs` 는 `/tool` 의 Supabase 주소를 흉내 서버로 바꿈) → 10월 매크로 결과 9개 파일과 칸별 비교(값 · 형식 · 글꼴 · 채우기 · 테두리 · 정렬 · 병합 모두 같음, 10월 1차 글로비스는 예전 매크로라 형식 차이), 실제 Excel 로 열기 · 청구서 15건/3건 한 장 확인.
- **특송 실적** (2027-01-01 사용자 요청, 월 마감 탭 안 [업체 마감 | 특송 실적] 전환 `closingSetView`, 관리자 전용, `runExpress` · `exSummarize`): 매달 공유하는 '산동원양해운 특송 실적' 엑셀의 한 달 줄. 특송 = B/L Type X, 요일 = 입항일(화 · 목 · 토), 항차 = 그 요일 수입 항차 수(특송 없어도 셈), 칸 = 20' · 40'+45', 도착지 = 대시보드 `dash_ex_dest` 와 같은 규칙(바꾸면 `exSummarize` 도 같이). **배정장소는 계산에 쓰지 않고 '확인할 것' 표시에만** 씀. [복사] = 전체 `B`열부터(항차 · 합계 수식 · 실적), ACT · 인천 · 부산 `F`열부터(0 은 빈칸), 평택은 엑셀 수식. SQL 변경 없음(`closing_rows` + `ex_act_bl` 읽기). 엑셀 파일 직접 채우기는 하지 않음(ExcelJS · SheetJS 는 차트를 지움). 2026년 1 ~ 11월 전체 · 항차 일치 확인, 1 ~ 9월 부산은 REMARK 에 표시가 없어 평택으로 나옴. 검증 `node scripts/dash-test/express_perf.mjs`(사용법은 파일 위쪽).
- **PART 칸** (`freight_records.part`, closing.sql): 화물 도구 동기화 · 대시보드 [데이터 올리기] 모두 PART 를 저장, 칸이 없으면(PGRST204 + 'part') PART 만 빼고 다시 저장. 대시보드 파트 B/L 판단(`dash_rows.part`)은 예전대로 B/L 번호로 함(바꾸지 않음).
- **대시보드 CSV · 보고서 B/L 상세 목록**은 `DETAIL_MAX`(1,000건, `app.js`)까지만 받습니다(1,000건 ≈ 0.4MB). 운임 필터 검색은 500건 제한을 유지합니다(사용자 결정).
- **[시험] 고객 변화 · Shipper 연결 탭**: `supabase/stats_customers.sql` · `stats_shippers.sql`(새 함수만), 되돌리기 `stats_rollback.sql`. 코드에는 `[실험]` 표시. 기존 `dashboard.sql` 함수는 바꾸지 않습니다.
- **되돌리기**
  - 화면만: Vercel → Deployments → 이전 배포 → Promote to Production.
  - 코드: 해당 이름표 기준으로 되돌린 커밋을 만들어 푸시합니다.
  - DB: `supabase/dashboard_rollback.sql`.
- DB를 바꾸기 전에는 사용자에게 Supabase `freight_records` CSV 백업을 권합니다. 무료 플랜은 자동 백업을 내려받을 수 없습니다.

## 명령어 · 검증

```bash
npm run dev                         # 로컬 Next.js (.env.local 필요). 실제 Supabase 에 붙으므로 주의
node --check public/dash/app.js     # JS 문법 확인 (테스트 프레임워크 없음)

# SQL · 대시보드 로컬 검증 (실제 Supabase 를 건드리지 않음). 처음 한 번 npm install
cd scripts/dash-test && npm install
node setup.mjs "<운임엑셀.xlsx>" [...]  # PGlite 에 Supabase 흉내 DB → cargo-tool.html 의 실제 업로드 매핑으로 적재 → dashboard.sql (여러 달 엑셀 가능, DASH_DB=폴더 로 다른 폴더에)
DASH_DB=pg12 node setup.mjs <12개월 수입 엑셀들> && node sailing.mjs pg12   # 운항 기준 항차 검증
node serve.mjs                      # http://localhost:5179/dash/index.html , /tool (PostgREST · 토큰 API 흉내)
node ui.mjs                         # 시스템 Chrome 으로 필터 · 표 · 보고서 · 탭 연결 조작 → shots/
node rollback.mjs                   # 되돌리기 → 재적용 검증 (원본 데이터 불변 확인)
node export.mjs "<수출엑셀>" ["<수입엑셀>"]  # 수출: before-export 대비 수입 결과 불변 · 수출 집계 = 엑셀 · 권한 · export_rollback 검증 → pgex/
DASH_DB=pgex DASH_ADMIN=1 node serve.mjs   # 수입+수출 DB, 관리자로 화면 확인 (수출 데이터 올리기)
node ex_dest.mjs                    # 특송 도착지: 12개월 수입 엑셀 + ACT 목록으로 규칙 · 합계 · 권한 · 통째로 바꾸기 · 되돌리기 검증 (메모리 DB)
```

- SQL 을 고치면 `setup.mjs`와 `rollback.mjs`로 먼저 확인한 뒤 Supabase 에서 실행합니다.
- 화면 확인은 `ui.mjs` 스크린샷으로 합니다. puppeteer 는 모바일 390px 화면도 직접 띄울 수 있습니다.
- Windows 콘솔(cp949)에서는 한글 출력이 깨질 수 있습니다. 엑셀 분석 결과는 `encoding='utf-8'` 파일로 써서 확인합니다.
