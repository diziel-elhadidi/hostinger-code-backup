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

let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };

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

H.done();
