'use strict';
// ops/smoke.js — اختبار دخان بعد كل نشر، من برّه (٢٢ ديسمبر).
//
// بيشتغل على الموقع الحقيقي عبر HTTP:
//   • كود الرد لـ/api/version · /api/health · / · /staff/ · /client/
//   • دخول حقيقي (لو الإعدادات موجودة) ثم شاشات حرجة
//   • مسارات البوابة الجديدة بتوكن عميل: /api/portal/claims · /api/portal/truck/<code>
//   • **أي رد على /api/* لازم يكون JSON** — صفحة HTML على مسار API = الراوت وقع
//   • بيخرج بكود ١ لو أي فحص فشل، وبيطبع «فشل عند X» بالسطر
//
// الاستخدام:
//   node ops/smoke.js                                   # الفحوص العامة بس
//   node ops/smoke.js --base https://dashboard.diziel.app
//   SMOKE_USER=qa.smoke SMOKE_PASS=... node ops/smoke.js --staff   # + شاشات الموظفين
//   SMOKE_CLIENT=qa.cl SMOKE_CLIENT_PASS=... node ops/smoke.js --portal  # + البوابة
//   node ops/smoke.js --json
//
// ملاحظة أمنية: مفيش أي بيانات دخول في الملف. بتتقرا من البيئة بس.
const BASE = (() => {
  const i = process.argv.indexOf('--base');
  const v = i >= 0 ? process.argv[i + 1] : process.env.SMOKE_BASE;
  return String(v || 'https://dashboard.diziel.app').replace(/\/+$/, '');
})();
const AS_JSON = process.argv.includes('--json');
const WITH_STAFF = process.argv.includes('--staff');
const WITH_PORTAL = process.argv.includes('--portal');
const TIMEOUT = Number(process.env.SMOKE_TIMEOUT_MS || 20000);

// شاشات الموظفين الحرجة: المسار اللي بيقرأه الشاشة
const STAFF_SCREENS = [
  { name: 'العمليات', path: '/api/operations' },
  { name: 'الأسطول', path: '/api/trucks' },
  { name: 'الدفتر', path: '/api/ledger' },
  { name: 'الفواتير', path: '/api/invoices' },
  { name: 'التقارير', path: '/api/reports' },
];
const PORTAL_PATHS = [
  { name: 'البوابة: المطالبات', path: '/api/portal/claims' },
  { name: 'البوابة: شاحنة', path: '/api/portal/truck/' + (process.env.SMOKE_TRUCK || 'TR-1') },
];

const results = [];
function rec(name, ok, detail, ms) { results.push({ name, ok, detail: detail || '', ms: ms || 0 }); }

async function req(pathname, opts) {
  const o = opts || {};
  const t0 = Date.now();
  const ctrl = AbortSignal.timeout(TIMEOUT);
  const r = await fetch(BASE + pathname, {
    method: o.method || 'GET',
    headers: Object.assign({ 'user-agent': 'dz-smoke/1', accept: o.accept || 'application/json, text/html;q=0.9' }, o.headers || {}),
    body: o.body,
    redirect: 'manual',
    signal: ctrl,
  });
  const ct = String(r.headers.get('content-type') || '');
  const text = await r.text();
  return { status: r.status, ct, text, ms: Date.now() - t0, headers: r.headers, setCookie: r.headers.getSetCookie ? r.headers.getSetCookie() : [] };
}

function jsonOk(t) { try { const j = JSON.parse(t); return { ok: true, j }; } catch (e) { return { ok: false }; } }

async function login(user, pass, label) {
  const r = await req('/api/login', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify({ username: user, password: pass }) });
  const p = jsonOk(r.text);
  const cookies = (r.setCookie || []).map((c) => String(c).split(';')[0]).filter(Boolean);
  const okLogin = r.status === 200 && p.ok && cookies.length > 0;
  rec(label + ': دخول', okLogin, 'HTTP ' + r.status + (p.ok ? '' : ' · الرد مش JSON') + (cookies.length ? '' : ' · مفيش كوكي'), r.ms);
  return okLogin ? cookies.join('; ') : null;
}

