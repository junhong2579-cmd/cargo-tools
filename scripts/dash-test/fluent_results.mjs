// 시안에서 결과 표의 내용과 '뜻이 있는 칸 색'(불일치 · 미입력 등)이 기존과 같은지 확인. 먼저 serve_fluent.mjs 를 띄운다.
// 사용: node fluent_results.mjs [기존 포트]   엑셀은 평택데이터/ (저장소에 올리지 않음)
import puppeteer from 'puppeteer-core';
import path from 'path';
import fs from 'fs';
const P = Number(process.argv[2] || 5179);
const DATA = path.resolve('../../평택데이터');
const NEW = path.join(DATA, '입금표여부 열 추가 및 열 순서 조정_20261117/평택 수입 11월 17일까지.xlsx');
const PAST = path.join(DATA, '9월 수입.xlsx');
const EDI = path.join(DATA, '화물 검증(EDI)');
const find = (re) => fs.readdirSync(EDI).filter((f) => re.test(f)).map((f) => path.join(EDI, f))[0];
fs.mkdirSync('shots/fluent', { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });

async function open(port) {
  const page = await (await b.createBrowserContext()).newPage();
  page.msgs = [];
  page.on('dialog', (d) => { page.msgs.push(d.message()); d.accept(); });
  page.on('pageerror', (e) => page.msgs.push('오류 ' + e.message));
  await page.setViewport({ width: 1400, height: 900 });
  await page.evaluateOnNewDocument(() => localStorage.setItem('uiDesign', 'fluent') || localStorage.setItem('fcChinaTsList', JSON.stringify({ keys: ['0001', '1072', '1709'], thcKeys: ['0002'], savedAt: Date.now() })));
  await page.goto(`http://localhost:${port}/tool`, { waitUntil: 'load' });
  await sleep(1000);
  await page.evaluate(() => { document.getElementById('authOverlay').style.display = 'none'; document.getElementById('mainAppWrapper').style.display = 'block'; });
  return page;
}
// 표 칸마다 글자 + 배경색. 바탕(흰색 · 투명 · 머리글)은 디자인이므로 빼고 눈에 띄는 색만 남긴다
const grab = (page, sel) => page.evaluate((s) => {
  const root = document.querySelector(s), colored = {};
  for (const c of root.querySelectorAll('td')) {
    if (!c.offsetParent) continue;
    const bg = getComputedStyle(c).backgroundColor, m = bg.match(/[\d.]+/g).map(Number);
    if (m[3] === 0 || Math.max(...m.slice(0, 3)) - Math.min(...m.slice(0, 3)) < 12) continue;
    colored[bg] = (colored[bg] || 0) + 1;
  }
  return { text: root.innerText.replace(/\s+/g, ' ').trim(), rows: root.querySelectorAll('tbody tr').length, colored: JSON.stringify(Object.entries(colored).sort()) };
}, sel);

async function freightCheck(name, port) {
  const page = await open(port), out = {};
  await page.evaluate(() => switchTab('freight-check'));
  await (await page.$('#fcPastFileInput')).uploadFile(PAST); await sleep(3000);
  await (await page.$('#fcTargetFileInput')).uploadFile(NEW);
  await page.waitForFunction(() => !document.getElementById('runFreightCheckBtn').disabled, { timeout: 20000 });
  await page.evaluate(() => executeFreightCheck());
  await page.waitForFunction(() => document.getElementById('fcResultDashboardSection').style.display !== 'none', { timeout: 40000 });
  for (const id of ['Internal', 'History', 'Extract']) {
    await page.evaluate((i) => document.getElementById('fcTabBtn' + i).click(), id); await sleep(700);
    out['운임 체크 ' + id] = await grab(page, '#fcResultDashboardSection');
    await page.evaluate(() => document.getElementById('fcResultDashboardSection').scrollIntoView());
    await page.screenshot({ path: `shots/fluent/20-check-${id}_${name}.png` });
  }
  out['안내창'] = { text: page.msgs.join('|'), rows: 0, colored: '' };
  return out;
}
async function others(name, port) {
  const page = await open(port), out = {};
  await page.evaluate(() => switchTab('freight'));
  await page.evaluate(() => { const i = [...document.querySelectorAll('#tab-content-freight input[type=text]')].find((x) => /Consignee/.test(x.placeholder)); i.id ||= '_q'; window.__q = i.id; });
  await page.type('#' + await page.evaluate(() => window.__q), '현대'); await sleep(3000);
  out['운임 필터'] = await grab(page, '#freightTable');
  await page.evaluate(() => document.getElementById('freightTable').scrollIntoView());
  await page.screenshot({ path: `shots/fluent/21-filter_${name}.png` });
  const txt = find(/\.txt$/i), xl = find(/\.xlsx?$/i);
  if (txt && xl) {
    await page.evaluate(() => switchTab('edi-validation'));
    const inputs = await page.$$('#tab-content-edi-validation input[type=file]');
    await inputs[0].uploadFile(txt); await inputs[1].uploadFile(xl); await sleep(3000);
    await page.evaluate(() => document.querySelector('#tab-content-edi-validation .edi-btn-primary').click()); await sleep(3000);
    out['화물 검증'] = await grab(page, '#tab-content-edi-validation');
    await page.evaluate(() => document.querySelector('#tab-content-edi-validation .edi-result-table').scrollIntoView());
    await page.screenshot({ path: `shots/fluent/22-edi_${name}.png` });
  }
  return out;
}
const [o1, n1, o2, n2] = await Promise.all([freightCheck('old', P), freightCheck('new', P + 1), others('old', P), others('new', P + 1)]);
const O = { ...o1, ...o2 }, N = { ...n1, ...n2 };
for (const k of Object.keys(O)) {
  console.log(O[k].text === N[k].text ? 'OK  ' : 'DIFF', k, `내용 ${O[k].text.length}자 · ${O[k].rows}줄`);
  if (O[k].colored !== N[k].colored) console.log('DIFF', k, `색\n  기존 ${O[k].colored}\n  시안 ${N[k].colored}`); else console.log('OK  ', k, '칸 색', O[k].colored.slice(0, 200));
}
await b.close();
