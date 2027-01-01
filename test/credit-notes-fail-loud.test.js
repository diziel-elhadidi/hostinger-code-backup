"use strict";
// ── سبب تعديل التيست (M-268 · ١ يناير ٢٠٢٧ · فرع claude/project-thread-lh1o99 · كوميت 7318cc865) ──
//   اتغير إيه: فحص (١) كان «الجدول الغايب ⇒ التخطي متسجل» ⇒ بقى «الجدول اتعمل ومفيش تخطي». فحص (٢) «فشل حقيقي بيطلع» ماتغيرش — وكان أحمر على release.
//   ليه: قرار محمد M-223: «رقم الفلوس إما مظبوط أو خطأ صريح» — الجدول الغايب بيتعمل ويتقري (lazyread)، والفشل الحقيقي بيرمي.
//   القياس المستقل: compute.js من release 59a6663d3 ⇒ التيست يفشل (فحص ٢ بالذات).
// ============================================================================
// CREDIT-NOTES-FAIL-LOUD — فشل قراءة الإشعارات الدائنة مايمسحش فلوس العميل بصمت
//   compute.creditNoteLedgerRows كان `catch (e) { return out; }` — أي فشل بيرجّع
//   «مفيش إشعارات» فالإشعارات تختفي من رصيد العميل ومن الدفتر بلا أثر.
//   القاعدة: جدول لسه مش موجود = مفيش إشعارات (عادي، وبيتسجل). أي فشل تاني = بيطلع.
//   node test/credit-notes-fail-loud.test.js
// ============================================================================
const path = require('node:path');
const D = require(path.join(__dirname, '..', 'db'));
const K = require(path.join(__dirname, '..', 'compute'));
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } else console.log('✓ ' + l); };

// (١) جدول مش موجود => مفيش إشعارات، مفيش رمي
try { D.db.exec('DROP TABLE IF EXISTS credit_notes'); } catch (e) { }
let rows = null, err1 = null;
try { rows = K.creditNoteLedgerRows(); } catch (e) { err1 = e; }
ok(!err1, '(١) جدول مش موجود مابيرميش', err1 && err1.message);
ok(Array.isArray(rows) && rows.length === 0, '(١) النتيجة فاضية (مفيش إشعارات)', JSON.stringify(rows));
// ١ يناير ٢٠٢٧ (C-LAZY-TABLES-SILENT-EMPTY): الجدول الغايب بيتعمل والقراية تتعاد — مفيش تخطي يتسجل أصلًا.
ok(Number(D.db.prepare("SELECT count(*) c FROM sqlite_master WHERE type='table' AND name='credit_notes'").get().c) === 1, '(١) الجدول الغايب اتعمل بدل التخطي');
ok(typeof K.creditNotesSkipped === 'function' && K.creditNotesSkipped() === null, '(١) مفيش تخطي متسجل (القراية نجحت)', JSON.stringify(K.creditNotesSkipped && K.creditNotesSkipped()));

// (٢) فشل حقيقي => بيطلع للمستدعي
const orig = D.db.prepare.bind(D.db);
let stubOk = false;
try { D.db.prepare = (sql) => { if (/credit_notes/.test(String(sql))) throw new Error('SQL logic error: database disk image is malformed'); return orig(sql); }; stubOk = true; } catch (e) { }
let err2 = null;
try { K.creditNoteLedgerRows(); } catch (e) { err2 = e; }
try { D.db.prepare = orig; } catch (e) { }
ok(stubOk, '(٢) تمكنا نركّب فشل مصطنع');
ok(!!err2, '(٢) فشل قراءة حقيقي بيطلع — مش بيتاكل', err2 && err2.message);

// (٣) نفس الحكاية في الدفتر
const J = require(path.join(__dirname, '..', 'journal'));
let err3 = null;
try {
  D.db.prepare = (sql) => { if (/credit_notes/.test(String(sql))) throw new Error('SQL logic error: malformed'); return orig(sql); };
  try { J.build({}); } catch (e) { err3 = e; }
  D.db.prepare = orig;
} catch (e) { try { D.db.prepare = orig; } catch (e2) { } }
ok(!!err3, '(٣) journal.build بيرمي لو الإشعارات فشلت — الدفتر ماينقصش بصمت', err3 && err3.message);

console.log('');
if (fails) { console.log('FAILED — ' + fails + ' فحص'); process.exit(1); }
console.log('OK credit-notes-fail-loud — كل الفحوص خضراء');
