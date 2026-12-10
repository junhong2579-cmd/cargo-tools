// 운항 기준 항차(dash_sailing · opVoyages · opMonths · sailMonths) 검증. 실제 Supabase 를 건드리지 않음.
// 사용: node sailing.mjs [DB 폴더=pgdata]   (예: DASH_DB=pg12 node setup.mjs <12개월 수입 엑셀들> → node sailing.mjs pg12)
//   1) 직전 커밋(HEAD)의 dashboard.sql 결과를 기준으로 기록 → 지금 SQL 적용 → 예전 칸은 모두 그대로인지 (새 칸만 늘었는지)
//   2) 운항 항차 · 개월 = 기간 · 수입/수출만 거른 항차 번호 · 달 수, 업체 · 환적 · 냉동 등 조건을 걸어도 같은지
//   3) sailMonths = 항차마다 첫 입항 달에 한 번 (월별 합 = 운항 항차), 조건 없을 때 voyages(실린 항차) = opVoyages
//   4) 다시 실행 · dashboard_rollback.sql → 재적용 뒤 결과가 같은지
import { PGlite } from '@electric-sql/pglite';
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TOOL = path.resolve(HERE, '../..');
const SRC = path.join(HERE, process.argv[2] || 'pgdata');
const DIR = path.join(HERE, 'pgsail');
await fs.promises.rm(DIR, { recursive: true, force: true }); // Node 24 의 rmSync · cpSync 는 한글 경로에서 멈춤
await fs.promises.cp(SRC, DIR, { recursive: true });
const db = new PGlite(DIR);
const CLAIMS = { sub: '11111111-1111-1111-1111-111111111111', email: 'ok@test', role: 'authenticated' };

async function rpc(fn, f) {
  return db.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(CLAIMS)]);
    await tx.exec('set local role authenticated');
    return (await tx.query(`select public.${fn}($1::jsonb) as v`, [JSON.stringify(f)])).rows[0].v;
  });
}

const one = async (s) => (await db.query(s)).rows[0];
const top = await one(`select ckey, notify from dash_rows where dir = 'IN' group by 1, 2 order by count(*) desc limit 1`);
const FILTERS = {
  전체: {},
  '기간 2026-03~05': { from: '2026-03-01', to: '2026-05-31' },
  환적: { ts: '1' },
  비환적: { ts: '0' },
  특송: { ex: '1' },
  냉동: { rf: '1' },
  '냉동 + 기간': { rf: '1', from: '2026-01-01', to: '2026-06-30' },
  Prepaid: { ft: 'P' },
  '상위 업체': { consignee: [top.ckey] },
  '상위 업체 + 환적': { consignee: [top.ckey], ts: '1' },
  수출: { dir: 'OUT' },
  전체보기: { dir: 'ALL' },
};
const NEW_T = ['opVoyages', 'opMonths'], NEW_S = ['sailMonths'];
const strip = (o, keys) => { const c = { ...o }; keys.forEach((k) => delete c[k]); return c; };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
async function snapshot() {
  const out = {};
  for (const [name, f] of Object.entries(FILTERS)) {
    const s = await rpc('dash_summary', f);
    out[name] = { s, t: await rpc('dash_totals', f) };
  }
  return out;
}
let fail = 0;
const check = (ok, msg) => { if (!ok) fail++; console.log(ok ? '  OK ' : '  NG ', msg); };

// 1) 예전 SQL 기준
const read = (f) => fs.readFileSync(path.join(TOOL, 'supabase', f), 'utf8');
await db.exec(execFileSync('git', ['show', 'HEAD:supabase/dashboard.sql'], { cwd: TOOL, encoding: 'utf8' }));
await db.exec(`drop function if exists public.dash_sailing(jsonb)`);
const before = await snapshot();
await db.exec(read('dashboard.sql'));
const after = await snapshot();
console.log('1) 예전 칸 불변 (HEAD SQL 대비)');
for (const n of Object.keys(FILTERS)) {
  const a = { ...strip(after[n].s, NEW_S), totals: strip(after[n].s.totals, NEW_T) }, b = before[n].s; // summary 안의 totals 도 새 칸만 뺀다
  check(same(a, b) && same(strip(after[n].t, NEW_T), before[n].t), `${n}: summary · totals 예전 칸 같음`);
}

