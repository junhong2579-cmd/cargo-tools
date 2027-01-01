// 디자인 전환 버튼 확인: 처음은 기존 디자인 · 전환 · 새로고침 뒤 유지 · 되돌리면 직원 화면과 같은 그림 · 직원 화면에는 버튼 없음. 먼저 serve_fluent.mjs 를 띄운다.
import puppeteer from 'puppeteer-core';
import fs from 'fs';
const B = `http://localhost:${Number(process.argv[2] || 5179) + 1}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const check = (l, ok, x = '') => { if (!ok) fails++; console.log(ok ? 'OK  ' : 'FAIL', l, x); };
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const open = async (u) => { const p = await b.newPage(); p.on('pageerror', (e) => check('화면 오류 없음', false, e.message)); await p.setViewport({ width: 1280, height: 900 }); await p.evaluateOnNewDocument(() => { navigator.clipboard.writeText = async (t) => { window.__copied = t; }; }); await p.goto(B + u, { waitUntil: 'load' }); await sleep(1500); return p; };
const TABS = ['main', 'checklist', 'freight', 'freight-check', 'edi-validation', 'discharge', 'calendar'];
const shots = async (p) => { const o = {}; for (const t of TABS) { await p.evaluate((x) => { switchTab(x); document.activeElement.blur(); scrollTo(0, 0); }, t); await p.mouse.move(1000, 30); await sleep(500); o[t] = await p.screenshot({ encoding: 'base64' }); } return o; };
const body = (p) => p.evaluate(() => { const c = document.getElementById('mainAppWrapper').cloneNode(true); c.querySelector('#designSwitch')?.remove(); return c.textContent; });
const pick = async (p, d) => { await p.bringToFront(); await p.hover('.user-avatar-btn'); await sleep(300); await p.click(`#designSwitch [data-design=${d}]`); await sleep(400); };

const staff = await open('/old');
check('직원 화면에 전환 버튼 · 새 디자인 없음', await staff.evaluate(() => !document.getElementById('designSwitch') && !document.getElementById('fluentTheme')));
const staffShots = await shots(staff), staffText = await body(staff);
const p = await open('/tool');
check('관리자도 처음에는 기존 디자인', await p.evaluate(() => !document.documentElement.classList.contains('fluent') && !document.querySelector('.fx-i')));
const first = await shots(p);
for (const t of TABS) check(`전환 전 ${t} = 직원 화면`, first[t] === staffShots[t]);
await p.evaluate(() => switchTab('main'));
await p.type('#nameInputNew', '27001');
await p.hover('.user-avatar-btn'); await sleep(400);
await p.screenshot({ path: 'shots/fluent/30-switch-classic.png', clip: { x: 400, y: 0, width: 500, height: 240 } });
await pick(p, 'fluent');
await p.screenshot({ path: 'shots/fluent/31-switch-fluent.png', clip: { x: 400, y: 0, width: 500, height: 240 } });
check('새로고침 없이 바뀌고 입력 유지', await p.evaluate(() => document.documentElement.classList.contains('fluent') && nameInputNew.value === '27001' && document.querySelectorAll('.fx-i').length > 20), await p.evaluate(() => document.querySelectorAll('.fx-i').length + '개 아이콘'));
await p.evaluate(() => { const i = document.getElementById('nameInputNew'); i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); });
await sleep(300);
check('글자 내용은 직원 화면과 같음', (await body(p)) === staffText);
await p.click('#sentenceArea button'); await sleep(200);
check('복사 버튼: 복사된 글', (await p.evaluate(() => window.__copied)) === await p.$eval('#sentenceArea p', (e) => e.textContent));
check('복사됨 표시 → 아이콘으로', await p.$eval('#sentenceArea button', (e) => e.textContent === '✅ 복사됨' && e.querySelector('.fx-i')?.dataset.icon === 'check'));
await sleep(1600);
check('다시 복사 표시', await p.$eval('#sentenceArea button', (e) => e.textContent === '📋 복사' && e.querySelector('.fx-i')?.dataset.icon === 'copy'));
await p.reload({ waitUntil: 'load' }); await sleep(1500);
check('새로고침해도 Fluent 2 유지', await p.evaluate(() => document.documentElement.classList.contains('fluent')));
await pick(p, 'classic');
check('되돌리면 아이콘 흔적 없음', await p.evaluate(() => !document.querySelector('.fx-i') && !document.documentElement.classList.contains('fluent')));
await shots(p); const back = await shots(p); // 처음 한 바퀴는 탭 나타나는 움직임 · 글꼴 그리기가 가라앉도록
for (const t of TABS) {
  check(`되돌린 ${t} = 직원 화면`, back[t] === staffShots[t]);
  if (back[t] !== staffShots[t]) { fs.writeFileSync(`shots/fluent/_back_${t}.png`, back[t], 'base64'); fs.writeFileSync(`shots/fluent/_staff_${t}.png`, staffShots[t], 'base64'); }
}
await b.close();
console.log(fails ? `실패 ${fails}` : '모두 통과');
