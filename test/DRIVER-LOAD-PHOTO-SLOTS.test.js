'use strict';
// ============================================================================
// test/DRIVER-LOAD-PHOTO-SLOTS.test.js — ٢ يناير ٢٠٢٧ (قرار محمد: «ابنِ السلوٹين على الويب»)
//   بوابة مرحلة «تم التحميل» على مسار الأحداث الجديد بتطلب صور بسلوتات: `weigh` (إيصال الميزان)
//   و`receipts` (إيصالات الطريق) كأحداث مرحلة kind=photo. بوابة الويب كان فيها زرار صورة واحد
//   بيرفع attachments («صور التحميل») — مش حدث مرحلة، فمابيفتحش البوابة أبدًا.
//   الحارس ده بيثبّت: السلوتين موجودين بالاسم، كل واحد بيرفع حدث مرحلة بالـslot الصح، السلوٹ الناقص
//   بيتسمّى في الرفض، والاتنين مع بعض بيخلّوا المرحلة تعدّي. وصورة «صور التحميل» مش بتعوّض سلوٹ.
//   التشغيل: node test/DRIVER-LOAD-PHOTO-SLOTS.test.js
// ============================================================================
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : ''))); };
function need(m) { try { return require(m); } catch (e) { console.log('✗ اعتماد التيست مش موجود: ' + m + ' — الفحص ماتعملش، وده فشل مش نجاح.'); process.exit(1); } }
const fs = require('fs'), vm = require('vm');
const { JSDOM } = need('jsdom');
const SRC = fs.readFileSync(process.argv[2] || 'public/app.js', 'utf8');
process.on('uncaughtException', () => { }); process.on('unhandledRejection', () => { });

const TRIP = { code: 'OP-SLOT-1', status: 'جاري التنفيذ', next: 'تم التحميل', truck: 'TRK-1', plate: 'ط ب ج', cargo: 'أسمنت', tons: 20,
  driver_stages: [], stage_no: 2, stage_index: 1, custody_required: false, custody_confirmed: false, load_photos: 1, can_load_photo: true,
  can_pod: false, waiting_client: false, accept: null, det: null, calc: null, from_place: 'القاهرة', to_place: 'الإسكندرية', stage_events_active: true };
const HOME = { current: TRIP, history: [], stats: { month: 0, total: 0 }, driver: { name: 'سواق', code: 'DRV-1', driver_code: 'DRV-1', username: 'qa.drv' }, every: 20 };

async function boot() {
  const dom = new JSDOM('<!doctype html><html lang="ar" dir="rtl"><body><div id="splash"></div><div id="app"><div id="main"></div></div><div id="toast"></div><div id="sos"></div></body></html>',
    { url: 'https://test.diziel.app/driver/', runScripts: 'outside-only', pretendToBeVisual: true });
  const W = dom.window; const calls = []; const st = { stageReply: { ok: false, status: 409, code: 'PHOTOS_REQUIRED', error: 'المرحلة ما تتقفلش من غير: إيصالات الطريق.', missing_slots: ['receipts'] } };
  const ME = { user: { username: 'qa.drv', name: 'سواق', role: 'driver', kind: 'driver', must_change: false }, driver: true, app: 'driver', kind: 'driver', settings: { brand_name: 'Diziel', currency: 'EGP' }, lists: {}, attach: { kinds: [] } };
  W.fetch = async (u, o) => {
    const url = String(u), m = (o && o.method) || 'GET'; let body = null; try { body = o && o.body ? JSON.parse(o.body) : null; } catch (e) { }
    calls.push({ m, url, body });
    if (m === 'POST' && /\/api\/driver\/stage-event/.test(url)) return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ ok: true, deduped: false }), text: async () => '{}' };
    if (m === 'POST' && /\/api\/driver\/load-photo/.test(url)) return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ ok: true }), text: async () => '{}' };
    if (m === 'POST' && /\/api\/driver\/status/.test(url)) { const r = st.stageReply; return { ok: r.ok === true, status: r.ok === true ? 200 : r.status, headers: { get: () => null }, json: async () => r, text: async () => JSON.stringify(r) }; }
    let j = {};
    if (/\/api\/phone-verify\/me/.test(url)) j = { verified: true };
    else if (/\/api\/driver\/home/.test(url)) j = HOME;
    else if (/\/api\/(me|meta)$/.test(url)) j = ME;
    return { ok: true, status: 200, headers: { get: () => null }, json: async () => j, text: async () => '{}' };
  };
  W.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
  W.scrollTo = () => { }; W.alert = () => { }; W.print = () => { };
  const ctx = dom.getInternalVMContext();
  vm.runInContext(SRC, ctx, { filename: 'app.js' });
  const run = (c) => vm.runInContext(c, ctx);
  await new Promise((r) => setTimeout(r, 900));
  return { run, calls, st, W };
}
const upload = (run, W, slot) => run(`(() => {
  const inp = document.querySelector('[data-slot="${slot}"]'); if (!inp) return false;
  const f = new File([new Uint8Array([1,2,3,4,5])], '${slot}.jpg', { type: 'image/jpeg' });
  Object.defineProperty(inp, 'files', { value: [f], configurable: true });
  inp.dispatchEvent(new Event('change')); return true; })()`);
const slotsUi = (run) => run(`(() => ({
  weigh: !!document.querySelector('[data-slot="weigh"]'), receipts: !!document.querySelector('[data-slot="receipts"]'),
  labels: [...document.querySelectorAll('.drv-slots button')].map(b => String(b.textContent || '')),
  legacy: [...document.querySelectorAll('button')].some(b => /صور التحميل|صورة تحميل/.test(String(b.textContent || ''))),
  panel: !!document.querySelector('.drv-slots') }))()`);

