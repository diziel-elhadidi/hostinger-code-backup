'use strict';
// ============================================================================
// test/DRIVER-PHOTO-SLOT-IN-PAYLOAD.test.js — ٢ يناير ٢٠٢٧
//   DRIVER-PHOTO-TWO-PATHS-SILENT (بنود ٤٠٢٧ / NOTE-0074)
//
//   مسار السواق كان بيبعت صورة السلوت بشكلين غلط في نفس النداء:
//     ١) `slot` في **جذر** الجسم، والسيرفر بيقرا الخانة من `body.payload.slot`
//        (driver-stage-events.js:324) ⇒ «نوع الصورة غير معروف».
//     ٢) من غير `action`، والسيرفر بيطلبه من قايمة الأفعال (driver-stage-events.js:263)
//        ⇒ «فعل غير معروف».
//   النتيجة: الشاشة تقول «اترفع»، ومفيش سلوت متسجل، وبوابة «تم التحميل» تقف
//   على PHOTOS_REQUIRED — يعني السواق مش قادر يخلّص رحلة.
//
//   التيست ده بيشتغل على **السيرفر الحقيقي** (بيرفض الشكل القديم ويقبل الصح ويسجّل السلوت
//   في photo_counts) وعلى **الشاشة الحقيقية** (jsdom + نفس النداء)، مش على شكل الطلب اللي أنا كتبته.
//   التشغيل: node test/DRIVER-PHOTO-SLOT-IN-PAYLOAD.test.js [public/app.js]
// ============================================================================
const H = require('./_evharness').boot('drvslot');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { JSDOM } = require('jsdom');
process.on('uncaughtException', () => { }); process.on('unhandledRejection', () => { });

let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 260) : ''))); };

// صورة PNG سليمة ١×١ — السيرفر بيفحص المحتوى مقابل الامتداد (storeUpload)
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const APP_SRC = fs.readFileSync(process.argv[2] || path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

H.ins('users', { id: 821, username: 'qa.photo2', name: 'سواق', role: 'driver', salt: 's', hash: 'h', active: 1, must_change: 0, phone_verified: 1, email_verified: 1, party: 'DRV-P2' });
H.ins('drivers', { code: 'DRV-P2', name: 'سواق', user_id: 821, status: 'نشط', approval: 'معتمد' });
H.ins('operations', { code: 'OP-PHOTO-2', driver: 'DRV-P2', status: 'جاري التنفيذ', start_date: '2027-01-02', driver_ok: 'نعم', owner_ok: 'نعم', client_ok: 'موافق', stage_events_on: 1, approval: 'معتمد' });
const CK = H.sess(821);
const ceid = (s) => 'web-test-' + s + '-' + Math.random().toString(36).slice(2, 8);

async function bootScreen() {
  const TRIP = { code: 'OP-PHOTO-2', status: 'جاري التنفيذ', next: 'تم التحميل', truck: 'TRK-1', plate: 'ط ب ج', cargo: 'أسمنت', tons: 20,
    driver_stages: [], stage_no: 2, stage_index: 1, custody_required: false, custody_confirmed: false, load_photos: 0, can_load_photo: true,
    can_pod: false, waiting_client: false, accept: null, det: null, calc: null, from_place: 'القاهرة', to_place: 'الإسكندرية', stage_events_active: true };
  const HOME = { current: TRIP, history: [], stats: { month: 0, total: 0 }, driver: { name: 'سواق', code: 'DRV-P2', driver_code: 'DRV-P2', username: 'qa.photo2' }, every: 20 };
  const ME = { user: { username: 'qa.photo2', name: 'سواق', role: 'driver', kind: 'driver', must_change: false }, driver: true, app: 'driver', kind: 'driver', settings: { brand_name: 'Diziel', currency: 'EGP' }, lists: {}, attach: { kinds: [] } };
  const dom = new JSDOM('<!doctype html><html lang="ar" dir="rtl"><body><div id="splash"></div><div id="app"><div id="main"></div></div><div id="toast"></div><div id="sos"></div></body></html>',
    { url: 'https://test.diziel.app/driver/', runScripts: 'outside-only', pretendToBeVisual: true });
  const W = dom.window; const calls = [];
  W.fetch = async (u, o) => {
    const url = String(u), m = (o && o.method) || 'GET'; let body = null; try { body = o && o.body ? JSON.parse(o.body) : null; } catch (e) { }
    calls.push({ m, url, body });
    if (m === 'POST' && /\/api\/driver\/stage-event/.test(url)) return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ ok: true, deduped: false }), text: async () => '{}' };
    let j = {};
    if (/\/api\/phone-verify\/me/.test(url)) j = { verified: true };
    else if (/\/api\/driver\/home/.test(url)) j = HOME;
    else if (/\/api\/driver\/sos/.test(url)) j = { open: null, history: [] };
    else if (/\/api\/(me|meta)$/.test(url)) j = ME;
    return { ok: true, status: 200, headers: { get: () => null }, json: async () => j, text: async () => '{}' };
  };
  W.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
  W.scrollTo = () => { }; W.alert = () => { }; W.print = () => { };
  const ctx = dom.getInternalVMContext();
  vm.runInContext(APP_SRC, ctx, { filename: 'app.js' });
  const run = (c) => vm.runInContext(c, ctx);
  await new Promise((r) => setTimeout(r, 900));
  return { run, calls, W };
}

