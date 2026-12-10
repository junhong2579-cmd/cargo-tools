-- =====================================================================
--  물류 대시보드 (기타 → 대시보드 탭) Supabase 설정
--
--  실행: Supabase 대시보드 → SQL Editor → 이 파일 전체를 붙여 넣고 Run.
--        여러 번 실행해도 안전합니다. 함수를 고친 뒤에도 전체를 다시 실행하면 됩니다.
--
--  구조
--    freight_records (수입: 화물 도구의 운임 엑셀 업로드 원본, 값이 모두 문자열)
--      └─ 트리거 ─▶ dash_rows (숫자·날짜로 정규화한 대시보드 전용 테이블, dir = 'IN')
--    export_records  (수출: 대시보드의 관리자 업로드 원본, 값이 모두 문자열)
--      └─ 트리거 ─▶ dash_rows (dir = 'OUT')
--                      └─ RPC: dash_meta / dash_options / dash_summary / dash_totals / dash_detail
--    조회 조건 f.dir 가 없으면 수입('IN')만 봅니다. 'OUT' = 수출, 'ALL' = 수출입 전체.
--    대시보드는 집계 결과만 받아 오므로 데이터가 몇 년 치로 늘어나도 브라우저 부담이 거의 같습니다.
--
--  업무 규칙: TEU = 20'×1 + 40'×2 + 45'×2 (B/L Type E 는 0), 금액은 Collect 기준, 업체는 사업자번호(Consignee Code)로 구분.
--            원화 = THC+DOC+WFG+CCF+TSF+PSC, USD = FRT+BAF+CAF+CRS+LSS+PSS+ESC (ESC 는 달러 항목).
--  수출 규칙: 20RF · 40RF 를 20' · 40' 에 더함(냉동 = RF 수량 있음), 업체 = Shipper(사업자번호), Forwarder 별도 보관.
--            금액 = Prepaid TTL(한국 지불) + Collect TTL(중국 지불). 공컨 = B/L Type E 이고 B/L 끝 번호 1000.
--            수입은 Prepaid 금액을 저장하지 않으므로 중국 지불(수입 PP)은 집계하지 않습니다.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1) 엑셀 업로드에 대시보드용 컬럼 추가
--    (cargo-tool.html 의 운임 데이터 동기화가 이 컬럼들도 함께 저장합니다.
--     이 SQL 실행 이전에 올린 B/L 은 비어 있으므로, 해당 엑셀을 한 번 다시 동기화하세요.)
-- ---------------------------------------------------------------------
alter table public.freight_records
  add column if not exists vsl text,          -- VSL
  add column if not exists issue_date text,   -- Issue Date
  add column if not exists ft text,           -- F/T (Freight Type)
  add column if not exists pkg text,          -- PKG
  add column if not exists weight text,       -- Weight (kg)
  add column if not exists measure text,      -- Measure (CBM)
  add column if not exists place text;        -- 배정장소 명


-- ---------------------------------------------------------------------
-- 2) 문자열 → 값 변환 함수
--    SheetJS(raw:false)가 만든 화면 표시 문자열을 해석합니다. 날짜는 보통 '4/2/26'(M/D/YY) 형식입니다.
-- ---------------------------------------------------------------------
create or replace function public.dash_text(v text) returns text
language sql immutable as $$
  select nullif(btrim(regexp_replace(coalesce(v, ''), '\s+', ' ', 'g')), '')
$$;

create or replace function public.dash_num(v text) returns numeric
language plpgsql immutable as $$
declare
  s text := replace(replace(btrim(coalesce(v, '')), ',', ''), ' ', '');
begin
  if s ~ '^[-+]?([0-9]+\.?[0-9]*|\.[0-9]+)([eE][-+]?[0-9]+)?$' then
    return s::numeric;
  end if;
  return 0;
end $$;

create or replace function public.dash_date(v text) returns date
language plpgsql immutable as $$
declare
  s text := btrim(coalesce(v, ''));
  p text[];
  a int; b int; c int; y int; m int; d int;
begin
  if s = '' then return null; end if;
  if s ~ '^\d{8}$' then                                  -- 20260402
    return make_date(left(s, 4)::int, substr(s, 5, 2)::int, right(s, 2)::int);
  end if;
  if s ~ '^\d{5}(\.\d+)?$' then                          -- 엑셀 날짜 일련번호 46114
    return date '1899-12-30' + floor(s::numeric)::int;
  end if;
  p := regexp_split_to_array(s, '[/.\-\s]+');
  if array_length(p, 1) < 3 or p[1] !~ '^\d+$' or p[2] !~ '^\d+$' or p[3] !~ '^\d+$' then
    return null;
  end if;
  a := p[1]::int; b := p[2]::int; c := p[3]::int;
  if a >= 1900 then                                      -- 2026-04-02, 2026/4/2
    y := a; m := b; d := c;
  else                                                   -- 4/2/26, 04-02-2026 (M/D/Y), 13/4/26 (D/M/Y)
    y := case when c >= 100 then c when c >= 70 then 1900 + c else 2000 + c end;
    if a > 12 and b <= 12 then d := a; m := b; else m := a; d := b; end if;
  end if;
  return make_date(y, m, d);
exception when others then
  return null;
end $$;


-- ---------------------------------------------------------------------
-- 3) 대시보드 전용 정규화 테이블
-- ---------------------------------------------------------------------
create table if not exists public.dash_rows (
  bl          text primary key,
  vsl         text,
  voyage      text,
  d           date,            -- I/O Date (입항일)
  issue_date  date,
  ckey        text not null,   -- 업체 구분 키 = 사업자번호(없으면 업체명)
  c_code      text,
  c_name      text,
  notify      text,            -- null = (Notify 없음)
  shipper     text,
  a_shipper   text,
  item        text,
  cargo       text,            -- F=FCL, L=LCL, E=Empty, B=Bulk
  bt          text,            -- B/L Type (X = 특송)
  ts          numeric,
  ft          text,            -- P / C
  c20 numeric, c40 numeric, c45 numeric, teu numeric, cntr numeric,
  pkg numeric, weight numeric, cbm numeric,
  thc numeric, doc numeric, wfg numeric, ccf numeric, tsf numeric, psc numeric, esc numeric,
  frt numeric, baf numeric, caf numeric, crs numeric, lss numeric, pss numeric,
  krw numeric,                 -- 원화 청구 = THC+DOC+WFG+CCF+TSF+PSC
  usd numeric,                 -- 외화 청구(USD) = FRT+BAF+CAF+CRS+LSS+PSS+ESC
  total numeric,               -- Collect TTL (총 청구액, 원)
  place       text,
  remark      text,
  descr       text,
  ext         boolean not null default false,  -- 1)의 추가 컬럼까지 업로드된 행인지
  synced_at   timestamptz not null default now(),
  rf          text             -- 냉동 구분: R=냉동, S=선어, L=활어, null=냉동 아님 (dash_transform 참고)
);
-- 이전 버전에서 만든 테이블에는 rf 를 덧붙인다 (아래 3)의 '한 번에 채움'이 값을 다시 계산함)
alter table public.dash_rows add column if not exists rf text;
-- 수출입 구분과 수출 전용 값 (수입 행은 dir = 'IN')
alter table public.dash_rows
  add column if not exists dir     text not null default 'IN',  -- 'IN' 수입 · 'OUT' 수출
  add column if not exists fwd     text,     -- 수출 Forwarder (실화주, 한글 이름)
  add column if not exists partner text,     -- 중국 쪽 업체: 수입 = Shipper, 수출 = Consignee
  add column if not exists rf20    numeric,  -- 수출 20RF (c20 에 포함)
  add column if not exists rf40    numeric,  -- 수출 40RF (c40 에 포함)
  add column if not exists cfs     numeric,
  add column if not exists pp      numeric,  -- Prepaid TTL (수출만. 수입은 저장하지 않아 null)
  add column if not exists cc      numeric,  -- Collect TTL
  add column if not exists mt_teu  numeric;  -- 공컨 이송 TEU (수출 공컨 B/L 만, teu 는 0)
