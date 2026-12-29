'use strict';
// ============================================================================
// test/bol-print-fields.test.js — BOL-PRINT-FIELDS
//   العيب: حقول الحاويات (رقم/نوع/وزن) والجمارك (المنفذ/مين يتحمل التخليص) والدولة ونقاط الرحلة
//   موجودة في الداتا (offers) ومكانتش بتوصل للـsnapshot ولا بتتطبع على البوليصة.
//   الحل: الحقول داخلة الـsnapshot وبتتطبع لو موجودة (مش صفوف «—» على كل بوليصة).
//   node test/bol-print-fields.test.js
// ============================================================================
const D0 = require('./_drill').mk('bolprint');
process.env.DATA_DIR = D0;
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' :: ' + x : '')); } };

(async () => {
  try {
    const { DatabaseSync } = require('node:sqlite');
    const path = require('node:path');
    const db = new DatabaseSync(path.join(D0, 'app.db'));
    const BOL = require('../bol');
    db.exec('DROP TABLE IF EXISTS offers');
    db.exec('CREATE TABLE offers (code TEXT PRIMARY KEY, client TEXT, from_place TEXT, to_place TEXT, cargo TEXT, tons REAL, container_no TEXT, container_type TEXT, container_weight REAL, country TEXT, customs_port TEXT, customs_bearer TEXT, stops TEXT)');
    const stops = JSON.stringify([{ seq: 1, type: 'load', place: 'القاهرة', date: '2026-12-25' }, { seq: 2, type: 'unload', place: 'الإسكندرية', date: '2026-12-26', notes: 'تفريغ بميناء' }]);
    db.prepare('INSERT INTO offers (code, client, from_place, to_place, cargo, tons, container_no, container_type, container_weight, country, customs_port, customs_bearer, stops) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .run('OF-BP-1', 'CL-1', 'القاهرة', 'الإسكندرية', 'بضائع عامة', 30, 'MSKU1234567', '40 قدم', 24000, 'السعودية', 'منفذ السلوم', 'ديزل', stops);
    const trip = { code: 'OP-BP-1', offer: 'OF-BP-1', truck: 'TR-1', driver: 'DR-1' };
    const snap = BOL.buildSnapshot(trip);

    // ١) الـsnapshot شايل الحقول
    const ct = (snap.cargo || {}).container || {}, inn = (snap.cargo || {}).intl || {};
    ok('١) رقم الحاوية في الـsnapshot', ct.no === 'MSKU1234567', JSON.stringify(ct));
    ok('١) نوع الحاوية', ct.type === '40 قدم', String(ct.type));
    ok('١) وزن الحاوية', ct.weight === 24000, String(ct.weight));
    ok('١) الدولة', inn.country === 'السعودية', String(inn.country));
    ok('١) المنفذ الجمركي', inn.customs_port === 'منفذ السلوم', String(inn.customs_port));
    ok('١) مين يتحمل التخليص', inn.customs_bearer === 'ديزل', String(inn.customs_bearer));
    ok('١) نقاط الرحلة (٢)', Array.isArray(snap.cargo.stops) && snap.cargo.stops.length === 2, JSON.stringify(snap.cargo.stops));

    // ٢) الطباعة: الحقول ظاهرة على الورقة
    const bolRow = { bol_no: 'BOL-BP-1', verify_code: 'ABC123', version: 1, issued_at: new Date().toISOString(), status: 'valid', op_code: 'OP-BP-1', snapshot: JSON.stringify(snap) };
    const html = BOL.printHtml(bolRow, 'client');
    ok('٢) رقم الحاوية مطبوع', /MSKU1234567/.test(html));
    ok('٢) عنوان «رقم الحاوية» مطبوع', /رقم الحاوية/.test(html));
    ok('٢) نوع الحاوية مطبوع', /40 قدم/.test(html));
    ok('٢) الدولة مطبوعة', /السعودية/.test(html));
    ok('٢) المنفذ الجمركي مطبوع', /منفذ السلوم/.test(html));
    ok('٢) نقاط الرحلة مطبوعة', /نقاط الرحلة/.test(html) && /الإسكندرية/.test(html));

    // ٣) بوليصة بلا الحقول: مفيش صفوف فاضية
    db.prepare("UPDATE offers SET container_no=NULL, container_type=NULL, container_weight=NULL, country=NULL, customs_port=NULL, customs_bearer=NULL, stops=NULL WHERE code='OF-BP-1'").run();
    const snap2 = BOL.buildSnapshot(trip);
    const html2 = BOL.printHtml(Object.assign({}, bolRow, { snapshot: JSON.stringify(snap2) }), 'client');
    ok('٣) بلا بيانات: مفيش عنوان «رقم الحاوية»', !/رقم الحاوية/.test(html2));
    ok('٣) بلا بيانات: مفيش «نقاط الرحلة»', !/نقاط الرحلة/.test(html2));

    // ٤) الوسيط (الرقم الضريبي + المسؤول) · التصريح · هاتف السائق حسب النسخة · وحدة المرور · قوائم الشحنة لكل نسخة
    const base = JSON.parse(JSON.stringify(snap2));
    const withAll = JSON.parse(JSON.stringify(base));
    withAll.parties.broker.tax_no = '762692901';
    withAll.parties.broker.ops_contact = 'أحمد فتحي';
    withAll.cargo.permit = { req: 'نعم', type: 'تصريح أمني', no: 'PRM-77', exp: '2027-01-31' };
    withAll.truck.driver = { name: 'سائق تجريبي', phone: '01012345678', license_no: 'LIC-9' };
    withAll.truck.traffic_dept = 'مرور الجيزة';
    withAll.cargo.condition = 'سليمة';
    withAll.cargo.requirements = 'بدون رطوبة';
    withAll.cargo.insurance = { company: 'مصر للتأمين', price: 900 };
    const H = (snap, copy) => BOL.printHtml(Object.assign({}, bolRow, { snapshot: JSON.stringify(snap) }), copy);
    const hc = H(withAll, 'client'), hcar = H(withAll, 'carrier'), hcon = H(withAll, 'consignee');
    ok('٤) الرقم الضريبي للوسيط مطبوع', /762692901/.test(hc));
    ok('٤) المسؤول التشغيلي مطبوع', /أحمد فتحي/.test(hc));
    ok('٥) التصريح مطبوع (نوع/رقم/انتهاء)', /التصريح/.test(hc) && /PRM-77/.test(hc) && /2027-01-31/.test(hc));
    ok('٦) هاتف السائق على نسخة الجهة المشغّلة', /01012345678/.test(hcar));
    ok('٦) هاتف السائق مش على نسخة العميل', !/01012345678/.test(hc));
    ok('٦) هاتف السائق مش على نسخة المستلم', !/01012345678/.test(hcon));
    ok('٧) وحدة المرور مطبوعة', /وحدة المرور/.test(hcar) && /مرور الجيزة/.test(hcar));
    ok('٨) حالة البضاعة على نسخة الجهة المشغّلة', /حالة البضاعة عند الشحن/.test(hcar));
    ok('٨) الاشتراطات على الجهة المشغّلة والمستلم', /اشتراطات/.test(hcar) && /اشتراطات/.test(hcon));
    ok('٨) تأمين البضاعة للعميل بس', /مصر للتأمين — 900/.test(hc) && !/مصر للتأمين — 900/.test(hcar));
    ok('٩) التلات نسخ بتطلع مستند', ['client', 'carrier', 'consignee'].every((c) => H(withAll, c).length > 5000));

    // ١٠) فاضية: مفيش صفوف ولا لافتات (ولا صف «لا تصاريح»)
    const empty = JSON.parse(JSON.stringify(base));
    empty.parties.broker.tax_no = null; empty.parties.broker.ops_contact = null;
    empty.cargo.permit = { req: 'لا تصاريح' };
    empty.truck.traffic_dept = null;
    const he = H(empty, 'client');
    ok('١٠) بلا بيانات: مفيش الرقم الضريبي للوسيط', !/762692901/.test(he));
    ok('١٠) بلا بيانات: مفيش صف التصريح', !/التصريح/.test(he));
    ok('١٠) بلا بيانات: مفيش وحدة المرور', !/وحدة المرور/.test(he));

    console.log('bol-print-fields: ' + pass + ' pass, ' + fail + ' fail');
    process.exit(fail ? 1 : 0);
  } catch (e) { console.log('SETUP_FAIL ' + (e && e.stack || e)); process.exit(1); }
})();
