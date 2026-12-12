-- =====================================================================
--  수입 월 마감 (화물 도구 기타 → 월 마감 탭) · 2026-12-12
--  Supabase SQL Editor 에서 이 파일 전체를 실행합니다. 여러 번 실행해도 안전합니다.
--  먼저 실행해 둘 것: supabase/dashboard.sql (dash_date · dash_is_admin 함수를 씁니다)
--
--  1) freight_records 에 part(PART 열) 칸을 더합니다.
--     · 화물 도구 [클라우드 동기화] · 대시보드 [데이터 올리기] 가 이 칸에 PART 값을 넣습니다.
--     · 칸을 더하기 전에 올린 B/L 은 part 가 비어 있습니다 → 마감할 달의 운임 엑셀을 다시 올리면 채워집니다.
--     · 대시보드의 파트 B/L 판단(dash_rows.part)은 지금처럼 B/L 번호로 하며 바뀌지 않습니다.
--  2) closing_rows(f) : 입항일이 기간 안인 수입 B/L 을 돌려줍니다 (관리자만).
--       f = {"from":"2026-09-19","to":"2026-10-31"}
--       → { rows: [...B/L 마다 freight_records 칸, description · updated_by 는 뺌], badDates: [...] }
--     badDates = 입항일을 날짜로 읽지 못한 B/L (매크로 검증결과 5번과 같은 용도, 최대 200건)
--  3) closing_meta() : 마지막으로 올린 시각 · 올라와 있는 입항일 범위 (관리자만)
--
--  되돌리기: supabase/closing_rollback.sql
-- =====================================================================

alter table public.freight_records add column if not exists part text;

create or replace function public.closing_rows(f jsonb)
returns jsonb
language plpgsql stable security invoker set search_path = public as $$
declare
  d1 date := nullif(f ->> 'from', '')::date;
  d2 date := nullif(f ->> 'to', '')::date;
  res jsonb;
begin
  if not public.dash_is_admin() then
    raise exception '월 마감은 관리자만 쓸 수 있습니다.' using errcode = '42501';
  end if;
  if d1 is null or d2 is null or d1 > d2 or d2 - d1 > 400 then
    raise exception '기간이 올바르지 않습니다: % ~ %', f ->> 'from', f ->> 'to' using errcode = '22023';
  end if;
  select jsonb_build_object(
    'rows', coalesce((select jsonb_agg(to_jsonb(r) - 'description' - 'updated_by' order by r.bl_no)
                        from public.freight_records r
                       where public.dash_date(r.io_date) between d1 and d2), '[]'::jsonb),
    'badDates', coalesce((select jsonb_agg(jsonb_build_object('bl_no', b.bl_no, 'io_date', b.io_date,
                                  'consignee', b.consignee, 'notify', b.notify))
                            from (select bl_no, io_date, consignee, notify from public.freight_records
                                   where btrim(coalesce(io_date, '')) <> '' and public.dash_date(io_date) is null
                                   order by bl_no limit 200) b), '[]'::jsonb))
    into res;
  return res;
end $$;

create or replace function public.closing_meta()
returns jsonb
language plpgsql stable security invoker set search_path = public as $$
declare res jsonb;
begin
  if not public.dash_is_admin() then
    raise exception '월 마감은 관리자만 쓸 수 있습니다.' using errcode = '42501';
  end if;
  select jsonb_build_object(
    'lastUpload', max(updated_at),
    'minDate', min(public.dash_date(io_date)),
    'maxDate', max(public.dash_date(io_date)),
    'rows', count(*),
    'withPart', count(*) filter (where part is not null))
    into res
    from public.freight_records;
  return res;
end $$;

revoke all on function public.closing_rows(jsonb), public.closing_meta() from public, anon;
grant execute on function public.closing_rows(jsonb), public.closing_meta() to authenticated;
