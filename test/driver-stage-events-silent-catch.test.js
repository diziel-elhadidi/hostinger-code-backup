'use strict';
// test/driver-stage-events-silent-catch.test.js — DRIVER-STAGE-EVENTS-SILENT-CATCH
//
// البند: «catch صامت على أحداث مرحلة السواق».
// العيب: الـcatch كان بيحط الخطأ في رد JSON بس (auto_ok.error) — مفيش سجل تدقيق
// ولا علم على النقلة. لو التطبيق تجاهل الحقل، مراجعة المرحلة مااتفتحش ومحدش يعرف.
//
// الإصلاح: markStageAutoError() — بيسجّل driver_stage_auto_ok_error في التدقيق،
// وبيحط سبب المراجعة على النقلة نفسها.
const H = require('./_evharness').boot('dsestage');
const DSE = require('../driver-stage-events');

// 2026-12-28 (أمر main: «أي تيست بيطلع صفر فحص يتسجل ويصلح»): العدّاد كان محلي،
//   فالسطر الأخير كان بيطبع «نجح 0 · فشل 0» وهو شغّال ٧ فحوص — سطر بيقول للقارئ والبوابة
//   إن الملف مش بيغطي حاجة. (الفشل نفسه كان بيتلقط من مسح الـ✗ في الهارنس، فمكانش أخضر كدب.)
//   بقى الفحص بيروح على H.ok كمان، فالسطر بيعكس العدد الحقيقي.
let pass = 0, fail = 0;
const _ok0 = H.ok.bind(H);
const ok = (c, l, x) => { if (c) pass++; else fail++; _ok0(c, 'DRIVER-STAGE-EVENTS-SILENT-CATCH: ' + l, x); };

H.ins('operations', { code: 'OP-DSE-1', status: 'جاري التنفيذ' });

ok(typeof DSE.markStageAutoError === 'function', '١) فيه معالج للأخطاء (markStageAutoError)');

const r = DSE.markStageAutoError(H.db, 'OP-DSE-1', 'load_end', new Error('custody read failed'));
ok(r && r.ok === false, '٢) بيرجّع فشل صريح', JSON.stringify(r).slice(0, 80));
ok(r && r.flagged === true, '٣) علم على النقلة اتحط');

const row = H.db.prepare("SELECT stage_review_reason, stage_review_stage FROM operations WHERE code='OP-DSE-1'").get() || {};
ok(/فشل الفحص التلقائي/.test(String(row.stage_review_reason || '')), '٤) سبب المراجعة مكتوب على النقلة', String(row.stage_review_reason || '').slice(0, 80));
ok(String(row.stage_review_stage || '') === 'load_end', '٥) المرحلة مسجّلة مع السبب', row.stage_review_stage);

const aud = H.db.prepare("SELECT count(*) n FROM audit WHERE action='driver_stage_auto_ok_error'").get() || { n: 0 };
ok(Number(aud.n) > 0, '٦) الخطأ مسجّل في التدقيق', aud.n);

const broken = { prepare() { throw new Error('db down'); } };
const r2 = DSE.markStageAutoError(broken, 'OP-DSE-2', 'load_end', new Error('boom'));
ok(r2 && r2.flagged === false && r2.ok === false, '٧) فشل القاعدة مابيكسرش الدالة', JSON.stringify(r2).slice(0, 80));

// ٨–٩) المسار نفسه في driver.js: سطر التدقيق بعد حدث المرحلة كان catch فاضي،
//     فلو التدقيق وقع الحدث يتسجل ومحدش يعرف. الفحص هنا على المصدر (السلوك محتاج جلسة سواق + HTTP).
const _src = require('fs').readFileSync(require('path').join(__dirname, '..', 'driver.js'), 'utf8');
ok(!/D\.audit\(u\.username, 'stage_event'[^\n]*\} catch \(e\) \{\} \}/.test(_src), '٨) stage_event: مفيش catch فاضي على سطر التدقيق');
ok(/auditfail'\)\.write\(\{ action: 'stage_event'/.test(_src) && /auditfail'\)\.write\(\{ action: 'stage_event_blocked'/.test(_src), '٩) stage_event وstage_event_blocked بيروحوا auditfail');

H.done(undefined, { pass: pass, fail: fail });
