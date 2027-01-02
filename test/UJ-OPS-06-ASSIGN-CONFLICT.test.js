'use strict';
// ============================================================================
// UJ-OPS-06 — إسناد الشاحنة والسواق: التعارض الفعلي
// ----------------------------------------------------------------------------
// العيب: مسار المالك/المورد (`portal.js:_assignOp`) كان بيفحص اعتماد العربية والسواق وبوابات
// الرخصة والوثائق — **ومابيفحصش إن العربية أو السواق على نقلة شغالة دلوقتي**. فالعربية اللي في
// الطريق تقدر تاخد نقلة تانية النهاردة. ومسار التشغيل (`optruck.js:72`) كان بيفحص تعارض
// العربية في **نفس اليوم** بس، ومن غير السواق خالص.
// القاعدة (قرار main، ٢ يناير ٢٠٢٧): العربية/السواق اللي على نقلة شغالة («جاري التنفيذ ·
// تم التحميل · في الطريق») ما يتسندوش على نقلة تاريخها النهاردة أو أقدم. التخطيط المستقبلي مفتوح.
// البوابة واحدة في `truckgate` للعربية والسواق — والرسالة بتسمّي النقلة التانية بكودها.
//
// node test/UJ-OPS-06-ASSIGN-CONFLICT.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const H = require('./_evharness').boot('ops06');
const D = H.D;
const TG = require('../truckgate');

let PASS = 0; const FAILS = [];
const ok = (c, l, x) => { if (c) { PASS++; console.log('✓ ' + l); } else { FAILS.push(l); console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const now = D.now();
const today = String(now).slice(0, 10);
const tomorrow = new Date(Date.parse(today) + 86400000).toISOString().slice(0, 10);

console.log('\n=== ١) البوابة موجودة وفي مكان واحد');
ok(typeof TG.conflictNow === 'function', 'truckgate.conflictNow موجودة');
ok(typeof TG.assertFreeNow === 'function', 'truckgate.assertFreeNow موجودة');

console.log('\n=== ٢) مسار المالك/المورد بينادي البوابة للعربية والسواق');
const portal = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');
ok(/assertFreeNow\(\s*'truck'/.test(portal), 'portal.js بينادي assertFreeNow للعربية');
ok(/assertFreeNow\(\s*'driver'/.test(portal), 'portal.js بينادي assertFreeNow للسواق');
const optruck = fs.readFileSync(path.join(__dirname, '..', 'optruck.js'), 'utf8');
ok(/assertFreeNow\(\s*'truck'/.test(optruck), 'optruck.js بينادي نفس البوابة (مش نسخة تانية)');

console.log('\n=== ٣) السلوك: العربية');
H.ins('operations', { code: 'OP-BUSY-1', truck: 'TRK-1', driver: 'DRV-1', status: 'في الطريق', start_date: today, is_test: 0, created_at: now });
ok(TG.conflictNow('truck', 'TRK-1', { op: 'OP-NEW-1', start_date: today }) !== null, 'عربية في الطريق + نقلة النهاردة ⇒ تعارض');
const hit = TG.conflictNow('truck', 'TRK-1', { op: 'OP-NEW-1', start_date: today }) || {};
ok(String(hit.code || '') === 'OP-BUSY-1', 'التعارض بيسمّي النقلة التانية بكودها', hit);
let threw = null;
try { TG.assertFreeNow('truck', 'TRK-1', { op: 'OP-NEW-1', start_date: today }); } catch (e) { threw = e; }
ok(!!threw && threw.status === 400 && /OP-BUSY-1/.test(threw.message), 'الرفض رسالته فيها كود النقلة التانية', threw && threw.message);
ok(!!threw && /في الطريق/.test(threw.message), 'الرسالة فيها حالة النقلة التانية');

console.log('\n=== ٤) ضوابط سالبة (مسموح)');
ok(TG.conflictNow('truck', 'TRK-1', { op: 'OP-NEW-2', start_date: tomorrow }) === null, 'عربية في الطريق + نقلة بكرة ⇒ مسموح (تخطيط مستقبلي)');
ok(TG.conflictNow('truck', 'TRK-1', { op: 'OP-BUSY-1', start_date: today }) === null, 'نفس النقلة (تعديل عليها) ⇒ مفيش تعارض مع نفسها');
H.ins('operations', { code: 'OP-DONE-1', truck: 'TRK-2', driver: 'DRV-2', status: 'تم التسليم', start_date: today, is_test: 0, created_at: now });
ok(TG.conflictNow('truck', 'TRK-2', { op: 'OP-NEW-3', start_date: today }) === null, 'عربية خلّصت النقلة ⇒ مسموح تاخد نقلة النهاردة');

console.log('\n=== ٥) السلوك: السواق');
ok(TG.conflictNow('driver', 'DRV-1', { op: 'OP-NEW-1', start_date: today }) !== null, 'سواق في الطريق + نقلة النهاردة ⇒ تعارض');
H.ins('operations', { code: 'OP-FUT-1', truck: 'TRK-3', driver: 'DRV-3', status: 'جاري التنفيذ', start_date: tomorrow, is_test: 0, created_at: now });
ok(TG.conflictNow('driver', 'DRV-3', { op: 'OP-NEW-4', start_date: today }) === null, 'سواق على نقلة بكرة ⇒ مسموح ياخد نقلة النهاردة');
ok(TG.conflictNow('driver', 'DRV-9', { op: 'OP-NEW-5', start_date: today }) === null, 'سواق فاضي ⇒ مسموح');

console.log('\nالنتيجة: نجح ' + PASS + ' · فشل ' + FAILS.length);
process.exit(FAILS.length ? 1 : 0);
