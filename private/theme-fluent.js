// Fluent 2 디자인 전환 (관리자 시험용). pages/index.js 가 관리자에게만 theme-fluent.css 와 함께 보낸다.
// - 기본은 원래 디자인. 사용자 메뉴의 [기존 | Fluent 2] 로 바꾸고, 고른 값은 이 브라우저(localStorage uiDesign)에만 저장.
// - 하는 일은 두 가지뿐: 스타일 켜고 끄기, 글자 앞 그림(이모지)을 아이콘으로 보이게 감싸기.
//   그림 글자 자체는 지우지 않으므로(textContent 그대로) 기능 코드가 읽는 값은 같고, 끄면 원래대로 보인다.
(function () {
  'use strict';
  var KEY = 'uiDesign';
  var style = document.getElementById('fluentTheme');
  var root = document.documentElement;
  if (!style) return;

  // 24 칸 선 아이콘 (굵기 1.5, Fluent 2 Regular 느낌으로 직접 그림)
  var ICONS = {
    box: '<path d="m12 3 8 4v10l-8 4-8-4V7zM4 7l8 4 8-4M12 11v10M8 5l8 4"/>',
    search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m20 20-4.9-4.9"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="m3.5 8 8.5 5 8.5-5"/>',
    note: '<path d="M6 3h12a2 2 0 0 1 2 2v9l-6 7H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM20 14h-4a2 2 0 0 0-2 2v5M8 8h8M8 12h5"/>',
    building: '<path d="M5 21V5a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v16M16 10h2a2 2 0 0 1 2 2v9M3 21h18M9 7.5h3M9 11.5h3M9 15.5h3"/>',
    megaphone: '<path d="M20 4.5v13L4 13.5v-5zM7 14.3v2.2a3 3 0 0 0 6 0v-.7"/>',
    location: '<path d="M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.800 7 11 7 11z"/><circle cx="12" cy="10" r="2.500"/>',
    chat: '<path d="M12 4a8 8 0 1 1-3.700 15.100L4 20l1-4.100A8 8 0 0 1 12 4zM9 10.500h6M9 13.500h4"/>',
    tasks: '<path d="m3.500 6 1.500 1.500L8 4.500M3.500 12.500 5 14l3-3M3.500 19 5 20.500l3-3M11.500 6H21M11.500 12.500H21M11.500 19H21"/>',
    calendar: '<rect x="3.500" y="4" width="17" height="16.500" rx="2.500"/><path d="M3.500 8.500h17M8 12.500h.01M12 12.500h.01M16 12.500h.01M8 16.500h.01M12 16.500h.01"/>',
    table: '<rect x="3.500" y="3.500" width="17" height="17" rx="2.500"/><path d="M3.500 9h17M3.500 14.800h17M9.500 9v11.500"/>',
    truck: '<path d="M3 6h11v11H9.500M5 17H3V6M14 9.500h3.500L21 13v4h-2M14.500 17H14"/><circle cx="7.200" cy="17.500" r="2.200"/><circle cx="16.800" cy="17.500" r="2.200"/>',
    link: '<path d="M10 7H7.500a5 5 0 0 0 0 10H10M14 7h2.500a5 5 0 0 1 0 10H14M8 12h8"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c5 5.500 5 12.500 0 18M12 3c-5 5.500-5 12.500 0 18"/>',
    call: '<path d="M7.500 3.500 10 8 7.800 10.200a13 13 0 0 0 6 6L16 14l4.500 2.500-.8 3a2 2 0 0 1-2.200 1.400C10 20 4 14 3.100 6.500a2 2 0 0 1 1.400-2.200z"/>',
    ship: '<path d="M4 13h16l-2 6H6zM7 13V8h10v5M12 8V4M3 21.500h18"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5.500h4"/>',
    map: '<path d="m3.500 6 5.500-2 6 2 5.500-2v14l-5.500 2-6-2-5.500 2zM9 4v14M15 6v14"/>',
    doc: '<path d="M7 3h6.500L19 8.500V19a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM13 3.500V9h5.500M8.500 13h7M8.500 16.500h7"/>',
    money: '<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.800"/><path d="M6.500 9.500v5M17.500 9.500v5"/>',
    folder: '<path d="M3.500 7.500v-1a2 2 0 0 1 2-2h3.700l2.300 2.500h7a2 2 0 0 1 2 2v8.500a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2zM3.500 10.500h6l2-3.500"/>',
    copy: '<rect x="8" y="3.500" width="12" height="14" rx="2.500"/><path d="M16 20.500H8A4 4 0 0 1 4 16.500V7"/>',
    paste: '<path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/><rect x="9" y="3" width="6" height="4" rx="1.500"/>',
    cloud: '<path d="M7 18.500a4.500 4.500 0 0 1-.4-9 5.500 5.500 0 0 1 10.800 0 4.500 4.500 0 0 1-.4 9z"/>',
    check: '<circle cx="12" cy="12" r="9"/><path d="m8 12.300 2.800 2.700L16 9.500"/>',
    error: '<circle cx="12" cy="12" r="9"/><path d="m9 9 6 6M15 9l-6 6"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.700 9.500a2.400 2.400 0 1 1 3.600 2.100c-.9.500-1.300 1-1.300 1.900M12 16.500h.01"/>',
    warn: '<path d="M10.400 4.500 3 17.700A1.900 1.900 0 0 0 4.600 20.500h14.800a1.900 1.900 0 0 0 1.600-2.800L13.600 4.500a1.900 1.900 0 0 0-3.200 0zM12 9v4.500M12 17h.01"/>',
    dismiss: '<path d="m5.500 5.500 13 13M18.500 5.500l-13 13"/>',
    shield: '<path d="M12 3c2.500 1.800 5 2.700 7.500 3v5.500c0 4.500-2.800 7.700-7.500 9.500-4.700-1.800-7.500-5-7.500-9.500V6C7 5.700 9.500 4.800 12 3zM9 12l2.200 2.200L15.200 10"/>',
    person: '<circle cx="12" cy="8" r="4"/><path d="M5 20.500v-1.500a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v1.500"/>',
    add: '<path d="M12 4.500v15M4.500 12h15"/>',
    undo: '<path d="M4 4.500v5h5M4.500 9.300A8 8 0 1 1 4 13"/>'
  };
  var MAP = {
    '🌳': 'box', '📦': 'box', '🔎': 'search', '🔍': 'search', '📌': 'note', '📝': 'note', '🌟': 'building', '🏢': 'building',
    '🛳': 'megaphone', '🌿': 'location', '💬': 'chat', '✅': 'check', '📅': 'calendar', '📆': 'calendar', '📊': 'table', '🚚': 'truck',
    '🔗': 'link', '🌐': 'globe', '📬': 'mail', '📞': 'call', '🚢': 'ship', '⏳': 'clock', '⚙': 'clock', '🗺': 'map', '📑': 'doc', '📄': 'doc',
    '💰': 'money', '📂': 'folder', '📁': 'folder', '📋': 'paste', '☁': 'cloud', '❌': 'error', '❓': 'help', '⚠': 'warn', '✕': 'dismiss',
    '👑': 'shield', '👤': 'person', '➕': 'add', '🎉': 'check', '↺': 'undo'
  };
  var RE = new RegExp('^(\\s*)(' + Object.keys(MAP).join('|') + ')\\uFE0F?');
  // 같은 그림이라도 자리에 따라 뜻이 다른 곳
  function pick(ch, rest, el) {
    if (ch === '📋' && /^\s*복사$/.test(rest)) return 'copy';
    if (ch === '📝') return /메일/.test(rest) ? 'mail' : /할 일/.test(rest) ? 'tasks' : 'note';
    if (ch === '✅' && /체크리스트/.test(rest)) return 'tasks';
    if (ch === '🛳' && /휴항/.test(rest)) return 'ship';
    if (ch === '❌' && el.classList.contains('delete-btn')) return 'dismiss';
    return MAP[ch];
  }
  // 사용자가 쓴 글 · 복사되는 문구 · 큰 표는 건드리지 않는다
  var SKIP = 'script,style,svg,textarea,input,select,option,iframe,canvas,.sentence-block p,.notice-title,.notice-editor,.todo-item-text,.todo-history-text,' +
    '.list-item-content,#freightTable,.edi-result-table tr:nth-child(n+2),.fc-result-table tr:nth-child(n+2)';

  function wrapText(t) {
    var m = RE.exec(t.data), p = t.parentElement;
    if (!m || !p || p.closest('.fx-i') || p.closest(SKIP)) return;
    var rest = t.data.slice(m[0].length);
    var icon = pick(m[2], rest, p);
    var s = document.createElement('span'), e = document.createElement('span');
    s.className = 'fx-i'; s.dataset.icon = icon;
    e.className = 'fx-e'; e.textContent = m[0];
    s.appendChild(e);
    p.insertBefore(s, t);
    t.data = rest; // 합치면 원래 글자와 같다
  }
  function scan(node) {
    if (node.nodeType === 3) return wrapText(node);
    if (node.nodeType !== 1 || node.closest(SKIP)) return;
    var w = document.createTreeWalker(node, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode: function (n) { return n.nodeType === 1 ? (n.matches(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP) : (RE.test(n.data) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP); }
    });
    var found = [];
    while (w.nextNode()) found.push(w.currentNode);
    found.forEach(wrapText);
  }
  function unwrap() {
    document.querySelectorAll('.fx-i').forEach(function (s) {
      var p = s.parentNode; s.replaceWith(document.createTextNode(s.textContent)); p.normalize();
    });
  }
  var watcher = new MutationObserver(function (list) {
    list.forEach(function (r) {
      if (r.type === 'characterData') wrapText(r.target);
      else r.addedNodes.forEach(function (n) { if (n.isConnected) scan(n); });
    });
  });

  var ready = false, on = false;
  function saved() { try { return localStorage.getItem(KEY) === 'fluent'; } catch (e) { return false; } }
  function apply(next, reloadDash) {
    on = next;
    style.media = on ? 'all' : 'not all';
    root.classList.toggle('fluent', on);
    if (!ready) return;
    var app = document.getElementById('mainAppWrapper');
    watcher.disconnect();
    if (on) { scan(app); watcher.observe(app, { childList: true, characterData: true, subtree: true }); } else unwrap();
    document.querySelectorAll('#designSwitch button').forEach(function (b) {
      b.setAttribute('aria-pressed', String((b.dataset.design === 'fluent') === on));
    });
    // 열려 있는 대시보드도 같은 디자인으로 다시 연다 (조회 조건은 주소에 남아 유지)
    var frame = document.getElementById('dashboardFrame');
    if (reloadDash && frame && frame.getAttribute('src')) frame.contentWindow.location.reload();
  }

  // 아이콘 그림은 마스크로 넣어 글자색을 그대로 따른다
  var icons = document.createElement('style');
  icons.id = 'fluentIcons';
  icons.textContent = Object.keys(ICONS).map(function (k) {
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#000" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' + ICONS[k] + '</svg>';
    return '.fluent .fx-i[data-icon="' + k + '"]{--fx:url("data:image/svg+xml,' + encodeURIComponent(svg) + '")}';
  }).join('\n') +
    '\n#designSwitch{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:10px;padding-top:10px;border-top:1px solid rgba(128,128,128,.25);font-size:12px}' +
    '#designSwitch div{display:inline-flex;gap:4px}' +
    '#designSwitch button{padding:4px 10px;font-size:12px;border-radius:6px;box-shadow:none;transform:none}' +
    '#designSwitch button[aria-pressed="true"]{background:#3949ab;border-color:#3949ab;color:#fff}';
  document.head.appendChild(icons);

  apply(saved()); // 화면을 그리기 전에 켜서 깜빡이지 않게
  document.addEventListener('DOMContentLoaded', function () {
    var menu = document.querySelector('.user-profile-dropdown-inner');
    if (!menu) return;
    var box = document.createElement('div');
    box.id = 'designSwitch';
    box.innerHTML = '<span>디자인 (시험)</span><div role="group" aria-label="디자인 선택"><button type="button" data-design="classic">기존</button><button type="button" data-design="fluent">Fluent 2</button></div>';
    box.addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (!b) return;
      var next = b.dataset.design === 'fluent';
      try { localStorage.setItem(KEY, next ? 'fluent' : 'classic'); } catch (err) { }
      apply(next, next !== on);
    });
    menu.appendChild(box);
    ready = true;
    apply(on);
  });
})();
