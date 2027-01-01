'use strict';
// ============================================================================
// test/CREDIT-LIMITS-SCREEN-BEHAVIOUR-0101.test.js — ١ يناير ٢٠٢٧
//   فحص سلوكي لشاشة حدود الائتمان (#/creditlimits) — CREDIT-LIMIT-PER-CLIENT-DEFAULT-ZERO.
//   بيشغّل pageCreditLimits() الحقيقية في jsdom وبيتعامل معاها بضغطات، ويراقب الـfetch نفسه:
//   القايمة · المديونية · الحالة · زر «عدّل الحد» (أدمن) · الحفظ POST · سجل التغييرات.
//   التشغيل: node test/CREDIT-LIMITS-SCREEN-BEHAVIOUR-0101.test.js
// ============================================================================
function need(mod) {
  try { return require(mod); }
  catch (e) {
    console.log('✗ اعتماد التيست مش موجود: ' + mod + ' — شغّل `npm i ' + String(mod).replace(/^\.\.\//, '') + '` أو اتأكد إن node_modules موجودة. الفحص **ماتعملش**، وده فشل مش نجاح.');
    process.exit(1);
  }
}
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { JSDOM } = need('jsdom');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 300) : '')); } };
setTimeout(() => { console.log('HARD TIMEOUT'); process.exit(3); }, 100000);

const ROWS = [
  { code: 'CL-1', name: 'شركة موثوقة', type: 'عميل مباشر', limit: 50000, days: 30, balance: 12000, owing: 12000, commitment: 0, debt_source: 'gate', status: 'داخل الحد', set_by: 'admin', set_at: '2026-12-20T10:00:00Z', set_from: 0, set_to: 50000, set_note: 'موثقة' },
  { code: 'CL-2', name: 'عميل جديد', type: 'عميل مباشر', limit: 0, days: 0, balance: 0, owing: 0, commitment: 0, debt_source: 'gate', status: 'بدون حد', set_by: null, set_at: null },
  { code: 'CL-3', name: 'عميل متجاوز', type: 'عميل مباشر', limit: 1000, days: 0, balance: 9000, owing: 9000, commitment: 500, debt_source: 'gate', status: 'تجاوز', set_by: 'admin', set_at: '2026-12-21T10:00:00Z' },
];
const HIST = [
  { id: 3, at: '2026-12-21T10:00:00Z', by: 'admin', action: 'credit_limit_set', field: 'credit_limit', from: 50000, to: 1000, note: 'خفض بعد تأخر سداد' },
  { id: 2, at: '2026-12-20T10:00:00Z', by: 'admin', action: 'credit_limit_set', field: 'credit_days', from: 0, to: 30, note: null },
  { id: 1, at: '2026-12-20T10:00:00Z', by: 'admin', action: 'credit_limit_set', field: 'credit_limit', from: 0, to: 50000, note: 'موثقة' },
];

const html = '<!doctype html><html lang="ar" dir="rtl"><body><div id="app"><div id="main"></div></div><div id="toast"></div><div id="sos"></div></body></html>';
const dom = new JSDOM(html, { url: 'https://x.test/#/creditlimits', runScripts: 'outside-only', pretendToBeVisual: true });
const W = dom.window; const calls = [];
W.fetch = async (u, o) => {
  const url = String(u); calls.push({ url, method: (o && o.method) || 'GET', body: o && o.body });
  const FALSY = new Set(['applicant', 'driver', 'agent', 'portal', 'must_change', 'reviewer', 'read_only', 'demo']);
  const anyUser = new Proxy({ username: 'a1', name: 'مدير', role: 'admin', must_change: false, applicant: false, driver: false, agent: false, portal: false }, { get: (t, k) => (k in t ? t[k] : (FALSY.has(k) ? false : true)) });
  const ME = new Proxy({ user: anyUser, settings: { brand_name: 'ديزل', company_name: 'ديزل', currency: 'EGP' }, lists: {} }, { get: (t, k) => (k in t ? t[k] : {}) });
  let json = {};
  if (/\/api\/me$/.test(url) || /\/api\/meta$/.test(url)) json = ME;
  else if (/\/api\/credit-limits\/history/.test(url)) json = { client: 'CL-3', name: 'عميل متجاوز', rows: HIST };
  else if (/\/api\/credit-limits\/set$/.test(url)) json = { ok: true, client: 'CL-2', changed: true, before: 0, after: 25000, days: 0 };
  else if (/\/api\/credit-limits$/.test(url)) json = { rows: ROWS, totals: { clients: 3, with_limit: 2, no_limit: 1, over: 1 }, can_write: true, note: '' };
  return { ok: true, status: 200, headers: { get: () => null }, json: async () => json, text: async () => JSON.stringify(json) };
};
W.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
W.scrollTo = () => { }; W.alert = () => { }; W.print = () => { };
const ctx = dom.getInternalVMContext();
vm.runInContext(SRC, ctx, { filename: 'app.js' });
const run = (c) => vm.runInContext(c, ctx);