(async () => {
  // ===== أ) السيرفر الحقيقي: الشكل القديم vs الصح =====
  const oldShape = await H.call('POST', '/api/driver/stage-event', { cookie: CK, body: { trip_code: 'OP-PHOTO-2', stage: 'load_end', kind: 'photo', action: 'ok', slot: 'weigh', client_event_id: ceid('old'), captured_at: new Date().toISOString(), payload: { name: 'weigh.png', data: PNG } } });
  const oldErr = String((oldShape.json || {}).error || '');
  t('١) الشكل القديم (slot في جذر الجسم) السيرفر بيرفضه — الخانة مش متسجلة',
    oldShape.status === 400 && /نوع الصورة غير معروف/.test(oldErr), { status: oldShape.status, err: oldErr });
  const rowsAfterOld = H.db.prepare("SELECT COUNT(*) AS n FROM driver_stage_events WHERE trip_code='OP-PHOTO-2' AND kind='photo'").get().n;
  t('٢) ومفيش أي صف صورة اتسجل', rowsAfterOld === 0, rowsAfterOld);

  const noAction = await H.call('POST', '/api/driver/stage-event', { cookie: CK, body: { trip_code: 'OP-PHOTO-2', stage: 'load_end', kind: 'photo', client_event_id: ceid('noact'), captured_at: new Date().toISOString(), payload: { slot: 'weigh', name: 'weigh.png', data: PNG } } });
  t('٣) ومن غير action السيرفر بيرفض كمان («فعل غير معروف») — الاتنين مطلوبين',
    noAction.status === 400 && /فعل غير معروف/.test(String((noAction.json || {}).error || '')), noAction.json);

  const good = await H.call('POST', '/api/driver/stage-event', { cookie: CK, body: { trip_code: 'OP-PHOTO-2', stage: 'load_end', kind: 'photo', action: 'ok', client_event_id: ceid('new1'), captured_at: new Date().toISOString(), payload: { slot: 'weigh', name: 'weigh.png', data: PNG } } });
  t('٤) والشكل الصح (slot جوه payload + action) بيتقبل ٢٠٠', good.status === 200, { status: good.status, err: (good.json || {}).error });
  const row = H.db.prepare("SELECT json_extract(payload_json,'$.slot') AS slot FROM driver_stage_events WHERE trip_code='OP-PHOTO-2' AND kind='photo'").all();
  t('٥) والخانة اتسجلت في الصف (payload_json.slot = weigh)', row.length === 1 && row[0].slot === 'weigh', row);

  const good2 = await H.call('POST', '/api/driver/stage-event', { cookie: CK, body: { trip_code: 'OP-PHOTO-2', stage: 'load_end', kind: 'photo', action: 'ok', client_event_id: ceid('new2'), captured_at: new Date().toISOString(), payload: { slot: 'receipts', name: 'rc.png', data: PNG } } });
  t('٦) وسلوت «إيصالات الطريق» كمان بيتسجل', good2.status === 200, good2.json);
  const counts = H.db.prepare("SELECT json_extract(payload_json,'$.slot') AS slot, COUNT(*) AS n FROM driver_stage_events WHERE trip_code='OP-PHOTO-2' AND kind='photo' GROUP BY slot").all();
  t('٧) والعدّاد بقى فيه السلوتين المطلوبين', counts.length === 2 && counts.every((r) => r.n >= 1), counts);

  // ===== ب) الشاشة الحقيقية: النداء اللي بتعمله =====
  const S = await bootScreen();
  const up = S.run(`(() => { const inp = document.querySelector('[data-slot="weigh"]'); if (!inp) return false;
    const f = new File([new Uint8Array([137,80,78,71,13,10,26,10])], 'weigh.png', { type: 'image/png' });
    Object.defineProperty(inp, 'files', { value: [f], configurable: true }); inp.dispatchEvent(new Event('change')); return true; })()`);
  t('٨) زرار سلوت «إيصال الميزان» موجود والشاشة بتفتحه', up === true);
  await new Promise((r) => setTimeout(r, 600));
  const call = S.calls.filter((c) => /driver\/stage-event/.test(c.url))[0];
  const body = (call && call.body) || {};
  t('٩) الشاشة بتبعت الخانة جوه payload — زي ما السيرفر بيقراها', String((body.payload || {}).slot) === 'weigh', { payload: body.payload && { slot: body.payload.slot, name: body.payload.name, hasData: !!body.payload.data }, rootSlot: body.slot });
  t('١٠) و`slot` مبقاش في جذر الجسم (مفيش حقلين لخانة واحدة)', body.slot === undefined, body.slot);
  t('١١) ومعاها action=ok اللي السيرفر بيطلبه', body.action === 'ok', body.action);
  t('١٢) والصورة نفسها مبعوتة (name + data)', !!(body.payload && body.payload.name && body.payload.data), body.payload && body.payload.name);

  console.log('\nDRIVER-PHOTO-SLOT-IN-PAYLOAD: ' + pass + ' ✓ / ' + fail + ' ✗');
  H.done(null, { pass, fail });
})();
