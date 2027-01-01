// 월 마감 탭 [특송 실적] 검증: 화면에서 1월 ~ 마지막 달을 조회해 실제 실적 엑셀과 칸별로 비교한다.
// 먼저 DASH_DB=<폴더> node setup.mjs <수입 엑셀들> → DASH_DB=<폴더> DASH_ADMIN=1 node serve.mjs 5181
// 사용: node express_perf.mjs "<특송 실적.xlsx>" "<ACT자가장치장 취합.xlsx>" [달 범위=1-11] [포트=5181]   (달 범위를 나눠 여러 개를 함께 돌릴 수 있음)
import puppeteer from 'puppeteer-core';
import * as XLSX from 'xlsx';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const [perfPath, actPath, range = '1-11', port = '5181'] = process.argv.slice(2);
const BASE = `http://localhost:${port}`;
const read = (p) => XLSX.read(fs.readFileSync(p), { type: 'buffer' });

const actWb = read(actPath);
const act = [...new Set(actWb.SheetNames.flatMap((n) => XLSX.utils.sheet_to_json(actWb.Sheets[n], { header: 1 }).flat())
  .map((v) => String(v ?? '').trim()).filter((v) => /^JD[A-Z]+\d+E\d{4}[A-Z]?$/.test(v)))];
const r = await fetch(`${BASE}/rest/v1/rpc/dash_ex_act_replace`, { method: 'POST', body: JSON.stringify({ bls: act }) });
console.log('ACT 목록', act.length, JSON.stringify(await r.json()));

const perf = read(perfPath);
const cellsOf = (sheet, row, cols) => cols.map((c) => perf.Sheets[sheet][c + row]?.v || 0);
const SHEETS = { T: ['산동원양(실적)', 7], P: ['평택지정장치장 통계', 6], A: ['에이씨티 자가장치장', 6], I: ['인천특송 보세', 6], B: ['부산특송 보세', 6] };

const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--no-first-run'] });
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 1000 });
page.setDefaultTimeout(20000);
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(`${BASE}/tool`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => typeof supabaseClient !== 'undefined' && supabaseClient, { timeout: 20000 });
await page.evaluate(() => { g_isUserAdmin = true; switchTab('closing'); closingSetView('express'); });
console.log('기본 실적월', await page.$eval('#expressYm', (e) => e.value));

let bad = 0;
const [m1, m2 = m1] = range.split('-').map(Number);
for (let m = m1; m <= m2; m++) {
  const t0 = Date.now();
  const got = await page.evaluate(async (ym) => {
    document.getElementById('expressYm').value = ym; expressSetYm(ym); await runExpress();
    const s = expressState;
    return s ? { v: s.voyages, c: s.cells, copyT: exCopyText('T'), miss: s.actMissing.length, cy: s.cyPlain.length, noVoy: s.actNoVoy } : { err: document.getElementById('expressMsg').textContent };
  }, `2026-${String(m).padStart(2, '0')}`);
  if (got.err) { bad++; console.log(m, got.err); continue; }
  const line = [];
  const ev = cellsOf('산동원양(실적)', m + 7, ['B', 'C', 'D']);
  if (String(ev) !== String(got.v)) line.push(`항차 엑셀 ${ev} 화면 ${got.v}`);
  for (const [k, [sheet, base]] of Object.entries(SHEETS)) {
    const e = cellsOf(sheet, m + base, ['F', 'G', 'H', 'I', 'J', 'K']);
    if (String(e) !== String(got.c[k])) line.push(`${k} 엑셀 ${e} 화면 ${got.c[k]}`);
  }
  const sum = got.c.T.every((v, i) => v === got.c.P[i] + got.c.A[i] + got.c.I[i] + got.c.B[i]);
  if (!sum) line.push('도착지 합계 ≠ 전체');
  console.log(`${m}월`, line.length ? 'DIFF ' + line.join(' | ') : 'OK', `(목록에 없음 ${got.miss} · CY ${got.cy} · 목록 없는 항차 ${got.noVoy.length} · ${Date.now() - t0}ms)`);
  if (line.some((x) => /^(항차|T |도착지)/.test(x))) bad++;
}

// [복사] 단추 → 클립보드 (headless 는 읽기가 멈출 수 있어 쓰는 글자를 가로채 확인)
await page.evaluate(() => { window.__copied = null; navigator.clipboard.writeText = (t) => { window.__copied = t; return Promise.resolve(); }; });
await page.evaluate(() => { document.querySelector('.ex-perf .closing-file-btn').click(); });
await new Promise((ok) => setTimeout(ok, 300));
console.log('복사(전체)', JSON.stringify(await page.evaluate(() => window.__copied)));
console.log('붙여넣을 칸', await page.$$eval('.ex-copy-cell', (a) => a.map((x) => x.textContent.trim())));
await new Promise((ok) => setTimeout(ok, 500));
await page.screenshot({ path: path.join(HERE, `shots/express_perf_${m2}.png`), fullPage: true });
await page.evaluate(() => { document.body.classList.toggle('dark-mode'); });
await new Promise((ok) => setTimeout(ok, 500));
await page.screenshot({ path: path.join(HERE, 'shots/express_perf_dark.png') });
await page.evaluate(() => { document.body.classList.toggle('dark-mode'); closingSetView('closing'); });
await new Promise((ok) => setTimeout(ok, 500));
await page.screenshot({ path: path.join(HERE, 'shots/express_perf_closing.png') });
// 관리자가 아니면 두 화면 모두 숨김, 없는 달은 안내
console.log('없는 달:', await page.evaluate(async () => { closingSetView('express'); document.getElementById('expressYm').value = '2025-01'; await runExpress(); return document.getElementById('expressMsg').textContent; }));
console.log('일반 사용자:', await page.evaluate(() => { g_isUserAdmin = false; initClosingTab(); return ['closingMain', 'expressMain', 'closingViews', 'closingDenied'].map((i) => i + '=' + getComputedStyle(document.getElementById(i)).display).join(' '); }));
console.log('페이지 오류', errors);
await browser.close();
console.log(bad ? `실패 ${bad}` : '전체 · 항차 · 합계 모두 일치');
process.exit(bad ? 1 : 0);
