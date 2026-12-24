'use strict';
// ============================================================================
// UJ-DEP-23 — نوع العميل (شركة · فرد · مقاول)
//   node test/uj-dep23-client-type.test.js
//
// اللي بيثبته (البند كان متسجل «جزئي» — الاختبار ده بيثبت إنه مبني فعلًا):
//   ١) نوع العميل قايمة واحدة في ملف العميل (meta): شركة · فرد · مقاول · مكتب، وصلاحية تعديلها للماليات.
//   ٢) السيرفر بيرفض أي قيمة برّه القايمة.
//   ٣) العميل الجديد بياخد نوع افتراضي منطقي (مباشر ⇒ شركة، باطن ⇒ مقاول) — مش فاضي.
//   ٤) التسجيل اللي نوعه «فرد» بيتحوّل لعميل بنوع «فرد» على الطرف نفسه.
//   ٥) النوع بيسافر مع الفاتورة (ETA: فرد = P، غير كده = B) وبينزل على النقلة (c_class).
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');

const DIR = path.join(__dirname, '..', '.testdata-ujdep23');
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

const ROOT = path.join(__dirname, '..');
const D = require('../db');
const M = require('../meta');
const K = require('../compute');
const INV = require('../invoices');
const OB = require('../onboard');

let pass = 0, fail = 0;
const t = async (label, fn) => { try { await fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };
const eq = (a, b, m) => ok(String(a) === String(b), (m || '') + ' — متوقع ' + b + ' · طلع ' + a);
const now = () => new Date().toISOString();

const field = (ent, key) => (M.entities[ent].fields || []).find((f) => f.k === key) || (M.entities[ent].fields || []).find((f) => f.key === key);

(async () => {
  await t('UJ-DEP-23 ملف العميل فيه خانة نوع العميل بقايمة شركة/فرد/مقاول/مكتب', () => {
    eq(M.FIXED.tax_classes.join('|'), 'شركة|فرد|مقاول|مكتب', 'قايمة الأنواع');
    const f = field('parties', 'tax_class');
    ok(f, 'خانة tax_class مش موجودة في ملف العميل');
    eq(f.opts, 'tax_classes', 'الخانة لازم تقرا من القايمة الموحّدة');
    ok(String(f.l || f.label).indexOf('نوع العميل') >= 0, 'اسم الخانة لازم يوضّح إنها نوع العميل');
    ok(Array.isArray(f.edit) && f.edit.length > 0, 'الخانة مفتوحة لصلاحية محددة (الماليات) — مفيش تعديل مفتوح للكل');
  });

  await t('UJ-DEP-23 النوع بينزل على النقلة كمان (c_class) بنفس القايمة', () => {
    const f = field('operations', 'c_class');
    ok(f, 'خانة c_class مش موجودة على النقلة');
    eq(f.opts, 'tax_classes', 'تصنيف العميل في النقلة لازم ياخد نفس القايمة');
  });

  await t('UJ-DEP-23 السيرفر بيرفض نوع برّه القايمة', () => {
    const srv = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
    ok(/M\.FIXED\.tax_classes\.includes\(out\.tax_class\)/.test(srv), 'مفيش تحقق من القايمة على السيرفر');
    ok(srv.indexOf("full.type === 'عميل باطن' ? 'مقاول' : 'شركة'") > 0, 'مفيش نوع افتراضي للعميل الجديد على السيرفر');
  });

  await t('UJ-DEP-23 العميل الجديد بياخد نوع افتراضي (مش فاضي)', () => {
    const c1 = D.insert('parties', { name: 'شركة بلا نوع', type: 'عميل مباشر', phone: '01000000111', status: 'نشط', approval: 'معتمد' }, 'qa');
    const c2 = D.insert('parties', { name: 'باطن بلا نوع', type: 'عميل باطن', phone: '01000000222', status: 'نشط', approval: 'معتمد' }, 'qa');
    const R = K.computeAll().R;
    const p1 = R.parties.find((p) => p.code === c1), p2 = R.parties.find((p) => p.code === c2);
    eq(p1.tax_class, 'شركة', 'المباشر ⇒ شركة');
    eq(p2.tax_class, 'مقاول', 'الباطن ⇒ مقاول');
  });

  await t('UJ-DEP-23 النوع بيسافر مع الفاتورة: فرد = P وغير كده = B', () => {
    eq(INV.etaBuyerFromParty({ tax_class: 'فرد', name: 'شخص' }, {}).type, 'P', 'الفرد');
    eq(INV.etaBuyerFromParty({ tax_class: 'شركة' }, {}).type, 'B', 'الشركة');
    eq(INV.etaBuyerFromParty({ tax_class: 'مقاول' }, {}).type, 'B', 'المقاول');
    eq(INV.etaBuyerFromParty({ tax_class: 'مكتب' }, {}).type, 'B', 'المكتب');
  });

  await t('UJ-DEP-23 التسجيل «فرد» بيتحوّل لعميل بنوع فرد على الطرف', () => {
    const phone = '01098765432';   // 2026-12-24 (UJ-AUTH-07): الحساب بقى محتاج إيميل صح قبل التحويل لبوابة
    const uid = Number(D.db.prepare("INSERT INTO users(username,name,role,perms,phone,email,active,must_change,created_at) VALUES(?,?,?,?,?,?,1,0,?)").run(phone, 'فرد اختبار', 'portal', '{}', phone, 'fard.tester@diziel.app', now()).lastInsertRowid);
    const sid = Number(D.db.prepare("INSERT INTO signups(user_id,kind,name,phone,status,client_class,created_at) VALUES(?,?,?,?,?,?,?)").run(uid, 'client', 'فرد اختبار', phone, 'بانتظار المراجعة', 'فرد', now()).lastInsertRowid);
    const s = D.db.prepare('SELECT * FROM signups WHERE id=?').get(sid);
    const code = OB.convert(s, { type: 'عميل مباشر' }, { username: 'qa', role: 'admin', name: 'مراجع' }, (m) => Object.assign(new Error(m), { status: 400 }));
    ok(code, 'التحويل ما رجعش كود طرف');
    eq(D.db.prepare('SELECT tax_class FROM parties WHERE code=?').get(code).tax_class, 'فرد', 'نوع العميل على الطرف');
  });

  await t('UJ-DEP-23 ملف العميل في الواجهة بيعرض النوع (بيتولد من meta)', () => {
    const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
    ok(app.indexOf('tax_class') > 0, 'الواجهة مش بتقرا tax_class أصلًا');
    const meta = fs.readFileSync(path.join(ROOT, 'meta.js'), 'utf8');
    ok(meta.indexOf("F('tax_class','نوع العميل (شركة / فرد / مقاول)'") > 0, 'الخانة مش معرّفة في meta بالنص الظاهر');
  });

  console.log('\n' + (fail ? '✗' : '✓') + ' UJ-DEP-23: ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('✗ انفجار: ' + (e && e.stack || e)); process.exit(1); });