-- 파트 B/L: 모 B/L(메인)에 컨테이너가 있고 파트 B/L 은 컨테이너 수량이 없는 것이 정상 (데이터 점검 '컨테이너 수량 0' 에서 뺌)
alter table public.dash_rows add column if not exists part boolean;
-- 특송 도착지 (B/L Type X 만, 아니면 null): P=평택 · A=ACT 자가 장치장 · B=부산 · I=인천 (dash_ex_dest 참고)
alter table public.dash_rows add column if not exists exd text;
create index if not exists dash_rows_d_idx on public.dash_rows (d);
create index if not exists dash_rows_ckey_idx on public.dash_rows (ckey);
create index if not exists dash_rows_notify_idx on public.dash_rows (notify);

-- ACT 자가 장치장으로 가는 특송 B/L 목록 (대시보드 [데이터 올리기]의 ACT 자가 장치장 목록, 관리자만).
-- 올릴 때마다 목록 전체를 바꿉니다(dash_ex_act_replace). 배정장소는 나중에 바뀔 수 있어 쓰지 않습니다.
create table if not exists public.ex_act_bl (
  bl_no      text primary key,
  updated_at timestamptz not null default now()
);

-- 특송 도착지: REMARK 에 '인천' → 인천(I), '부산' → 부산(B), ACT 목록에 있으면 ACT 자가(A), 나머지 평택(P).
-- REMARK 가 ACT 목록보다 우선 (2026-10-25 사용자 확정). 목록을 올리지 않은 달의 ACT 화물은 평택으로 잡힘.
create or replace function public.dash_ex_dest(p_bt text, p_remark text, p_bl text) returns text
language sql stable set search_path = public as $$
  select case when p_bt = 'X' then
    case when p_remark like '%인천%' then 'I'
         when p_remark like '%부산%' then 'B'
         when exists (select 1 from public.ex_act_bl a where a.bl_no = p_bl) then 'A'
         else 'P' end
  end
$$;

create or replace function public.dash_transform(r public.freight_records) returns public.dash_rows
language plpgsql stable as $$
declare
  o public.dash_rows;
begin
  o.bl         := public.dash_text(r.bl_no::text);
  o.vsl        := public.dash_text(r.vsl::text);
  o.voyage     := public.dash_text(r.voyage::text);
  o.d          := public.dash_date(r.io_date::text);
  o.issue_date := public.dash_date(r.issue_date::text);
  o.c_code     := public.dash_text(r.consignee_code::text);
  o.c_name     := public.dash_text(r.consignee::text);
  o.ckey       := coalesce(o.c_code, o.c_name, '');
  o.notify     := public.dash_text(r.notify::text);
  o.shipper    := public.dash_text(r.shipper::text);
  o.a_shipper  := public.dash_text(r.actual_shipper::text);
  o.item       := upper(public.dash_text(r.item::text));
  o.cargo      := upper(public.dash_text(r.cargo::text));
  o.bt         := upper(public.dash_text(r.bt::text));
  o.ts         := public.dash_num(r.ts::text);
  o.ft         := upper(public.dash_text(r.ft::text));
  o.c20        := public.dash_num(r.twenty::text);
  o.c40        := public.dash_num(r.forty::text);
  o.c45        := public.dash_num(r.forty_five::text);
  -- 45' = 2 TEU. B/L Type E(여객 수화물 · 엠티 컨테이너 운송)는 실제 수입 물량이 아니므로 TEU 0
  o.teu        := case when o.bt = 'E' then 0 else o.c20 + 2 * o.c40 + 2 * o.c45 end;
  o.cntr       := o.c20 + o.c40 + o.c45;
  o.pkg        := public.dash_num(r.pkg::text);
  o.weight     := public.dash_num(r.weight::text);
  o.cbm        := public.dash_num(r.measure::text);
  o.thc        := public.dash_num(r.thc::text);
  o.doc        := public.dash_num(r.doc::text);
  o.wfg        := public.dash_num(r.wfg::text);
  o.ccf        := public.dash_num(r.ccf::text);
  o.tsf        := public.dash_num(r.tsf::text);
  o.psc        := public.dash_num(r.psc::text);
  o.esc        := public.dash_num(r.esc::text);
  o.frt        := public.dash_num(r.frt_c::text);
  o.baf        := public.dash_num(r.baf_c::text);
  o.caf        := public.dash_num(r.caf::text);
  o.crs        := public.dash_num(r.crs_c::text);
  o.lss        := public.dash_num(r.lss_c::text);
  o.pss        := public.dash_num(r.pss_c::text);
  -- Collect TTL = 원화 항목 + USD 항목 × 적용환율 (엑셀의 원화발생금액(C) 컬럼은 일부 행에서 0이라 쓰지 않음)
  o.krw        := o.thc + o.doc + o.wfg + o.ccf + o.tsf + o.psc;
  o.usd        := o.frt + o.baf + o.caf + o.crs + o.lss + o.pss + o.esc;
  o.total      := public.dash_num(r.collect_ttl::text);
  o.place      := replace(public.dash_text(r.place::text), 'cfs', 'CFS');  -- '동방 cfs' → '동방 CFS'
  o.remark     := public.dash_text(r.remark::text);
  o.descr      := public.dash_text(r.description::text);
  o.ext        := r.ft is not null;
  o.synced_at  := now();
  -- 냉동: B/L 번호에 'E12' 가 있으면 냉동 B/L. 그중 REMARK 에 '선어'가 있으면 선어, '활어'가 있으면 활어(둘 다면 선어 우선).
  -- (REMARK 의 '냉동 컨테이너'는 Bulk 로 컨테이너 자체를 들여오는 건이라 냉동이 아니며, E12 번호도 아니다.)
  o.rf         := case when o.bl like '%E12%' then
                    case when o.remark like '%선어%' then 'S' when o.remark like '%활어%' then 'L' else 'R' end
                  end;
  o.dir        := 'IN';
  o.partner    := o.shipper;
  o.cfs        := public.dash_num(r.cfs::text);
  o.cc         := o.total;
  o.mt_teu     := 0;
  -- 수입 파트 B/L: PART 열을 저장하지 않으므로 B/L 번호로 판단. 끝이 영문(…1072B, PART = 1072A)이고 컨테이너 0
  -- (모 B/L 도 …1072A 처럼 끝이 영문일 수 있으나 컨테이너가 있음. 2025-10 ~ 2026-09 엑셀의 PART 열과 1,733건 모두 일치)
  o.part       := o.cntr = 0 and o.bl ~ '[A-Z]$';
  o.exd        := public.dash_ex_dest(o.bt, o.remark, o.bl);
  return o;
