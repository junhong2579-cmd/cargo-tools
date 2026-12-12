-- =====================================================================
--  수입 월 마감 되돌리기 (supabase/closing.sql 이전으로)
--  · 월 마감 함수 2개를 지웁니다.
--  · PART 칸(part)은 기본으로 남겨 둡니다. 칸까지 지우려면 맨 아래 줄의 -- 를 지우고 실행하세요.
--    (지우면 저장된 PART 값이 사라집니다. 화물 도구 · 대시보드 올리기는 칸이 없으면 PART 만 빼고 저장합니다.)
-- =====================================================================

drop function if exists public.closing_rows(jsonb);
drop function if exists public.closing_meta();

-- alter table public.freight_records drop column if exists part;
