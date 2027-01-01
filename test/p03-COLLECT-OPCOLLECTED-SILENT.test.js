'use strict';
// COLLECT-OPCOLLECTED-SILENT — collect.js opCollected(): فشل قراءة الدفتر كان بيرجع خريطة فاضية (تحصيل = صفر) في السكوت.
// التيست بيكسر عمود الدفتر فعليًا وينادي collect.ops الحقيقية.
const DIR = require('./_drill').mk('p03opsil-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const H = require('./_evharness').boot('p03opsil');
const D = H.D;
const C = require('../collect');

const before = C.ops('2026-12');
H.ok(!!before && typeof before.totals === 'object', 'COLLECT-OPCOLLECTED-SILENT: التقرير بيشتغل على قاعدة سليمة');

let broke = null;
try { D.db.exec('ALTER TABLE ledger RENAME COLUMN net TO net_p03'); } catch (e) { broke = e; }
H.ok(!broke, 'COLLECT-OPCOLLECTED-SILENT: قدرنا نكسر قراءة الدفتر للاختبار', broke && broke.message);

let e1 = null; try { C.ops('2026-12'); } catch (e) { e1 = e; }
H.ok(!!e1 && e1.code === 'COLLECT_UNAVAILABLE', 'COLLECT-OPCOLLECTED-SILENT: فشل قراءة الدفتر بيرمي COLLECT_UNAVAILABLE مش بيرجع صفر', e1 && (e1.code || e1.message));

if (!broke) D.db.exec('ALTER TABLE ledger RENAME COLUMN net_p03 TO net');
const after = C.ops('2026-12');
H.ok(!!after && typeof after.totals === 'object', 'COLLECT-OPCOLLECTED-SILENT: رجع يشتغل بعد إصلاح القراءة');

H.done();
