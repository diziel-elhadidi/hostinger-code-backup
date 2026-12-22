'use strict';
// التيست بيقلع bol.js على قاعدة مؤقتة — بيوقف envguard/procsafe زي باقي التيستات (agentscope, boot-cols):
// المجلد مش على نمط الدريل والقاعدة مفيهاش ختم settings.env_name. صفر تغيير في أي تأكيد.
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}
// ============================================================================
// test/bol-vat-switch.test.js
// قرار محمد 222380752 (عبر main، ٢٢ ديسمبر ٢٠٢٦): الضريبة مقفولة لحد التسجيل.
// القاعدة: يا سطر الضريبة موجود والمبلغ مضاف على الإجمالي، يا الاتنين مش موجودين.
// ممنوع: السطر يتشال والمبلغ يفضل مضاف (ضريبة مخفية على ورقة بتتسلّم للعميل).
// ============================================================================
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('FAIL ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('PASS ' + l); } };

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'bol-vat-switch-'));
process.env.DATA_DIR = DIR;

// جدول الإعدادات — bol.js بيفتح قاعدته بنفسه من DATA_DIR
const pre = new DatabaseSync(path.join(DIR, 'app.db'));
pre.exec('CREATE TABLE IF NOT EXISTS settings(k TEXT PRIMARY KEY, v TEXT)');
pre.exec("INSERT OR REPLACE INTO settings(k,v) VALUES('vat_rate','0.14')");
pre.close();

const ROOT = path.join(__dirname, '..');
process.chdir(ROOT);
const BOL = require(path.join(ROOT, 'bol'));

const p2 = (n) => String(n).padStart(2, '0');
const d = new Date();
const TODAY = d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
const BASE = { code: 'OP-2026-0001', status: 'تم التسليم', start_date: TODAY, delivery_date: TODAY, on_time: 'نعم', client: 'CL-1', supplier: 'SUP-1', truck: 'TR-1', driver: 'DR-1', qty_plan: 20, tons: 20, c_rate: 1000, s_rate: 800, c_cur: 'EGP', s_cur: 'EGP', c_calc: 'بالطن', from_place: 'القاهرة', to_place: 'الإسكندرية', cargo: 'بضائع عامة', client_name: 'عميل تجريبي', supplier_name: 'مورد تجريبي' };
const EXTRA = { trucks: { code: 'TR-1', type: 'تريلا', head_plate: 'س ن ص 555', head_exp: '2027-06-01' }, drivers: { code: 'DR-1', name: 'سواق تجريبي' }, parties: { code: 'CL-1', name: 'عميل تجريبي' } };

const setSwitch = (v) => {
  const db = new DatabaseSync(path.join(DIR, 'app.db'));
  if (v == null) db.exec("DELETE FROM settings WHERE k='vat_registered'");
  else db.prepare("INSERT OR REPLACE INTO settings(k,v) VALUES('vat_registered',?)").run(String(v));
  db.close();
};
const render = (trip) => {
  const snap = BOL.buildSnapshot(trip, EXTRA);
  const html = BOL.printHtml({ snapshot: JSON.stringify(snap), verify_code: 'CCCC-0001', bol_no: 'DZL-2026-0091', signatures: [] }, 'client', {});
  return { money: snap.money || {}, html };
};

// ---------- ١) السويتش مقفول (غايب) + ضريبة مسجّلة على النقلة ----------
setSwitch(null);
let r = render(Object.assign({}, BASE, { c_vat_amt: 2800 }));
ok(r.money.client_prevat === 20000, 'الأساس قبل الضريبة ٢٠٬٠٠٠', r.money.client_prevat);
ok(r.money.client_total === 20000, 'السويتش مقفول + ضريبة مسجّلة ⇒ الإجمالي ٢٠٬٠٠٠ (الضريبة مش مضافة)', r.money.client_total);
ok(!/ضريبة القيمة المضافة/.test(r.html), 'ومفيش سطر ضريبة في الـHTML خالص');
ok(!/تُحتسب على الفاتورة/.test(r.html), 'ومفيش ملاحظة ضريبة');

// ---------- ٢) السويتش مقفول بقيمة صريحة false ----------
setSwitch('false');
r = render(Object.assign({}, BASE, { c_vat_amt: 2800 }));
ok(r.money.client_total === 20000 && !/ضريبة القيمة المضافة/.test(r.html), 'vat_registered=false نفس السلوك بالحرف');

// ---------- ٣) السويتش مفتوح + ضريبة مسجّلة ----------
setSwitch('true');
r = render(Object.assign({}, BASE, { c_vat_amt: 2800 }));
ok(r.money.vat_registered === true, 'السويتش مفتوح اتقرأ صح', r.money.vat_registered);
ok(r.money.client_total === 22800, 'السويتش مفتوح ⇒ الإجمالي ٢٢٬٨٠٠ (الضريبة مضافة)', r.money.client_total);
ok(/ضريبة القيمة المضافة/.test(r.html), 'وسطر الضريبة ظاهر');

// ---------- ٤) السويتش مفتوح + مفيش ضريبة مسجّلة ⇒ ملاحظة بس ----------
r = render(BASE);
ok(r.money.client_total === 20000, 'من غير ضريبة مسجّلة الإجمالي ٢٠٬٠٠٠', r.money.client_total);
ok(/تُحتسب على الفاتورة/.test(r.html), 'والملاحظة ظاهرة (السويتش مفتوح)');

// ---------- ٤ب) المسار التاني: مفيش c_vat_amt ومفيش cinv والسويتش مقفول ----------
// (سؤال main ٢٢ ديسمبر): هل الـ14% المحسوبة من vatRate بتتضاف على الإجمالي؟
setSwitch(null);
r = render(BASE);
ok(r.money.client_prevat === 20000, '٤ب) قبل الضريبة ٢٠٬٠٠٠', r.money.client_prevat);
ok(r.money.client_total === 20000, '٤ب) السويتش مقفول + مفيش c_vat_amt + مفيش cinv ⇒ الإجمالي ٢٠٬٠٠٠ بالحرف', r.money.client_total);
ok(/المطلوب من العميل<\/th><td class="num" data-label="المطلوب من العميل"><b>20,000\.00/.test(r.html), '٤ب) والرقم المطبوع في الـHTML 20,000.00');
ok(!/2,800|2800/.test(r.html), '٤ب) والـ14% المحسوبة (٢٬٨٠٠) مش مطبوعة في أي مكان');
ok(!/ضريبة القيمة المضافة/.test(r.html), '٤ب) ومفيش سطر ضريبة');

// ---------- ٥) الحالة اللي بتمنع الرجوع ----------
setSwitch(null);
r = render(Object.assign({}, BASE, { c_vat_amt: 5000 }));
ok(r.money.client_total === r.money.client_prevat, 'مستحيل: إجمالي فيه ضريبة وسطر مش موجود — الإجمالي = قبل الضريبة دايمًا لما السويتش مقفول', { total: r.money.client_total, prevat: r.money.client_prevat });

try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {}
console.log('\nBOL-VAT-SWITCH: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
