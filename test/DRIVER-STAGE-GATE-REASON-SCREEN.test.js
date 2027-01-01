'use strict';
// ============================================================================
// test/DRIVER-STAGE-GATE-REASON-SCREEN.test.js — ٢ يناير ٢٠٢٧
//   قاعدة محمد: «كل شرط منع يظهر قبل الضغط كسبب مقفول». الشاشة: زرار المرحلة مقفول + السبب مكتوب تحته،
//   ومفيش مودال تأكيد يفتح لمرحلة مقفولة، والمتاحة بتشتغل وبتسجّل الحدث.
//   التشغيل: node test/DRIVER-STAGE-GATE-REASON-SCREEN.test.js
// ============================================================================
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 220) : ''))); };
function need(m) { try { return require(m); } catch (e) { console.log('✗ اعتماد التيست مش موجود: ' + m + ' — الفحص ماتعملش، وده فشل مش نجاح.'); process.exit(1); } }
const fs = require('fs'), vm = require('vm');
const { JSDOM } = need('jsdom');
const SRC = fs.readFileSync(process.argv[2] || 'public/app.js', 'utf8');
process.on('uncaughtException', () => { }); process.on('unhandledRejection', () => { });

const TRIP = { code: 'OP-GS-1', status: 'جاري التنفيذ', next: 'تم التحميل', truck: 'TRK-1', plate: 'ط ب ج', cargo: 'أسمنت', tons: 20,
  driver_stages: [], stage_no: 2, stage_index: 1, custody_required: false, custody_confirmed: false, load_photos: 1, can_load_photo: true,
  can_pod: false, pod: 0, waiting_client: false, accept: null, det: null, calc: null, from_place: 'القاهرة', to_place: 'الإسكندرية',
  stage_events_active: true, recv_name: '', recv_sign: '' };
const GATES = { ok: true, code: 'OP-GS-1', status: 'جاري التنفيذ', stages: [
  { stage: 7, label: 'وصلت إلى موقع التحميل', done: true, ok: false, why: null },
  { stage: 6, label: 'في الطريق للتحميل', done: false, ok: true, why: null },
  { stage: 8, label: 'تم التحميل', done: false, ok: false, why: 'سعر العميل غير محسوب على هذه الرحلة — التسعير لازم يتحدد الأول.' },
  { stage: 13, label: 'تم التسليم', done: false, ok: false, why: 'توقيع المستلم مطلوب في «إقرار استلام المستلم» الأول.' } ] };

async function boot() {
  const dom = new JSDOM('<!doctype html><html lang="ar" dir="rtl"><body><div id="splash"></div><div id="app"><div id="main"></div></div><div id="toast"></div><div id="sos"></div></body></html>',
    { url: 'https://test.diziel.app/driver/', runScripts: 'outside-only', pretendToBeVisual: true });
  const W = dom.window; const calls = [];
  const ME = { user: { username: 'qa.drv', name: 'سواق', role: 'driver', kind: 'driver', must_change: false }, driver: true, app: 'driver', kind: 'driver', settings: { brand_name: 'Diziel', currency: 'EGP' }, lists: {}, attach: { kinds: [] } };
  W.fetch = async (u, o) => {
    const url = String(u), m = (o && o.method) || 'GET'; let body = null; try { body = o && o.body ? JSON.parse(o.body) : null; } catch (e) { }
    calls.push({ m, url, body });
    if (/\/api\/driver\/stages\/gates/.test(url)) return { ok: true, status: 200, headers: { get: () => null }, json: async () => GATES, text: async () => '{}' };
    if (m === 'POST' && /\/api\/driver\/stage-event/.test(url)) return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ ok: true }), text: async () => '{}' };
    let j = {};
    if (/\/api\/phone-verify\/me/.test(url)) j = { verified: true };
    else if (/\/api\/driver\/home/.test(url)) j = { current: TRIP, history: [], stats: { month: 0, total: 0 }, driver: { name: 'سواق', code: 'DRV-1', driver_code: 'DRV-1' }, every: 20 };
    else if (/\/api\/driver\/sos/.test(url)) j = { open: null, history: [] };
    else if (/\/api\/driver\/link$/.test(url)) j = { link: null };
    else if (/\/api\/(me|meta)$/.test(url)) j = ME;
    return { ok: true, status: 200, headers: { get: () => null }, json: async () => j, text: async () => '{}' };
  };
  W.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
  W.scrollTo = () => { }; W.alert = () => { }; W.print = () => { };
  const ctx = dom.getInternalVMContext();
  vm.runInContext(SRC, ctx, { filename: 'app.js' });
  const run = (c) => vm.runInContext(c, ctx);
  await new Promise((r) => setTimeout(r, 1300));
  return { run, calls };
}
const boxText = (run) => run("(() => { const b = document.querySelector('.drv-stages'); return b ? String(b.textContent || '') : ''; })()");
const btnState = (run, st) => run(`(() => { const b = document.querySelector('.drv-stages [data-stage="${st}"]'); return b ? { exists: true, disabled: b.disabled === true, text: String(b.textContent || '') } : { exists: false }; })()`);

(async () => {
  const a = await boot();
  a.run("askConfirm = async () => true");
  const txt = boxText(a.run);
  t('١) صندوق «مراحل الرحلة» ظاهر على شاشة السواق', txt.length > 0, txt.slice(0, 80));
  const b8 = btnState(a.run, 8);
  t('٢) «تم التحميل» ظاهر كزرار', b8.exists === true && /تم التحميل/.test(b8.text), b8);
  t('٣) ومقفول من أول ما الشاشة تفتح (مش بعد الضغط)', b8.disabled === true, b8);
  t('٤) والسبب مكتوب تحته: «سعر العميل غير محسوب»', /سعر العميل غير محسوب/.test(txt), txt.slice(0, 220));
  t('٥) و«تم التسليم» مقفول بسبب التوقيع', btnState(a.run, 13).disabled === true && /توقيع المستلم مطلوب/.test(txt), txt.slice(0, 300));
  t('٦) والمرحلة المسجلة ظاهرة ✓ مش زرار', /وصلت إلى موقع التحميل/.test(txt) && !btnState(a.run, 7).exists, txt.slice(0, 160));

  // الضغط على مقفول: مفيش أي إرسال ومفيش تأكيد
  a.run(`(() => { const b = document.querySelector('.drv-stages [data-stage="8"]'); if (b) b.click(); })()`);
  await new Promise((r) => setTimeout(r, 300));
  t('٧) الضغط على مقفول مابيبعتش أي طلب', a.calls.filter((c) => c.m === 'POST').length === 0, a.calls.filter((c) => c.m === 'POST').length);

  // المتاحة بتشتغل
  const b6 = btnState(a.run, 6);
  t('٨) «في الطريق للتحميل» متاحة (مش مقفولة)', b6.exists === true && b6.disabled === false, b6);
  a.run(`(() => { const b = document.querySelector('.drv-stages [data-stage="6"]'); if (b) b.click(); })()`);
  await new Promise((r) => setTimeout(r, 600));
  const post = a.calls.filter((c) => c.m === 'POST' && /stage-event/.test(c.url));
  t('٩) والضغط عليها بيسجّل حدث المرحلة الصح (depart_load)', post.length === 1 && post[0].body.stage === 'depart_load', post.map((c) => c.body && c.body.stage));

  console.log('\nDRIVER-STAGE-GATE-REASON-SCREEN: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(0);
})();