(async () => {
  let a = await boot();
  a.run("askConfirm = async () => true");
  // ١) السلوتين + الصورة القديمة
  const ui = slotsUi(a.run);
  t('١) بانل «صور مرحلة التحميل المطلوبة» ظاهر', ui.panel === true, ui);
  t('٢) سلوتين بأسمائهم العربية: «إيصال الميزان» و«إيصالات الطريق»', ui.labels.some((x) => /إيصال الميزان/.test(x)) && ui.labels.some((x) => /إيصالات الطريق/.test(x)), ui.labels);
  t('٣) الضابط: زرار «صور التحميل» القديم باقي (ميزة متشالتش)', ui.legacy === true, ui);

  // ٢) رفع سلوت الميزان ⇒ حدث مرحلة kind=photo slot=weigh
  t('٤) رفع صورة على سلوت الميزان', upload(a.run, a.W, 'weigh') === true);
  await new Promise((r) => setTimeout(r, 500));
  const se = a.calls.filter((c) => /driver\/stage-event/.test(c.url));
  t('٥) اتبعت حدث مرحلة على /api/driver/stage-event', se.length === 1, se.length);
  // DRIVER-PHOTO-SLOT-IN-PAYLOAD (٢ يناير ٢٠٢٧): الشكل الصح هو اللي السيرفر بيقراه فعلاً —
  //   الخانة جوه `payload.slot` (driver-stage-events.js:324) و`action` من قايمة الأفعال (:263).
  //   الفحص القديم كان بيدور على `body.slot` (الشكل الغلط) فكان بيعدّي على الشكل اللي السيرفر بيرفضه.
  t('٦) بالشكل الصح: kind=photo · payload.slot=weigh · action=ok · stage=load_end · وفيه الصورة',
    !!se[0] && se[0].body.kind === 'photo' && (se[0].body.payload || {}).slot === 'weigh' && se[0].body.action === 'ok' && se[0].body.stage === 'load_end' && !!(se[0].body.payload && se[0].body.payload.data), se[0] && se[0].body && { kind: se[0].body.kind, slot: (se[0].body.payload || {}).slot, action: se[0].body.action, stage: se[0].body.stage, hasData: !!(se[0].body.payload && se[0].body.payload.data) });

  // ٣) السلوٹ الناقص بيتسمّى في الرفض
  a.run(`(() => { const b = [...document.querySelectorAll('button')].find(x => /تم التحميل/.test(String(x.textContent||''))); if (b) b.click(); })()`);
  await new Promise((r) => setTimeout(r, 600));
  const ref = a.run("(() => { const p = document.querySelector('.drv-refusal'); return p ? String(p.textContent||'') : ''; })()");
  t('٧) «تم التحميل» بيرفض والسلوٹ الناقص متسمّى: «إيصالات الطريق»', /إيصالات الطريق/.test(ref), ref.slice(0, 160));
  t('٨) والسلوٹ المرفوع مش متسمّى ناقص', !/الناقص:[^·]*إيصال الميزان/.test(ref), ref.slice(0, 160));

  // ٤) الاتنين مرفوعين ⇒ المرحلة تعدّي
  a.st.stageReply = { ok: true, stage_times: {} };
  upload(a.run, a.W, 'receipts');
  await new Promise((r) => setTimeout(r, 500));
  const se2 = a.calls.filter((c) => /driver\/stage-event/.test(c.url));
  t('٩) سلوت «إيصالات الطريق» اتبعت بالـslot الصح', se2.length === 2 && (se2[1].body.payload || {}).slot === 'receipts', se2.map((c) => c.body && (c.body.payload || {}).slot));
  a.run(`(() => { const b = [...document.querySelectorAll('button')].find(x => /تم التحميل/.test(String(x.textContent||''))); if (b) b.click(); })()`);
  await new Promise((r) => setTimeout(r, 600));
  const ref2 = a.run("(() => { const p = document.querySelector('.drv-refusal'); return p ? String(p.textContent||'') : ''; })()");
  t('١٠) بعد السلوتين المرحلة عدّت (مفيش رفض ظاهر)', ref2 === '', ref2.slice(0, 120));

  // ٥) صورة «صور التحميل» مش بتعوّض سلوٹ (مسار مختلف)
  let b2 = await boot();
  b2.run("askConfirm = async () => true");
  b2.run(`(() => { const inp = document.querySelector('input[type="file"]:not([data-slot])'); if (!inp) return false;
    const f = new File([new Uint8Array([1,2,3])], 'load.jpg', { type: 'image/jpeg' });
    Object.defineProperty(inp, 'files', { value: [f], configurable: true }); inp.dispatchEvent(new Event('change')); return true; })()`);
  await new Promise((r) => setTimeout(r, 500));
  const legacyCall = b2.calls.filter((c) => /driver\/load-photo/.test(c.url));
  const slotCall = b2.calls.filter((c) => /driver\/stage-event/.test(c.url));
  t('١١) صورة التحميل بتروح على مسارها القديم (load-photo) مش حدث مرحلة', legacyCall.length === 1 && slotCall.length === 0, { legacy: legacyCall.length, slot: slotCall.length });
  const ui2 = slotsUi(b2.run);
  t('١٢) والسلوتين لسه مطلوبين (الصورة القديمة مش بديل)', ui2.labels.some((x) => /ارفع إيصال الميزان/.test(x)), ui2.labels);

  console.log('\nDRIVER-LOAD-PHOTO-SLOTS: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(0);
})();
