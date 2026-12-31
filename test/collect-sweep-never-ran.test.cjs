'use strict';
// test/collect-sweep-never-ran.test.cjs — بند COLLECT-SWEEP-NEVER-RAN (بند ٦٢) — كوميت ad6027b.
// العيب: hostinger.js بينادي require('./collect').start() والدالة مكانتش موجودة ⇒ المسح اليومي
// وقاعدة إيقاف الخدمة عمرهم ما اشتغلوا. الإثبات: start() موجودة، بتشتغل مرة في اليوم، وبتسجّل.
const H = require('./_ujops');
const { D } = H.boot('collectsweep');
const t = H.harness();
const C = require('../collect');
t.ok(typeof C.start === 'function', 'collect.start موجودة (المسح اليومي له نقطة تشغيل)', typeof C.start);
if (typeof C.start !== 'function') { console.log('0 ok · 1 bad'); process.exit(1); }
const r1 = C.start({ today: '2026-12-25' });
t.ok(!!r1 && r1.ran === true, 'أول تشغيل في اليوم بينفّذ المسح', JSON.stringify(r1 && { ran: r1.ran, reason: r1.reason }));
t.ok(!!r1 && r1.date === '2026-12-25', 'المسح مسجّل بتاريخ اليوم', r1 && r1.date);
t.ok(!!r1 && typeof r1.suspended === 'number' && typeof r1.clients === 'number', 'بيرجّع عدد العملاء والموقوفين', JSON.stringify(r1 && { clients: r1.clients, suspended: r1.suspended }));
const r2 = C.start({ today: '2026-12-25' });
t.ok(!!r2 && r2.ran === false && r2.reason === 'already-ran-today', 'تشغيل تاني في نفس اليوم مابيكررش المسح', r2 && r2.reason);
const r3 = C.start({ today: '2026-12-25', force: true });
t.ok(!!r3 && r3.ran === true, 'force بينفّذ المسح رغم إنه اشتغل النهاردة', r3 && r3.ran);
const ran = D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='collect_sweep_run'").get().c;
t.ok(ran >= 1, 'كل مسح بيتسجل في التدقيق (collect_sweep_run)', String(ran));
const last = (D.getSettings() || {}).collect_sweep_last_run;
t.ok(String(last || '') === '2026-12-25', 'وقت آخر تشغيل محفوظ في الإعدادات', String(last));
t.done();