end $$;

-- freight_records 가 바뀔 때마다 dash_rows 를 맞춰 줍니다 (업로드 · 정정 · 삭제 모두).
create or replace function public.dash_rows_sync() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'TRUNCATE' then
    delete from public.dash_rows where dir = 'IN';
    return null;
  end if;
  if tg_op in ('UPDATE', 'DELETE') then
    delete from public.dash_rows where bl = public.dash_text(old.bl_no::text);
  end if;
  if tg_op in ('INSERT', 'UPDATE') and public.dash_text(new.bl_no::text) is not null then
    delete from public.dash_rows where bl = public.dash_text(new.bl_no::text);
    insert into public.dash_rows select * from public.dash_transform(new);
  end if;
  return null;
end $$;

drop trigger if exists dash_rows_sync on public.freight_records;
create trigger dash_rows_sync
  after insert or update or delete on public.freight_records
  for each row execute function public.dash_rows_sync();

drop trigger if exists dash_rows_truncate on public.freight_records;
create trigger dash_rows_truncate
  after truncate on public.freight_records
  for each statement execute function public.dash_rows_sync();


-- ---------------------------------------------------------------------
-- 3-2) 수출 원본 (대시보드의 "수출 데이터" 업로드, 관리자만 쓰기)
--      화물 도구(cargo-tool.html)의 운임 필터 · 운임 체크는 freight_records 만 보므로 수출과 섞이지 않습니다.
--      B/L 번호가 '…1154W0001' 처럼 숫자 + W + 숫자 4자리로 끝나는 수출 B/L 만 저장됩니다(수입 엑셀을 잘못 올리는 것 방지).
-- ---------------------------------------------------------------------
create table if not exists public.export_records (
  bl_no text primary key check (bl_no ~ '[0-9]W[0-9]{4}$'),
  vsl text, voyage text, io_date text, cargo text, bt text, ts text,
  shipper_code text, shipper text, a_shipper_code text, actual_shipper text, forwarder text, consignee text,
  twenty text, forty text, forty_five text, rf20 text, rf40 text,
  item text, issue_date text, pkg text, weight text, measure text, ft text,
  frt_p text, frt_c text, baf_p text, baf_c text, caf text, crs_p text, crs_c text, lss_p text, lss_c text, esc text,
  thc text, doc text, wfg text, cfs text, ccf text, tsf text, psc text,
  prepaid_ttl text, collect_ttl text, description text, remark text, ccam_check text,
  updated_at timestamptz not null default now(),
  updated_by text
);
alter table public.export_records add column if not exists part text;  -- PART (파트 B/L 이면 모 B/L 끝 번호)

create or replace function public.dash_transform_export(r public.export_records) returns public.dash_rows
language plpgsql stable as $$
declare
  o public.dash_rows;
begin
  o.dir        := 'OUT';
  o.bl         := public.dash_text(r.bl_no::text);
  o.vsl        := public.dash_text(r.vsl::text);
  o.voyage     := public.dash_text(r.voyage::text);
  o.d          := public.dash_date(r.io_date::text);
  o.issue_date := public.dash_date(r.issue_date::text);
  -- 수출 업체 = 한국 쪽 Shipper (사업자번호). Shipper Code 와 A/Shipper Code 는 늘 같음
  o.c_code     := public.dash_text(r.shipper_code::text);
  o.c_name     := public.dash_text(r.shipper::text);
  o.ckey       := coalesce(o.c_code, o.c_name, '');
  o.shipper    := o.c_name;
  o.a_shipper  := public.dash_text(r.actual_shipper::text);
  o.fwd        := public.dash_text(r.forwarder::text);
  o.notify     := o.fwd;  -- 두 번째 업체 축: 수입 = Notify, 수출 = Forwarder (필터 · 상위 10 · 표가 같은 칸을 씀)
  o.partner    := public.dash_text(r.consignee::text);
  o.item       := upper(public.dash_text(r.item::text));
  o.cargo      := upper(public.dash_text(r.cargo::text));
  o.bt         := upper(public.dash_text(r.bt::text));
  o.ts         := public.dash_num(r.ts::text);
  o.ft         := upper(public.dash_text(r.ft::text));
  -- 냉동 컨테이너는 20RF · 40RF 열에 따로 있으므로 크기별 수량에 더한다
  o.rf20       := public.dash_num(r.rf20::text);
  o.rf40       := public.dash_num(r.rf40::text);
  o.c20        := public.dash_num(r.twenty::text) + o.rf20;
  o.c40        := public.dash_num(r.forty::text) + o.rf40;
  o.c45        := public.dash_num(r.forty_five::text);
  o.teu        := case when o.bt = 'E' then 0 else o.c20 + 2 * o.c40 + 2 * o.c45 end;
  o.cntr       := o.c20 + o.c40 + o.c45;
  -- 공컨 이송: B/L Type E 이고 B/L 끝 번호 1000 (물량 TEU 는 0, 따로 집계)
  o.mt_teu     := case when o.bt = 'E' and o.bl like '%1000' then o.c20 + 2 * o.c40 + 2 * o.c45 else 0 end;
  o.rf         := case when o.rf20 + o.rf40 > 0 then 'R' end;
  o.pkg        := public.dash_num(r.pkg::text);
  o.weight     := public.dash_num(r.weight::text);
  o.cbm        := public.dash_num(r.measure::text);
  o.thc        := public.dash_num(r.thc::text);
  o.doc        := public.dash_num(r.doc::text);
  o.wfg        := public.dash_num(r.wfg::text);
  o.ccf        := public.dash_num(r.ccf::text);
  o.tsf        := public.dash_num(r.tsf::text);
  o.psc        := public.dash_num(r.psc::text);
  o.cfs        := public.dash_num(r.cfs::text);
  o.esc        := public.dash_num(r.esc::text);
  o.frt        := public.dash_num(r.frt_p::text) + public.dash_num(r.frt_c::text);
  o.baf        := public.dash_num(r.baf_p::text) + public.dash_num(r.baf_c::text);
  o.caf        := public.dash_num(r.caf::text);
  o.crs        := public.dash_num(r.crs_p::text) + public.dash_num(r.crs_c::text);
  o.lss        := public.dash_num(r.lss_p::text) + public.dash_num(r.lss_c::text);
  o.pss        := 0;
  -- 원화 항목은 모두 Prepaid(한국 지불). Prepaid TTL + Collect TTL = 원화 + USD(P+C) × 환율
  o.krw        := o.thc + o.doc + o.wfg + o.ccf + o.tsf + o.psc + o.cfs;
  o.usd        := o.frt + o.baf + o.caf + o.crs + o.lss + o.esc;
  o.pp         := public.dash_num(r.prepaid_ttl::text);
  o.cc         := public.dash_num(r.collect_ttl::text);
  o.total      := o.pp + o.cc;
  o.remark     := public.dash_text(r.remark::text);
  o.descr      := public.dash_text(r.description::text);
  o.ext        := true;
  o.synced_at  := now();
  -- 수출 파트 B/L: PART 열(모 B/L 끝 번호, 예 …W0312 의 PART = 311)이 있으면. 번호만으로는 알 수 없음
  o.part       := public.dash_text(r.part::text) is not null;
  return o;
