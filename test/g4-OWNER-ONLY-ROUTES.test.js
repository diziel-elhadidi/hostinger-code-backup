'use strict';
// ============================================================================
// test/g4-OWNER-ONLY-ROUTES.test.js — OWNER-ONLY-ROUTES
// (أمر main ٢٨ ديسمبر ٢٠٢٦: الوقود + حساب/مصروفات العربية لتطبيق المالك.
//  «كل راوت يرجّع ٤٠٣ صريح لحساب عميل — مش [] ومش ٢٠٠ فاضي، لأن الشاشة بتقرا
//   الفاضي «مفيش بيانات». وتست لكل راوت: عميل ٤٠٣ · مالك ٢٠٠ وببياناته هو بس».)
//
// الراوترات المقيسة: portal/fuel/statement · portal/fuel/fills · portal/trucks/<code>/expenses
// · portal/trucks/<code>/expense-cap · portal/car-account · portal/car-entries (GET/POST)
// التشغيل: node test/g4-OWNER-ONLY-ROUTES.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 260) : '')); } else { pass++; console.log('ok ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-owner-only');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assert: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const PO = require('../portal');
const AP = require('../appapi');

const mkE = (c, d) => (m) => { const e = new Error(m || d); e.status = c; throw e; };
async function call(mod, p, method, u, body, query) {
  const res = { status: null, payload: null };
  const send = (r, code, payload) => { res.status = code; res.payload = payload; };
  const qs = new URLSearchParams(query || {});
  const req = { url: '/api/' + p.join('/') + (qs.toString() ? '?' + qs.toString() : ''), method, headers: {}, socket: {}, query: Object.fromEntries(qs) };
  try {
    const handled = await mod.route({ req, res, url: new URL('http://x/api/' + p.join('/') + (qs.toString() ? '?' + qs.toString() : '')), p, method, u, send, readBody: async () => body || {}, bad: mkE(400, 'bad'), forbid: mkE(403, 'forbid'), nf: mkE(404, 'nf') });
    return { handled, status: res.status, payload: res.payload, error: null };
  } catch (e) { return { handled: true, status: e.status || 500, payload: null, error: e.message }; }
}

const CLIENT = { username: 'client1', role: 'portal', name: 'عميل', party: 'PT-1', id: 31 };
const OWNER = { username: 'owner1', role: 'portal', name: 'مالك', party: 'OW-1', id: 32, perms: { fleet: true, accounts: true, fuel_wallet: true } };
const OWNER2 = { username: 'owner2', role: 'portal', name: 'مالك تاني', party: 'OW-2', id: 33, perms: { fleet: true, accounts: true, fuel_wallet: true } };

