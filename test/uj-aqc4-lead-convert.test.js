'use strict';
// ============================================================================
// UJ-AQC-4 — التحويل لعميل (زرار تحويل من الفرصة لملف العميل)
//   node test/uj-aqc4-lead-convert.test.js
//
// اللي بيثبته:
//   ١) التحويل بيعمل طرف جديد بنفس بيانات الفرصة وموظف السيلز، والفرصة بتبقى «تم الفوز» ومربوطة بالعميل.
//   ٢) عروض الفرصة وعروض الأسعار والتعليقات وسجل التواصل بتتنقل للعميل — مفيش حاجة بتفضل معلقة على الفرصة.
//   ٣) النوع محصور في عميل مباشر/باطن، والفرصة اللي اتحولت قبل كده مش بتتحول تاني.
//   ٤) الزرار والمسار موجودين في الواجهة والسيرفر.
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');

const DIR = path.join(__dirname, '..', '.testdata-ujaqc4');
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
const LC = require('../leadconvert');
require('../schemafix').ensure(D.db);   // نفس اللي بيحصل عند إقلاع السيرفر: الجداول الناقصة بتتعمل
require('../salesquotes').init();       // عروض أسعار المبيعات (جدولها بيتعمل عند الإقلاع زي ما السيرفر بيعمل)

let pass = 0, fail = 0;
const t = async (label, fn) => { try { await fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };
const eq = (a, b, m) => ok(String(a) === String(b), (m || '') + ' — متوقع ' + b + ' · طلع ' + a);
const now = () => new Date().toISOString();

function mkLead(extra) {
  const o = Object.assign({ name: 'شركة الأمل', contact: 'أحمد', phone: '01011112222', stage: 'قيد التفاوض', source: 'الموقع', created_at: now() }, extra || {});
  return D.insert('leads', o, 'qa');
}

(async () => {
  const u = { username: 'qa', role: 'admin', name: 'مراجع' };
  const bad = (m) => Object.assign(new Error(m), { status: 400 });

  await t('UJ-AQC-4 التحويل بيعمل عميل بنفس البيانات ويربط الفرصة بيه', () => {
    const code = mkLead({ sales_emp: null });
    const before = D.getRow('leads', code);
    const client = LC.toClient(before, 'عميل مباشر', u, bad);
    ok(client, 'مفيش كود عميل');
    const p = D.getRow('parties', client);
    ok(p, 'الطرف مش موجود');
    eq(p.name, before.name, 'الاسم');
    eq(p.phone, before.phone, 'التليفون');
    eq(p.type, 'عميل مباشر', 'النوع');
    const after = D.getRow('leads', code);
    eq(after.client, client, 'الفرصة لازم تتربط بالعميل');
    eq(after.stage, 'تم الفوز', 'مرحلة الفرصة');
  });

  await t('UJ-AQC-4 عروض الفرصة وسجل التواصل والتعليقات بتتنقل للعميل', () => {
    const code = mkLead({ name: 'شركة النقل السريع', phone: '01033334444' });
    const offer = D.insert('offers', { date: '2026-12-20', client: null, lead: code, from_place: 'القاهرة', to_place: 'أسيوط', status: 'جديد', approval: 'معتمد' }, 'qa');
    D.db.prepare("INSERT INTO interactions(code,date,lead,type,topic,summary,created_at) VALUES(?,?,?,?,?,?,?)").run('IN-T1', '2026-12-20', code, 'مكالمة', 'مبيعات', 'اتكلمنا', now());
    D.db.prepare("INSERT INTO comments(ref_e,ref_code,body,created_at,created_by) VALUES(?,?,?,?,?)").run('leads', code, 'ملاحظة', now(), 'qa');
    const client = LC.toClient(D.getRow('leads', code), 'عميل باطن', u, bad);
    eq(D.db.prepare('SELECT client FROM offers WHERE code=?').get(offer).client, client, 'العرض لازم يتنقل للعميل');
    eq(D.db.prepare('SELECT party FROM interactions WHERE code=?').get('IN-T1').party, client, 'سجل التواصل');
    ok(D.db.prepare('SELECT lead FROM interactions WHERE code=?').get('IN-T1').lead == null, 'الفرصة لازم تتفضى من سجل التواصل');
    eq(D.db.prepare("SELECT ref_code FROM comments WHERE body='ملاحظة'").get().ref_code, client, 'التعليقات');
  });

  await t('UJ-AQC-4 نوع غلط مرفوض (مفيش طرف بنوع مش عميل)', () => {
    const code = mkLead({ name: 'شركة نوع غلط', phone: '01055556666' });
    let err = null;
    try { LC.toClient(D.getRow('leads', code), 'مورد', u, bad); } catch (e) { err = e; }
    ok(err, 'التحويل بنوع «مورد» كان لازم يفشل');
    ok(!D.getRow('leads', code).client, 'الفرصة ما لازمش تتعلّم إنها اتحولت');
  });

  await t('UJ-AQC-4 الفرصة اللي اتحولت مش بتتحول تاني (السيرفر بيرفض)', () => {
    const srv = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
    ok(/p\[2\] === 'convert'/.test(srv), 'مسار التحويل مش موجود');
    ok(srv.indexOf('تم تحويله بالفعل إلى') > 0, 'مفيش منع لتحويل الفرصة مرتين');
    ok(srv.indexOf("['عميل مباشر', 'عميل باطن'].includes(b.type)") > 0, 'مفيش تحقق من نوع العميل');
    ok(/require\('\.\/leadconvert'\)\.toClient/.test(srv), 'السيرفر لازم يستخدم نفس دالة التحويل (مكان واحد)');
  });

  await t('UJ-AQC-4 زرار التحويل موجود في شاشة الفرص', () => {
    const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
    ok(app.indexOf('تحويل إلى عميل — ') > 0, 'نافذة التحويل مش موجودة');
    ok(app.indexOf('leads/${row.code}/convert') > 0, 'الواجهة مش بتنادي مسار التحويل');
    ok(app.indexOf('تحويل إلى عميل') > 0 && app.indexOf('تم إنشاء العميل') > 0, 'رسالة النجاح مش موجودة');
  });

  console.log('\n' + (fail ? '✗' : '✓') + ' UJ-AQC-4: ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('✗ انفجار: ' + (e && e.stack || e)); process.exit(1); });
