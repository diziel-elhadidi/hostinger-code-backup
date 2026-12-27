'use strict';
// ============================================================================
// test/opts-values-guard.behavior.test.js — OPTS-VALUES-GUARD
//   العيب: كود بيكتب قيمة مش موجودة في قايمة الحقل (options) ⇒ الصف بيتحفظ بقيمة
//   القايمة مابتعرفهاش، فبيختفي من الفلاتر والعدادات وبيبان فاضي في الشاشة.
//   الإصلاح `7f117d7d`: كل كتابة بقت على قيمة القايمة — هنا: إقفال تنبيه الطوارئ
//   بيكتب حالة النزاع 'تم الحل' / 'مغلق بدون حل' بدل 'مغلق' اللي مش في القايمة.
// ============================================================================
const H = require('./_evharness').boot('optsguard');
const D = H.D;
const F = require('../meta').FIXED;
const SOS = require('../drvsos');

const LIST = (F.incident_status || []).map(String);
H.ok(LIST.includes('تم الحل') && LIST.includes('مغلق بدون حل'), 'OPTS-VALUES-GUARD: قايمة حالات النزاع الرسمية فيها «تم الحل» و«مغلق بدون حل»', LIST);
H.ok(!LIST.includes('مغلق'), 'OPTS-VALUES-GUARD: «مغلق» مش قيمة معتمدة في القايمة', LIST);

const mkSos = (code, inc) => {
  SOS.ensure();
  D.db.prepare('DELETE FROM driver_sos WHERE code=?').run(code);
  D.db.prepare("INSERT INTO driver_sos (code,driver,driver_name,status,incident) VALUES (?,?,?,?,?)").run(code, 'D1', 'سواق', 'open', inc);
};
const mkInc = (code) => {
  D.db.exec("CREATE TABLE IF NOT EXISTS incidents (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, party TEXT, owner TEXT, status TEXT, closed_by TEXT, closed_at TEXT, resolution TEXT)");
  D.db.prepare('DELETE FROM incidents WHERE code=?').run(code);
  D.db.prepare("INSERT INTO incidents (code,status) VALUES (?,?)").run(code, 'مفتوح');
};
const statusOf = (code) => { const r = D.db.prepare('SELECT status FROM incidents WHERE code=?').get(code); return r ? String(r.status || '') : null; };

// ١) إقفال بسبب (اتحل)
mkInc('INC-1'); mkSos('SOS-1', 'INC-1');
SOS.close('SOS-1', { username: 'admin' }, 'اتصلح خلاص');
const s1 = statusOf('INC-1');
H.ok(LIST.includes(s1), 'OPTS-VALUES-GUARD: نزاع مقفول بسبب ⇒ حالته من القايمة', s1);
H.ok(s1 === 'تم الحل', 'OPTS-VALUES-GUARD: الحالة «تم الحل» بالضبط', s1);

// ٢) إقفال من غير سبب (مغلق بدون حل)
mkInc('INC-2'); mkSos('SOS-2', 'INC-2');
SOS.close('SOS-2', { username: 'admin' }, '');
const s2 = statusOf('INC-2');
H.ok(LIST.includes(s2), 'OPTS-VALUES-GUARD: نزاع مقفول من غير سبب ⇒ حالته من القايمة', s2);
H.ok(s2 === 'مغلق بدون حل', 'OPTS-VALUES-GUARD: الحالة «مغلق بدون حل» بالضبط', s2);

// ٣) العداد اللي الشاشة بتستخدمه: مفيش نزاع «مفتوح» بعد الإقفال
const openN = D.db.prepare("SELECT COUNT(*) n FROM incidents WHERE status IS NULL OR status NOT IN ('تم الحل','مغلق بدون حل')").get().n;
H.ok(openN === 0, 'OPTS-VALUES-GUARD: عدّاد النزاعات المفتوحة = ٠ بعد إقفال الاتنين', openN);
const orphan = D.db.prepare("SELECT COUNT(*) n FROM incidents WHERE status NOT IN ('مفتوح','تحت المعالجة','تم الحل','مغلق بدون حل')").get().n;
H.ok(orphan === 0, 'OPTS-VALUES-GUARD: مفيش نزاع بحالة برّه القايمة', orphan);

H.done('OPTS-VALUES-GUARD');