end $$;

-- export_records 가 바뀔 때마다 dash_rows 의 수출 행을 맞춰 줍니다 (수입 행은 건드리지 않음).
create or replace function public.dash_export_sync() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'TRUNCATE' then
    delete from public.dash_rows where dir = 'OUT';
    return null;
  end if;
  if tg_op in ('UPDATE', 'DELETE') then
    delete from public.dash_rows where bl = public.dash_text(old.bl_no::text) and dir = 'OUT';
  end if;
  if tg_op in ('INSERT', 'UPDATE') and public.dash_text(new.bl_no::text) is not null then
    delete from public.dash_rows where bl = public.dash_text(new.bl_no::text) and dir = 'OUT';
    insert into public.dash_rows select * from public.dash_transform_export(new) on conflict (bl) do nothing;
  end if;
  return null;
end $$;

drop trigger if exists dash_export_sync on public.export_records;
create trigger dash_export_sync
  after insert or update or delete on public.export_records
  for each row execute function public.dash_export_sync();

drop trigger if exists dash_export_truncate on public.export_records;
create trigger dash_export_truncate
  after truncate on public.export_records
  for each statement execute function public.dash_export_sync();

-- 이미 올라가 있는 데이터를 한 번에 채웁니다 (수입 → 수출).
delete from public.dash_rows;
insert into public.dash_rows
select t.*
from public.freight_records f
cross join lateral public.dash_transform(f) t
where t.bl is not null
on conflict (bl) do nothing;
insert into public.dash_rows
select t.*
from public.export_records e
cross join lateral public.dash_transform_export(e) t
where t.bl is not null
on conflict (bl) do nothing;


-- ---------------------------------------------------------------------
-- 4) 권한: 로그인 + 승인된 사용자만 조회 (도구의 승인 규칙과 같음)
-- ---------------------------------------------------------------------
create or replace function public.dash_can_read() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(lower(auth.jwt() ->> 'email') = 'junhong2579@gmail.com', false)
      or exists (
        select 1 from public.profiles p
        where p.id = auth.uid() and (p.is_approved is true or p.is_admin is true)
      )
$$;

-- 수출 데이터 업로드 권한: 관리자 (화물 도구의 관리자 기준과 같음)
create or replace function public.dash_is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(lower(auth.jwt() ->> 'email') = 'junhong2579@gmail.com', false)
      or exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin is true)
$$;

create or replace function public.dash_assert() returns void
language plpgsql stable as $$
begin
  if not public.dash_can_read() then
    raise exception '대시보드 조회 권한이 없습니다. (로그인 · 관리자 승인 필요)' using errcode = '42501';
  end if;
end $$;

alter table public.dash_rows enable row level security;
revoke all on public.dash_rows from anon, authenticated;
grant select on public.dash_rows to authenticated;
drop policy if exists dash_rows_read on public.dash_rows;
create policy dash_rows_read on public.dash_rows
  for select to authenticated using ((select public.dash_can_read()));

-- 수출 원본: 승인 사용자는 읽기, 관리자만 올리기 · 고치기 · 지우기
alter table public.export_records enable row level security;
revoke all on public.export_records from anon, authenticated;
grant select, insert, update, delete on public.export_records to authenticated;
drop policy if exists export_records_read on public.export_records;
create policy export_records_read on public.export_records
  for select to authenticated using ((select public.dash_can_read()));
drop policy if exists export_records_insert on public.export_records;
create policy export_records_insert on public.export_records
  for insert to authenticated with check ((select public.dash_is_admin()));
drop policy if exists export_records_update on public.export_records;
create policy export_records_update on public.export_records
  for update to authenticated using ((select public.dash_is_admin())) with check ((select public.dash_is_admin()));
drop policy if exists export_records_delete on public.export_records;
create policy export_records_delete on public.export_records
  for delete to authenticated using ((select public.dash_is_admin()));

-- ACT 자가 장치장 목록: 승인 사용자는 읽기(dash_meta 현황), 바꾸기는 관리자만 아래 함수로
alter table public.ex_act_bl enable row level security;
revoke all on public.ex_act_bl from anon, authenticated;
grant select on public.ex_act_bl to authenticated;
drop policy if exists ex_act_bl_read on public.ex_act_bl;
create policy ex_act_bl_read on public.ex_act_bl
  for select to authenticated using ((select public.dash_can_read()));

