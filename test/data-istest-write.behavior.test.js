'use strict';
// ============================================================================
// test/data-istest-write.behavior.test.js — DATA-ISTEST-TYPE (السبب الحقيقي)
//   العيب: `insert` كان بيكتب is_test لجداول TEST_ENTITIES بس، فأي جدول تاني عنده العمود
//   (trailers وغيره) صفوف التيست فيه بتفضل is_test = NULL ⇒ مستحيل تتعلم كتيست،
//   وبتدخل أرقام الشغل الحقيقي (كل الفلاتر بتقرا is_test IS NULL OR =0 ⇒ صف حقيقي).
//   الإصلاح: الكتابة لكل جدول عنده العمود.
// ============================================================================
const H = require('./_evharness').boot('istestwrite');
const D = H.D;

const id = D.insert('trailers', { plate: 'TR-7777', kind: 'ستارة', status: 'متاحة', is_test: '1.0' }, 'tester');
H.ok(!!id, 'DATA-ISTEST-WRITE: مقطورة اتسجلت من مسار الكتابة الرسمي', id);
const row = D.db.prepare('SELECT * FROM trailers WHERE code=? OR id=?').get(String(id), Number(id) || -1);
H.ok(!!row, 'DATA-ISTEST-WRITE: الصف موجود', !!row);
H.ok(!!(row && row.is_test === 1), 'DATA-ISTEST-WRITE: is_test اتخزن ١ (مش NULL ومش «1.0»)', row && { v: row.is_test, t: typeof row.is_test });

// الفلتر اللي بيستخدمه الكود فعلاً (cashproj.js:180 / devplan.js:254): صف التيست بيتستبعد
const realN = D.db.prepare("SELECT COUNT(*) n FROM trailers WHERE (is_test IS NULL OR CAST(COALESCE(is_test,0) AS REAL)=0)").get().n;
H.ok(realN === 0, 'DATA-ISTEST-WRITE: الصف مش بيتحسب صف شغل حقيقي (فلتر is_test)', realN);
const testN = D.db.prepare("SELECT COUNT(*) n FROM trailers WHERE CAST(COALESCE(is_test,0) AS REAL)=1").get().n;
H.ok(testN === 1, 'DATA-ISTEST-WRITE: الصف بيتعرف كتيست (١)', testN);

H.done('DATA-ISTEST-WRITE');
