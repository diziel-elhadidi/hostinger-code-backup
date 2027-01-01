'use strict';
// ============================================================================
// test/DRIVER-ARRIVE-LOAD-ONE-PATH.test.js — ٢ يناير ٢٠٢٧
//   STAGE-ARRIVE-LOAD-MISMATCH: مرحلة «وصول التحميل» (٧) كان لها مسارين على الشاشة:
//     • زرار صندوق المراحل  → `driver/stage`  → بيسجّل المرحلة في op_stage_events (صح)
//     • الزرار القديم «وصلت نقطة التحميل» → `driver/arrive-load` → بيكتب `load_arrived_at` بس
//       من غير تسجيل مرحلة (driver.js:137 — مفيش stages.rec)، والشاشة تقول «وقت الوصول متسجل».
//   النتيجة: السواق يدوس الزرار القديم، والشاشة تطمّنه، وstageguard يرفض «تم التحميل» بعدها.
//   التيست: (أ) السيرفر — `arrive-load` مش بيسجّل المرحلة ٧ · (ب) الشاشة — على مسار الأحداث
//   الجديد الزرار القديم مش موجود (مسار واحد)، وعلى المسار القديم لسه موجود.
//   التشغيل: node test/DRIVER-ARRIVE-LOAD-ONE-PATH.test.js [public/app.js]
// ============================================================================
const H = require('./_evharness').boot('drvarrive');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { JSDOM } = require('jsdom');
process.on('uncaughtException', () => { }); process.on('unhandledRejection', () => { });
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : ''))); };
const APP_SRC = fs.readFileSync(process.argv[2] || path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

H.ins('users', { id: 851, username: 'qa.arr', name: 'سواق', role: 'driver', salt: 's', hash: 'h', active: 1, must_change: 0, phone_verified: 1, email_verified: 1, party: 'DRV-A1' });
H.ins('drivers', { code: 'DRV-A1', name: 'سواق', user_id: 851, status: 'نشط', approval: 'معتمد' });
H.ins('operations', { code: 'OP-ARR-1', driver: 'DRV-A1', status: 'جاري التنفيذ', start_date: '2027-01-02', driver_ok: 'نعم', owner_ok: 'نعم', client_ok: 'موافق', stage_events_on: 1, approval: 'معتمد' });
const CK = H.sess(851);

async function bootScreen(stageEventsActive) {
  const TRIP = { code: 'OP-ARR-1', status: 'جاري التنفيذ', next: 'تم التحميل', truck: 'TRK-1', plate: 'ط ب ج', cargo: 'أسمنت', tons: 20,
    driver_stages: [], stage_no: 6, stage_index: 0, custody_required: false, custody_confirmed: false, load_photos: 1, can_load_photo: true,
    can_pod: false, waiting_client: false, accept: null, det: null, calc: null, from_place: 'القاهرة', to_place: 'الإسكندرية',
    stage_events_active: stageEventsActive, load_arrived_at: null };
  const HOME = { current: TRIP, history: [], stats: { month: 0, total: 0 }, driver: { name: 'سواق', code: 'DRV-A1', driver_code: 'DRV-A1', username: 'qa.arr' }, every: 20 };
  const ME = { user: { username: 'qa.arr', name: 'سواق', role: 'driver', kind: 'driver', must_change: false }, driver: true, app: 'driver', kind: 'driver', settings: { brand_name: 'Diziel', currency: 'EGP' }, lists: {}, attach: { kinds: [] } };
  const dom = new JSDOM('<!doctype html><html lang="ar" dir="rtl"><body><div id="splash"></div><div id="app"><div id="main"></div></div><div id="toast"></div><div id="sos"></div></body></html>',
    { url: 'https://test.diziel.app/driver/', runScripts: 'outside-only', pretendToBeVisual: true });
  const W = dom.window;
  W.fetch = async (u, o) => {
    const url = String(u); let j = {};
    if (/\/api\/phone-verify\/me/.test(url)) j = { verified: true };
    else if (/\/api\/driver\/home/.test(url)) j = HOME;
    else if (/\/api\/driver\/sos/.test(url)) j = { open: null, history: [] };
    else if (/\/api\/driver\/stages\/gates/.test(url)) j = { ok: true, stages: [{ stage: 7, label: 'وصلت إلى موقع التحميل', done: false, ok: true, why: null }] };
    else if (/\/api\/driver\/link/.test(url)) j = { link: null };
    else if (/\/api\/(me|meta)$/.test(url)) j = ME;
    return { ok: true, status: 200, headers: { get: () => null }, json: async () => j, text: async () => '{}' };
  };
  W.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
  W.scrollTo = () => { }; W.alert = () => { }; W.print = () => { };
  const ctx = dom.getInternalVMContext();
  vm.runInContext(APP_SRC, ctx, { filename: 'app.js' });
  const run = (c) => vm.runInContext(c, ctx);
  await new Promise((r) => setTimeout(r, 1100));
  return { run };
}
const hasOldBtn = (run) => run(`[...document.querySelectorAll('button')].some(b => /وصلت نقطة التحميل/.test(String(b.textContent||'')))`) === true;
const hasStageRow = (run) => run(`(() => { const p = document.querySelector('.drv-stages'); return !!p && /وصلت إلى موقع التحميل/.test(String(p.textContent||'')); })()`) === true;

(async () => {
  // (أ) السيرفر: arrive-load بيكتب الوقت بس — مفيش تسجيل للمرحلة ٧
  const before = H.db.prepare('SELECT stage FROM op_stage_events WHERE op=?').all('OP-ARR-1').map((r) => r.stage);
  const r = await H.call('POST', '/api/driver/arrive-load', { cookie: CK, body: { code: 'OP-ARR-1' } });
  t('١) `arrive-load` بيرد ٢٠٠ ويكتب وقت الوصول', r.status === 200 && !!(r.json || {}).load_arrived_at, r.json);
  const after = H.db.prepare('SELECT stage FROM op_stage_events WHERE op=?').all('OP-ARR-1').map((x) => x.stage);
  t('٢) ومع ذلك مش بيسجّل المرحلة ٧ (ده الجذر: الشاشة تطلب مسار تاني)', !after.includes(7) && after.length === before.length, { before, after });
  const g = await H.call('GET', '/api/driver/stages/gates?code=OP-ARR-1', { cookie: CK });
  const s8 = ((g.json || {}).stages || []).find((x) => x.stage === 8);
  t('٣) وبوابة «تم التحميل» (٨) لسه بتقول إن وصول التحميل مش متسجل', !!s8 && s8.ok === false && /وصول للتحميل/.test(String(s8.why || '')), s8);

  // (ب) الشاشة: مسار واحد على الأحداث الجديدة
  const onNew = await bootScreen(true);
  t('٤) على مسار الأحداث الجديد: صندوق المراحل فيه «وصلت إلى موقع التحميل»', hasStageRow(onNew.run));
  t('٥) والزرار القديم «وصلت نقطة التحميل» مش موجود (مفيش مسارين للمرحلة)', hasOldBtn(onNew.run) === false);

  const onOld = await bootScreen(false);
  t('٦) وعلى المسار القديم الزرار القديم لسه موجود (ميزة متشالتش)', hasOldBtn(onOld.run) === true);

  console.log('\nDRIVER-ARRIVE-LOAD-ONE-PATH: ' + pass + ' ✓ / ' + fail + ' ✗');
  H.done(null, { pass, fail });
})();
