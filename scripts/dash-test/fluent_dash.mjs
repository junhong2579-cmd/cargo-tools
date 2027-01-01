// 대시보드: 꺼진 상태 = 원래(before-fluent) 화면과 같은 그림, 켠 상태 = 숫자 · 글자 같음. 화물 도구 안에서 전환 · 새 창 · 직원 확인. 먼저 serve_fluent.mjs 를 띄운다.
// 사용: node fluent_dash.mjs → shots/fluent/40-*_old.png · _new.png (fluent_sheet.mjs 로 나란히)
import puppeteer from 'puppeteer-core';
import fs from 'fs';
const B = 'http://localhost:5180';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const check = (l, ok, x = '') => { if (!ok) fails++; console.log(ok ? 'OK  ' : 'FAIL', l, x); };
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const idle = async (p) => { await p.waitForFunction(() => window.Dash && document.getElementById('loadbar')?.hidden !== false, { timeout: 20000 }); await sleep(2500); };

async function run(mode, hash, name, width = 1440) { // mode: orig(예전 파일) · off · on
  const p = await (await b.createBrowserContext()).newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.setViewport({ width, height: 900 });
  await p.evaluateOnNewDocument((m) => { if (m === 'on') localStorage.setItem('uiDesign', 'fluent'); }, mode);
  await p.goto(`${B}/dash/${mode === 'orig' ? 'original' : 'index'}.html${hash}`, { waitUntil: 'load' });
  await idle(p);
  if (name.startsWith('customers')) { await p.evaluate(() => [...document.querySelectorAll('#view-switch button')].find((x) => /고객/.test(x.textContent))?.click()); await idle(p); }
  if (name.startsWith('report')) {
    await p.evaluate(() => document.getElementById('btn-report').click()); await sleep(400);
    if (mode !== 'orig') await p.screenshot({ path: `shots/fluent/40-modal_${mode === 'on' ? 'new' : 'old'}.png` });
    await p.evaluate(() => document.getElementById('rm-go').click());
    await p.waitForFunction(() => document.querySelectorAll('#report-doc .rpt-sec').length > 3, { timeout: 40000 }); await sleep(1500);
  }
  const img = await p.screenshot({ encoding: 'base64' });
  const text = await p.evaluate(() => { // 차트(svg) 글자는 그리는 순서가 달라질 수 있어 정렬해서 비교
    const svg = [...document.querySelectorAll('svg text')].map((e) => e.textContent).sort().join('|');
    document.querySelectorAll('svg').forEach((e) => { e.style.display = 'none'; });
    return document.body.innerText.replace(/\s+/g, ' ') + svg;
  });
  if (mode !== 'orig') {
    fs.writeFileSync(`shots/fluent/40-${name}_${mode === 'on' ? 'new' : 'old'}.png`, img, 'base64');
    if (name === 'IN' || name === 'ALL') { await p.evaluate(() => document.getElementById('card-money').hidden ? document.getElementById('ch-top').scrollIntoView({ block: 'start' }) : document.getElementById('card-money').scrollIntoView()); await sleep(600); await p.screenshot({ path: `shots/fluent/41-${name}-charts_${mode === 'on' ? 'new' : 'old'}.png` }); }
  }
  check(`${name} ${mode} 화면 오류 없음`, !errs.length, errs.join('|'));
  await p.browserContext().close();
  return { img, text };
}
const H = (dir) => '#' + encodeURIComponent(JSON.stringify({ dir }));
const views = [['', 'IN'], [H('OUT'), 'OUT'], [H('ALL'), 'ALL'], ['', 'customers'], ['', 'report'], ['', 'IN_m', 390]].filter(([, n]) => !process.argv[2] || process.argv[2].split(',').includes(n));
for (const [h, n, w] of views) {
  const [orig, off, on] = await Promise.all([run('orig', h, n, w), run('off', h, n, w), run('on', h, n, w)]);
  check(`${n} 꺼짐 = 원래 화면 그림`, orig.img === off.img);
  if (n === 'OUT' || n === 'ALL') check(`${n} 보기가 맞음`, /Shipper|업체 상위/.test(on.text) && /공컨 이송/.test(on.text));
  check(`${n} 켜짐: 글자 · 숫자 같음`, orig.text === on.text, `${on.text.length}자`);
}
if (!process.argv[2] || process.argv[2] === 'switch') {
  // 화물 도구 안에서 전환
  const p = await (await b.createBrowserContext()).newPage();
  await p.setViewport({ width: 1440, height: 900 });
  await p.goto(B + '/tool', { waitUntil: 'load' }); await sleep(1000);
  await p.evaluate(() => switchTab('dashboard'));
  const fr = async () => { const f = await (await p.$('#dashboardFrame')).contentFrame(); await f.waitForFunction(() => window.Dash, { timeout: 30000 }); return f.evaluate(() => document.documentElement.classList.contains('fluent')); };
  check('화물 도구 안: 처음은 기존', (await fr()) === false);
  await p.evaluate(() => document.querySelector('#designSwitch [data-design=fluent]').click()); await sleep(1500);
  check('화물 도구 안: 전환하면 대시보드도 Fluent 2', (await fr()) === true); await sleep(1500);
  await p.screenshot({ path: 'shots/fluent/42-in-tool_new.png' });
  await p.evaluate(() => document.querySelector('#designSwitch [data-design=classic]').click()); await sleep(1500);
  check('화물 도구 안: 되돌리면 대시보드도 기존', (await fr()) === false);
  // 같은 브라우저에서 직원이 대시보드를 새 창으로 열면 기존 디자인
  const q = await (await b.createBrowserContext()).newPage();
  await q.evaluateOnNewDocument(() => { localStorage.setItem('uiDesign', 'fluent'); document.addEventListener('dash:ready', () => { window.Dash.META.canUpload = false; }, true); });
  await q.goto(B + '/dash/index.html', { waitUntil: 'load' }); await idle(q);
  check('직원(관리자 아님) 새 창은 기존 디자인', await q.evaluate(() => !document.documentElement.classList.contains('fluent')));
}
await b.close();
console.log(fails ? `실패 ${fails}` : '모두 통과');
