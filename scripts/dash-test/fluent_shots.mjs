// 기존 화면과 Fluent 2 시안을 같은 조작으로 나란히 비교한다. 먼저 serve_fluent.mjs 를 띄운다.
// 사용: node fluent_shots.mjs [기존 포트]  → shots/fluent/<화면>_old.png · _new.png, 기능 결과가 다르면 DIFF 로 표시
import puppeteer from 'puppeteer-core';
import fs from 'fs';
const P = Number(process.argv[2] || 5179);
const OUT = 'shots/fluent';
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--no-first-run'] });

async function run(name, port, dark, width) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  const errors = [], seen = {};
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => d.accept());
  await page.setViewport({ width, height: 900 });
  await page.evaluateOnNewDocument((dk) => {
    localStorage.setItem('theme', dk ? 'dark' : 'light');
    localStorage.setItem('uiDesign', 'fluent');
    localStorage.setItem('myNoticeGuides', JSON.stringify([{ id: 'a1', title: '시험 문구', body: '시험 내용' }]));
  }, dark);
  await page.goto(`http://localhost:${port}/tool`, { waitUntil: 'load' });
  await sleep(1500);
  await page.evaluate((dk) => {
    document.getElementById('authOverlay').style.display = 'none';
    document.getElementById('mainAppWrapper').style.display = 'block';
    document.body.classList.toggle('dark-mode', dk);
  }, dark);
  const shot = async (n) => { await sleep(600); await page.screenshot({ path: `${OUT}/${n}${dark ? '_dark' : ''}${width < 600 ? '_m' : ''}_${name}.png` }); };
  const record = async (n, sel) => { seen[n] = await page.$eval(sel, (e) => e.innerText.replace(/\s+/g, ' ').trim()); };
  const type = async (sel, v) => { await page.click(sel, { clickCount: 3 }); await page.type(sel, v); };

  // 메인: 입력 → 문구, 안내 문구 펼치기, 프리타임 계산
  await type('#nameInputNew', '27001'); await type('#blInputNew', '1234');
  await record('메일 제목', '#sentenceArea');
  await shot('1-main');
  await page.click('#toggleNoticeGuideBtn');
  await page.evaluate(() => document.querySelector('#noticeGuideArea .notice-title').click());
  await record('안내 문구', '#noticeGuideArea');
  await page.evaluate(() => document.querySelector('#toggleNoticeGuideBtn').scrollIntoView());
  await shot('2-notice');
  await page.evaluate(() => scrollTo(0, 0));
  await page.click('#toggleFreeTimeBtn');
  await type('#freeTimeSearchInput', '1158E1709');
  await sleep(1200);
  await record('프리타임', '#result');
  await shot('3-freetime');
  const tab = (t) => page.evaluate((x) => { switchTab(x); scrollTo(0, 0); }, t);
  await tab('checklist');
  await page.click('#pre-task-28'); await page.click('#pre-task-27');
  await record('체크리스트', '#text-pre'); await shot('4-checklist');
  await tab('todo');
  for (const t of ['선사 회신 확인', '입항보고서 전송']) { await type('#todoInput', t); await page.click('#todoAddBtn'); }
  await page.evaluate(() => document.querySelector('#todo-list .todo-star').click());
  await record('To Do', '#todo-list'); await shot('5-todo');
  await tab('freight');
  await type('#basicFreightExchangeRate', '1480'); await type('#blQty20', '2');
  await record('기본 운임표', '#basicFreightCard'); await shot('6-freight');
  await tab('freight-check'); await shot('7-check');
  await tab('edi-validation'); await shot('8-edi');
  await tab('calendar'); await record('캘린더', '#tab-content-calendar'); await shot('9-calendar');
  await tab('discharge'); await shot('10-discharge');
  await tab('closing'); await sleep(500); await shot('11-closing');
  await tab('main'); await page.hover('.dropdown-tab'); await shot('12-menu');
  // 가로 넘침 (시안이 더 넓어지면 안 됨)
  seen['가로 넘침'] = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  seen['오류'] = errors.join(' | ');
  await ctx.close();
  return seen;
}

const cases = [[false, 1280], [true, 1280], [false, 390]];
const all = await Promise.all(cases.flatMap(([d, w]) => [run('old', P, d, w), run('new', P + 1, d, w)]));
cases.forEach(([d, w], i) => {
  for (const k of Object.keys(all[i * 2])) {
    const a = all[i * 2][k], b = all[i * 2 + 1][k];
    console.log(a === b ? 'OK  ' : 'DIFF', d ? '어둡게' : '밝게', w, k, a === b ? JSON.stringify(a).slice(0, 70) : `\n  기존 ${a}\n  시안 ${b}`);
  }
});
await browser.close();