// 2) 운항 기준 = 기간 · 구분만 거른 값 (직접 센 값)
console.log('2) 운항 항차 · 개월 (조건과 무관)');
const dirOf = (f) => f.dir || 'IN';
for (const [n, f] of Object.entries(FILTERS)) {
  const t = after[n].t, s = after[n].s;
  const where = `(${dirOf(f) === 'ALL' ? 'true' : `dir = '${dirOf(f)}'`}) and d is not null and voyage is not null`
    + (f.from ? ` and d >= '${f.from}'` : '') + (f.to ? ` and d <= '${f.to}'` : '');
  const want = await one(`select count(distinct regexp_replace(voyage, '[A-Za-z]+$', ''))::int v, count(distinct to_char(d, 'YYYY-MM'))::int m from dash_rows where ${where}`);
  // 월별 = 항차 번호마다 가장 이른 입항일의 달 한 곳 (수입 · 수출이 달을 넘어도 한 번) → 월별 합 = 운항 항차
  const wantM = Object.fromEntries((await db.query(`select m, count(*)::int n from (select to_char(min(d), 'YYYY-MM') m from dash_rows where ${where} group by regexp_replace(voyage, '[A-Za-z]+$', '')) x group by 1`)).rows.map((r) => [r.m, r.n]));
  check(Object.values(s.sailMonths).reduce((x, y) => x + y, 0) === t.opVoyages, `${n}: 월별 운항 항차 합 = 운항 항차`);
  check(t.opVoyages === want.v && t.opMonths === want.m && same(Object.entries(s.sailMonths).sort(), Object.entries(wantM).sort()),
    `${n}: 운항 ${t.opVoyages}항차 · ${t.opMonths}개월 (실린 ${t.voyages}항차 · ${t.months}개월)`);
  check(t.voyages <= t.opVoyages * (dirOf(f) === 'ALL' ? 2 : 1) && t.months <= t.opMonths, `${n}: 실린 ≤ 운항`);
  const base = after[Object.keys(FILTERS).find((k) => dirOf(FILTERS[k]) === dirOf(f) && !Object.keys(FILTERS[k]).some((x) => x !== 'dir'))];
  if (!f.from && !f.to && base) check(t.opVoyages === base.t.opVoyages && same(s.sailMonths, base.s.sailMonths), `${n}: 같은 구분 · 전체 기간과 운항 값 같음`);
}
check(after['전체'].t.voyages === after['전체'].t.opVoyages, '조건 없음(수입): 실린 항차 = 운항 항차');

// 4) 다시 실행 · 되돌리기 → 재적용
console.log('4) 재실행 · 되돌리기 후 재적용');
await db.exec(read('dashboard.sql'));
check(same(await snapshot(), after), 'dashboard.sql 다시 실행해도 결과 같음');
await db.exec(read('dashboard_rollback.sql'));
check(!(await one(`select to_regprocedure('public.dash_sailing(jsonb)') is not null as v`)).v, 'dashboard_rollback.sql 이 dash_sailing 도 지움');
await db.exec(read('dashboard.sql'));
for (const f of fs.readdirSync(path.join(TOOL, 'supabase')).filter((x) => /^stats_.*\.sql$/.test(x) && x !== 'stats_rollback.sql')) await db.exec(read(f));
check(same(await snapshot(), after), '되돌린 뒤 다시 적용해도 결과 같음');
await db.close();
console.log(fail ? `실패 ${fail}건` : '모두 통과');
process.exit(fail ? 1 : 0);