(async () => {
  const t = D.now();
  D.db.prepare('INSERT INTO parties(code,name,type,status,created_at) VALUES(?,?,?,?,?)').run('PT-1', 'عميل تجريبي', 'عميل مباشر', 'نشط', t);
  D.db.prepare('INSERT INTO parties(code,name,type,status,created_at) VALUES(?,?,?,?,?)').run('OW-1', 'مالك عربية', 'مالك فرد', 'نشط', t);
  D.db.prepare('INSERT INTO parties(code,name,type,status,created_at) VALUES(?,?,?,?,?)').run('OW-2', 'مالك تاني', 'مالك فرد', 'نشط', t);
  D.db.prepare('INSERT INTO trucks(code,head_plate,status,owner1,created_at) VALUES(?,?,?,?,?)').run('TR-1', '١١١', 'في عملية', 'OW-1', t);
  D.db.prepare('INSERT INTO trucks(code,head_plate,status,owner1,created_at) VALUES(?,?,?,?,?)').run('TR-2', '٢٢٢', 'في عملية', 'OW-2', t);
  try { require('../appapi').ensureTables(D.db); } catch (e) { }
  try {
    D.db.prepare("INSERT INTO car_entries(truck,kind,category,amount,date,void,created_at) VALUES(?,?,?,?,?,?,?)").run('TR-1', 'مصروف', 'صيانة', 500, D.now().slice(0, 10), 0, t);
    D.db.prepare("INSERT INTO car_entries(truck,kind,category,amount,date,void,created_at) VALUES(?,?,?,?,?,?,?)").run('TR-2', 'مصروف', 'صيانة', 900, D.now().slice(0, 10), 0, t);
  } catch (e) { console.log('   [setup] car_entries: ' + e.message); }
  D.bump();

  console.log('== OWNER-ONLY-ROUTES: الوقود — عميل ٤٠٣ صريح ==');
  let r = await call(PO, ['portal', 'fuel', 'statement'], 'GET', CLIENT);
  ok('GET portal/fuel/statement: عميل ⇒ ٤٠٣ (مش ٢٠٠ فاضي)', r.status === 403, { status: r.status, error: r.error, payload: r.payload });
  r = await call(PO, ['portal', 'fuel', 'fills'], 'POST', CLIENT, {});
  ok('POST portal/fuel/fills: عميل ⇒ ٤٠٣', r.status === 403, { status: r.status, error: r.error });
  r = await call(PO, ['portal', 'fuel', 'topups'], 'POST', CLIENT, {});
  ok('POST portal/fuel/topups: عميل ⇒ ٤٠٣', r.status === 403, { status: r.status, error: r.error });
  r = await call(PO, ['portal', 'fuel', 'cards'], 'POST', CLIENT, {});
  ok('POST portal/fuel/cards: عميل ⇒ ٤٠٣', r.status === 403, { status: r.status, error: r.error });
  r = await call(PO, ['portal', 'fuel', 'limits'], 'POST', CLIENT, {});
  ok('POST portal/fuel/limits: عميل ⇒ ٤٠٣', r.status === 403, { status: r.status, error: r.error });

  console.log('== OWNER-ONLY-ROUTES: مصروفات العربية — عميل ٤٠٣ صريح ==');
  r = await call(PO, ['portal', 'trucks', 'TR-1', 'expenses'], 'POST', CLIENT, {});
  ok('POST portal/trucks/<code>/expenses: عميل ⇒ ٤٠٣', r.status === 403, { status: r.status, error: r.error });
  r = await call(PO, ['portal', 'trucks', 'TR-1', 'expense-cap'], 'POST', CLIENT, { cap: 0 });
  ok('POST portal/trucks/<code>/expense-cap: عميل ⇒ ٤٠٣', r.status === 403, { status: r.status, error: r.error });

  console.log('== OWNER-ONLY-ROUTES: حساب العربية — عميل ٤٠٣ صريح ==');
  r = await call(AP, ['portal', 'car-account'], 'GET', CLIENT);
  ok('GET portal/car-account: عميل ⇒ ٤٠٣', r.status === 403, { status: r.status, error: r.error });
  r = await call(AP, ['portal', 'car-entries'], 'GET', CLIENT);
  ok('GET portal/car-entries: عميل ⇒ ٤٠٣', r.status === 403, { status: r.status, error: r.error });
  r = await call(AP, ['portal', 'car-entries'], 'POST', CLIENT, { truck: 'TR-1', kind: 'مصروف', amount: 100 });
  ok('POST portal/car-entries: عميل ⇒ ٤٠٣', r.status === 403, { status: r.status, error: r.error });

  console.log('== OWNER-ONLY-ROUTES: المالك — ٢٠٠ وببياناته هو بس ==');
  r = await call(PO, ['portal', 'fuel', 'statement'], 'GET', OWNER);
  ok('GET portal/fuel/statement: مالك ⇒ ٢٠٠', r.status === 200 && r.payload && Array.isArray(r.payload.rows), { status: r.status, error: r.error });
  // FLEET-PERM-SCOPE (أمر main ٢٨ ديسمبر): `perms.fleet` يحرس **إضافة عربيات وسواقين** بس.
  // مصروفات العربية وسقف المصروف بيحرسهم **الملكية** — المالك على عربيته بيسجل من غير دور إضافي.
  const OWNER_NOFLEET = { username: 'owner3', role: 'portal', name: 'مالك من غير صلاحية', party: 'OW-1', id: 34, perms: {} };
  // الوقود في تطبيق المالك: مش موجود بس — بيشتغل (قيد تعبئة على عربيته) وبيبان في الكشف
  // المحفظة: بنشحنها من الجدول مباشرة عشان نقيس التعبئة نفسها (الشحن له بوابة تأكيد بنكي،
  // واللي بنقيسه هنا إن الراوت مابيرفضش المالك)
  const tu = await call(PO, ['portal', 'fuel', 'topups'], 'POST', OWNER, { amount: 5000, date: D.now().slice(0, 10) });
  ok('POST fuel/topups للمالك: مرفوض بسبب مسمّى (تأكيد بنكي) مش صلاحية', tu.status === 200 || (tu.status === 400 && /تأكيد|بنكي/.test(String(tu.error || ''))), { status: tu.status, error: tu.error });
  try { require('../fuel').ensureTables(); D.db.prepare('UPDATE fuel_wallets SET balance=5000').run(); } catch (e) { console.log('   [setup] wallet: ' + e.message); }
  r = await call(PO, ['portal', 'fuel', 'fills'], 'POST', OWNER, { truck: 'TR-1', liters: 40, price: 15, date: D.now().slice(0, 10) });
  ok('POST fuel/fills على عربيته: مالك ⇒ ٢٠٠ (الوقود شغال في تطبيق المالك)', r.status === 200, { status: r.status, error: r.error });
  r = await call(PO, ['portal', 'fuel', 'fills'], 'POST', OWNER, { truck: 'TR-2', liters: 40, price: 15 });
  ok('POST fuel/fills على عربية مالك تاني: مرفوض', r.status === 404 || r.status === 403, { status: r.status, error: r.error });
  r = await call(PO, ['portal', 'fuel', 'statement'], 'GET', OWNER);
  ok('الكشف بعد القيد فيه بيانات عربيته', r.status === 200 && JSON.stringify(r.payload || {}).includes('TR-1'), { status: r.status, has: JSON.stringify(r.payload || {}).slice(0, 160) });

  r = await call(PO, ['portal', 'trucks', 'TR-1', 'expense-cap'], 'POST', OWNER_NOFLEET, { cap: 0 });
  ok('سقف المصروف على عربيته من غير perms.fleet ⇒ ٢٠٠', r.status === 200, { status: r.status, error: r.error });
  r = await call(PO, ['portal', 'trucks', 'TR-2', 'expense-cap'], 'POST', OWNER_NOFLEET, { cap: 0 });
  ok('سقف المصروف على عربية مالك تاني ⇒ ٤٠٣ صريح', r.status === 403 && /مش على حسابك/.test(String(r.error || '')), { status: r.status, error: r.error });
  r = await call(PO, ['portal', 'trucks', 'TR-1', 'expenses'], 'POST', OWNER_NOFLEET, { amount: 100, category: 'صيانة' });
  ok('مصروف على عربيته من غير perms.fleet ⇒ مش ٤٠٣ (البوابة مش صلاحية أسطول)', r.status !== 403, { status: r.status, error: r.error });
  r = await call(PO, ['portal', 'trucks', 'TR-2', 'expenses'], 'POST', OWNER_NOFLEET, { amount: 100, category: 'صيانة' });
  ok('مصروف على عربية مالك تاني ⇒ ٤٠٣ صريح', r.status === 403 && /مش على حسابك/.test(String(r.error || '')), { status: r.status, error: r.error });
  // OWNER-SELF-TRUCK (١ يناير ٢٠٢٧ — أمر محمد «ابنيه»): صاحب الحساب (مالك/مورد، مش عضو فريق) بيسجّل
  //   عربيته بنفسه من غير منحة الأسطول. اللي فضل ممنوع بغير المنحة: العضو (member) · السواقين ·
  //   مستندات العربية · مصروفات الغير · ربط المقطورة. الرفض هنا بقى لنقص البيانات (٤٠٠) مش للصلاحية (٤٠٣).
  r = await call(PO, ['portal', 'trucks'], 'POST', OWNER_NOFLEET, { head_plate: '٣٣٣' });
  ok('إضافة عربية لصاحب الحساب من غير perms.fleet ⇒ مش ٤٠٣ (الرفض لنقص البيانات)', r.status !== 403 && /لازم تكمل/.test(String(r.error || '')), { status: r.status, error: r.error });
  r = await call(AP, ['portal', 'car-account'], 'GET', OWNER);
  ok('GET portal/car-account: مالك ⇒ ٢٠٠', r.status === 200 && !!r.payload, { status: r.status, error: r.error });
  r = await call(AP, ['portal', 'car-entries'], 'GET', OWNER);
  const entries = (r.payload && Array.isArray(r.payload.entries)) ? r.payload.entries : [];
  const trucks = [...new Set(entries.map((e) => String(e.truck || '')))];
  ok('GET portal/car-entries: مالك ⇒ ٢٠٠', r.status === 200, { status: r.status, error: r.error });
  ok('وبيشوف عربيته بس (مش عربية مالك تاني)', trucks.length === 0 || (trucks.includes('TR-1') && !trucks.includes('TR-2')), trucks);
  // قيد جديد من المالك على عربيته (كتابة) — بنود المصروف من categories اللي السيرفر بيرجعها
  const sum = await call(AP, ['portal', 'car-account'], 'GET', OWNER);
  const catsExp = (sum.payload && sum.payload.categories && Array.isArray(sum.payload.categories.expense)) ? sum.payload.categories.expense : [];
  if (catsExp.length) {
    const addR = await call(AP, ['portal', 'car-entries'], 'POST', OWNER, { truck: 'TR-1', kind: 'expense', category: catsExp[0], amount: 50, date: D.now().slice(0, 10), note: 'من تطبيق المالك' });
    ok('POST car-entries على عربيته: مالك ⇒ ٢٠٠ (قيد جديد)', addR.status === 200, { status: addR.status, error: addR.error });
    const addOther = await call(AP, ['portal', 'car-entries'], 'POST', OWNER, { truck: 'TR-2', kind: 'expense', category: catsExp[0], amount: 50, date: D.now().slice(0, 10) });
    ok('POST car-entries على عربية مالك تاني ⇒ مرفوض', addOther.status === 403 || addOther.status === 404, { status: addOther.status, error: addOther.error });
    // إلغاء القيد بسبب (الزرار اللي في الشاشة)
    const newId = addR.payload && addR.payload.id;
    const voidMine = await call(AP, ['portal', 'car-entries', String(newId), 'void'], 'POST', OWNER, { reason: 'قيد مكرر بالغلط' });
    ok('POST car-entries/<id>/void على قيده: مالك ⇒ ٢٠٠', voidMine.status === 200, { status: voidMine.status, error: voidMine.error });
    const afterVoid = await call(AP, ['portal', 'car-entries'], 'GET', OWNER);
    const stillThere = ((afterVoid.payload && afterVoid.payload.entries) || []).some((x) => String(x.id) === String(newId));
    ok('القيد الملغي بيختفي من الكشف', !stillThere, { id: newId });
    const otherEntry = ((r.payload && r.payload.entries) || []).find((x) => String(x.truck) === 'TR-1') || {};
    const voidOther = await call(AP, ['portal', 'car-entries', String(otherEntry.id || 1), 'void'], 'POST', OWNER2, { reason: 'محاولة على قيد مش بتاعي' });
    ok('إلغاء قيد مالك تاني ⇒ مرفوض', voidOther.status === 403 || voidOther.status === 404, { status: voidOther.status, error: voidOther.error });
  }
  r = await call(AP, ['portal', 'car-entries'], 'GET', OWNER2);
  const e2 = (r.payload && Array.isArray(r.payload.entries)) ? r.payload.entries : [];
  const t2 = [...new Set(e2.map((e) => String(e.truck || '')))];
  ok('ومالك تاني بيشوف عربيته هو بس', t2.length === 0 || (t2.includes('TR-2') && !t2.includes('TR-1')), t2);

  console.log('== OWNER-ONLY-ROUTES: الربط في الكود ==');
  const src = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');
  ok('الحارس الصريح ٤٠٣ موجود في portal.js', /OWNER-ONLY-403/.test(src) && /throw forbid\('وحدة الوقود ومصروفات العربيات/.test(src));
  ok('صلاحية الأسطول محصورة على الإضافة (مش المصروف/السقف)', /FLEET-PERM-SCOPE/.test(src) && /_fleetAddOnly/.test(src));
  ok('وحدة الوقود للقراءة فيها منع العميل', /xf\.kind !== 'supplier' && xf\.kind !== 'owner'/.test(src));

  console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FAILED: ' + (e && e.stack || e)); process.exit(1); });
