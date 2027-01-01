// Fluent 2 디자인 (관리자 시험용, 기본은 꺼짐). index.html 의 style.css 바로 뒤에서 실행된다.
// 켜지는 때: 화물 도구 안(iframe)이면 바깥 화면이 Fluent 2 일 때, 새 창이면 이 브라우저에서 Fluent 2 를 골라 둔 관리자일 때.
// 꺼져 있으면 아무것도 하지 않으므로 직원 화면은 그대로다. 차트 계산 · 데이터는 건드리지 않고 색 · 글꼴 값만 바꿔 그린다.
(function () {
  'use strict';
  var root = document.documentElement, inFrame = false, on = false;
  try {
    inFrame = window.parent !== window && !!window.parent.document.getElementById('dashboardFrame');
    on = inFrame ? window.parent.document.documentElement.classList.contains('fluent') : localStorage.getItem('uiDesign') === 'fluent';
  } catch (e) { on = false; }
  if (!on) return;

  root.classList.add('fluent');
  document.write('<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard.css"><link rel="stylesheet" href="theme-fluent.css">');
  // 새 창: 같은 PC 를 쓰는 직원이면 원래 디자인으로 (차트를 그리기 전에 알 수 있음)
  if (!inFrame) document.addEventListener('dash:ready', function () {
    if (!(window.Dash && window.Dash.META && window.Dash.META.canUpload)) { on = false; root.classList.remove('fluent'); }
  });

  // 원래 색 → Fluent 2. 물량 = 브랜드 파랑 3단계(Figma Brand), 비교 · 비율 선 등은 Fluent UI 공식 차트 색(DataVizPalette)
  var COLOR = {
    '#1f3a5f': '#0f6cbd', '#5b7fa6': '#479ef5', '#9fb3c8': '#b4d6fa', '#456789': '#115ea3',
    '#a8842c': '#ca5010', '#3d5a50': '#2aa0a4', '#6f7f8f': '#9373c0', '#c9b27a': '#ae8c00', '#b9c4cf': '#bdbdbd',
    '#c9a23a': '#eaa300', '#a3403a': '#c50f1f',
    '#13243b': '#242424', '#1b2532': '#242424', '#5d6a79': '#616161', '#8995a2': '#707070', '#dbe1e8': '#e0e0e0', '#edf0f4': '#f0f0f0', '#e5ecf3': '#ebf3fc'
  };
  var HEX = new RegExp(Object.keys(COLOR).join('|'), 'gi');
  var FONT = '"Segoe UI", Pretendard, "Malgun Gothic", sans-serif';
  function text(s) { return s.replace(HEX, function (h) { return COLOR[h.toLowerCase()]; }); }
  function paint(v, key) {
    if (typeof v === 'string') return key === 'fontFamily' ? FONT : text(v);
    if (typeof v === 'function') return function () { var r = v.apply(this, arguments); return typeof r === 'string' ? text(r) : r; };
    if (Array.isArray(v)) return v.map(function (x) { return paint(x); });
    if (v && Object.getPrototypeOf(v) === Object.prototype) {
      var o = {};
      Object.keys(v).forEach(function (k) { o[k] = k.charAt(0) === '_' ? v[k] : paint(v[k], k); });
      // 기간 평균 점선은 연한 파랑이면 잘 안 보여 회색으로
      if (v.type === 'line' && v.lineStyle && v.lineStyle.type === 'dashed') {
        o.lineStyle.color = '#8a8a8a';
        o.itemStyle = Object.assign({}, o.itemStyle, { color: '#8a8a8a' });
      }
      return o;
    }
    return v;
  }
  window.DashTheme = {
    paint: paint,
    charts: function () {
      var init = window.echarts.init;
      window.echarts.init = function () {
        var c = init.apply(this, arguments), set = c.setOption;
        c.setOption = function (option) {
          var args = [].slice.call(arguments);
          if (on) args[0] = paint(option);
          return set.apply(c, args);
        };
        return c;
      };
    }
  };
})();
