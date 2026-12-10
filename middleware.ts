/**
 * Vercel Routing Middleware: username / password gate for the whole site
 * (pages, scripts and data files). Runs on the server before any file is
 * served, so nothing is delivered to a visitor who has not signed in.
 *
 * Credentials:
 *   - Set AUTH_USERNAME and AUTH_PASSWORD in Vercel → Settings → Environment
 *     Variables to choose your own (recommended; redeploy afterwards).
 *   - Without them, the built-in account is used. Only a double SHA-256 hash
 *     of it is stored here, never the password itself.
 */
import { next } from '@vercel/functions/middleware';

export const config = { matcher: '/:path*' };

const SALT = 'iug-v1';
// sha256(sha256(`${SALT}:${username}:${password}`)) of the built-in account
const DEFAULT_CHECK = '2477da99f086d6cd62024f4e136c83eefd8359513efa73ce1827d5b027b12e63';
const COOKIE = 'iug_session';
const MAX_AGE = 60 * 60 * 24 * 7; // 7 days

async function sha256(s: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function expectedCheck(): Promise<string> {
  const u = process.env.AUTH_USERNAME;
  const p = process.env.AUTH_PASSWORD;
  if (u && p) return sha256(await sha256(`${SALT}:${u}:${p}`));
  return DEFAULT_CHECK;
}

function getCookie(req: Request, name: string): string | null {
  const raw = req.headers.get('cookie') ?? '';
  for (const part of raw.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return null;
}

function safeNext(n: string | null): string {
  return n && n.startsWith('/') && !n.startsWith('//') && !n.startsWith('/__auth') ? n : '/';
}

export default async function middleware(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const check = await expectedCheck();

  if (url.pathname === '/__auth/logout') {
    return new Response(null, {
      status: 303,
      headers: { Location: '/', 'Set-Cookie': `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`, 'Cache-Control': 'no-store' },
    });
  }

  if (url.pathname === '/__auth/login' && req.method === 'POST') {
    const form = await req.formData();
    const user = String(form.get('username') ?? '').trim();
    const pass = String(form.get('password') ?? '');
    const lang = form.get('lang') === 'en' ? 'en' : 'tr';
    const dest = safeNext(String(form.get('next') ?? '/'));
    const token = await sha256(`${SALT}:${user}:${pass}`);
    if ((await sha256(token)) === check) {
      return new Response(null, {
        status: 303,
        headers: {
          Location: dest,
          'Set-Cookie': `${COOKIE}=${token}; Path=/; Max-Age=${MAX_AGE}; HttpOnly; Secure; SameSite=Lax`,
          'Cache-Control': 'no-store',
        },
      });
    }
    await new Promise((r) => setTimeout(r, 700)); // slow down guessing
    return loginPage(dest, lang, true, user);
  }

  const token = getCookie(req, COOKIE);
  if (token && (await sha256(token)) === check) return next();

  const accept = req.headers.get('accept') ?? '';
  const isPage = req.method === 'GET' && (accept.includes('text/html') || url.pathname === '/' || url.pathname.endsWith('.html'));
  if (!isPage) return new Response('Unauthorized', { status: 401, headers: { 'Cache-Control': 'no-store' } });
  const lang = url.searchParams.get('lang') === 'en' ? 'en' : 'tr';
  return loginPage(url.pathname + url.search, lang, false, '');
}

const TXT = {
  tr: {
    title: 'Giriş yap',
    lead: 'Kentsel ısı örüntüleri ve yeşillendirme öncelikleri için mekânsal karar destek sistemi.',
    user: 'Kullanıcı adı',
    pass: 'Şifre',
    btn: 'Giriş yap',
    err: 'Kullanıcı adı veya şifre hatalı.',
    show: 'Göster',
    sub: 'Kentsel Isı Örüntülerinin İncelenmesi ve Yeşillendirme Önceliklerinin Belirlenmesi',
    f1: '39 ilçe',
    f2: 'LST · Gi* sıcak noktalar',
    f3: 'AHP · CRITIC · Entropi',
    other: 'English',
    note: 'Bu sistem yalnızca yetkili kullanıcılar içindir.',
  },
  en: {
    title: 'Sign in',
    lead: 'Spatial decision support system for urban heat patterns and urban greening priorities.',
    user: 'Username',
    pass: 'Password',
    btn: 'Sign in',
    err: 'Incorrect username or password.',
    show: 'Show',
    sub: 'Assessing Urban Heat Patterns and Identifying Priorities for Urban Greening',
    f1: '39 districts',
    f2: 'LST · Gi* hotspots',
    f3: 'AHP · CRITIC · Entropy',
    other: 'Türkçe',
    note: 'This system is for authorised users only.',
  },
};

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

function loginPage(dest: string, lang: 'tr' | 'en', error: boolean, user: string): Response {
  const t = TXT[lang];
  const other = lang === 'tr' ? 'en' : 'tr';
  const html = `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex">
<meta name="theme-color" content="#163D32">
<title>Istanbul Urban Greening · ${t.title}</title>
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><circle cx='16' cy='16' r='14' fill='%23163D32'/><path d='M16 7c-5 5-6 11-1 17 5-5 6-12 1-17z' fill='%23A8C3A0'/></svg>">
<style>
*{box-sizing:border-box}
html,body{margin:0;height:100%}
body{font-family:'Inter',ui-sans-serif,system-ui,-apple-system,'Segoe UI',Roboto,Arial,sans-serif;color:#17231E;background:#F7F9F6;-webkit-font-smoothing:antialiased}
.wrap{min-height:100%;display:grid;grid-template-columns:minmax(0,1.1fr) minmax(380px,1fr)}
.hero{position:relative;overflow:hidden;background:#163D32;color:#fff;padding:48px 56px;display:flex;flex-direction:column;justify-content:space-between}
.hero svg.bg{position:absolute;inset:0;width:100%;height:100%;opacity:.16}
.brand{display:flex;align-items:center;gap:12px;position:relative;font-weight:700;font-size:17px;letter-spacing:-.1px}
.hero h1{position:relative;font-size:clamp(26px,3vw,38px);line-height:1.15;letter-spacing:-.6px;margin:0 0 14px;max-width:520px}
.hero p{position:relative;color:#CFDDD3;max-width:470px;line-height:1.55;margin:0;font-size:15px}
.chips{position:relative;display:flex;flex-wrap:wrap;gap:8px;margin-top:26px}
.chips span{border:1px solid rgba(168,195,160,.35);background:rgba(255,255,255,.06);border-radius:99px;padding:6px 12px;font-size:12.5px;color:#E3ECE5}
.hero small{position:relative;color:#9DB5A6;font-size:12px}
.panel{display:flex;align-items:center;justify-content:center;padding:40px 24px}
.card{width:100%;max-width:380px}
.card h2{font-size:26px;letter-spacing:-.4px;margin:0 0 6px;color:#163D32}
.card .lead{color:#64748B;margin:0 0 26px;font-size:14px;line-height:1.5}
label{display:block;font-size:12.5px;font-weight:600;margin:0 0 6px;color:#334155}
.field{position:relative;margin-bottom:16px}
input{width:100%;font:inherit;font-size:15px;padding:12px 14px;border:1px solid #D7E0DA;border-radius:10px;background:#fff;color:#17231E;transition:border-color .15s,box-shadow .15s}
input:focus{outline:none;border-color:#163D32;box-shadow:0 0 0 4px rgba(22,61,50,.10)}
.pw input{padding-right:72px}
.toggle{position:absolute;right:8px;top:50%;transform:translateY(-50%);border:0;background:#EEF4EC;color:#163D32;font:inherit;font-size:12px;font-weight:600;padding:6px 10px;border-radius:7px;cursor:pointer}
button.submit{width:100%;margin-top:6px;border:0;border-radius:10px;padding:13px;font:inherit;font-size:15px;font-weight:600;color:#fff;background:#163D32;cursor:pointer;box-shadow:0 6px 16px rgba(22,61,50,.22);transition:background .15s,transform .05s}
button.submit:hover{background:#1F4D40}
button.submit:active{transform:translateY(1px)}
.err{display:flex;gap:8px;align-items:center;background:#FBEFEE;color:#8A2121;border:1px solid #F1C9C8;border-radius:10px;padding:10px 12px;font-size:13.5px;margin-bottom:16px}
.foot{display:flex;justify-content:space-between;align-items:center;margin-top:26px;color:#64748B;font-size:12.5px}
.foot a{color:#163D32;font-weight:600;text-decoration:none}
@media (max-width:860px){
  .wrap{grid-template-columns:1fr;grid-template-rows:auto 1fr}
  .hero{padding:28px 22px 26px;padding-top:calc(28px + env(safe-area-inset-top))}
  .hero h1{font-size:23px;margin-top:22px}
  .hero p{font-size:13.5px}
  .chips{margin-top:16px}
  .hero small{display:none}
  .panel{align-items:flex-start;padding:28px 22px 40px}
  .card h2{font-size:22px}
}
</style>
</head>
<body>
<div class="wrap">
  <section class="hero">
    <svg class="bg" viewBox="0 0 600 600" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <g fill="none" stroke="#A8C3A0" stroke-width="1">
        ${Array.from({ length: 14 }, (_, i) => `<path d="M-50 ${60 + i * 40} C 150 ${20 + i * 40}, 300 ${110 + i * 40}, 650 ${40 + i * 40}"/>`).join('')}
      </g>
    </svg>
    <div class="brand">
      <svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true"><circle cx="16" cy="16" r="15" fill="#0E2A22" stroke="rgba(168,195,160,.4)"/><path d="M16 6c-5.5 5.5-6.5 12-1 18.5 5.5-5.5 6.5-12.5 1-18.5z" fill="#A8C3A0"/></svg>
      Istanbul Urban Greening
    </div>
    <div>
      <h1>${t.sub}</h1>
      <p>${t.lead}</p>
      <div class="chips"><span>${t.f1}</span><span>${t.f2}</span><span>${t.f3}</span></div>
    </div>
    <small>© OpenStreetMap · Esri · TÜİK · GHS-POP · Landsat/GEE</small>
  </section>
  <section class="panel">
    <form class="card" method="post" action="/__auth/login" autocomplete="on">
      <h2>${t.title}</h2>
      <p class="lead">${t.note}</p>
      ${error ? `<div class="err" role="alert">⚠ ${t.err}</div>` : ''}
      <input type="hidden" name="next" value="${esc(dest)}">
      <input type="hidden" name="lang" value="${lang}">
      <div class="field">
        <label for="u">${t.user}</label>
        <input id="u" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" required value="${esc(user)}" ${error || !user ? 'autofocus' : ''}>
      </div>
      <div class="field pw">
        <label for="p">${t.pass}</label>
        <div style="position:relative">
          <input id="p" name="password" type="password" autocomplete="current-password" required>
          <button type="button" class="toggle" onclick="var p=document.getElementById('p');p.type=p.type==='password'?'text':'password'">${t.show}</button>
        </div>
      </div>
      <button class="submit" type="submit">${t.btn}</button>
      <div class="foot"><span>Istanbul Urban Greening</span><a href="?lang=${other}">${t.other}</a></div>
    </form>
  </section>
</div>
</body>
</html>`;
  return new Response(html, {
    status: error ? 401 : 200,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' },
  });
}
