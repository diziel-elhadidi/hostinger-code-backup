'use strict';
// ============================================================================
// test/NO-TRUCK-PASSES-DOC-GATE.test.js
// العيب: عربية من غير مستندات كانت بتعدّي بوابة المستندات (تحميل/إسناد) — البوابة
//   كانت بتتحسب من بيانات ناقصة أو بتفشل مفتوحة.
// الفحص سلوكي: `docsgate.stateOf` على عربية حقيقية في القاعدة — من غير مستندات،
//   وبعد رفع المستند المطلوب. بنقيس الحالة والناقص، مش نص الكود.
//   node test/NO-TRUCK-PASSES-DOC-GATE.test.js
// ============================================================================
const { boot } = require('./_evharness');
const H = boot('docgate');
const ok = H.ok;
const DG = require('../docsgate');
const D = H.D;

const truck = H.D.insert('trucks', { code: 'TR-DOC-1', head_plate: 'ط د 1234', type: 'نقل', status: 'نشط', is_test: 0 }, 'test');

// (١) عربية من غير أي مستند ⇒ البوابة بتقول ناقص
const s0 = DG.stateOf('TR-DOC-1');
ok(!!s0 && s0.docs_incomplete === true, 'عربية بلا مستندات ⇒ docs_incomplete=true (مش بتعدّي)', JSON.stringify(s0 && { incomplete: s0.docs_incomplete, status: s0.status_code }));
ok(!!s0 && Array.isArray(s0.missing_docs) && s0.missing_docs.length > 0, 'البوابة بتسمّي المستند الناقص مش بتعدّي بصمت', JSON.stringify(s0 && s0.missing_docs));

// (٢) عربية مش موجودة ⇒ حالة «مفيش مستند» مقفولة (فشل مغلق)
const sx = DG.stateOf('TR-NOT-EXIST');
ok(!!sx && sx.docs_incomplete === true && sx.unknown_truck === true, 'عربية غير موجودة ⇒ مقفولة (unknown_truck) مش مفتوحة', JSON.stringify(sx && { incomplete: sx.docs_incomplete, unknown: sx.unknown_truck }));

// (٣) بعد رفع المستند المطلوب ⇒ الناقص بيقل
const required = DG.requiredFor('نقل');
ok(Array.isArray(required) && required.length > 0, 'قايمة المستندات المطلوبة موجودة لنوع العربية', JSON.stringify(required).slice(0, 120));
for (const k of required) {
  D.db.prepare("INSERT INTO attachments (entity, ref_code, kind, name, stored, review) VALUES ('trucks',?,?,?,'x','معتمد')").run('TR-DOC-1', k, 'مستند ' + k);
}
const s1 = DG.stateOf('TR-DOC-1');
ok(!!s1 && s1.missing_docs.length < s0.missing_docs.length, 'رفع المستند المطلوب بيقلّل الناقص (البوابة بتقرا المستندات فعلًا)', JSON.stringify({ قبل: s0.missing_docs.length, بعد: s1.missing_docs.length }));
ok(!!s1 && s1.missing_docs.length === 0, 'كل المستندات المطلوبة مرفوعة ⇒ مفيش ناقص', JSON.stringify(s1 && s1.missing_docs));

// (٤) مستند مرفوع لكن **مرفوض** مايتحسبش
D.db.prepare("UPDATE attachments SET review='مرفوض' WHERE entity='trucks' AND ref_code='TR-DOC-1' AND kind=?").run(required[0]);
try { D.bump(); } catch (e) { }
const s2 = DG.stateOf('TR-DOC-1');
// المستند المرفوض مايصحّش يعدّي البوابة: لازم يرجع في الناقص.
const missKinds = ((s2 && s2.missing_docs) || []).map((x) => (x && x.kind) || x);
ok(missKinds.indexOf(required[0]) >= 0, 'مستند مرفوض مايتحسبش كمستند مكتمل (لازم يرجع في الناقص)', JSON.stringify({ الناقص: missKinds, المرفوض: required[0], status: s2 && s2.status_code }));
// حالة «لسه ما اتعتمدش» (review فاضي) لازم تفضل مفتوحة — ٧١٪ من أسطول برود كده (قياس ٣١ ديسمبر)
D.db.prepare("UPDATE attachments SET review=NULL WHERE entity='trucks' AND ref_code='TR-DOC-1'").run();
const s3 = DG.stateOf('TR-DOC-1');
const miss3 = ((s3 && s3.missing_docs) || []).map((x) => (x && x.kind) || x);
ok(miss3.indexOf(required[0]) >= 0, 'مرفق review فاضي = **مش معتمد** ⇒ ناقص (نفس قاعدة licgate/drvgate/assigngate)', JSON.stringify({ الناقص: miss3 }));
D.db.prepare("UPDATE attachments SET review='معتمد' WHERE entity='trucks' AND ref_code='TR-DOC-1'").run();
const s4 = DG.stateOf('TR-DOC-1');
const miss4 = ((s4 && s4.missing_docs) || []).map((x) => (x && x.kind) || x);
ok(miss4.indexOf(required[0]) < 0, 'مرفق معتمد بيتحسب موجود', JSON.stringify({ الناقص: miss4 }));

// (٥) إعداد البوابة: قيمة غير مفهومة = مقفول (مش مفتوح)
try { D.db.prepare("INSERT INTO settings (k,v) VALUES ('docs_gate_enforce','كلام غير مفهوم')").run(); } catch (e) { try { D.db.prepare("UPDATE settings SET v='كلام غير مفهوم' WHERE k='docs_gate_enforce'").run(); } catch (e2) { } }
try { D.bump(); } catch (e) { }
ok(DG.enforce() === true, 'قيمة إعداد غير مفهومة ⇒ البوابة مقفولة (فشل مغلق)', DG.enforce());

H.done();
