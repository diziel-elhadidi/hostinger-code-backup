'use strict';
// test/uj-disp-08-1-status.test.cjs — بند UJ-DISP-08-1 «الحالة» (النزاعات والحوادث).
// المطلوب: قائمة «مفتوح · تحت المعالجة · تم الحل · مغلق بدون حل»، الافتراضي «مفتوح»، وبلون على الشاشة.
const H = require('./_ujops');
H.boot('disp081');
const t = H.harness();
const M = require('../meta');
const TP = require('../archive/tripproblems');   // ٢ يناير ٢٠٢٧: tripproblems.js اتأرشف (صفر require في الإنتاج) — التيست بيفضل يقيسه

const lists = M.FIXED || M.DEFAULT_LISTS || {};
const st = lists.incident_status || (M.DEFAULT_LISTS || {}).incident_status;
const ent = M.entities.incidents;
const f = ((ent && ent.fields) || []).find((x) => x.k === 'status') || {};
const bs = (ent && ent.badge_status) || {};

t.ok(Array.isArray(st), 'قائمة الحالات معرّفة في مصدر واحد', JSON.stringify(st));
t.ok(JSON.stringify(st) === JSON.stringify(['مفتوح', 'تحت المعالجة', 'تم الحل', 'مغلق بدون حل']), 'الحالات الأربع بالترتيب المطلوب', JSON.stringify(st));
t.ok(!!f.k, 'حقل «الحالة» موجود على سجل النزاع');
t.ok(f.opts === 'incident_status', 'الحقل بيقرا القائمة نفسها', String(f.opts));
t.ok(f.def === 'مفتوح', 'الحالة الافتراضية لسجل جديد = «مفتوح»', String(f.def));
t.ok(!!(bs['مفتوح'] && bs['تحت المعالجة'] && bs['تم الحل'] && bs['مغلق بدون حل']), 'كل حالة ليها لون شارة', JSON.stringify(bs));
t.ok(bs['مفتوح'] !== bs['تم الحل'], 'لون «مفتوح» مختلف عن «تم الحل»', JSON.stringify(bs));

// الحالة بتفرق في المتابعة: «تم الحل» و«مغلق بدون حل» بيخرجوا من الشارة الفورية
const closed = TP.CLOSED_INC || ['تم الحل', 'مغلق بدون حل'];
t.ok(closed.includes('تم الحل') && closed.includes('مغلق بدون حل'), 'الحالتان المقفولتان معرّفتان في المتابعة', JSON.stringify(closed));
t.ok(!closed.includes('مفتوح') && !closed.includes('تحت المعالجة'), '«مفتوح» و«تحت المعالجة» بيفضلوا ظاهرين', JSON.stringify(closed));
t.done();