-- ACT 자가 장치장 목록 통째로 바꾸기 (관리자만). bls = ["JDSNGP1054E1531", ...]
-- 목록을 바꾼 뒤 수입 특송 행의 도착지(exd)를 다시 계산하고 { before, rows, matched, notEx, missing } 를 돌려줍니다.
create or replace function public.dash_ex_act_replace(bls jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  n_before int;
  res jsonb;
begin
  if not public.dash_is_admin() then
    raise exception 'ACT 자가 장치장 목록은 관리자만 올릴 수 있습니다.' using errcode = '42501';
  end if;
  if jsonb_typeof(bls) is distinct from 'array' then
    raise exception 'B/L 목록 형식이 아닙니다.';
  end if;
  select count(*) into n_before from public.ex_act_bl;
  create temp table ex_act_new on commit drop as
    select distinct upper(btrim(v)) as bl_no
    from jsonb_array_elements_text(bls) v
    where btrim(v) <> '';
  if not exists (select 1 from ex_act_new) then
    raise exception '올릴 B/L 이 없습니다.';
  end if;
  -- Supabase(PostgREST)는 WHERE 없는 DELETE 를 막으므로(pg_safeupdate) 조건을 붙여 전체를 지운다
  delete from public.ex_act_bl where bl_no is not null;
  insert into public.ex_act_bl (bl_no) select bl_no from ex_act_new;
  update public.dash_rows set exd = public.dash_ex_dest(bt, remark, bl)
  where dir = 'IN' and bt = 'X';
  select jsonb_build_object(
    'before',  n_before,
    'rows',    (select count(*) from ex_act_new),
    'matched', (select count(*) from public.dash_rows r join ex_act_new a on a.bl_no = r.bl where r.dir = 'IN' and r.bt = 'X'),
    'notEx',   (select count(*) from public.dash_rows r join ex_act_new a on a.bl_no = r.bl where r.dir <> 'IN' or r.bt is distinct from 'X'),
    'missing', (select count(*) from ex_act_new a where not exists (select 1 from public.dash_rows r where r.bl = a.bl_no))
  ) into res;
  drop table ex_act_new;
  return res;
end $$;


-- ---------------------------------------------------------------------
-- 5) 조회 조건 · 점검 항목
--    f (조회 조건 JSON) = { from, to, consignee:[사업자번호], notify:[이름, ''=(Notify 없음)],
--                          companyMode:'and'|'or', items:[], cargo:[], bt:[], ts:'all'|'1'|'0', ex:'all'|'1'|'0',
--                          ft:'all'|'P'|'C', rf:'all'|'1'|'0' }
--    (ex = 특송: B/L Type 이 X 인 B/L, rf = 냉동: 선어 · 활어 포함)
-- ---------------------------------------------------------------------
create or replace function public.dash_filter(f jsonb) returns setof public.dash_rows
language sql stable set search_path = public as $$
  with p as (
    select nullif(f ->> 'from', '')::date as dfrom,
           nullif(f ->> 'to', '')::date   as dto,
           array(select jsonb_array_elements_text(coalesce(f -> 'consignee', '[]'))) as cs,
           array(select jsonb_array_elements_text(coalesce(f -> 'notify', '[]')))    as ns,
           coalesce(f ->> 'companyMode', 'and') = 'or' as any_company,
           array(select jsonb_array_elements_text(coalesce(f -> 'items', '[]')))     as its,
           array(select jsonb_array_elements_text(coalesce(f -> 'cargo', '[]')))     as cg,
           array(select jsonb_array_elements_text(coalesce(f -> 'bt', '[]')))        as bts,
           coalesce(f ->> 'ts', 'all') as ts,
           coalesce(f ->> 'ex', 'all') as ex,
           coalesce(f ->> 'ft', 'all') as ft,
           coalesce(f ->> 'rf', 'all') as rf,
           upper(coalesce(nullif(f ->> 'dir', ''), 'IN')) as dir
  )
  select r.*
  from public.dash_rows r, p
  where (p.dir = 'ALL' or r.dir = p.dir)
    and (p.dfrom is null or r.d >= p.dfrom)
    and (p.dto is null or r.d <= p.dto)
    and case
          when cardinality(p.cs) > 0 and cardinality(p.ns) > 0 then
            case when p.any_company
                 then r.ckey = any(p.cs) or coalesce(r.notify, '') = any(p.ns)
                 else r.ckey = any(p.cs) and coalesce(r.notify, '') = any(p.ns) end
          when cardinality(p.cs) > 0 then r.ckey = any(p.cs)
          when cardinality(p.ns) > 0 then coalesce(r.notify, '') = any(p.ns)
          else true
        end
    and (cardinality(p.its) = 0 or coalesce(r.item, '') = any(p.its))
    and (cardinality(p.cg) = 0 or coalesce(r.cargo, '') = any(p.cg))
    and (cardinality(p.bts) = 0 or coalesce(r.bt, '') = any(p.bts))
    and (p.ts = 'all' or (p.ts = '1' and r.ts > 0) or (p.ts = '0' and r.ts = 0))
    and (p.ex = 'all' or (p.ex = '1') = (r.bt is not distinct from 'X'))
    and (p.ft = 'all' or r.ft = p.ft)
    and (p.rf = 'all' or (p.rf = '1') = (r.rf is not null))
$$;

-- 데이터 점검 항목. 화면(app.js 의 QC)과 같은 키를 씁니다.
-- 발행일·배정장소·중량은 추가 컬럼이 있는 행(ext)만 점검합니다.
create or replace function public.dash_qc(r public.dash_rows, k text) returns boolean
language sql immutable as $$
  select case k
    when 'issue'  then r.ext and r.dir = 'IN' and r.issue_date is null   -- 발행일 · 배정장소는 수입만 (수출 엑셀은 비어 있음)
    when 'place'  then r.ext and r.dir = 'IN' and r.place is null
    when 'weight' then r.ext and r.weight = 0 and r.cargo is distinct from 'E'
    when 'cntr'   then r.cntr = 0 and r.cargo in ('F', 'L') and r.part is not true  -- 파트 B/L 은 컨테이너 0 이 정상
    when 'charge' then r.total = 0
    when 'notify' then r.dir = 'OUT' and r.notify is null  -- 수출 Forwarder 누락 = 오류 (수입 Notify 없음은 정상이라 세지 않음)
    else false
  end
$$;


-- ---------------------------------------------------------------------
-- 6) 대시보드 RPC
-- ---------------------------------------------------------------------

-- 데이터 범위 · 기간 · ITEM/Cargo/B/L Type 목록. p_dir = 'IN' 수입 · 'OUT' 수출 · 'ALL' 전체
create or replace function public.dash_meta_of(p_dir text) returns jsonb
language sql stable set search_path = public as $$
  with r as (select * from public.dash_rows where p_dir = 'ALL' or dir = p_dir)
  select jsonb_build_object(
    'rows',     count(*),
    'dateMin',  min(d)::text,
    'dateMax',  max(d)::text,
    'vessels',  coalesce(jsonb_agg(distinct vsl) filter (where vsl is not null), '[]'::jsonb),
    'noExt',    count(*) filter (where not ext),
    'noDate',   count(*) filter (where d is null),
    'syncedAt', to_char(max(synced_at) at time zone 'Asia/Seoul', 'YYYY-MM-DD HH24:MI'),
    'months',   (select coalesce(jsonb_agg(m order by m), '[]'::jsonb)
                 from (select distinct to_char(d, 'YYYY-MM') as m from r where d is not null) t),
    'items',    (select coalesce(jsonb_agg(jsonb_build_array(k, n) order by n desc), '[]'::jsonb)
                 from (select coalesce(item, '') as k, count(*) as n from r group by 1) t),
    'cargos',   (select coalesce(jsonb_agg(jsonb_build_array(k, n) order by n desc), '[]'::jsonb)
                 from (select coalesce(cargo, '') as k, count(*) as n from r group by 1) t),
    'bts',      (select coalesce(jsonb_agg(jsonb_build_array(k, n) order by n desc), '[]'::jsonb)
                 from (select coalesce(bt, '') as k, count(*) as n from r group by 1) t)
  )
  from r
$$;

