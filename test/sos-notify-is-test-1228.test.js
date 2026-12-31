'use strict';
// ============================================================================
// test/sos-notify-is-test-1228.test.js — IS-TEST-TRUTHINESS في إنذار الطوارئ
// العلامة `is_test` بتتخزن نص «0.0» للحقيقي و«1.0» للتجريبي، و`!!'0.0'` = true.
// drvsos.js (٤ مواضع) وsosalarm.js كانوا بيقروا العلامة بالحقيقة الجافاسبكريبتية ⇒
// **إنذار طوارئ حقيقي على نقلة حقيقية بيتلغي قبل الإرسال** كأنه صف اختبار.
// التيست ده بيثبت الاتجاهين على الصفوف الحقيقية اللي الداتابيز بترجّعها.
//   node test/sos-notify-is-test-1228.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

const DIR = require('./_drill').mk('sostest-');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), new Date().toISOString());
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.ADMIN_PASSWORD = 'Sos!test1234'; process.env.FEATURE_2FA = '0';

const D = require('../db');

// ---- stub الإشعار: بنسجّل كل نداء بدل ما يتبعت فعلًا ----
const sent = [];
const notifStub = {
  notify: (ids, n) => { sent.push({ ids, tag: n && n.tag, title: n && n.title }); return (ids || []).length; },
  staff: () => [1, 2],
  party: () => [],
  safe: (fn) => { try { return fn(); } catch (e) { return null; } },
};
const nP = require.resolve('../notify');
require.cache[nP] = { id: nP, filename: nP, loaded: true, exports: notifStub };

const SOS = require('../drvsos');
SOS.ensure();

const ins = (code, isTest) => D.db.prepare(`INSERT INTO driver_sos(code,op,driver_name,truck,status,arrived_at,last_point_at,is_test,created_at)
  VALUES(?,?,?,?,?,?,?,?,?)`).run(code, 'OP-X', 'سواق تجربة', 'TR-X', 'open', new Date(Date.now() - 20 * 60 * 1000).toISOString(), new Date().toISOString(), isTest, new Date().toISOString());
ins('SOS-REAL', '0.0');   // صف حقيقي — العلامة زي ما الداتابيز بتخزنها
ins('SOS-TEST', '1.0');   // صف اختبار

ok(Number(D.db.prepare("SELECT is_test FROM driver_sos WHERE code='SOS-REAL'").get().is_test) === 0, 'الصف الحقيقي مخزّن «0.0» (نص)');
ok(!!('0.0'), 'الحقيقة الجافاسكريبتية على «0.0» = true (سبب العيب)');

sent.length = 0;
SOS.sweep();
const tags = sent.map((s) => s.tag);
ok(tags.some((t) => t === 'sos1-SOS-REAL'), 'إنذار حقيقي على صف حقيقي: الإشعار اتبعت فعلًا', tags);
ok(!tags.some((t) => t === 'sos1-SOS-TEST'), 'وصف اختبار: مفيش إشعار', tags);

// ---- sosalarm: نفس القاعدة ----
const SA = require('../sosalarm');
const rReal = D.db.prepare("SELECT * FROM driver_sos WHERE code='SOS-REAL'").get();
const rTest = D.db.prepare("SELECT * FROM driver_sos WHERE code='SOS-TEST'").get();
let outReal = null, outTest = null;
try { outReal = SA.send ? SA.send(rReal) : null; } catch (e) { outReal = { err: e.message }; }
try { outTest = SA.send ? SA.send(rTest) : null; } catch (e) { outTest = { err: e.message }; }
if (SA.send) {
  ok(!(outReal && outReal.reason === 'test'), 'sosalarm: صف حقيقي مش بيتلغي كـ«تيست»', outReal);
  ok(!!(outTest && outTest.reason === 'test'), 'sosalarm: صف اختبار بيتلغي كـ«تيست»', outTest);
} else {
  console.log('SKIP:', 'sosalarm مالوش دالة send مصدّرة — الفحص على المصدر بس');
}

// ---- حارس المصدر ----
const DRV = fs.readFileSync(path.join(__dirname, '..', 'drvsos.js'), 'utf8');
const SOSA = fs.readFileSync(path.join(__dirname, '..', 'sosalarm.js'), 'utf8');
ok(!/!\s*r\.is_test/.test(DRV), 'drvsos.js: مفيش `!r.is_test`');
ok((DRV.match(/D\.isTestVal\(r\.is_test\)/g) || []).length >= 4, 'drvsos.js بيستخدم D.isTestVal في المواضع الأربعة', (DRV.match(/D\.isTestVal\(r\.is_test\)/g) || []).length);
ok(!/r\.is_test\)/.test(SOSA.replace(/isTestVal\(r\.is_test\)/g, '')), 'sosalarm.js: مفيش قراءة بالحقيقة الجافاسكريبتية');
ok(/isTestVal\(r\.is_test\)/.test(SOSA), 'sosalarm.js بيستخدم isTestVal');

console.log(fails ? '\n✗ ' + fails + ' فشل من ' + checks : '\n✓ كل الـ' + checks + ' فحص عدّوا');
process.exit(fails ? 1 : 0);
