'use strict';
// ============================================================================
// UJ-AQC-1 · UJ-MK-09 — القنوات اللي بيوصلوا منها · والتحويل من قناة لعميل
//   node test/uj-aqc1-mk09-channels.test.js
//
// اللي بيثبته:
//   UJ-AQC-1: قايمة قنوات واحدة (acqchannels.LIST) والتقرير بيعدّ كل قناة في صفها،
//             وأي قيمة غريبة بتتحسب «أخرى» وتظهر — مش بتختفي ومش بتلم كل حاجة في صف واحد.
//   UJ-MK-09: التحويل من قناة لعميل = تسجيلات القناة اللي بقى ليها طرف (signups.ref = كود الطرف)،
//             والنسبة محسوبة في مكان واحد، وقناة من غير تسجيلات نسبتها null مش صفر.
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');

const DIR = path.join(__dirname, '..', '.testdata-ujaqc1');
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';
process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');

try {
  const ep = require.resolve('../envguard');
  require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: {
    ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {},
    drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test',
    envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }),
  } };
} catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}

const D = require('../db');
const CH = require('../acqchannels');
const SR = require('../srcreport');

let pass = 0, fail = 0;
const t = async (label, fn) => { try { await fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };
const eq = (a, b, m) => ok(String(a) === String(b), (m || '') + ' — متوقع ' + b + ' · طلع ' + a);
const now = () => new Date().toISOString();
const row = (r, c) => (r || []).find((x) => x.channel === c) || {};

function mkSignup(channel, kind, ref) {
  const phone = '0110000' + String(Math.floor(Math.random() * 9000) + 1000);
  const uid = Number(D.db.prepare("INSERT INTO users(username,name,role,perms,phone,active,must_change,created_at) VALUES(?,?,?,?,?,1,0,?)").run(phone, 'ح ' + phone, 'portal', '{}', phone, now()).lastInsertRowid);
  D.db.prepare("INSERT INTO signups(user_id,kind,name,phone,status,created_at,src_channel,ref) VALUES(?,?,?,?,?,?,?,?)").run(uid, kind || 'client', 'تسجيل ' + phone, phone, 'معتمد', now(), channel, ref || null);
  return uid;
}
function mkParty(code) {
  D.db.prepare("INSERT INTO parties(code,name,type,status,approval,phone,created_at) VALUES(?,?,?,?,?,?,?)").run(code, 'طرف ' + code, 'عميل مباشر', 'نشط', 'معتمد', '0100000' + code.slice(-4), now());
}

(async () => {
  // الأطراف اللي التسجيلات اتحولت لها
  mkParty('CD-001'); mkParty('CD-002');

  // تسجيلات: واتساب (اتحولت لعميل) + واتساب (لسه) + «شريك» (صيغة قديمة = ترشيح) + قيمة غريبة
  mkSignup('واتساب', 'client', 'CD-001');
  mkSignup('واتساب', 'client', null);
  mkSignup('شريك', 'client', 'CD-002');
  mkSignup('لافتة', 'client', null);      // قيمة مش في القايمة ⇒ «أخرى»

  // طلبات ونقلات بقنوات من عالم المبيعات
  const comp = { R: {
    offers: [{ channel: 'موظف', status: 'تم الاتفاق' }, { channel: 'الموقع', status: 'مرسل للعميل' }, { channel: '', status: 'جديد' }],
    operations: [{ channel: 'موظف', client_price: 5000 }, { channel: 'تليفون', client_price: 1500 }],
  } };
  const rep = SR.build(comp, null);

  await t('UJ-AQC-1 القايمة معرّفة مرة واحدة بس في الكود (acqchannels)', () => {
    ok(CH.LIST.length > 3, 'القايمة لازم تكون كاملة');
    const walk = (dir, out) => { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { if (['node_modules', '.git', 'backups', 'test', 'data', '.testdata-ujaqc1', '.testdata-ujads4', '.testdata-ujdep22', '.testdata-ujdep23', '.testdata-ujaqc4', '.testdata-ujseo1'].includes(e.name)) continue; const f = path.join(dir, e.name); if (e.isDirectory()) walk(f, out); else if (/\.js$/.test(e.name)) out.push(f); } return out; };
    const literal = "['الموقع', 'واتساب', 'سوشيال', 'مكالمة', 'موظف', 'ترشيح', 'معرض', 'كود حملة', 'عميل قديم', 'مباشر', 'أخرى']";
    const hits = walk(path.join(__dirname, '..'), []).filter((f) => fs.readFileSync(f, 'utf8').indexOf(literal) >= 0);
    ok(hits.length === 1 && /acqchannels\.js$/.test(hits[0]), 'القايمة مكررة في: ' + hits.map((x) => path.basename(x)).join(', '));
    eq(rep.rows.length, CH.LIST.length, 'التقرير لازم يطلع صف لكل قناة');
  });

  await t('UJ-AQC-1 كل قناة في صفها: واتساب مش بتقع في «أخرى»', () => {
    eq(row(rep.rows, 'واتساب').signups, 2, 'تسجيلات واتساب');
    eq(row(rep.rows, 'واتساب').approved, 2, 'معتمد واتساب');
    eq(row(rep.rows, 'أخرى').signups, 1, 'القيمة الغريبة بتتحسب «أخرى»');
    eq(row(rep.rows, 'الموقع').signups, 0, 'الموقع مفيهوش تسجيلات');
  });

  await t('UJ-AQC-1 الصيغ القديمة بتتوحّد (شريك ⇒ ترشيح، تليفون ⇒ مكالمة)', () => {
    eq(row(rep.rows, 'ترشيح').signups, 1, 'شريك لازم تبقى ترشيح');
    eq(row(rep.rows, 'مكالمة').ops, 1, 'تليفون لازم تبقى مكالمة');
    eq(row(rep.rows, 'مكالمة').money, 1500, 'مبيعات قناة المكالمة');
    eq(row(rep.rows, 'موظف').ops, 1, 'نقلات الموظف');
    eq(row(rep.rows, 'موظف').money, 5000, 'مبيعات الموظف');
    eq(row(rep.rows, 'موظف').agreed, 1, 'اتفقنا في الموظف');
    eq(row(rep.rows, 'أخرى').requests, 1, 'الطلب بقناة فاضية بيتحسب «أخرى»');
  });

  await t('UJ-MK-09 التحويل من قناة لعميل: عميل = تسجيل له طرف فعلي', () => {
    eq(row(rep.rows, 'واتساب').clients, 1, 'عميل واتساب');
    eq(row(rep.rows, 'واتساب').conv_pct, 50, 'نسبة تحويل واتساب');
    eq(row(rep.rows, 'ترشيح').clients, 1, 'عميل الترشيح');
    eq(row(rep.rows, 'ترشيح').conv_pct, 100, 'نسبة تحويل الترشيح');
    eq(row(rep.rows, 'أخرى').clients, 0, 'مفيش عملاء في أخرى');
    eq(row(rep.rows, 'أخرى').conv_pct, 0, 'نسبة أخرى = ٠ لأن فيه تسجيل');
  });

  await t('UJ-MK-09 قناة من غير تسجيلات: النسبة null مش صفر', () => {
    ok(row(rep.rows, 'معرض').conv_pct === null, 'معرض من غير تسجيلات لازم null');
    ok(row(rep.rows, 'الموقع').conv_pct === null, 'الموقع من غير تسجيلات لازم null');
  });

  await t('UJ-MK-09 الإجمالي بيجمع كل القنوات (مفيش صف بيسقط)', () => {
    eq(rep.total.signups, 4, 'إجمالي التسجيلات');
    eq(rep.total.clients, 2, 'إجمالي العملاء');
    eq(rep.total.conv_pct, 50, 'نسبة التحويل الكلية');
    eq(rep.total.ops, 2, 'إجمالي النقلات');
    eq(rep.total.money, 6500, 'إجمالي المبيعات');
    const sumSignups = rep.rows.reduce((a, x) => a + x.signups, 0);
    eq(sumSignups, rep.total.signups, 'مجموع صفوف التسجيلات لازم يساوي الإجمالي');
  });

  await t('UJ-MK-09 النقلة الملغاة مش داخلة في مبيعات القناة ولا عدّاد النقلات (MONEY-PATH-NO-CANCEL-FILTER)', () => {
    const c2 = { R: { offers: [], operations: [
      { channel: 'موظف', client_price: 4000, status: 'تم التسليم' },
      { channel: 'موظف', client_price: 9000, status: 'ملغاة' },
    ] } };
    const r2 = SR.build(c2, null);
    eq(row(r2.rows, 'موظف').ops, 1, 'النقلة الملغاة مش بتتعدّ');
    eq(row(r2.rows, 'موظف').money, 4000, 'مبيعات القناة مستثنية الملغاة');
    eq(r2.total.money, 4000, 'الإجمالي مستثني الملغاة');
    eq(r2.total.ops, 1, 'إجمالي النقلات مستثني الملغاة');
  });

  await t('UJ-MK-09 النقلة التجريبية مش داخلة في مبيعات القناة على برود (srcreport)', () => {
    const c3 = { R: { offers: [], operations: [
      { channel: 'موظف', client_price: 4000, status: 'تم التسليم' },
      { channel: 'موظف', client_price: 7000, status: 'تم التسليم', is_test: 1 },
    ] } };
    // على برود isTestEnv() = false. الاستثناء بيشتغل على بيئة التيست بس (نفس قرار portal.js).
    const orig = D.isTestEnv; D.isTestEnv = () => false;
    let r3; try { r3 = SR.build(c3, null); } finally { D.isTestEnv = orig; }
    eq(row(r3.rows, 'موظف').ops, 1, 'النقلة التجريبية مش بتتعدّ');
    eq(row(r3.rows, 'موظف').money, 4000, 'مبيعات القناة مستثنية التيست');
    eq(r3.total.money, 4000, 'الإجمالي مستثني التيست');
  });

  await t('UJ-AQC-1 التقرير بيتحسب من تسجيلات النظام نفسها (مفيش قايمة مكررة في srcreport)', () => {
    const src = fs.readFileSync(path.join(__dirname, '..', 'srcreport.js'), 'utf8');
    ok(src.indexOf("req_channels") < 0, 'لسه بيقرا القايمة القديمة من meta');
    ok(/require\('\.\/acqchannels'\)/.test(src), 'لازم ياخد القنوات من acqchannels');
  });

  console.log('\n' + (fail ? '✗' : '✓') + ' UJ-AQC-1 · UJ-MK-09: ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('✗ انفجار: ' + (e && e.stack || e)); process.exit(1); });
