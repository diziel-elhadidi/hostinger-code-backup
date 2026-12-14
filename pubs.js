'use strict';
// 2026-12-14 (طلب محمد عبر Main): بنية موحّدة للصفحات العامة بلغتين — إنجليزي افتراضي وعربي بزرار، والاتجاه يتقلب، والاختيار يتحفظ.
// الاستخدام في أي صفحة عامة: const P = require('./pubs'); const L = P.pickLang(req); P.shell({ lang: L.lang, title, desc, body, css, footer });
const LANGS = ['en', 'ar'];
const DIR = { en: 'ltr', ar: 'rtl' };
const COOKIE = 'dz_lang';

function pickLang(req) {
  let lang = null; let setCookie = null;
  try {
    const u = new URL(req.url, 'http://x');
    const q = String(u.searchParams.get('lang') || '').toLowerCase();
    if (LANGS.includes(q)) { lang = q; setCookie = COOKIE + '=' + q + '; Path=/; Max-Age=31536000; SameSite=Lax'; }
  } catch (e) {}
  if (!lang) { const m = String(req.headers.cookie || '').match(new RegExp('(?:^|;\\s*)' + COOKIE + '=(en|ar)')); if (m) lang = m[1]; }
  return { lang: lang || 'en', setCookie, fresh: !lang };
}

function toggleHref(req, lang) {
  const other = lang === 'ar' ? 'en' : 'ar';
  let p = '/'; try { p = new URL(req.url, 'http://x').pathname || '/'; } catch (e) {}
  return p + '?lang=' + other;
}

function shell(o) {
  const lang = LANGS.includes(o.lang) ? o.lang : 'en';
  const dir = DIR[lang];
  const css = o.css || '';
  return '<!doctype html><html lang="' + lang + '" dir="' + dir + '"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<title>' + String(o.title || 'Diziel') + '</title>' +
    (o.desc ? '<meta name="description" content="' + String(o.desc).replace(/"/g, '&quot;') + '">' : '') +
    '<style>' + css + '</style></head><body><div class="wrap">' +
    '<div class="top"><a class="brand" href="/">ديزل <span>Diziel</span></a>' +
    '<div class="nav"><a class="lang" href="' + String(o.siteHref || '/') + '">' + (o.siteLabel || '') + '</a>' +
    '<a class="lang" href="' + toggleHref(o.req || { url: '/' }, lang) + '" data-dz-lang="' + (lang === 'ar' ? 'en' : 'ar') + '">' + (o.toggleLabel || '') + '</a></div></div>' +
    String(o.body || '') +
    (o.footer ? '<footer>' + String(o.footer) + '</footer>' : '') +
    '</div><script>(function(){try{var a=document.querySelector("[data-dz-lang]");if(!a)return;' +
    'a.addEventListener("click",function(){try{localStorage.setItem("dz_lang",a.getAttribute("data-dz-lang"))}catch(e){}});' +
    'var s=localStorage.getItem("dz_lang");var cur=document.documentElement.lang;' +
    'if(s&&s!==cur&&!location.search){location.replace(location.pathname+"?lang="+s)}}catch(e){}})();</script></body></html>';
}

const BASE_CSS = ':root{--ink:#15181a;--muted:#5a6166;--rule:#e3e2dc;--panel:#faf8f2;--accent:#9a6f14;--link:#0f4f47}' +
  '*{box-sizing:border-box}body{margin:0;background:#fff;color:var(--ink);font-family:"Noto Sans Arabic","Segoe UI",Tahoma,Arial,sans-serif;font-size:17px;line-height:1.85}' +
  '.wrap{max-width:900px;margin:0 auto;padding:28px 20px 72px}' +
  '.top{display:flex;align-items:center;justify-content:space-between;gap:16px;padding-bottom:18px;border-bottom:1px solid var(--rule);flex-wrap:wrap}' +
  '.brand{font-size:20px;font-weight:700;color:var(--ink);text-decoration:none}.brand span{color:var(--accent)}' +
  '.nav{display:flex;gap:8px;align-items:center}' +
  '.lang{font-size:14px;color:var(--link);text-decoration:none;border:1px solid var(--rule);border-radius:999px;padding:6px 14px;white-space:nowrap}' +
  '.lang:hover{border-color:var(--link)}' +
  'h1{font-size:30px;line-height:1.35;margin:30px 0 4px}.lead{color:var(--muted);margin:0 0 26px;font-size:16px}' +
  '.card{border:1px solid var(--rule);border-radius:16px;padding:20px 22px;margin:0 0 18px;background:#fff}' +
  '.hd{display:flex;gap:14px;align-items:flex-start}.hd img{border-radius:14px;flex:none}.hd h2{margin:0;font-size:20px}.blurb{margin:2px 0 0;color:var(--muted);font-size:14.5px}' +
  'dl.facts{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px 18px;background:var(--panel);border:1px solid var(--rule);border-radius:14px;padding:14px 18px;margin:14px 0}' +
  'dl.facts div{margin:0}dl.facts dt{color:var(--muted);font-size:13px;margin:0}dl.facts dd{margin:0;font-size:16px;font-weight:600}' +
  '.btn{display:inline-block;background:var(--link);color:#fff;text-decoration:none;border-radius:12px;padding:12px 26px;font-weight:700}' +
  '.btn:hover{background:#0b3d37}.muted{color:var(--muted);font-weight:400}.note{color:var(--muted);font-size:14px;margin:10px 0 0}' +
  '.prev{margin:14px 0 0;border-top:1px solid var(--rule);padding-top:12px}.prev summary{cursor:pointer;color:var(--link);font-size:15px;font-weight:600}' +
  '.prev ul{list-style:none;margin:10px 0 0;padding:0}.prev li{padding:6px 0;font-size:15px}.prev a{color:var(--ink)}.empty{color:var(--muted);margin:14px 0 0}' +
  'footer{margin-top:30px;color:var(--muted);font-size:13.5px;border-top:1px solid var(--rule);padding-top:14px}' +
  '@media(max-width:560px){dl.facts{grid-template-columns:1fr 1fr}}';

module.exports = { pickLang, shell, toggleHref, BASE_CSS, LANGS, DIR };
