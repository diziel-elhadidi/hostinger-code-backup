'use strict';
// UJ-OWNER-13-5 — تحديث صور الوحدة كل ٦ شهور أو عند تغيير الحالة.
//   قرار محمد ٣١/١٢/٢٠٢٦: **تحذير مش منع** — الصور القديمة بتظهر تحذير في جاهزية الأسطول
//   وفي شاشة الوحدة، والمنع يفضل على الناقص بس لحد ما يبدأ التشغيل الحقيقي.
//   node test/uj-owner-13-5.test.cjs
const N = require('./_named')('UJ-OWNER-13-5');
const H = require('./_evharness').boot('ujown135');
const TP = require('../truckphotos');
const D = H.D;
H.ins('parties', { code: 'OW-135', name: 'مالك', type: 'مالك سيارة', status: 'نشط', approval: 'معتمد' });
H.ins('trucks', { code: 'TR-135', head_plate: 'ق د ١', type: 'نقلة', status: 'متاحة', owner1: 'OW-135', is_test: 0 });
const old = new Date(Date.now() - 8 * 30.44 * 86400000).toISOString();     // ٨ شهور
const fresh = new Date(Date.now() - 10 * 86400000).toISOString();          // ١٠ أيام
const put = (angle, at) => H.ins('truck_photos', { subject: 'trucks', truck: 'TR-135', angle: angle, attachment_id: 1, at: at, by_user: 'ops' });
put('front', old); put('rear', old); put('right', fresh); put('left', fresh); put('plate', fresh);
D.bump && D.bump();

const g = TP.gaps('TR-135', 'trucks') || {};
N.ok(g.complete === true && g.percent === 100, 'الصور مكتملة (كل الزوايا موجودة)', JSON.stringify({ complete: g.complete, percent: g.percent }));
N.ok((g.stale || {}).count === 2 && (g.stale || {}).limit_months === 6, 'صورتين أقدم من ٦ شهور اتكشفوا', JSON.stringify(g.stale));
N.ok(/أقدم من 6 شهور/.test(String(g.stale_warning || '')), 'التحذير مكتوب بنصه في شاشة الوحدة', g.stale_warning);
const gate = TP.approvalGate('trucks', 'TR-135') || {};
N.ok(gate.ok === true, 'الاعتماد مش متقفل بسبب التقادم (تحذير مش منع)', JSON.stringify({ ok: gate.ok, why: gate.why }));
const b = (TP.board(50, 'trucks') || []).find((r) => String(r.truck) === 'TR-135') || {};
N.ok(Number(b.stale_count) === 2 && /أقدم من 6 شهور/.test(String(b.stale_warning || '')), 'جاهزية الأسطول بتوري التحذير', JSON.stringify({ stale_count: b.stale_count, warn: b.stale_warning }));
N.done(null, { pass: 5 });
