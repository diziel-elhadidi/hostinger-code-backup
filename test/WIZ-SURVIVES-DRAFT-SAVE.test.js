'use strict';
// ============================================================================
// test/WIZ-SURVIVES-DRAFT-SAVE.test.js — ١ يناير ٢٠٢٧
//   عيب محمد: الويزارد بيقفل وهو في خطوة ٣ قبل الإرسال، واللي بيتبقى مسودة ناقصة.
//   الجذر: بعد إنشاء المسودة في آخر خطوة ١ كان بينادي portalRoute() **والمودال مفتوح**،
//   وإعادة رسم الصفحة اللي تحته بتقفل المودال.
//   الحارس: بعد «التالي» من خطوة ١ (بمسودة تنجح)، المودال **لسه مفتوح** والخطوة اتقدمت،
//   ومفيش إعادة راوت اتحصلت.
//   التشغيل: node test/WIZ-SURVIVES-DRAFT-SAVE.test.js
// ============================================================================
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : ''))); };
function need(mod) { try { return require(mod); } catch (e) { console.log('✗ اعتماد التيست مش موجود: ' + mod + ' — شغّل npm i واتأكد من node_modules. الفحص ماتعملش، وده فشل مش نجاح.'); process.exit(1); } }
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { JSDOM } = need('jsdom');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
setTimeout(() => { console.log('HARD TIMEOUT'); process.exit(3); }, 100000);
// أي خطأ غير ملتقط = فشل برسالة واضحة، مش خروج صامت (الخروج الصامت بيخفي التغطية)
process.on('uncaughtException', (e) => { console.log('✗ خطأ غير ملتقط أثناء التشغيل: ' + String((e && e.message) || e)); console.log('WIZ-SURVIVES-DRAFT-SAVE: FAIL'); process.exit(1); });
process.on('unhandledRejection', (e) => { console.log('✗ رفض غير ملتقط أثناء التشغيل: ' + String((e && e.message) || e)); console.log('WIZ-SURVIVES-DRAFT-SAVE: FAIL'); process.exit(1); });

const html = '<!doctype html><html lang="ar" dir="rtl"><body><div id="app"><div id="main"></div></div><div id="toast"></div><div id="sos"></div></body></html>';
const dom = new JSDOM(html, { url: 'https://x.test/#/client', runScripts: 'outside-only', pretendToBeVisual: true });
const W = dom.window;
const calls = [];
const anyUser = new Proxy({ username: 'c1', name: 'C', role: 'client', kind: 'client', must_change: false }, { get: (t2, k) => (k in t2 ? t2[k] : true) });
const ME = new Proxy({ user: anyUser, kind: 'client', settings: { brand_name: 'ديزل', currency: 'EGP' }, lists: new Proxy({}, { get: (t2, k) => (k in t2 ? t2[k] : []) }), attach: { kinds: [] } }, { get: (t2, k) => (k in t2 ? t2[k] : []) });
W.fetch = async (u, o) => {
  const url = String(u); calls.push({ url, method: (o && o.method) || 'GET' });
  let j = { projects: [] };
  if (/\/api\/(me|meta)$/.test(url)) j = ME;
  else if (/portal\/requests\/draft/.test(url)) j = { code: 'ORD-DRAFT-1', status: 'مسودة' };
  return { ok: true, status: 200, headers: { get: () => null }, json: async () => j, text: async () => '{}' };
};
W.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
W.scrollTo = () => { }; W.alert = () => { }; W.print = () => { };
const ctx = dom.getInternalVMContext();
vm.runInContext(SRC, ctx, { filename: 'app.js' });
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'public', 'reqstep.js'), 'utf8'), ctx, { filename: 'reqstep.js' });
const run = (c) => vm.runInContext(c, ctx);

(async () => {
  await run(`(async () => {
    S.meta = S.meta || {}; S.meta.user = { username: 'c1', name: 'C', role: 'client', kind: 'client', must_change: false }; S.meta.settings = { brand_name: 'ديزل', currency: 'EGP' };
    PORTAL.home = { lists: new Proxy({ truck_type_allowed: ['تريلا'], truck_types: ['تريلا'], truck_type_specs: {}, payment_methods: ['نقدي'], calc_units: ['طن'], transport_types: [] }, { get: (t2, k) => (k in t2 ? t2[k] : []) }), places: [] };
    PORTAL.projects = []; PORTAL.reqDraft = { step: 1, cargo: [], w: {}, tf: {} }; PORTAL.reqResume = true;
    await requestForm();
  })()`);
  await new Promise((r) => setTimeout(r, 250));

  // املأ خطوة ١ بالكامل
  const filled = run(`(() => {
    const seg = [...document.querySelectorAll('.dz-s2b')].find((b) => /حجز مسبق/.test(String(b.textContent))); if (seg) seg.click();
    const set = (n, v) => { const e = document.querySelector('[name="' + n + '"]'); if (e) { e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); } };
    set('pickup_date', '2027-02-01'); set('pickup_time', '09:00'); set('deliver_by', '2027-02-03');
    return { pd: (document.querySelector('[name="pickup_date"]') || {}).value, db: (document.querySelector('[name="deliver_by"]') || {}).value };
  })()`);
  t('١) خطوة ١ اتملت', filled.pd === '2027-02-01' && filled.db === '2027-02-03', filled);

  const before = calls.length;
  let after = null, clickErr = '';
  try {
    run(`(() => { try { const acts = document.querySelector('.actions') || document; const b = [...acts.querySelectorAll('button')].find((x) => /التالي/.test(String(x.textContent || ''))); if (b) b.click(); } catch (e) { window.__ce = String(e && e.message); } })()`);
    await new Promise((r) => setTimeout(r, 700));
    after = run(`(() => ({ overlay: !!document.querySelector('.overlay'), stepTitle: String((document.querySelector('.modal h3') || {}).textContent || ''), cerr: String(window.__ce || '') }))()`);
  } catch (e) { clickErr = String(e && e.message); }
  t('١ب) الضغط على «التالي» مامتش بخطأ', !clickErr && after && !after.cerr, { clickErr, after });
  const draftCalls = calls.slice(before).filter((c) => /portal\/requests\/draft/.test(c.url));
  t('٢) المسودة اتعملت على السيرفر', draftCalls.length >= 1, draftCalls);
  t('٣) المودال **لسه مفتوح** بعد حفظ المسودة', !!after && after.overlay === true, after);
  t('٤) الويزارد مكمل مش قافل على «طلباتي»', !!after && after.overlay === true && /طلب نقل جديد/.test(after.stepTitle), after);

  console.log('\nWIZ-SURVIVES-DRAFT-SAVE: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})();
