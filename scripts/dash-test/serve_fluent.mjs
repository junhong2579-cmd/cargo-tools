// Fluent 2 시안 확인용: 기존 화면과 시안을 한 번에 띄운다 (흉내 DB, 실제 Supabase 를 건드리지 않음).
// 사용: DASH_DB=pgall DASH_ADMIN=1 node serve_fluent.mjs [포트]
//   눈으로 볼 때: 관리자 화면(전환 버튼 있음) http://localhost:5180/tool   직원 화면 http://localhost:5180/old (둘 다 로그인 창 건너뜀, 이 시험 서버에서만)
//   fluent_shots.mjs · fluent_results.mjs 는 기존 쪽으로 5179/tool 을 씀
import http from 'http';
import fs from 'fs';
import { execSync } from 'child_process';
import './serve.mjs';

const BASE = Number(process.argv[2] || 5179);
const read = (f) => fs.readFileSync(new URL('../../private/' + f, import.meta.url), 'utf8');

http.createServer(async (req, res) => {
  try {
    const where = req.url.split(/[?#]/)[0];
    if (where === '/dash/original.html') { // 전환 기능을 넣기 전 대시보드 (fluent_dash.mjs 비교용)
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(execSync('git show before-fluent:public/dash/index.html', { cwd: new URL('../..', import.meta.url) }));
    }
    const old = where === '/old', page = old || where === '/' || where === '/tool';
    const r = await fetch(`http://localhost:${BASE}${old ? '/tool' : req.url}`);
    let body = Buffer.from(await r.arrayBuffer());
    if (page) { // pages/index.js 가 관리자에게 보내는 것과 같은 모양
      const css = old ? '' : `<style id="fluentTheme" media="not all">\n${read('theme-fluent.css')}\n</style>\n<script>\n${read('theme-fluent.js')}\n</script>\n`;
      const noLogin = '<style>#authOverlay{display:none!important}#mainAppWrapper{display:block!important}</style>\n';
      body = body.toString('utf8').replace('</head>', () => `${css}${noLogin}</head>`);
    }
    res.writeHead(r.status, { 'Content-Type': r.headers.get('content-type') || 'application/octet-stream' });
    res.end(body);
  } catch (e) { res.writeHead(502); res.end(e.message); }
}).listen(BASE + 1, () => console.log(`관리자 화면 http://localhost:${BASE + 1}/tool`));
