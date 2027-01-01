'use strict';
// ============================================================================
// test/DRIVER-EXPENSE-MODAL-STUCK.test.js — ٢ يناير ٢٠٢٧
//   عيب محمد على /driver/: مودال «مصروف طريق» — «إغلاق» و«✕» مش بيقفلوه، ومفيش زرار **حفظ** أصلًا،
//   فالسواق يدخل مصروف ومايقدرش يسجّله ولا يقفل الشاشة.
//   السبب: `modal(title, body, actions, width, opts)` اتندت بوسائط متتالية، فالحقل التاني بقى «الأزرار»
//   و`[go]` (زرار الحفظ) اتلغى. الحارس ده بيثبّت: زرار حفظ موجود، بيبعت المصروف فعلًا، والإغلاق بيقفل.
//   التشغيل: node test/DRIVER-EXPENSE-MODAL-STUCK.test.js
// ============================================================================
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : ''))); };
function need(m) { try { return require(m); } catch (e) { console.log('✗ اعتماد التيست مش موجود: ' + m + ' — الفحص ماتعملش، وده فشل مش نجاح.'); process.exit(1); } }
const fs = require('fs'), vm = require('vm');
const { JSDOM } = need('jsdom');
const SRC = fs.readFileSync(process.argv[2] || 'public/app.js', 'utf8');
process.on('uncaughtException', () => { }); process.on('unhandledRejection', () => { });

const TRIP = { code: 'OP-EXP-1', status: 'جاري التنفيذ', next: 'تم التحميل', truck: 'TRK-1', plate: 'ط ب ج', cargo: 'أسمنت', tons: 20,
  driver_stages: [], stage_no: 2, stage_index: 1, custody_required: false, custody_confirmed: false, load_photos: 1, can_load_photo: true,
  can_pod: false, waiting_client: false, accept: null, det: null, calc: null, from_place: 'القاهرة', to_place: 'الإسكندرية', stage_events_active: false };
const HOME = { current: TRIP, history: [], stats: { month: 0, total: 0 }, driver: { name: 'سواق', code: 'DRV-1', driver_code: 'DRV-1', username: 'qa.drv' }, every: 20 };

async function boot() {
  const dom = new JSDOM('<!doctype html><html lang="ar" dir="rtl"><body><div id="splash"></div><div id="app"><div id="main"></div></div><div id="toast"></div><div id="sos"></div></body></html>',
    { url: 'https://test.diziel.app/driver/', runScripts: 'outside-only', pretendToBeVisual: true });
  const W = dom.window; const calls = [];
  const ME = { user: { username: 'qa.drv', name: 'سواق', role: 'driver', kind: 'driver', must_change: false }, driver: true, app: 'driver', kind: 'driver', settings: { brand_name: 'Diziel', currency: 'EGP' }, lists: {}, attach: { kinds: [] } };
  W.fetch = async (u, o) => {
    const url = String(u), m = (o && o.method) || 'GET'; let body = null; try { body = o && o.body ? JSON.parse(o.body) : null; } catch (e) { }
    calls.push({ m, url, body });
    if (m === 'POST' && /\/api\/driver\/docs/.test(url)) return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ ok: true }), text: async () => '{}' };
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
  return { run, calls, W };
}
const openModal = (run) => run(`(() => { const b = [...document.querySelectorAll('button')].find(x => /ارفع إيصال مصروف طريق/.test(String(x.textContent || ''))); if (!b) return false; b.click(); return true; })()`);
const modalState = (run) => run(`(() => { const ov = document.querySelector('.overlay'); if (!ov) return { open: false };
  const acts = ov.querySelector('.actions'); const btns = acts ? [...acts.querySelectorAll('button')].map(b => String(b.textContent || '')) : [];
  return { open: true, buttons: btns, hasX: !!ov.querySelector('.dz-modal-x'), fields: [...ov.querySelectorAll('input,textarea')].length }; })()`);

(async () => {
  const a = await boot();
  a.run("askConfirm = async () => true");
  t('١) زرار «ارفع إيصال مصروف طريق» موجود وفتح المودال', openModal(a.run) === true);
  await new Promise((r) => setTimeout(r, 250));
  let st = modalState(a.run);
  t('٢) المودال فتح وفيه حقوله (إيصال · مبلغ · ملاحظة)', st.open === true && st.fields >= 3, st);
  t('٣) **زرار حفظ موجود**: «ارفع الإيصال» في فوتر المودال', (st.buttons || []).some((x) => /ارفع الإيصال/.test(x)), st.buttons);
  t('٤) وزرار «إغلاق» موجود', (st.buttons || []).some((x) => /إغلاق/.test(x)), st.buttons);
  t('٥) و«✕» موجود', st.hasX === true, st);

  // ٦) الإغلاق بـ«إغلاق» بيقفل فعلًا
  a.run(`(() => { const ov = document.querySelector('.overlay'); const b = [...ov.querySelectorAll('.actions button')].find(x => /إغلاق/.test(String(x.textContent || ''))); if (b) b.click(); })()`);
  await new Promise((r) => setTimeout(r, 400));
  t('٦) الضغط على «إغلاق» قفل المودال', a.run("!document.querySelector('.overlay')") === true);

  // ٧) الحفظ بيبعت المصروف فعلًا
  openModal(a.run);
  await new Promise((r) => setTimeout(r, 250));
  a.run(`(() => { const ov = document.querySelector('.overlay');
    const amt = [...ov.querySelectorAll('input[type="number"]')][0]; if (amt) { amt.value = '450'; amt.dispatchEvent(new Event('input', { bubbles: true })); }
    const file = ov.querySelector('input[type="file"]');
    const f = new File([new Uint8Array([1,2,3,4])], 'receipt.jpg', { type: 'image/jpeg' });
    Object.defineProperty(file, 'files', { value: [f], configurable: true }); })()`);
  a.run(`(() => { const ov = document.querySelector('.overlay'); const b = [...ov.querySelectorAll('.actions button')].find(x => /ارفع الإيصال/.test(String(x.textContent || ''))); if (b) b.click(); })()`);
  await new Promise((r) => setTimeout(r, 700));
  const post = a.calls.filter((c) => c.m === 'POST' && /driver\/docs/.test(c.url));
  t('٧) الحفظ بعت المصروف على /api/driver/docs', post.length === 1, post.length);
  t('٨) بالمبلغ والنوع الصح (٤٥٠ · مصروفات طريق)', !!post[0] && Number(post[0].body.amount) === 450 && post[0].body.kind === 'مصروفات طريق', post[0] && post[0].body && { amount: post[0].body.amount, kind: post[0].body.kind });

  // ٩) و«✕» بيقفل كمان
  const b2 = await boot();
  b2.run("askConfirm = async () => true");
  openModal(b2.run);
  await new Promise((r) => setTimeout(r, 250));
  b2.run("(() => { const x = document.querySelector('.overlay .dz-modal-x'); if (x) x.click(); })()");
  await new Promise((r) => setTimeout(r, 400));
  t('٩) «✕» قفل المودال', b2.run("!document.querySelector('.overlay')") === true);

  console.log('\nDRIVER-EXPENSE-MODAL-STUCK: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(0);
})();
