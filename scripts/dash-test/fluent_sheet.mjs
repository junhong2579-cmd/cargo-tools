// shots/fluent 의 _old · _new 그림을 왼쪽(기존) · 오른쪽(시안)으로 붙여 compare_*.png 를 만든다 (fluent_shots.mjs 다음에 실행)
import puppeteer from 'puppeteer-core';
import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';
const D = path.resolve('shots/fluent');
const names = fs.readdirSync(D).filter((f) => f.endsWith('_new.png') && fs.existsSync(path.join(D, f.replace('_new.png', '_old.png'))) && (!process.argv[2] || f.startsWith(process.argv[2]))).map((f) => f.replace('_new.png', ''));
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const p = await b.newPage();
await p.setViewport({ width: 1640, height: 640 });
const tmp = path.join(D, '_sheet.html');
for (const n of names) {
  const src = (k) => pathToFileURL(path.join(D, `${n}_${k}.png`)).href;
  fs.writeFileSync(tmp, `<meta charset=utf-8><body style="margin:0;display:flex;gap:16px;background:#888;font:600 18px 'Malgun Gothic'">${[['old', '기존'], ['new', 'Fluent 2 시안']].map(([k, t]) => `<div style="flex:1;text-align:center;color:#fff"><div style="padding:6px">${t}</div><img src="${src(k)}" style="${n.endsWith('_m') ? 'height:900px' : 'width:100%'};display:block;margin:auto"></div>`).join('')}`);
  await p.goto(pathToFileURL(tmp).href, { waitUntil: 'load' });
  await (await p.$('body')).screenshot({ path: path.join(D, `compare_${n}.png`) });
}
fs.unlinkSync(tmp);
await b.close();
console.log(names.length + '장');