(async () => {
  await new Promise((r) => setTimeout(r, 600));
  try {
    run(`S.meta = S.meta || {}; S.meta.user = { username: 'a1', name: 'مدير', role: 'admin', must_change: false, applicant: false, driver: false, agent: false, portal: false }; S.meta.lists = S.meta.lists || {}; S.meta.settings = Object.assign({ brand_name: 'ديزل', company_name: 'ديزل', currency: 'EGP' }, S.meta.settings || {}); S.me = S.meta.user; window.__m = document.createElement('div'); document.body.append(window.__m);`);
    await run(`(async () => { await pageCreditLimits(window.__m); })()`);
  } catch (e) { console.log('boot: ' + (e && e.message)); }
  await new Promise((r) => setTimeout(r, 300));

  const txt = () => run(`String((window.__m || document.body).textContent || '')`);
  ok(calls.some((c) => /\/api\/credit-limits$/.test(c.url)), '١) الشاشة بتقرا من /api/credit-limits', calls.map((c) => c.url).slice(0, 4));
  const shown = txt();
  ok(shown.indexOf('حدود الائتمان') >= 0, '٢) عنوان الشاشة ظاهر', shown.slice(0, 160));
  ok(shown.indexOf('شركة موثوقة') >= 0 && shown.indexOf('عميل متجاوز') >= 0, '٣) صفوف العملاء ظاهرة', shown.slice(0, 300));
  ok(shown.indexOf('تجاوز') >= 0 && shown.indexOf('بدون حد') >= 0, '٤) الحالة ظاهرة (تجاوز / بدون حد)', shown.slice(0, 400));
  ok(shown.indexOf('9,000') >= 0 || shown.indexOf('٩') >= 0, '٥) المديونية ظاهرة', shown.slice(0, 400));
  ok(shown.indexOf('الافتراضي صفر') >= 0, '٦) قاعدة الافتراضي صفر مكتوبة على الشاشة', shown.slice(0, 500));

  const btns = run(`[...window.__m.querySelectorAll('button')].map((b) => String(b.textContent || '').trim())`);
  ok(btns.filter((x) => x === 'عدّل الحد').length === 3, '٧) زر «عدّل الحد» لكل صف (أدمن)', btns.slice(0, 12));
  ok(btns.filter((x) => x === 'السجل').length === 3, '٨) زر «السجل» لكل صف', btns.slice(0, 12));

  // فتح سجل CL-3
  const openedHist = await run(`(async () => {
    const rows = [...window.__m.querySelectorAll('tbody tr')];
    const row = rows.find((r) => /عميل متجاوز/.test(String(r.textContent || '')));
    if (!row) return false;
    const b = [...row.querySelectorAll('button')].find((x) => /السجل/.test(String(x.textContent || '')));
    if (!b) return false; b.click(); return true;
  })()`);
  await new Promise((r) => setTimeout(r, 400));
  ok(openedHist, '٩) ضغط «السجل» فتح النافذة');
  ok(calls.some((c) => /credit-limits\/history\?client=CL-3/.test(c.url)), '١٠) السجل بيقرا من /api/credit-limits/history للعميل الصح', calls.map((c) => c.url).slice(-3));
  const modalTxt = () => run(`String((document.querySelector('.modal') || document.body).textContent || '')`);
  const mt = modalTxt();
  ok(mt.indexOf('سجل تغييرات الحد') >= 0, '١١) عنوان السجل ظاهر', mt.slice(0, 160));
  ok(mt.indexOf('خفض بعد تأخر سداد') >= 0 && mt.indexOf('admin') >= 0, '١٢) السطر فيه السبب ومين غيّر', mt.slice(0, 400));

  // اقفل النافذة وافتح تعديل الحد لصف CL-2
  run(`closeModal()`);
  const openedSet = await run(`(async () => {
    const rows = [...window.__m.querySelectorAll('tbody tr')];
    const row = rows.find((r) => /عميل جديد/.test(String(r.textContent || '')));
    if (!row) return false;
    const b = [...row.querySelectorAll('button')].find((x) => /عدّل الحد/.test(String(x.textContent || '')));
    if (!b) return false; b.click(); return true;
  })()`);
  await new Promise((r) => setTimeout(r, 300));
  ok(openedSet, '١٣) ضغط «عدّل الحد» فتح نافذة التعديل');
  const saved = await run(`(async () => {
    const ins = [...document.querySelectorAll('.modal input')];
    const lim = ins.find((i) => i.type === 'number'); if (lim) lim.value = '25000';
    const note = ins.find((i) => i.type !== 'number' && i.tagName === 'INPUT'); if (note) note.value = 'موثقة';
    const b = [...document.querySelectorAll('.modal button')].find((x) => /حفظ الحد/.test(String(x.textContent || '')));
    if (!b) return false; b.click(); return true;
  })()`);
  await new Promise((r) => setTimeout(r, 500));
  const post = calls.find((c) => /credit-limits\/set$/.test(c.url));
  ok(saved, '١٤) زر «حفظ الحد» موجود ومضغوط');
  ok(!!post && post.method === 'POST', '١٥) الحفظ بعت POST لـ credit-limits/set', post && post.url);
  ok(!!post && /"client":"CL-2"/.test(String(post.body || '')) && /"limit":25000/.test(String(post.body || '')), '١٦) جسم الطلب فيه العميل والحد الجديد', post && String(post.body).slice(0, 200));
  const after = calls.filter((c) => /\/api\/credit-limits$/.test(c.url)).length;
  ok(after >= 2, '١٧) الشاشة بتتحدّث بعد الحفظ (قراءة تانية)', after);

  console.log('\nCREDIT-LIMITS-SCREEN-BEHAVIOUR: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})();
