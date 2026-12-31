'use strict';
// ============================================================================
// BOL-AGENT-MISSING · AGENT-PRINT-OWN-COPY
//   node test/bol-agent-copy.test.js
//
// البندين: (١) الوكيل كان غايب عن البوليصة — مفيش طرف وكيل ولا اسم/رقم ولا مرجع
// عملية. (٢) الوكيل لازم يطبع نسخته هو (BOL-A-v1) مش نسخة المشغّل (BOL-S-v1).
// التيست بيبني اللقطة الحقيقية bol.buildSnapshot من قاعدة بيانات فيها عربية مربوطة
// بوكيل، وبيطبع النسختين بـbol.printHtml الحقيقية ويقارن.
// ============================================================================
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const DIR = path.join(os.homedir(), '.dz-test-bolagent');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const BOL = require('../bol');

// وكيل + عربية مربوطة بيه + عميل
D.db.prepare("INSERT INTO agents(code,name,name_ar,phone,status,track,join_date) VALUES(?,?,?,?,?,?,?)")
  .run('AG-B1', 'BOL Agent Co', 'وكيل البوليصة', '01000000999', 'نشط', 'عام', '2026-01-01');
const TR = D.insert('trucks', { head_plate: 'س ب ل 9001', type: 'تريلا', tons: 30, status: 'متاحة', approval: 'معتمد', agent: 'AG-B1', is_test: 0 }, 'test');
const CL = D.insert('parties', { name: 'عميل البوليصة', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000998', is_test: 0 }, 'test');
const OP = D.insert('operations', { truck: TR, start_date: '2026-12-20', status: 'جاري التنفيذ', approval: 'معتمد', offer: 'OF-B1', is_test: 0 }, 'test');

let SNAP = null;
t('اللقطة الحقيقية فيها طرف الوكيل بالكود والاسم والرقم والمرجع', () => {
  const trip = D.db.prepare('SELECT * FROM operations WHERE code=?').get(OP);
  ok(trip, 'النقلة مش موجودة');
  SNAP = BOL.buildSnapshot(trip);
  ok(SNAP && SNAP.parties && SNAP.parties.agent, 'اللقطة مفيهاش طرف وكيل خالص');
  ok(SNAP.parties.agent.code === 'AG-B1', 'كود الوكيل غلط: ' + JSON.stringify(SNAP.agent));
  ok(['وكيل البوليصة', 'BOL Agent Co'].includes(SNAP.parties.agent.name), 'اسم الوكيل غلط: ' + SNAP.parties.agent.name);
  ok(SNAP.parties.agent.phone === '01000000999', 'رقم الوكيل غلط: ' + SNAP.parties.agent.phone);
});

t('مرجع عملية الوكيل مطبوع في اللقطة', () => {
  ok('ref' in SNAP.parties.agent, 'مفيش حقل مرجع');
  ok(SNAP.parties.agent.ref === 'OF-B1', 'المرجع مش مرجع العملية: ' + SNAP.parties.agent.ref);
});

t('نسخة الوكيل معرّفة: BOL-A-v1 بلونها ونصها', () => {
  const C = BOL.BOL_COPIES;
  ok(C && C.agent, 'مفيش نسخة وكيل في النسخ');
  ok(C.agent.doc === 'BOL-A-v1', 'مستند نسخة الوكيل مش BOL-A-v1: ' + C.agent.doc);
  ok(/الوكيل/.test(C.agent.label), 'تسمية النسخة مش للوكيل: ' + C.agent.label);
  ok(C.carrier.doc === 'BOL-S-v1', 'نسخة المشغّل اتغيّرت: ' + C.carrier.doc);
  ok(C.agent.doc !== C.carrier.doc, 'الوكيل والمشغّل نفس المستند');
});

t('نسخة الوكيل المطبوعة بتطلع بمستند BOL-A-v1', () => {
  const bol = { id: 1, no: 'BOL-2026-0001', op_code: OP, snapshot: SNAP, issued_at: new Date().toISOString(), version: 1 };
  const html = BOL.printHtml(bol, 'agent', {});
  ok(typeof html === 'string' && html.length > 500, 'الطباعة مارجعتش HTML');
  ok(/BOL-A-v1/.test(html), 'نسخة الوكيل مش BOL-A-v1');
});

// BOL-AGENT-MISSING (٣١ ديسمبر ٢٠٢٦): الفجوة اتقفلت — الوكيل بقى مطبوع على البوليصة
// (اسم + كود + هاتف + مرجع العملية) في قسم «الأطراف». التيست كان بيثبت وجود الفجوة؛
// بقى بيثبت إنها اتقفلت، زي ما نصّه القديم طلب حرفيًا.
t('الوكيل مطبوع على البوليصة: الاسم والهاتف والمرجع', () => {
  const bol = { id: 1, no: 'BOL-2026-0001', op_code: OP, snapshot: SNAP, issued_at: new Date().toISOString(), version: 1 };
  const html = BOL.printHtml(bol, 'agent', {});
  ok(SNAP.parties.agent && SNAP.parties.agent.name, 'الوكيل مش في اللقطة أصلاً');
  ok(html.includes('BOL Agent Co') || html.includes('وكيل البوليصة'), 'اسم الوكيل مش مطبوع على الورقة');
  ok(html.includes('01000000999'), 'هاتف الوكيل مش مطبوع على الورقة');
  ok(html.includes('AG-B1'), 'كود الوكيل مش مطبوع على الورقة');
  ok(/مرجع عملية الوكيل/.test(html) && html.includes('OF-B1'), 'مرجع عملية الوكيل مش مطبوع');
  const noAgent = BOL.printHtml({ id: 2, no: 'BOL-2026-0002', op_code: OP, snapshot: Object.assign({}, SNAP, { parties: Object.assign({}, SNAP.parties, { agent: { code: null, name: null, ref: null, phone: null } }) }), issued_at: new Date().toISOString(), version: 1 }, 'agent', {});
  ok(!/مرجع عملية الوكيل/.test(noAgent), 'بوليصة من غير وكيل بتطبع سطر وكيل فاضي');
});

t('نسخة المشغّل المطبوعة بتفضل BOL-S-v1 ومش نسخة الوكيل', () => {
  const bol = { id: 1, no: 'BOL-2026-0001', op_code: OP, snapshot: SNAP, issued_at: new Date().toISOString(), version: 1 };
  const html = BOL.printHtml(bol, 'carrier', {});
  ok(/BOL-S-v1/.test(html), 'نسخة المشغّل مش BOL-S-v1');
  ok(!/BOL-A-v1/.test(html), 'نسخة المشغّل طلعت BOL-A-v1');
});

t('بوليصة من غير وكيل مابتطبعش اسم وكيل فاضي', () => {
  const TR2 = D.insert('trucks', { head_plate: 'س ب ل 9002', type: 'تريلا', tons: 30, status: 'متاحة', approval: 'معتمد', is_test: 0 }, 'test');
  const OP2 = D.insert('operations', { truck: TR2, start_date: '2026-12-21', status: 'جاري التنفيذ', approval: 'معتمد', is_test: 0 }, 'test');
  const snap2 = BOL.buildSnapshot(D.db.prepare('SELECT * FROM operations WHERE code=?').get(OP2));
  ok(!snap2.parties.agent || !snap2.parties.agent.code, 'الوكيل اتحسب موجود وهو مش مربوط: ' + JSON.stringify(snap2.parties.agent));
});

console.log('\n' + (fail ? fail + ' فشل · ' + pass + ' نجح' : 'كله تمام — ' + pass + ' نجح'));
process.exit(fail ? 1 : 0);
