'use strict';
// test_BOL_OFFER_READ_SILENT — البوليصة ما تتطبعش لو قراءة عرض السعر فشلت أو الصف مش موجود.
// البند اتبني قبل كده (BOL-OFFER-MISSING-ROW-SILENT · BOL-QUOTE-SILENT) — التيست ده بيثبت إنه شغال.
const path = require('node:path'); const fs = require('node:fs');
const DIR = require('./_drill').mk('bolof-');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 260) : '')); } else { pass++; console.log('ok ' + l); } };
const D = require('../db'); const BOL = require('../bol');

// نقلة مربوطة بعرض مش موجود في جدول العروض
D.db.prepare("INSERT INTO operations(code,offer,status,start_date) VALUES('OP-BOFS','OF-NOT-THERE','تم التسليم','2027-01-01')").run();
const trip = D.db.prepare("SELECT * FROM operations WHERE code='OP-BOFS'").get();
let snap = null, err = null;
try { snap = BOL.buildSnapshot(trip, {}); } catch (e) { err = e; }
ok(!err, 'buildSnapshot مابتكسرش على عرض ناقص', err && err.message);
ok(snap && Array.isArray(snap.missing), 'السنابشوت فيه قايمة missing', snap && typeof snap.missing);
const missTxt = (snap && snap.missing || []).join(' | ');
ok(/عرض السعر/.test(missTxt), 'العرض الناقص متسجل في missing', missTxt.slice(0, 160));

// والطباعة تتقفل: gateReasons لازم ترجّع سبب
let reasons = null, gerr = null;
try { reasons = BOL.gateReasons(snap, {}); } catch (e) { gerr = e; }
ok(!gerr, 'gateReasons بتشتغل', gerr && gerr.message);
ok(Array.isArray(reasons) && reasons.length > 0, 'البوابة بترجّع سبب (الطباعة مقفولة)', reasons && reasons.slice(0, 3));

// ومفيش أثر لصف عرض وهمي اتكتب
const ofRows = D.db.prepare("SELECT COUNT(*) c FROM offers WHERE code='OF-NOT-THERE'").get().c;
ok(ofRows === 0, 'مفيش صف عرض اتخلق من نفسه', ofRows);

console.log('\n' + pass + ' pass · ' + fail + ' fail');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
