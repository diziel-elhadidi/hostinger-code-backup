"use strict";
// ============================================================================
// C-LAZY-TABLES-SILENT-EMPTY — computeAll مابيبلعش فشل قراية الإشعارات الدائنة (قرار محمد M-223)
//   «رقم الفلوس إما مظبوط أو خطأ صريح»: الإشعارات جزء من رصيد العميل، فلو قرايتها فشلت فشل حقيقي
//   computeAll (مصدر الأرصدة) يرمي — مش يطلّع أرصدة من غيرها.
//   وجدول الإشعارات الغايب ⇒ بيتعمل ونقرا عادي (مش خطأ).
//   node test/computeall-credit-notes-fail-loud.test.js
// ============================================================================
const path = require('node:path');
const D = require(path.join(__dirname, '..', 'db'));
const K = require(path.join(__dirname, '..', 'compute'));
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } else console.log('✓ ' + l); };

// (١) فشل حقيقي في قراية credit_notes ⇒ computeAll بيرمي (أول بناء في العملية — مفيش كاش)
const orig = D.db.prepare.bind(D.db);
let err1 = null, got1 = null;
D.db.prepare = (sql) => { if (/FROM credit_notes/.test(String(sql))) throw new Error('SQL logic error: database disk image is malformed'); return orig(sql); };
try { got1 = K.computeAll(); } catch (e) { err1 = e; }
D.db.prepare = orig;
ok(!!err1 && /malformed/.test(String(err1.message)), '(١) computeAll بيرمي لما قراية الإشعارات تفشل — مش أرصدة ناقصة', err1 ? err1.message : 'رجّع نتيجة (' + typeof got1 + ')');

// (٢) جدول مش موجود ⇒ بيتعمل، وcomputeAll بيعدّي
try { D.db.exec('DROP TABLE IF EXISTS credit_notes'); } catch (e) { }
try { D.bump && D.bump(); } catch (e) { }
let err2 = null, got2 = null;
try { got2 = K.computeAll(); } catch (e) { err2 = e; }
ok(!err2 && got2 && got2.R, '(٢) جدول الإشعارات الغايب ⇒ computeAll بيعدّي', err2 && err2.message);
ok(Number(D.db.prepare("SELECT count(*) c FROM sqlite_master WHERE type='table' AND name='credit_notes'").get().c) === 1, '(٢) الجدول اتعمل');

console.log('');
if (fails) { console.log('FAILED — ' + fails + ' فحص'); process.exit(1); }
console.log('OK computeall-credit-notes-fail-loud — كل الفحوص خضراء');
