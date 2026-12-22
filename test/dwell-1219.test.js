'use strict';
// ============================================================================
// تصحيح مسار التحميل (قرار محمد ١٩ ديسمبر ٢٠٢٦):
// ١) العطلة وعلاماتها وبلوكاتها مخفية عن السواق لحد ما الست ساعات المجانية تعدي — وبعدها يظهر البلوك بـ٥٠٠ ج.
// ٢) المسار: إشعار ← يتحرك ← يوصل ويسجل «وصلت» ← الإدارة تشوف بس ← يحمّل ويسجل «حمّلت» (مفيش موافقة إدارية بينهم).
// ٣) العداد اختياري قبل التحميل وفاضي مايمنعش.
//   node test/dwell-1219.test.js
// ============================================================================
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else { console.log('✓ ' + l); } };
const fs = require('node:fs'); const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const R = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

const DW = require('../dwell');
const at = (hAgo) => new Date(Date.now() - hAgo * 3600000).toISOString().replace(/\.\d+Z$/, 'Z');
const opWith = (marks) => ({ code: 'OP-T1', truck: 'TR-1', status: 'في الطريق', dwell_json: JSON.stringify({ marks }), det_terms: 'عطلة 6 ساعات', det_status: 'مؤكدة' });

// ١) قبل الست ساعات: مخفي خالص
const early = DW.driverView(opWith({ load_arrived: { at: at(3), by: 'd', role: 'driver' } }));
ok(early.dwell_hidden === true, 'قبل ٦ ساعات: العطلة مخفية');
ok(!('fee_egp' in early) && !('invoice' in early) && !('billable_blocks' in early) && !('block_fee_egp' in early), 'قبل ٦ ساعات: مفيش فلوس ولا بلوكات ولا بنود فاتورة في رد السواق');
ok(early.dwell && early.dwell.load && early.dwell.load.visible === false, 'قبل ٦ ساعات: علامة «مش ظاهرة» للتحميل');
ok(Math.abs((early.dwell.load.hours_left || 0) - 3) < 0.1, 'باقي من السماح ~٣ ساعات', String(early.dwell.load.hours_left));
ok(!('block_fee_egp' in early.dwell) && !('block_hours' in early.dwell), 'قبل ٦ ساعات: مفيش سعر بلوك ولا طوله جوه dwell كمان');

// ٢) بعد الست ساعات: يظهر البلوك بسعر ٥٠٠
const late = DW.driverView(opWith({ load_arrived: { at: at(7), by: 'd', role: 'driver' } }));
ok(late.dwell_hidden === false, 'بعد ٦ ساعات: العطلة ظاهرة');
ok(Number(late.block_fee_egp) === 500, 'سعر البلوك ٥٠٠ ج', String(late.block_fee_egp));
ok(Number(late.block_hours) === 6, 'طول البلوك ٦ ساعات', String(late.block_hours));
ok(Number(late.dwell.block_fee_egp) === 500, 'بعد السماح: السعر ظاهر جوه dwell');

// ٣) نفس القاعدة على التفريغ
const unload = DW.driverView(opWith({ unload_arrived: { at: at(2), by: 'd', role: 'driver' } }));
ok(unload.dwell_hidden === true, 'تفريغ ٢ ساعة: مخفي');
const unloadLate = DW.driverView(opWith({ unload_arrived: { at: at(6.5), by: 'd', role: 'driver' } }));
ok(unloadLate.dwell_hidden === false, 'تفريغ ٦.٥ ساعة: ظاهر');

// ٤) لو التحميل خلص قبل ٦ ساعات، الحساب يتوقف عند الخلاص (مش الساعة الحالية)
const doneEarly = DW.driverView(opWith({ load_arrived: { at: at(10), by: 'd', role: 'driver' }, load_done: { at: at(7), by: 'd', role: 'driver' } }));
ok(doneEarly.dwell_hidden === true, 'وصل ١٠ ساعات وخلص في ٣ ساعات: مخفي (الحساب وقت الخلاص)');
ok(Math.abs((doneEarly.dwell.load.hours || 0) - 3) < 0.1, 'ساعات التحميل = ٣', String(doneEarly.dwell.load.hours));

// ٥) نسخة الشاشة (driverDet) برضه مخفية
const detEarly = DW.driverDet(opWith({ load_arrived: { at: at(1), by: 'd', role: 'driver' } }));
ok(detEarly.hidden === true && !detEarly.load_hours, 'driverDet مخفية قبل السماح');
ok(!('block_fee_egp' in (detEarly.dwell || {})), 'driverDet: مفيش سعر جوه dwell قبل السماح');
const detLate = DW.driverDet(opWith({ load_arrived: { at: at(8), by: 'd', role: 'driver' } }));
ok(detLate.hidden === false && Number(detLate.block_fee_egp) === 500, 'driverDet بتظهر البلوك بعد السماح');

