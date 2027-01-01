'use strict';
// ============================================================================
// test/WIZ-MISSING-FIELD-NOT-MARKED-ALL-STEPS.test.js — ١ يناير ٢٠٢٧ (أمر main)
//   «التالي» كان بيكتب «لازم تكمل» من غير ما يعلّم الحقل الناقص. الإصلاح اتعمل في next()،
//   والحارس ده بيثبت إن العلامة **بتوصل في كل خطوة** — تيست مستقل لكل خطوة، مش واحد عام.
//   كل حالة بتفتح المودال على خطوتها، تدوس «التالي» من غير تعبئة، وتقرا:
//   في حقل معلَّم؟ والرسالة سمّت الحقل؟
//   التشغيل: node test/WIZ-MISSING-FIELD-NOT-MARKED-ALL-STEPS.test.js
// ============================================================================
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : ''))); };
function need(mod) { try { return require(mod); } catch (e) { console.log('✗ اعتماد التيست مش موجود: ' + mod + ' — شغّل npm i واتأكد من node_modules. الفحص ماتعملش، وده فشل مش نجاح.'); process.exit(1); } }
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { JSDOM } = need('jsdom');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
setTimeout(() => { console.log('HARD TIMEOUT'); process.exit(3); }, 100000);

const html = '<!doctype html><html lang="ar" dir="rtl"><body><div id="app"><div id="main"></div></div><div id="toast"></div><div id="sos"></div></body></html>';
async function boot(step, withReqStep) {
  const dom = new JSDOM(html, { url: 'https://x.test/#/client', runScripts: 'outside-only', pretendToBeVisual: true });
  const W = dom.window;
  const anyUser = new Proxy({ username: 'c1', name: 'C', role: 'client', kind: 'client', must_change: false }, { get: (t2, k) => (k in t2 ? t2[k] : true) });
  const ME = new Proxy({ user: anyUser, kind: 'client', settings: { brand_name: 'ديزل', currency: 'EGP' }, lists: new Proxy({}, { get: (t2, k) => (k in t2 ? t2[k] : []) }), attach: { kinds: [] } }, { get: (t2, k) => (k in t2 ? t2[k] : []) });
  W.fetch = async (u) => { const url = String(u); const j = /\/api\/(me|meta)$/.test(url) ? ME : { projects: [] }; return { ok: true, status: 200, headers: { get: () => null }, json: async () => j, text: async () => '{}' }; };
  W.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
  W.scrollTo = () => { }; W.alert = () => { }; W.print = () => { };
  const ctx = dom.getInternalVMContext();
  vm.runInContext(SRC, ctx, { filename: 'app.js' });
  if (withReqStep) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'public', 'reqstep.js'), 'utf8'), ctx, { filename: 'reqstep.js' });
  const run = (c) => vm.runInContext(c, ctx);
  await run(`(async () => {
    S.meta = S.meta || {}; S.meta.user = { username: 'c1', name: 'C', role: 'client', kind: 'client', must_change: false }; S.meta.settings = { brand_name: 'ديزل', currency: 'EGP' };
    PORTAL.home = { perms: new Proxy({ request: true, map: true, price: true }, { get: (t2, k) => (k in t2 ? t2[k] : true) }), settings: {}, account: { balance: 0 }, requests: [], shipments: [], summary: {}, lists: new Proxy({ truck_type_allowed: ['تريلا'], truck_types: ['تريلا'], truck_type_specs: {}, payment_methods: ['نقدي'], calc_units: ['طن'], transport_types: [] }, { get: (t2, k) => (k in t2 ? t2[k] : []) }), places: [] };
    PORTAL.projects = []; PORTAL.reqDraft = { step: ${step}, cargo: [], w: {}, tf: {} }; PORTAL.reqResume = true;
    await requestForm();
  })()`);
  await new Promise((r) => setTimeout(r, 250));
  return run;
}
const clickNext = (run) => run(`(() => { const acts = document.querySelector('.actions') || document; const b = [...acts.querySelectorAll('button')].find((x) => /التالي/.test(String(x.textContent || ''))); if (!b) return 'no-btn'; b.click(); return 'ok'; })()`);
const state = (run) => run(`(() => ({
  marks: document.querySelectorAll('[data-miss="1"]').length,
  markIcons: document.querySelectorAll('.dz-miss-mark').length,
  markedNames: [...document.querySelectorAll('[data-miss="1"]')].map((e) => e.getAttribute('name') || e.tagName),
  err: [...document.querySelectorAll('.err')].map((e) => String(e.textContent)).filter(Boolean).join(' | ')
}))()`);

(async () => {
  // خطوة ١
  { const run = await boot(1); await clickNext(run); await new Promise((r) => setTimeout(r, 300));
    const s = await state(run);
    t('١) خطوة ١: الحقل الناقص اتعلّم', s.marks >= 1 || s.markIcons >= 1, s);
    t('١ب) خطوة ١: الرسالة بتسمّي حقل', /لازم تكمل/.test(s.err), s.err); }

  // خطوة ٢
  { const run = await boot(2); await clickNext(run); await new Promise((r) => setTimeout(r, 300));
    const s = await state(run);
    t('٢) خطوة ٢: الحقل الناقص اتعلّم', s.marks >= 1 || s.markIcons >= 1, s);
    t('٢ب) خطوة ٢: الرسالة بتسمّي حقل', /لازم تكمل/.test(s.err), s.err); }

  // خطوة ٣
  { const run = await boot(3); await clickNext(run); await new Promise((r) => setTimeout(r, 300));
    const s = await state(run);
    t('٣) خطوة ٣: الحقل الناقص اتعلّم', s.marks >= 1 || s.markIcons >= 1, s);
    t('٣ب) خطوة ٣: الرسالة بتسمّي حقل', /لازم تكمل/.test(s.err), s.err); }

  // خطوة ٤ — كانت بتقع لأن dzReqStep (public/reqstep.js) مش محمّل في الهارنس، والنداء كان بيرمي
  //   ReferenceError جوه stepMissing فتضيع العلامة. البوابة بقت محروسة ببديل محلي، والهارنس بيمتحن
  //   الحالتين: السكريبت موجود، والسكريبت ناقص.
  { const run = await boot(4); await clickNext(run); await new Promise((r) => setTimeout(r, 300));
    const s = await state(run);
    t('٤) خطوة ٤: الحقل الناقص اتعلّم', s.marks >= 1 || s.markIcons >= 1, s);
    t('٤ب) خطوة ٤: الرسالة بتسمّي حقل', /لازم تكمل/.test(s.err), s.err); }

  // خطوة ٤ مع reqstep.js الحقيقي محمّل (زي المتصفح)
  { const run = await boot(4, true); await clickNext(run); await new Promise((r) => setTimeout(r, 300));
    const s = await state(run);
    t('٤ج) خطوة ٤ مع reqstep.js: الحقل الناقص اتعلّم', s.marks >= 1 || s.markIcons >= 1, s);
    t('٤د) خطوة ٤ مع reqstep.js: الرسالة بتسمّي حقل', /لازم تكمل/.test(s.err), s.err); }

  console.log('\nWIZ-MISSING-FIELD-NOT-MARKED-ALL-STEPS: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})();