-- 화면을 처음 열 때 1회. 맨 위 값은 수입(예전과 같음), byDir 에 수출 · 전체, export = 수출 현황, canUpload = 관리자
create or replace function public.dash_meta() returns jsonb
language plpgsql stable set search_path = public as $$
begin
  perform public.dash_assert();
  return public.dash_meta_of('IN') || jsonb_build_object(
    'byDir', jsonb_build_object('OUT', public.dash_meta_of('OUT'), 'ALL', public.dash_meta_of('ALL')),
    'export', (select jsonb_build_object(
                 'rows',     count(*),
                 'dateMin',  min(d)::text,
                 'dateMax',  max(d)::text,
                 'syncedAt', to_char(max(synced_at) at time zone 'Asia/Seoul', 'YYYY-MM-DD HH24:MI'))
               from public.dash_rows where dir = 'OUT'),
    'import', (select jsonb_build_object(
                 'rows',     count(*),
                 'dateMin',  min(d)::text,
                 'dateMax',  max(d)::text,
                 'syncedAt', to_char(max(synced_at) at time zone 'Asia/Seoul', 'YYYY-MM-DD HH24:MI'))
               from public.dash_rows where dir = 'IN'),
    'canUpload', public.dash_is_admin(),
    -- ACT 자가 장치장 목록 현황 (데이터 올리기 창)
    'exAct', (select jsonb_build_object(
                'rows',      count(*),
                'updatedAt', to_char(max(updated_at) at time zone 'Asia/Seoul', 'YYYY-MM-DD HH24:MI'))
              from public.ex_act_bl));
end $$;

-- 업체 선택 목록: consignee [키, 사업자번호, 최근 업체명, B/L 수], notify [이름(''=없음), B/L 수]
--   수출은 consignee = Shipper(사업자번호), notify = Forwarder. 전체는 둘을 합친 목록
create or replace function public.dash_options_of(p_dir text) returns jsonb
language sql stable set search_path = public as $$
  with r as (select * from public.dash_rows where p_dir = 'ALL' or dir = p_dir)
  select jsonb_build_object(
    'consignee', (select coalesce(jsonb_agg(jsonb_build_array(ckey, code, name, n) order by n desc), '[]'::jsonb)
                  from (select ckey, max(c_code) as code,
                               (array_agg(c_name order by d desc nulls last))[1] as name, count(*) as n
                        from r group by ckey) t),
    'notify',    (select coalesce(jsonb_agg(jsonb_build_array(k, n) order by n desc), '[]'::jsonb)
                  from (select coalesce(notify, '') as k, count(*) as n from r group by 1) t)
  )
$$;

create or replace function public.dash_options() returns jsonb
language plpgsql stable set search_path = public as $$
begin
  perform public.dash_assert();
  return public.dash_options_of('IN')
      || jsonb_build_object('byDir', jsonb_build_object('OUT', public.dash_options_of('OUT'), 'ALL', public.dash_options_of('ALL')));
end $$;

-- 운항 기준 항차: 조회 기간 · 수입/수출 구분만 적용하고 업체 · 환적 · 냉동 등 다른 조건은 무시한 [월, 항차 번호] 목록.
--   월 평균 · 항차 평균 · 선복 대비의 분모 (조건을 걸어도 그 화물이 없던 달 · 항차까지 셈). 2026-12-10 사용자 확정
--   항차 번호 = 끝 영문을 뗀 값 (수입 1158E · 수출 1158W = 1158 한 항차, 전체 보기에서도 왕복 한 번을 한 항차로)
--   월 = 그 항차의 (기간 안) 가장 이른 입항일의 달. 수입 9/30 · 수출 10/1 처럼 달을 넘는 항차도 한 달에만 셈
create or replace function public.dash_sailing(f jsonb) returns table (m text, vno text)
language sql stable set search_path = public as $$
  select to_char(min(x.d), 'YYYY-MM'), regexp_replace(x.voyage, '[A-Za-z]+$', '')
  from public.dash_filter(jsonb_build_object('from', f ->> 'from', 'to', f ->> 'to', 'dir', f ->> 'dir')) x
  where x.d is not null and x.voyage is not null
  group by 2
$$;

