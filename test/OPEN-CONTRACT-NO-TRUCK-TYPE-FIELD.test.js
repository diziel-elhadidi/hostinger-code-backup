'use strict';
// ============================================================================
// test/OPEN-CONTRACT-NO-TRUCK-TYPE-FIELD.test.js — ٢ يناير ٢٠٢٧
//   عيب محمد: فاليديشن **مشترك** بيطلب «نوع الشاحنات» في فورم «عقد مفتوح» — والفورم ده مش بيرندره
//   (٥ selects بس: الوحدة · مواصفات الشاحنة · السداد · ميعاد الدفع · التأمين) ⇒ العقد المفتوح مستحيل يتبعت.
//   الحارس: عقد مفتوح بكل حقوله ⇒ الطلب بيتبعت (ومن غير truck_type) · و«طلبات متعددة» لسه بتطلب الحقل
//   بالاسم. و«مواصفات الشاحنة» (veh_body) اختيارية على السيرفر — مش بنخترع شرط.
//   التشغيل: node test/OPEN-CONTRACT-NO-TRUCK-TYPE-FIELD.test.js
// ============================================================================
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : ''))); };
function need(m) { try { return require(m); } catch (e) { console.log('✗ اعتماد التيست مش موجود: ' + m + ' — الفحص ماتعملش، وده فشل مش نجاح.'); process.exit(1); } }
const fs = require('fs'), vm = require('vm');
const { JSDOM } = need('jsdom');
const SRC = fs.readFileSync(process.argv[2] || 'public/app.js', 'utf8');
process.on('uncaughtException', () => { }); process.on('unhandledRejection', () => { });

async function boot() {
  const dom = new JSDOM('<!doctype html><html lang="ar" dir="rtl"><body><div id="splash"></div><div id="app"><div id="main"></div></div><div id="toast"></div><div id="sos"></div></body></html>',
    { url: 'https://test.diziel.app/client/', runScripts: 'outside-only', pretendToBeVisual: true });
  const W = dom.window; const posts = [];
  const ME = { user: { username: 'c1', name: 'عميل', role: 'client', kind: 'client', must_change: false }, kind: 'client', settings: { brand_name: 'Diziel', currency: 'EGP' }, lists: {}, attach: { kinds: [] } };
  W.fetch = async (u, o) => {
    const url = String(u), m = (o && o.method) || 'GET'; let body = null; try { body = o && o.body ? JSON.parse(o.body) : null; } catch (e) { }
    if (m === 'POST' && /\/api\/portal\/contracts/.test(url)) { posts.push(body); return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ ok: true, id: 5 }), text: async () => '{}' }; }
    let j = {};
    if (/\/api\/portal\/home/.test(url)) j = { kind: 'client', perms: { request: true }, requests: [], lists: { truck_type_allowed: ['تريلا', 'جامبو'] } };
    else if (/\/api\/portal\/me/.test(url)) j = { kind: 'client', name: 'عميل', role: 'client', username: 'c1' };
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
// يملأ حقل بالليبل الظاهر على الشاشة — زي ما المستخدم بيعمل
const fillByLabel = (run, label, val) => run(`(() => {
  const lab = [...document.querySelectorAll('.overlay label')].find(l => String(l.textContent || '').indexOf(${JSON.stringify(label)}) >= 0);
  if (!lab) return false;
  const box = lab.closest('.field') || lab.parentElement;
  const el = box.querySelector('input:not([type="date"]),textarea') || box.querySelector('select') || box.querySelector('input'); if (!el) return false;
  el.value = ${JSON.stringify(val)}; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
const submit = (run) => run(`(() => { const b = document.querySelector('.overlay .actions button.gold'); if (!b) return false; b.click(); return true; })()`);
const errText = (run) => run("(() => { const e = document.querySelector('.overlay .err'); return e ? String(e.textContent || '') : ''; })()");

(async () => {
  // ---------- عقد مفتوح (long) ----------
  const a = await boot();
  a.run("contractForm('long')");
  await new Promise((r) => setTimeout(r, 400));
  fillByLabel(a.run, 'الشركة / الجهة', 'شركة التيست');
  fillByLabel(a.run, 'المسار — من', 'القاهرة');
  fillByLabel(a.run, 'المسار — إلى', 'الإسكندرية');
  fillByLabel(a.run, 'بداية العقد', '2027-02-01');
  fillByLabel(a.run, 'نهاية العقد', '2027-06-30');
  fillByLabel(a.run, 'الكمية المتفق عليها', '20');
  fillByLabel(a.run, 'ميعاد الدفع', 'on_delivery');
  fillByLabel(a.run, 'التأمين', 'uninsured');
  await new Promise((r) => setTimeout(r, 200));
  submit(a.run);
  await new Promise((r) => setTimeout(r, 600));
  t('١) عقد مفتوح بكل حقوله: الطلب اتبعت للسيرفر', a.posts.length === 1, { posts: a.posts.length, err: errText(a.run).slice(0, 120) });
  t('٢) والرسالة اللي كانت بتمنعه («نوع الشاحنات») مش ظاهرة', !/نوع الشاحنات/.test(errText(a.run)), errText(a.run).slice(0, 120));
  t('٣) والـbody مفيهوش truck_type أصلًا (الحقل مش في الفورم)', a.posts.length === 1 && !('truck_type' in a.posts[0]), a.posts[0] && Object.keys(a.posts[0]).slice(0, 20));
  t('٤) والـkind صح: long', a.posts.length === 1 && a.posts[0].kind === 'long', a.posts[0] && a.posts[0].kind);

  // ---------- الضابط: «طلبات متعددة» لسه بتطلب نوع الشاحنات ----------
  const b = await boot();
  b.run("contractForm('open')");
  await new Promise((r) => setTimeout(r, 400));
  fillByLabel(b.run, 'عدد الشاحنات المطلوبة', '3');
  fillByLabel(b.run, 'مسار التحميل المتكرر', 'القاهرة');
  fillByLabel(b.run, 'مسار التسليم المتكرر', 'الجيزة');
  fillByLabel(b.run, 'بداية العقد', '2027-02-01');
  fillByLabel(b.run, 'نهاية العقد', '2027-06-30');
  fillByLabel(b.run, 'الكمية المتفق عليها', '10');
  fillByLabel(b.run, 'ميعاد الدفع', 'on_delivery');
  fillByLabel(b.run, 'التأمين', 'uninsured');
  await new Promise((r) => setTimeout(r, 200));
  submit(b.run);
  await new Promise((r) => setTimeout(r, 500));
  t('٥) «طلبات متعددة» من غير نوع شاحنات: مفيش إرسال', b.posts.length === 0, b.posts.length);
  t('٦) والرسالة بتسمّي الحقل «نوع الشاحنات»', /نوع الشاحنات/.test(errText(b.run)), errText(b.run).slice(0, 120));

  console.log('\nOPEN-CONTRACT-NO-TRUCK-TYPE-FIELD: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(0);
})();
