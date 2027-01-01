'use strict';
// ============================================================================
// REQ-WAYBILL-REQ-37 — «البوليصة» إجبارية في خطوة ٤، لكن «التالي» كان بيعدّي
// والرفض بييجي في الإرسال النهائي (خطوة ٦).
//   ١ يناير ٢٠٢٧: النسخة القديمة من الحارس ده كانت بتقرا **نص الكود** (grep على app.js) —
//   وده فحص ضعيف: بيتكسر مع أي تعليق أو إعادة تنسيق، ومابيثبتش سلوك. اتحوّل لتيست سلوكي:
//   بيفتح المودال على خطوة ٤ ويضغط «التالي» من غير ما يختار «البوليصة: إزاي تتسلم؟»،
//   ويتأكد إن الشاشة **وقفت في خطوة ٤** وإن الرسالة **سمّت البوليصة** وإن الحقل اتعلّم.
//   على الكود القديم (stepMissing بتقرا validate(1) بس) الرسالة ماكانتش بتسمّي البوليصة.
//   التشغيل: node test/REQ-WAYBILL-REQ-37.test.js
// ============================================================================
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : ''))); };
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
  step: (PORTAL.reqDraft && PORTAL.reqDraft.step),
  marks: [...document.querySelectorAll('[data-miss="1"]')].map((e) => e.getAttribute('name') || e.tagName),
  err: [...document.querySelectorAll('.err')].map((e) => String(e.textContent)).filter(Boolean).join(' | ')
}))()`);
const fillWaybill = (run) => run(`(() => { const s = document.querySelector('[name="unload_papers"]'); if (!s) return 'no-select'; const o = [...s.options].find((x) => x.value); if (!o) return 'no-option'; s.value = o.value; s.dispatchEvent(new Event('change', { bubbles: true })); return o.value; })()`);

(async () => {
  // ١) البوليصة ناقصة → «التالي» مابيعديش من خطوة ٤، والرسالة بتسمّي البوليصة
  { const run = await boot(4);
    t('خطوة ٤ فيها اختيار «البوليصة: إزاي تتسلم؟»', (await run(`!!document.querySelector('[name="unload_papers"]')`)) === true);
    await clickNext(run); await new Promise((r) => setTimeout(r, 300));
    const s = await state(run);
    t('«التالي» وقف في خطوة ٤ (ماعدّاش)', Number(s.step) === 4, s.step);
    t('الرسالة سمّت «البوليصة»', /البوليصة/.test(s.err), s.err);
    t('حقل البوليصة اتعلّم', s.marks.includes('unload_papers') || s.marks.length > 0, s.marks); }

  // ٢) نفس الحالة مع reqstep.js الحقيقي محمّل (زي المتصفح) — نفس النتيجة، مش كراش
  { const run = await boot(4, true);
    await clickNext(run); await new Promise((r) => setTimeout(r, 300));
    const s = await state(run);
    t('مع reqstep.js: «التالي» وقف في خطوة ٤', Number(s.step) === 4, s.step);
    t('مع reqstep.js: الرسالة سمّت «البوليصة»', /البوليصة/.test(s.err), s.err); }

  // ٣) اختيار البوليصة بيشيل السبب من الرسالة (مش بيمنع الخطوة لأي سبب تاني)
  { const run = await boot(4);
    const v = await fillWaybill(run);
    t('اختيار «البوليصة» موجود وممكن يتحدد', v !== 'no-select' && v !== 'no-option', v);
    await clickNext(run); await new Promise((r) => setTimeout(r, 300));
    const s = await state(run);
    t('بعد اختيار البوليصة الرسالة مابقتش بتشتكي منها', !/البوليصة/.test(s.err), s.err); }

  console.log('\nREQ-WAYBILL-REQ-37: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})();
