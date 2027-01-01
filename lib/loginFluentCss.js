// 로그인 화면 Fluent 2 (관리자 시험용). 이 브라우저에서 Fluent 2 를 골라 둔 경우에만 <html class="fluent"> 가 붙어 적용된다.
// 로그인 전에는 누구인지 알 수 없으므로 브라우저에 저장된 선택(localStorage uiDesign)으로 정한다.
// 로그인 전에는 .css 파일 요청이 로그인 화면으로 돌려보내지므로(middleware) 화면 안에 넣는다.
export const loginFluentScript = "try{if(localStorage.getItem('uiDesign')==='fluent')document.documentElement.classList.add('fluent')}catch(e){}";

const P = 'html.fluent .auth-overlay';
export const loginFluentCss = `
${P} { background: #f5f5f5; color: #242424; font-family: "Segoe UI", Pretendard, "Malgun Gothic", sans-serif; }
${P} .auth-card { max-width: 400px; padding: 32px; border-radius: 8px; box-shadow: 0 0 2px rgba(0,0,0,.12), 0 8px 16px rgba(0,0,0,.14); animation-duration: .15s; }
${P} .auth-header { text-align: left; margin-bottom: 20px; }
${P} .auth-header::before { content: ""; display: block; width: 40px; height: 40px; margin-bottom: 16px; border-radius: 4px; background: #0f6cbd url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3 8 4v10l-8 4-8-4V7zM4 7l8 4 8-4M12 11v10M8 5l8 4"/></svg>')}") center / 24px no-repeat; }
${P} .auth-header h1 { margin: 0 0 4px; font-size: 24px; line-height: 32px; font-weight: 600; color: #242424; }
${P} .auth-header p { font-size: 14px; line-height: 20px; color: #616161; }
${P} .auth-tabs { background: transparent; border-radius: 0; padding: 0; gap: 4px; margin: 0 -12px 20px; }
${P} .auth-tab { flex: none; position: relative; padding: 12px; font-size: 14px; line-height: 20px; font-weight: 400; color: #424242; border-radius: 4px; transition: none; }
${P} .auth-tab::after { content: ""; position: absolute; left: 12px; right: 12px; bottom: 0; height: 3px; border-radius: 2px; }
${P} .auth-tab:hover::after { background: #c7c7c7; }
${P} .auth-tab.active { background: transparent; box-shadow: none; color: #242424; font-weight: 600; }
${P} .auth-tab.active::after { background: #0f6cbd; }
${P} .auth-form-group label { font-size: 14px; line-height: 20px; font-weight: 400; color: #242424; margin-bottom: 4px; }
${P} .auth-form-group input { min-height: 40px; padding: 9px 12px; font-family: inherit; font-size: 14px; line-height: 20px; color: #242424; border: 1px solid #d1d1d1; border-bottom-color: #616161; border-radius: 4px; transition: none; }
${P} .auth-form-group input::placeholder { color: #707070; opacity: 1; }
${P} .auth-form-group input:focus { border-color: #d1d1d1; border-bottom-color: #0f6cbd; box-shadow: inset 0 -1px 0 #0f6cbd; }
${P} .auth-btn { min-height: 40px; padding: 9px 16px; font-family: inherit; font-size: 14px; line-height: 20px; font-weight: 600; background: #0f6cbd; border-radius: 4px; transition: none; }
${P} .auth-btn:hover { background: #115ea3; }
${P} .auth-btn:active { background: #0c3b5e; }
${P} .auth-btn:disabled { background: #f0f0f0; color: #bdbdbd; opacity: 1; }
${P} .auth-tab:focus-visible, ${P} .auth-btn:focus-visible, ${P} .auth-logout-btn:focus-visible { outline: 2px solid #242424; outline-offset: 1px; }
${P} .auth-msg { border-radius: 4px; line-height: 20px; }
${P} .auth-msg.error { background: #fdf3f4; border-color: #eeacb2; color: #b10e1c; }
${P} .auth-msg.success { background: #f1faf1; border-color: #9fd89f; color: #0e700e; }
${P} .auth-msg.info { background: #ebf3fc; border-color: #b4d6fa; color: #115ea3; }
${P} .pending-box { text-align: left; padding: 0; }
${P} .pending-icon { display: none; }
${P} .pending-email { background: #ebf3fc; color: #115ea3; border-radius: 4px; }
${P} .pending-desc { color: #616161; }
${P} .auth-logout-btn { min-height: 32px; padding: 5px 12px; font-family: inherit; font-size: 14px; line-height: 20px; font-weight: 600; background: #fff; color: #242424; border-color: #d1d1d1; border-radius: 4px; }
${P} .auth-logout-btn:hover { background: #f5f5f5; color: #242424; border-color: #c7c7c7; }
`;