// ٦) المسار: مفيش موافقة إدارية بين «وصلت» و«حمّلت» + العداد مش إجباري
const DRV = R('driver.js');
const STG = R('stages.js');
// 2026-12-22: المرحلة ٩ (إقرار استلام العهدة) اتضافت بعد بند WP-09 وبتتسجل من driver.js:279 — التوقع القديم كان بيسقطها
ok(/DRIVER_STAGES = \[7, 8, 9, 10, 12, 13\]/.test(STG), 'مراحل السواق: وصلت(7) ← حمّلت(8) ← أقر بالعهدة(9) ← تحرك(10) ← وصلت تفريغ(12) ← سلّمت(13)');
ok(/PREV = \{[^}]*8: 7/.test(STG), '«حمّلت» بتطلب «وصلت» بس — مفيش مرحلة موافقة بينهم');
ok(!/stage 7[^\n]*approve|approve[^\n]*load_arrived/i.test(DRV), 'مفيش مسار موافقة إدارية مربوط بـ«وصلت»');
ok(/det: \(\(\) => \{ try \{ return require\('\.\/dwell'\)\.driverDet\(o\)/.test(DRV), 'شاشة السواق بتاخد العطلة من driverDet المخفية');
ok(/odo/.test(R('odo.js')) && !/throw[^\n]*odo/i.test(DRV), 'العداد مفيش حاجة بتمنع بيها في مسار السواق');

// ٧) ٢٠٢٦-١٢-١٩ (قرار محمد عبر main): تأكيد العميل لكل علامة اتشال، والمراجعة بقت على (أ) عطلة عدّت السماح (ب) علامة خارج الترتيب
{
  const withAck = Object.assign(opWith({ load_arrived: { at: at(3), by: 'd', role: 'driver' }, load_done: { at: at(2), by: 'd', role: 'driver' } }), {});
  withAck.dwell_json = JSON.stringify({ marks: { load_arrived: { at: at(3), by: 'd', role: 'driver' }, load_done: { at: at(2), by: 'd', role: 'driver' } }, acks: { load_arrived: { at: at(2.2), by: 'client' }, load_done: { at: at(1.2), by: 'client' } } });
  const m = DW.compute(withAck);
  ok(!m.stages.load_arrived.client_at && !m.stages.load_done.client_at, 'تأكيد العميل لكل علامة مش بيتقرأ خلاص (مفيش client_at)');
  ok(!m.deltas || !Object.keys(m.deltas).length, 'مفيش دلتا بين وقت السواق وتأكيد العميل');
  ok(!m.flagged.includes('load_arrived'), 'علامة السواق مش بتتعلم لمجرد إن فيه تأكيد عميل متأخر');
  ok(!m.review.reasons.some(r => r.kind === 'client_diff'), 'مفيش سبب مراجعة من نوع فرق تأكيد العميل');
  // علامة خارج الترتيب: خلص قبل ما يوصل
  const oo = DW.compute(opWith({ load_done: { at: at(5), by: 'd', role: 'driver' }, load_arrived: { at: at(4), by: 'd', role: 'driver' } }));
  ok(oo.review.reasons.some(r => r.kind === 'out_of_order' && r.stage === 'load_done'), 'علامة خارج الترتيب بتدخل المراجعة', JSON.stringify(oo.review.reasons));
  ok(oo.review.needs === true, 'النقلة اللي فيها علامة خارج الترتيب محتاجة مراجعة');
  ok(/تحتاج مراجعة/.test(oo.state), 'حالة العطلة «تحتاج مراجعة»', oo.state);
  // عطلة عدّت السماح
  const over = DW.compute(opWith({ load_arrived: { at: at(9), by: 'd', role: 'driver' }, load_done: { at: at(1), by: 'd', role: 'driver' } }));
  ok(over.review.reasons.some(r => r.kind === 'dwell_over_free' && r.side === 'load'), 'العطلة اللي عدّت السماح بتدخل المراجعة');
  const clean = DW.compute(opWith({ load_arrived: { at: at(3), by: 'd', role: 'driver' }, load_done: { at: at(1), by: 'd', role: 'driver' } }));
  ok(clean.review.needs === false && /مسجّلة/.test(clean.state), 'نقلة سليمة تحت السماح: مفيش مراجعة والحالة «مسجّلة»', clean.state);
  // البلاغ بدل التأكيد
  ok(typeof DW.report === 'function' && typeof DW.ack !== 'function', 'فيه report() ومفيش ack() خلاص');
  const DWs = R('dwell.js');
  ok(/dwell-report/.test(DWs) && /DWELL_ACK_REMOVED/.test(DWs), 'مسار البلاغ موجود وتأكيد العميل بيرجع ٤١٠ برسالة واضحة');
  ok(/d\.reports/.test(DWs), 'البلاغات بتتخزن على النقلة (reports)');
}

console.log(fails ? `\nFAILED (${fails})` : '\nALL OK');
process.exit(fails ? 1 : 0);