-- 조건에 맞는 B/L 전체 합계 (KPI · 청구 항목 · 비율 · 점검 건수)
create or replace function public.dash_totals(f jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare
  res jsonb;
begin
  perform public.dash_assert();
  select jsonb_build_object(
    'bl', count(*),
    'c20', coalesce(sum(c20), 0), 'c40', coalesce(sum(c40), 0), 'c45', coalesce(sum(c45), 0),
    'teu', coalesce(sum(teu), 0), 'cntr', coalesce(sum(cntr), 0),
    'pkg', coalesce(sum(pkg), 0), 'weight', coalesce(sum(weight), 0), 'cbm', coalesce(sum(cbm), 0),
    'krw', coalesce(sum(krw), 0), 'usd', coalesce(sum(usd), 0), 'total', coalesce(sum(total), 0),
    'ts', coalesce(sum(ts), 0),
    'ex', count(*) filter (where bt = 'X'),
    'tsTeu', coalesce(sum(teu) filter (where ts > 0), 0),
    'exTeu', coalesce(sum(teu) filter (where bt = 'X'), 0),
    'months',  count(distinct to_char(d, 'YYYY-MM')),   -- 월 평균 · 항차 평균 KPI 의 분모
    'voyages', count(distinct voyage),
    'THC', coalesce(sum(thc), 0), 'DOC', coalesce(sum(doc), 0), 'WFG', coalesce(sum(wfg), 0),
    'CCF', coalesce(sum(ccf), 0), 'TSF', coalesce(sum(tsf), 0), 'PSC', coalesce(sum(psc), 0),
    'ESC', coalesce(sum(esc), 0),
    'FRT', coalesce(sum(frt), 0), 'BAF', coalesce(sum(baf), 0), 'CAF', coalesce(sum(caf), 0),
    'CRS', coalesce(sum(crs), 0), 'LSS', coalesce(sum(lss), 0), 'PSS', coalesce(sum(pss), 0),
    'companies',  count(distinct ckey),
    'prepaid',    count(*) filter (where ft = 'P'),
    'withNotify', count(notify),
    'noExt',      count(*) filter (where not ext),
    'qc', jsonb_build_object(
      'issue',  count(*) filter (where public.dash_qc(r, 'issue')),
      'place',  count(*) filter (where public.dash_qc(r, 'place')),
      'weight', count(*) filter (where public.dash_qc(r, 'weight')),
      'cntr',   count(*) filter (where public.dash_qc(r, 'cntr')),
      'charge', count(*) filter (where public.dash_qc(r, 'charge')),
      'notify', count(*) filter (where public.dash_qc(r, 'notify'))
    )
  ) || jsonb_build_object(  -- 인자 100개 제한이 있어 수출 관련 값은 따로 묶어 합친다
    -- 수출입 (수입만 볼 때는 in* = 전체, out* = 0)
    'inBl',    count(*) filter (where dir = 'IN'),
    'inTeu',   coalesce(sum(teu) filter (where dir = 'IN'), 0),
    'outTeu',  coalesce(sum(teu) filter (where dir = 'OUT'), 0),
    'CFS',     coalesce(sum(cfs), 0),
    -- 한국 금액 = 수입 CC + 수출 PP, 중국 금액 = 수출 CC (수입 PP 는 저장하지 않아 미집계)
    'krIn',    coalesce(sum(cc) filter (where dir = 'IN'), 0),
    'krOut',   coalesce(sum(pp) filter (where dir = 'OUT'), 0),
    'cnOut',   coalesce(sum(cc) filter (where dir = 'OUT'), 0),
    -- 공컨 이송 (수출 공컨 B/L: B/L Type E · 끝 번호 1000)
    'mtTeu',   coalesce(sum(mt_teu), 0),
    'mtBl',    count(*) filter (where mt_teu > 0),
    'mtCntr',  coalesce(sum(cntr) filter (where mt_teu > 0), 0),
    'rf20',    coalesce(sum(rf20) filter (where bt is distinct from 'E'), 0),
    'rf40',    coalesce(sum(rf40) filter (where bt is distinct from 'E'), 0),
    'e20',     coalesce(sum(c20) filter (where bt = 'E'), 0),
    'e40',     coalesce(sum(c40) filter (where bt = 'E'), 0),
    'e45',     coalesce(sum(c45) filter (where bt = 'E'), 0),
    -- 공컨 이송 컨테이너 종류 · 사이즈별 개수
    'mt20',    coalesce(sum(c20 - coalesce(rf20, 0)) filter (where mt_teu > 0), 0),
    'mt40',    coalesce(sum(c40 - coalesce(rf40, 0)) filter (where mt_teu > 0), 0),
    'mt45',    coalesce(sum(c45) filter (where mt_teu > 0), 0),
    'mtR20',   coalesce(sum(rf20) filter (where mt_teu > 0), 0),
    'mtR40',   coalesce(sum(rf40) filter (where mt_teu > 0), 0),
    -- 특송 도착지별 TEU (평택 · ACT 자가 · 부산 · 인천)
    'exP',     coalesce(sum(teu) filter (where exd = 'P'), 0),
    'exA',     coalesce(sum(teu) filter (where exd = 'A'), 0),
    'exB',     coalesce(sum(teu) filter (where exd = 'B'), 0),
    'exI',     coalesce(sum(teu) filter (where exd = 'I'), 0),
    'exPBl',   count(*) filter (where exd = 'P'), 'exABl', count(*) filter (where exd = 'A'),
    'exBBl',   count(*) filter (where exd = 'B'), 'exIBl', count(*) filter (where exd = 'I'),
    -- 운항 기준 (dash_sailing): 조회 기간에 운항한 항차 수 · 개월 수. months · voyages 는 조건에 맞는 화물이 실린 항차 · 달
    'opVoyages', (select count(distinct s.vno) from public.dash_sailing(f) s),
    'opMonths',  (select count(distinct s.m) from public.dash_sailing(f) s)
  ) into res
  from public.dash_filter(f) r;
  return res;
end $$;

-- 합계 + 월 · 항차 · Consignee · Notify · ITEM · Cargo · 배정장소 · 냉동 구분 · 냉동 Consignee 별 집계 (화면 갱신마다 1회)
-- groups.<축> = [[키, ...fields 순서의 값]] (키 ''=값 없음)
--   reefer = 냉동 구분(R/S/L, ''=냉동 아님), reeferConsignee = 냉동 B/L 만 모은 Consignee 별 집계
--   tsConsignee = 환적(T/S) B/L 만, exConsignee = 특송(B/L Type X) B/L 만 모은 Consignee 별 집계
--   tsTeu · exTeu = 묶음 안의 환적 · 특송 TEU (월 · 항차별 점유율 차트용)
--   rTeu · sTeu · lTeu = 묶음 안의 냉동 · 선어 · 활어 TEU (월 · 항차별 냉동 차트용)
create or replace function public.dash_summary(f jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare
  res jsonb;
begin
  perform public.dash_assert();
  with r as (
    select x.*, to_char(x.d, 'YYYY-MM') as m, (x.rf is not null) as rfc,
           (x.ts > 0) as tsc, (x.bt is not distinct from 'X') as exc
    from public.dash_filter(f) x
  ), g as (
    select
      case when grouping(m) = 0 then 'month'
           when grouping(voyage) = 0 then 'voyage'
           when grouping(rfc) = 0 then 'reeferConsignee'
           when grouping(tsc) = 0 then 'tsConsignee'
           when grouping(exc) = 0 then 'exConsignee'
           when grouping(ckey) = 0 then 'consignee'
           when grouping(notify) = 0 then 'notify'
           when grouping(item) = 0 then 'item'
           when grouping(cargo) = 0 then 'cargo'
           when grouping(rf) = 0 then 'reefer'
           else 'place' end as dim,
      jsonb_build_array(
        coalesce(case when grouping(m) = 0 then m
                      when grouping(voyage) = 0 then voyage
                      when grouping(ckey) = 0 then ckey
                      when grouping(notify) = 0 then notify
                      when grouping(item) = 0 then item
                      when grouping(cargo) = 0 then cargo
                      when grouping(rf) = 0 then rf
                      else place end, ''),
        count(*), sum(c20), sum(c40), sum(c45), sum(teu), sum(cntr),
        sum(pkg), sum(weight), sum(cbm), sum(krw), sum(usd), sum(total),
        sum(ts), count(*) filter (where bt = 'X'), count(*) filter (where ft = 'P'), count(notify), count(distinct ckey), min(d)::text,
        coalesce(sum(teu) filter (where tsc), 0), coalesce(sum(teu) filter (where exc), 0),
        coalesce(sum(teu) filter (where rf = 'R'), 0), coalesce(sum(teu) filter (where rf = 'S'), 0), coalesce(sum(teu) filter (where rf = 'L'), 0),
        -- 수출입 나눔 (전체 보기의 쌓은 막대) · 한국/중국 금액 · 공컨 이송 TEU
        count(*) filter (where dir = 'IN'), coalesce(sum(teu) filter (where dir = 'IN'), 0),
        coalesce(sum(weight) filter (where dir = 'IN'), 0), coalesce(sum(total) filter (where dir = 'IN'), 0),
        coalesce(sum(cc) filter (where dir = 'IN'), 0), coalesce(sum(pp) filter (where dir = 'OUT'), 0), coalesce(sum(cc) filter (where dir = 'OUT'), 0),
        coalesce(sum(mt_teu), 0),
        -- 수출 냉동 컨테이너(20RF · 40RF, c20 · c40 에 포함) · B/L Type E(공컨 · 수화물 · 샤시, TEU 0) 컨테이너 수
        coalesce(sum(rf20) filter (where bt is distinct from 'E'), 0), coalesce(sum(rf40) filter (where bt is distinct from 'E'), 0),
        coalesce(sum(c20) filter (where bt = 'E'), 0), coalesce(sum(c40) filter (where bt = 'E'), 0), coalesce(sum(c45) filter (where bt = 'E'), 0),
        -- 공컨 이송 컨테이너 종류 · 사이즈별 개수 (20' · 40' 는 냉동 제외, 20RF · 40RF 따로)
        coalesce(sum(c20 - coalesce(rf20, 0)) filter (where mt_teu > 0), 0), coalesce(sum(c40 - coalesce(rf40, 0)) filter (where mt_teu > 0), 0),
        coalesce(sum(c45) filter (where mt_teu > 0), 0), coalesce(sum(rf20) filter (where mt_teu > 0), 0), coalesce(sum(rf40) filter (where mt_teu > 0), 0),
        -- 묶음 안의 항차 수 (선복 대비 = TEU ÷ (항차 수 × 304))
        count(distinct voyage),
        -- 특송 도착지별 TEU (평택 · ACT 자가 · 부산 · 인천)
        coalesce(sum(teu) filter (where exd = 'P'), 0), coalesce(sum(teu) filter (where exd = 'A'), 0),
        coalesce(sum(teu) filter (where exd = 'B'), 0), coalesce(sum(teu) filter (where exd = 'I'), 0)
      ) as a
    from r
    group by grouping sets ((m), (voyage), (ckey), (notify), (item), (cargo), (place), (rf), (rfc, ckey), (tsc, ckey), (exc, ckey))
    -- 냉동 · 환적 · 특송 Consignee 집계는 해당 B/L 묶음(true)만 남긴다
    having (grouping(rfc) = 1 or rfc) and (grouping(tsc) = 1 or tsc) and (grouping(exc) = 1 or exc)
  )
  select jsonb_build_object(
    'fields', '["key","bl","c20","c40","c45","teu","cntr","pkg","weight","cbm","krw","usd","total","ts","ex","prepaid","withNotify","companies","date","tsTeu","exTeu","rTeu","sTeu","lTeu","inBl","inTeu","inWeight","inTotal","krIn","krOut","cnOut","mtTeu","rf20","rf40","e20","e40","e45","mt20","mt40","mt45","mtR20","mtR40","voyages","exP","exA","exB","exI"]'::jsonb,
    'groups', coalesce((select jsonb_object_agg(dim, rows) from (select dim, jsonb_agg(a) as rows from g group by dim) x), '{}'::jsonb),
    -- Consignee 별 Notify 목록: { 키: [[Notify(''=없음), B/L 수], ...] } (B/L 수 많은 순)
    'notifyOf', coalesce((select jsonb_object_agg(ckey, ns) from (
                  select ckey, jsonb_agg(jsonb_build_array(k, n) order by n desc, k) as ns
                  from (select coalesce(ckey, '') as ckey, coalesce(notify, '') as k, count(*) as n from r group by 1, 2) a
                  group by ckey) b), '{}'::jsonb),
    -- 월별 운항 항차 수 { 'YYYY-MM': n } (dash_sailing, 조건과 무관). 월별 추이 표의 항차 · 항차 평균 TEU · 선복 대비
    'sailMonths', coalesce((select jsonb_object_agg(s.m, s.n) from (
                    select m, count(distinct vno) as n from public.dash_sailing(f) group by m) s), '{}'::jsonb)
  ) into res;
  return res || jsonb_build_object('totals', public.dash_totals(f));
end $$;

-- B/L 상세 목록 (페이지 · 검색 · 정렬 · 점검 항목). CSV · 보고서는 limit 을 크게 줘서 전체를 받습니다.
-- opt = { qc, q, sort, dir:'asc'|'desc', limit, offset }
create or replace function public.dash_detail(f jsonb, opt jsonb default '{}'::jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare
  qc   text := nullif(opt ->> 'qc', '');
  q    text := nullif(btrim(coalesce(opt ->> 'q', '')), '');
  col  text := case coalesce(opt ->> 'sort', 'date')
                 when 'bl' then 'bl' when 'voy' then 'voyage' when 'date' then 'd'
                 when 'consignee' then 'c_name' when 'notify' then 'notify'
                 when 'item' then 'item' when 'cargo' then 'cargo'
                 when 'c20' then 'c20' when 'c40' then 'c40' when 'c45' then 'c45' when 'teu' then 'teu'
                 when 'weight' then 'weight' when 'cbm' then 'cbm' when 'total' then 'total'
                 when 'desc' then 'descr'
                 else 'd' end;
  dir  text := case when opt ->> 'dir' = 'asc' then 'asc' else 'desc' end;
  lim  int  := least(greatest(coalesce((opt ->> 'limit')::int, 50), 1), 100000);
  off  int  := greatest(coalesce((opt ->> 'offset')::int, 0), 0);
  res  jsonb;
begin
  perform public.dash_assert();
  if q is not null then
    q := '%' || replace(replace(replace(q, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;
  execute format($sql$
    with r as (
      select x.* from public.dash_filter($1) x
      where ($2::text is null or public.dash_qc(x, $2))
        and ($3::text is null or concat_ws(' ', x.bl, x.voyage, x.c_name, x.c_code, x.notify, x.item, x.descr, x.shipper, x.partner) ilike $3)
    ), page as (
      select r.*, row_number() over (order by %1$I %2$s nulls last, bl) as rn from r
      order by rn limit $4 offset $5
    )
    select jsonb_build_object(
      'total',  (select count(*) from r),
      'fields', '["bl","voy","date","consignee","notify","item","cargo","c20","c40","c45","teu","weight","cbm","total","desc","bt","ts","ft","pkg","krw","usd","THC","DOC","WFG","CCF","TSF","PSC","ESC","FRT","BAF","CAF","CRS","LSS","PSS","place","issueDate","remark","shipper","actualShipper","io","partner","pp","cc","mtTeu","rf20","rf40","CFS"]'::jsonb,
      'rows', coalesce((select jsonb_agg(jsonb_build_array(
                  bl, voyage, d::text, ckey, coalesce(notify, ''), item, cargo, c20, c40, c45, teu, weight, cbm, total, descr,
                  bt, ts, ft, pkg, krw, usd, thc, doc, wfg, ccf, tsf, psc, esc, frt, baf, caf, crs, lss, pss,
                  place, issue_date::text, remark, shipper, a_shipper, dir, partner, pp, cc, mt_teu, rf20, rf40, cfs) order by rn)
                from page), '[]'::jsonb)
    )
  $sql$, col, dir) into res using f, qc, q, lim, off;
  return res;
end $$;


-- ---------------------------------------------------------------------
-- 7) 함수 실행 권한: 로그인 사용자만 (anon 차단)
-- ---------------------------------------------------------------------
revoke execute on function
  public.dash_meta(), public.dash_options(), public.dash_totals(jsonb), public.dash_summary(jsonb),
  public.dash_detail(jsonb, jsonb), public.dash_filter(jsonb), public.dash_can_read(), public.dash_assert(), public.dash_is_admin(),
  public.dash_meta_of(text), public.dash_options_of(text), public.dash_ex_act_replace(jsonb), public.dash_sailing(jsonb)
  from public, anon;
grant execute on function
  public.dash_meta(), public.dash_options(), public.dash_totals(jsonb), public.dash_summary(jsonb),
  public.dash_detail(jsonb, jsonb), public.dash_filter(jsonb), public.dash_can_read(), public.dash_assert(), public.dash_is_admin(),
  public.dash_meta_of(text), public.dash_options_of(text), public.dash_ex_act_replace(jsonb), public.dash_sailing(jsonb)
  to authenticated;
-- 특송 도착지 계산은 트리거 · 목록 바꾸기 안에서만 씀
revoke execute on function public.dash_ex_dest(text, text, text) from public, anon, authenticated;

-- PostgREST 가 새 함수를 바로 인식하도록
notify pgrst, 'reload schema';
