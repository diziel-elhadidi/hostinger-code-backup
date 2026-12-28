'use strict';
// OUT-BOL-01 (سلوك): رقم بوليصة العميل + رقم بوليصة المقاول واسمه لو التحميل من مقاول.
//   • الأعمدة contractor_name / contractor_bol_no موجودة في مساري الإنشاء (schema.sql + هجرة db.js).
//   • نقلة محمّلة من مقاول ⇒ الاسم والرقم في اللقطة وعلى الورقة.
//   • نقلة مباشرة ⇒ «—» ومفيش كسر.
//   • رقم ناقص مايمنعش الإصدار (اختياري).
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('ok OUT-BOL-01: ' + n); } else { fail++; console.log('x OUT-BOL-01: ' + n + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } };

const D0 = require('./_drill').mk('outbol01');
process.env.DATA_DIR = D0;

(async () => {
  try {
    // ١) العمودين في المسارين
    const sch = fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8');
    ok('schema.sql فيه contractor_name', /"contractor_name"\s+TEXT/.test(sch));
    ok('schema.sql فيه contractor_bol_no', /"contractor_bol_no"\s+TEXT/.test(sch));
    const dbsrc = fs.readFileSync(path.join(ROOT, 'db.js'), 'utf8');
    ok('هجرة db.js بتضيف contractor_name', /ADD COLUMN contractor_name/.test(dbsrc));
    ok('هجرة db.js بتضيف contractor_bol_no', /ADD COLUMN contractor_bol_no/.test(dbsrc));

    // ٢) اللقطة والطباعة (تحميل bol.js بيفتح القاعدة ويبني السكيما)
    const BOL = require('../bol');
    // ٣) القاعدة الفعلية فيها العمودين بعد الإقلاع
    const { DatabaseSync } = require('node:sqlite');
    const db = new DatabaseSync(path.join(D0, 'app.db'));
    const cols = db.prepare('PRAGMA table_info(operations)').all().map((c) => c.name);
    ok('قاعدة الإقلاع فيها العمودين', cols.includes('contractor_name') && cols.includes('contractor_bol_no'), cols.filter((c) => /contractor/.test(c)).join(','));
    db.exec('DROP TABLE IF EXISTS offers');
    db.exec('CREATE TABLE offers (code TEXT PRIMARY KEY, client TEXT, from_place TEXT, to_place TEXT, cargo TEXT)');
    db.prepare('INSERT INTO offers (code, client, from_place, to_place, cargo) VALUES (?,?,?,?,?)').run('OF-C1', 'CL-1', 'القاهرة', 'أسيوط', 'بضائع');

    const withC = BOL.buildSnapshot({ code: 'OP-C1', offer: 'OF-C1', truck: 'TR-1', driver: 'DR-1', client_bol_no: 'CLB-77', contractor_name: 'مقاول النيل', contractor_bol_no: 'CNB-991' });
    ok('اللقطة شايلة رقم بوليصة العميل', withC.client_no === 'CLB-77', withC.client_no);
    ok('اللقطة شايلة المقاول واسمه', withC.contractor && withC.contractor.name === 'مقاول النيل', JSON.stringify(withC.contractor));
    ok('اللقطة شايلة رقم بوليصة المقاول', withC.contractor && withC.contractor.bol_no === 'CNB-991', JSON.stringify(withC.contractor));

    const rowC = { bol_no: 'BOL-C1', verify_code: 'VC1', version: 1, issued_at: new Date().toISOString(), status: 'valid', op_code: 'OP-C1', snapshot: JSON.stringify(withC) };
    const htmlC = BOL.printHtml(rowC, 'client');
    ok('الورقة فيها اسم المقاول', /مقاول النيل/.test(htmlC));
    ok('الورقة فيها رقم بوليصة المقاول', /CNB-991/.test(htmlC));
    ok('الورقة فيها رقم بوليصة العميل', /CLB-77/.test(htmlC));

    // ٤) نقلة مباشرة: مفيش مقاول ⇒ «—» ومفيش كسر
    const direct = BOL.buildSnapshot({ code: 'OP-C2', offer: 'OF-C1', truck: 'TR-1', driver: 'DR-1' });
    ok('نقلة مباشرة: اللقطة من غير مقاول', direct.contractor === null, JSON.stringify(direct.contractor));
    const htmlD = BOL.printHtml({ bol_no: 'BOL-C2', verify_code: 'VC2', version: 1, issued_at: new Date().toISOString(), status: 'valid', op_code: 'OP-C2', snapshot: JSON.stringify(direct) }, 'client');
    ok('نقلة مباشرة: الورقة فيها «—» للبوليصة', /بوليصة المقاول/.test(htmlD) && /—/.test(htmlD));

    // ٥) رقم ناقص مايمنعش: اسم بس من غير رقم
    const half = BOL.buildSnapshot({ code: 'OP-C3', offer: 'OF-C1', truck: 'TR-1', driver: 'DR-1', contractor_name: 'مقاول بلا رقم' });
    ok('اسم مقاول من غير رقم ⇒ اللقطة موجودة والرقم null', half.contractor && half.contractor.name === 'مقاول بلا رقم' && half.contractor.bol_no === null, JSON.stringify(half.contractor));
  } catch (e) {
    ok('الفحص اتشغّل من غير كسر', false, (e && e.stack) || e);
  }
  console.log('OUT-BOL-01: ' + pass + ' pass, ' + fail + ' fail');
  process.exit(fail ? 1 : 0);
})();
