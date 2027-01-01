'use strict';
// ============================================================================
// test/DRIVER-LOADED-MARK-SILENT.test.js — ٢ يناير ٢٠٢٧
//   عيب محمد على /driver/: «تم التحميل» + «تأكيد» مابيعملوش حاجة — المرحلة فضلت «جاري التنفيذ».
//   الحقيقة: الطلب بيتبعت والسيرفر بيرفضه (سعر العميل · صور المرحلة · وزن …) والرفض كان بيظهر
//   كـtoast ٢.٥ ثانية ويطير، فالشاشة تبان ميتة. المطلوب: الرفض يفضل ظاهر جنب الزرار بنص السيرفر
//   وكود الرفض والناقص بالاسم، ويتشال أول ما محاولة تنجح.
//   التشغيل: node test/DRIVER-LOADED-MARK-SILENT.test.js
// ============================================================================
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : ''))); };
function need(m) { try { return require(m); } catch (e) { console.log('✗ اعتماد التيست مش موجود: ' + m + ' — الفحص ماتعملش، وده فشل مش نجاح.'); process.exit(1); } }
const fs = require('fs'), vm = require('vm');
const { JSDOM } = need('jsdom');
const SRC = fs.readFileSync(process.argv[2] || 'public/app.js', 'utf8');
process.on('uncaughtException', () => { }); process.on('unhandledRejection', () => { });

const TRIP = { code: 'OP-DRV-T1', status: 'جاري التنفيذ', next: 'تم التحميل', truck: 'TRK-1', plate: 'ط ب ج ١٢٣', cargo: 'أسمنت', tons: 20,
  driver_stages: [], stage_no: 1, stage_index: 0, custody_required: false, custody_confirmed: false, load_photos: 1, can_load_photo: true,
  can_pod: false, waiting_client: false, accept: null, det: null, calc: null, from_place: 'القاهرة', to_place: 'الإسكندرية' };
const HOME = { current: TRIP, history: [], stats: { month: 0, total: 0 }, driver: { name: 'سواق التيست', code: 'DRV-1', driver_code: 'DRV-1', username: 'qa.drv' }, every: 20 };

async function boot(statusReply) {
  const dom = new JSDOM('<!doctype html><html lang="ar" dir="rtl"><body><div id="splash"></div><div id="app"><div id="main"></div></div><div id="toast"></div><div id="sos"></div></body></html>',
    { url: 'https://test.diziel.app/driver/', runScripts: 'outside-only', pretendToBeVisual: true });
  const W = dom.window; const posts = [];
  const ME = { user: { username: 'qa.drv', name: 'سواق', role: 'driver', kind: 'driver', must_change: false, driver: 'DRV-1' }, driver: true, app: 'driver', kind: 'driver', settings: { brand_name: 'Diziel', currency: 'EGP' }, lists: {}, attach: { kinds: [] } };
  W.fetch = async (u, o) => {
    const url = String(u), m = (o && o.method) || 'GET';
    if (m === 'POST' && /\/api\/driver\/status/.test(url)) { posts.push(String((o && o.body) || ''));
      if (statusReply.ok === true) return { ok: true, status: 200, headers: { get: () => null }, json: async () => statusReply, text: async () => JSON.stringify(statusReply) };
      return { ok: false, status: statusReply.status, headers: { get: () => null }, json: async () => statusReply, text: async () => JSON.stringify(statusReply) }; }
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
  return { run, posts };
}
const clickStage = (run) => run(`(() => {
  const b = [...document.querySelectorAll('button')].find(x => /تم التحميل/.test(String(x.textContent || '')));
  if (!b) return false; b.click(); return true; })()`);
const refusal = (run) => run(`(() => { const p = document.querySelector('.drv-refusal');
  return { there: !!p, txt: p ? String(p.textContent || '') : '' }; })()`);

(async () => {
  // ---------- ١) السيرفر رفض (سعر العميل مش محسوب) ----------
  let a = await boot({ ok: false, code: 'CLIENT_PRICE_MISSING', error: 'سعر العميل غير محسوب على هذه الرحلة. لا يمكن تسجيل «تم التحميل» قبل تحديد التسعير.' });
  a.run("askConfirm = async () => true");   // الضغط على «تأكيد» في الحوار
  t('١) الزرار موجود على شاشة الرحلة', clickStage(a.run) === true);
  await new Promise((r) => setTimeout(r, 500));
  t('٢) الطلب اتبعت فعلًا للسيرفر (المشكلة مش في الزرار)', a.posts.length === 1, a.posts);
  let r = refusal(a.run);
  t('٣) الرفض ظاهر في بانل ثابت مش toast', r.there === true, r);
  t('٤) البانل فيه نص السيرفر بالحرف', /سعر العميل غير محسوب/.test(r.txt), r.txt.slice(0, 120));
  t('٥) وفيه كود الرفض', /CLIENT_PRICE_MISSING/.test(r.txt), r.txt.slice(0, 160));

  // ---------- ٢) الرفض بيفضل بعد إعادة الرسم (مش بيطير) ----------
  a.run("driverApp()");
  await new Promise((r2) => setTimeout(r2, 600));
  r = refusal(a.run);
  t('٦) البانل لسه ظاهر بعد إعادة رسم الشاشة', r.there === true, r);

  // ---------- ٣) رفض «صور المرحلة» بيسمّي الناقص ----------
  let b = await boot({ ok: false, code: 'PHOTOS_REQUIRED', error: 'المرحلة ما تتقفلش من غير: إيصال الميزان + إيصالات الطريق.', missing_slots: ['weigh', 'receipts'] });
  b.run("askConfirm = async () => true");
  clickStage(b.run);
  await new Promise((r3) => setTimeout(r3, 500));
  r = refusal(b.run);
  t('٧) رفض الصور ظاهر بالبانل', r.there === true, r);
  t('٨) والناقص متسمّى بالعربي (إيصال الميزان · إيصالات الطريق)', /إيصال الميزان/.test(r.txt) && /إيصالات الطريق/.test(r.txt), r.txt.slice(0, 200));

  // ---------- ٤) الضابط: لما السيرفر يقبل، البانل يتشال ----------
  let c = await boot({ ok: true, status: 'ok', stage_times: {} });
  c.run("askConfirm = async () => true");
  // نحط رفض قديم على الشاشة الأول، وبعدين نحاول محاولة ناجحة
  c.run("drvStageRefusal = { op: 'OP-DRV-T1', code: 'OLD', msg: 'رفض قديم' }");
  c.run("driverApp()");
  await new Promise((r4) => setTimeout(r4, 600));
  const before = refusal(c.run);
  clickStage(c.run);
  await new Promise((r5) => setTimeout(r5, 600));
  const after = refusal(c.run);
  t('٩) الضابط السالب: الرفض القديم كان ظاهر قبل المحاولة', before.there === true, before);
  t('١٠) بعد محاولة ناجحة البانل بيتشال', after.there === false, after);

  console.log('\nDRIVER-LOADED-MARK-SILENT: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(0);
})();
