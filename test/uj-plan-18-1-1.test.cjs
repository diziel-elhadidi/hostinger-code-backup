'use strict';
// UJ-PLAN-18.1.1 — ربط فحص تصاريح الخطة بوثائق العربية والسواق بعد الإسناد
// ٣١ ديسمبر ٢٠٢٦ (أمر main): بوابة أوراق العميل (DOCS-GATE) بتتنادى من transportplans قبل الطلب،
//   والهارنس ده بيقيس **منطق التصاريح** مش بوابة الأوراق (البوابة عندها تيستاتها). بنستبدل
//   assertClientDocs بلا حاجز هنا بس — الكود الإنتاجي ما اتلمسش.
{ const path0 = require('node:path');
  const rq = require.resolve(path0.join(__dirname, '..', 'reqquote'));
  const real = require(rq);
  require.cache[rq] = { id: rq, filename: rq, loaded: true, exports: Object.assign({}, real, { assertClientDocs: () => { } }) };
}
const { boot, ok, finish, PLAN } = require('./ujplan-harness.cjs');
const { p, db } = boot();

// جداول العربية/السواق/النقلات (موجودة في النظام الحقيقي)
db.exec('CREATE TABLE IF NOT EXISTS trucks (code TEXT PRIMARY KEY, license_exp TEXT, insurance_exp TEXT)');
db.exec('CREATE TABLE IF NOT EXISTS drivers (code TEXT PRIMARY KEY, license_exp TEXT)');
db.exec('CREATE TABLE IF NOT EXISTS operations (code TEXT PRIMARY KEY, offer TEXT, truck TEXT, driver TEXT, status TEXT)');

const a = p.create('CL01', PLAN, 'c');
ok(p.permitsOf('CL01', a.id).length === 0, 'خطة لسه ما استخدمتش → مفيش وثائق');

const r = p.order('CL01', a.id, {}, 'c');   // بيعمل طلب OF1
db.prepare('INSERT INTO trucks (code, license_exp, insurance_exp) VALUES (?,?,?)').run('TR1', '2026-12-01', '2027-06-01');
db.prepare('INSERT INTO drivers (code, license_exp) VALUES (?,?)').run('DR1', '2027-03-01');
db.prepare('INSERT INTO operations (code, offer, truck, driver, status) VALUES (?,?,?,?,?)').run('OP1', r.offer, 'TR1', 'DR1', 'تم التسليم');

const perms = p.permitsOf('CL01', a.id);
ok(perms.length === 3, 'بيقرا رخصة العربية + تأمينها + رخصة السواق', String(perms.length));
ok(perms.some(x => x.kind === 'truck_license' && x.exp === '2026-12-01'), 'تاريخ رخصة العربية من جدول trucks');
ok(perms.some(x => x.kind === 'driver_license' && x.exp === '2027-03-01'), 'تاريخ رخصة السواق من جدول drivers');

const risk = p.checkRisks('CL01', a.id, 'c');
const hit = risk.alerts.find(x => x.kind === 'تصريح' && /العربية\/السواق/.test(x.text));
ok(!!hit, 'الرخصة المنتهية عملت تنبيه تصريح');
ok(hit && /TR1/.test(hit.text), 'التنبيه بيسمّي العربية', hit && hit.text);
ok(hit && !/DR1/.test(hit.text), 'رخصة السواق السارية مش متسجلة كمانع');

// إصلاح الرخصة → مفيش تنبيه جديد
db.prepare('UPDATE trucks SET license_exp=? WHERE code=?').run('2027-12-01', 'TR1');
const risk2 = p.checkRisks('CL01', a.id, 'c');
ok(!risk2.alerts.some(x => x.kind === 'تصريح' && /العربية\/السواق/.test(x.text) && x.id !== (hit && hit.id)), 'بعد تجديد الرخصة مفيش تنبيه جديد');

// نقلة ملغاة مبتتحسبش
db.prepare('UPDATE operations SET status=? WHERE code=?').run('ملغاة', 'OP1');
ok(p.permitsOf('CL01', a.id).length === 0, 'النقلة الملغاة وثائقها مش بتتحسب');

finish();