async function main() {
  // ---- ١) الفحوص العامة ----
  const checks = [
    { name: '/api/version', path: '/api/version', kind: 'json' },
    { name: '/api/health', path: '/api/health', kind: 'json' },
    { name: '/', path: '/', kind: 'html' },
    { name: '/staff/', path: '/staff/', kind: 'html' },
    { name: '/client/', path: '/client/', kind: 'html' },
  ];
  for (const c of checks) {
    try {
      const r = await req(c.path, { accept: c.kind === 'json' ? 'application/json' : 'text/html' });
      const isJson = /json/i.test(r.ct);
      if (c.kind === 'json') {
        const p = jsonOk(r.text);
        const ok = (r.status === 200) && p.ok;
        rec(c.name, ok, 'HTTP ' + r.status + (p.ok ? ' · JSON صالح' : ' · الرد مش JSON: ' + r.text.slice(0, 60).replace(/\s+/g, ' ')), r.ms);
      } else {
        // صفحة = 200 أو تحويل معروف؛ ولو 200 لازم تكون HTML مش JSON خطأ
        const ok = (r.status === 200 && /html/i.test(r.ct)) || (r.status >= 300 && r.status < 400);
        rec(c.name, ok, 'HTTP ' + r.status + ' · ' + (r.ct || 'بدون نوع'), r.ms);
      }
    } catch (e) { rec(c.name, false, 'خطأ شبكة: ' + String((e && e.message) || e).slice(0, 120)); }
  }

  // ---- ٢) شاشات الموظفين ----
  if (WITH_STAFF) {
    const u = process.env.SMOKE_USER, p = process.env.SMOKE_PASS;
    if (!u || !p) { rec('شاشات الموظفين', false, 'SMOKE_USER/SMOKE_PASS مش مضبوطين — استخدم حساب فحص مش أدمن'); }
    else {
      const cookie = await login(u, p, 'موظف');
      if (cookie) {
        for (const s of STAFF_SCREENS) {
          try {
            const r = await req(s.path, { headers: { cookie } });
            const pj = jsonOk(r.text);
            const ok = pj.ok;   // JSON صالح (حتى 403 مقبول: الراوت موجود) — HTML = الراوت وقع
            rec('شاشة: ' + s.name, ok, 'HTTP ' + r.status + (pj.ok ? ' · JSON' : ' · HTML/غير JSON: ' + r.text.slice(0, 60).replace(/\s+/g, ' ')), r.ms);
          } catch (e) { rec('شاشة: ' + s.name, false, 'خطأ شبكة: ' + String((e && e.message) || e).slice(0, 120)); }
        }
      }
    }
  }

  // ---- ٣) البوابة ----
  if (WITH_PORTAL) {
    const u = process.env.SMOKE_CLIENT, p = process.env.SMOKE_CLIENT_PASS;
    if (!u || !p) { rec('البوابة', false, 'SMOKE_CLIENT/SMOKE_CLIENT_PASS مش مضبوطين'); }
    else {
      const cookie = await login(u, p, 'عميل');
      if (cookie) {
        for (const s of PORTAL_PATHS) {
          try {
            const r = await req(s.path, { headers: { cookie } });
            const pj = jsonOk(r.text);
            const ok = pj.ok && r.status !== 404;
            rec(s.name, ok, 'HTTP ' + r.status + (pj.ok ? ' · JSON' : ' · HTML/غير JSON'), r.ms);
          } catch (e) { rec(s.name, false, 'خطأ شبكة: ' + String((e && e.message) || e).slice(0, 120)); }
        }
      }
    }
  }

  // ---- التقرير ----
  const failed = results.filter((x) => !x.ok);
  if (AS_JSON) console.log(JSON.stringify({ base: BASE, at: new Date().toISOString(), passed: results.length - failed.length, failed: failed.length, results }, null, 2));
  else {
    console.log('اختبار الدخان — ' + BASE);
    for (const r of results) console.log((r.ok ? '✓ ' : '✗ ') + r.name + ' — ' + r.detail + (r.ms ? ' (' + r.ms + 'ms)' : ''));
    console.log('\nعدّى ' + (results.length - failed.length) + ' من ' + results.length);
    if (failed.length) { console.log('فشل عند: ' + failed.map((x) => x.name).join(' · ')); }
  }
  process.exit(failed.length ? 1 : 0);
}

main().catch((e) => { console.error('فشل عند: تشغيل الفحص — ' + String((e && e.message) || e)); process.exit(1); });
