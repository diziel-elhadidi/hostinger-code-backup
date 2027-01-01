'use strict';
// ============================================================================
// test/DRIVER-UNLINK-CANCEL-BROKEN.test.js — ٢ يناير ٢٠٢٧
//   عيب محمد على /driver/: «إلغاء طلب الفك» مش بيلغي الطلب (اتضغط مرتين والطلب فضل قايم).
//   السيرفر اتفحص وطلع سليم (طلب ⇒ pending · DELETE ⇒ cancelled · العرض يرجع null)، فالعيب في الشاشة.
//   الحارس ده بيضغط الزرار الحقيقي في jsdom ويتأكد من التلاتة: الطلب اتبعت · الشاشة اتغيّرت بعد الرد ·
//   ورفض السيرفر بيظهر للمستخدم مش بيتبلع.
//   التشغيل: node test/DRIVER-UNLINK-CANCEL-BROKEN.test.js
// ============================================================================
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : ''))); };
function need(m) { try { return require(m); } catch (e) { console.log('✗ اعتماد التيست مش موجود: ' + m + ' — الفحص ماتعملش، وده فشل مش نجاح.'); process.exit(1); } }
const fs = require('fs'), vm = require('vm');
const { JSDOM } = need('jsdom');
const SRC = fs.readFileSync(process.argv[2] || 'public/app.js', 'utf8');
process.on('uncaughtException', () => { }); process.on('unhandledRejection', () => { });

const TRIP = { code: 'OP-UNL-1', status: 'جاري التنفيذ', next: 'تم التحميل', truck: 'TRK-1', plate: 'ط ب ج', cargo: 'أسمنت', tons: 20,
  driver_stages: [], stage_no: 2, stage_index: 1, custody_required: false, custody_confirmed: false, load_photos: 1, can_load_photo: true,
  can_pod: false, waiting_client: false, accept: null, det: null, calc: null, from_place: 'القاهرة', to_place: 'الإسكندرية', stage_events_active: false };
const HOME = { current: TRIP, history: [], stats: { month: 0, total: 0 }, driver: { name: 'سواق', code: 'DRV-1', driver_code: 'DRV-1', username: 'qa.drv' }, every: 20 };
const LINK_OPEN = { id: 7, status: 'active', truck: { code: 'TRK-U1', head_plate: 'ط ب ج ٩', type: 'تريلا', tons: 30, region: '' }, note: '', at: null, end_reason: '', driver_name: '',
  unlink: { id: 3, side: 'driver', reason: 'مش شغال معايا', admin_needed: false }, busy: false };
const LINK_CLEAN = Object.assign({}, LINK_OPEN, { unlink: null });

async function boot(opts) {
  opts = opts || {};
  const dom = new JSDOM('<!doctype html><html lang="ar" dir="rtl"><body><div id="splash"></div><div id="app"><div id="main"></div></div><div id="toast"></div><div id="sos"></div></body></html>',
    { url: 'https://test.diziel.app/driver/', runScripts: 'outside-only', pretendToBeVisual: true });
  const W = dom.window; const calls = []; const st = { cancelled: false };
  const ME = { user: { username: 'qa.drv', name: 'سواق', role: 'driver', kind: 'driver', must_change: false }, driver: true, app: 'driver', kind: 'driver', settings: { brand_name: 'Diziel', currency: 'EGP' }, lists: {}, attach: { kinds: [] } };
  W.fetch = async (u, o) => {
    const url = String(u), m = (o && o.method) || 'GET';
    calls.push({ m, url });
    if (m === 'DELETE' && /\/api\/driver\/link\/\d+\/unlink/.test(url)) {
      if (opts.failCancel) { const r = { error: 'لا يوجد طلب فك منك' }; return { ok: false, status: 400, headers: { get: () => null }, json: async () => r, text: async () => JSON.stringify(r) }; }
      st.cancelled = true; return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ ok: true }), text: async () => '{"ok":true}' };
    }
    let j = {};
    if (/\/api\/driver\/link$/.test(url)) j = { link: st.cancelled ? LINK_CLEAN : LINK_OPEN };
    else if (/\/api\/phone-verify\/me/.test(url)) j = { verified: true };
    else if (/\/api\/driver\/home/.test(url)) j = HOME;
    else if (/\/api\/(me|meta)$/.test(url)) j = ME;
    return { ok: true, status: 200, headers: { get: () => null }, json: async () => j, text: async () => '{}' };
  };
  W.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
  W.scrollTo = () => { }; W.alert = () => { }; W.print = () => { };
  const ctx = dom.getInternalVMContext();
  vm.runInContext(SRC, ctx, { filename: 'app.js' });
  const run = (c) => vm.runInContext(c, ctx);
  await new Promise((r) => setTimeout(r, 1200));
  return { run, calls, st };
}
const panelText = (run) => run("(() => { const p = document.querySelector('.dz-link'); return p ? String(p.textContent || '') : ''; })()");
const clickCancel = (run) => run(`(() => { const b = [...document.querySelectorAll('button')].find(x => /إلغاء طلب الفك/.test(String(x.textContent || ''))); if (!b) return false; b.click(); return true; })()`);

(async () => {
  const a = await boot();
  t('١) زرار «إلغاء طلب الفك» ظاهر على الشاشة (الحالة فيها طلب فك مفتوح)', clickCancel(a.run) === true);
  await new Promise((r) => setTimeout(r, 900));
  const del = a.calls.filter((c) => c.m === 'DELETE');
  t('٢) الطلب اتبعت: DELETE /api/driver/link/7/unlink', del.length === 1 && /\/api\/driver\/link\/7\/unlink$/.test(del[0].url), del.map((c) => c.m + ' ' + c.url));
  const txt = panelText(a.run);
  t('٣) الشاشة اتغيّرت بعد الرد: الزرار بقى «طلب فك الربط» والطلب المفتوح اختفى', !/إلغاء طلب الفك/.test(txt) && /طلب فك الربط/.test(txt), txt.slice(0, 200));
  t('٤) ونص «طلب فك الربط اتبعت لصاحب الشاحنة» مش ظاهر (الطلب اتلغى)', !/طلب فك الربط اتبعت/.test(txt), txt.slice(0, 200));

  // ٥) رفض السيرفر لازم يظهر للمستخدم مش يتبلع
  const b = await boot({ failCancel: true });
  const clicked = clickCancel(b.run);
  await new Promise((r) => setTimeout(r, 1200));
  t('٥أ) في حالة الرفض: الزرار اتضغط والطلب اتبعت', clicked === true && b.calls.some((c) => c.m === 'DELETE'), b.calls.filter((c) => c.m === 'DELETE').length);
  const shown = b.run("(() => { const t2 = document.getElementById('toast'); return t2 ? String(t2.textContent || '') : ''; })()");
  t('٥) رفض السيرفر (٤٠٠) بيظهر للمستخدم مش بيتبلع', /لا يوجد طلب فك/.test(shown), shown.slice(0, 160));
  t('٦) والزرار لسه مكانه (مفيش تغيير كاذب)', /إلغاء طلب الفك/.test(panelText(b.run)) === true, panelText(b.run).slice(0, 120));

  console.log('\nDRIVER-UNLINK-CANCEL-BROKEN: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(0);
})();
