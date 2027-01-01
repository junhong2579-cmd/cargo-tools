import fs from 'fs';
import path from 'path';
import { createServerClient } from '@supabase/ssr';

export async function getServerSideProps(context) {
  const { req, res } = context;

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll() {
          return req.cookies ? Object.entries(req.cookies).map(([name, value]) => ({ name, value })) : [];
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) => {
            res.setHeader('Set-Cookie', `${name}=${value}; Path=/; HttpOnly; SameSite=Lax`);
          });
        },
      },
    }
  );

  const { data: { session } } = await supabase.auth.getSession();
  const user = session?.user || (await supabase.auth.getUser()).data.user;

  // 1. 미로그인 시 로그인 페이지로 즉시 리다이렉트
  if (!user) {
    return {
      redirect: {
        destination: '/login',
        permanent: false,
      },
    };
  }

  // 1-1. 3시간 비활동/미접속 검증 (마지막 활동으로부터 3시간 초과 시 로그아웃)
  const THREE_HOURS_MS = 3 * 60 * 60 * 1000;
  const lastActiveCookie = req.cookies ? req.cookies['cargo_last_active'] : null;
  if (lastActiveCookie) {
    const lastActiveTime = parseInt(lastActiveCookie, 10);
    if (!isNaN(lastActiveTime) && (Date.now() - lastActiveTime > THREE_HOURS_MS)) {
      try {
        await supabase.auth.signOut();
      } catch (e) {}

      // 타임아웃 쿠키 제거
      res.setHeader('Set-Cookie', 'cargo_last_active=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT');
      return {
        redirect: {
          destination: '/login?reason=timeout',
          permanent: false,
        },
      };
    }
  }

  // 2. 승인 여부 확인
  const isManager = user.email && user.email.toLowerCase() === 'junhong2579@gmail.com';
  let isApproved = isManager;

  if (!isApproved) {
    const { data: profile } = await supabase
      .from('profiles')
      .select('is_approved')
      .eq('id', user.id)
      .single();

    if (profile && profile.is_approved === true) {
      isApproved = true;
    }
  }

  if (!isApproved) {
    return {
      redirect: {
        destination: '/login?status=pending',
        permanent: false,
      },
    };
  }

  // 3. 승인된 사용자에게만 서버 비공개 파일(cargo-tool.html)을 직접 응답 전송!
  try {
    const filePath = path.join(process.cwd(), 'private', 'cargo-tool.html');
    let htmlContent = fs.readFileSync(filePath, 'utf8');
    htmlContent = htmlContent.replace('__USER_EMAIL__', user.email || '팀원');

    if (session && session.access_token) {
      const tokensPayload = JSON.stringify({
        access_token: session.access_token,
        refresh_token: session.refresh_token
      });
      htmlContent = htmlContent.replace('__SERVER_SESSION_TOKENS__', tokensPayload);
    } else {
      htmlContent = htmlContent.replace('__SERVER_SESSION_TOKENS__', 'null');
    }

    // Fluent 2 디자인 전환 (시험 중): 관리자에게만 스타일 · 전환 버튼을 끼워 넣는다. 실패해도 원래 화면은 그대로 나간다
    if (isManager) {
      try {
        const css = fs.readFileSync(path.join(process.cwd(), 'private', 'theme-fluent.css'), 'utf8');
        const js = fs.readFileSync(path.join(process.cwd(), 'private', 'theme-fluent.js'), 'utf8');
        htmlContent = htmlContent.replace('</head>', () => `<style id="fluentTheme" media="not all">\n${css}\n</style>\n<script>\n${js}\n</script>\n</head>`);
      } catch (e) {
        console.error('Fluent theme skipped:', e);
      }
    }

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.write(htmlContent);
    res.end();
  } catch (err) {
    console.error('Error reading cargo-tool.html:', err);
    res.statusCode = 500;
    res.end('Internal Server Error');
  }

  return { props: {} };
}

export default function IndexPage() {
  // 서버에서 직접 HTML 스트림을 응답하므로 클라이언트 컴포넌트는 비어있음
  return null;
}
