'use strict';
// ============================================================================
// زرع رحلات على أسطول أصغر من عدد الرحلات = أرقام تشغيل كاذبة (بند SEED-FLEET-OVERBOOKED)
//   node test/seed-fleet.test.js
// ============================================================================
const { checkFleet, assertFleet } = require('../seedfleet');
let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };

const T = (code, truck, status) => ({ code, truck, status });
const FLEET = ['TR-001', 'TR-002', 'TR-003'];

ok(checkFleet([T('A', 'TR-001', 'جاري التنفيذ'), T('B', 'TR-002', 'في الطريق')], FLEET).ok === true, 'رحلة لكل عربية = سليم');
ok(checkFleet([T('A', 'TR-001', 'جاري التنفيذ'), T('B', 'TR-001', 'في الطريق')], FLEET).ok === false, 'رحلتين على نفس العربية = مرفوض');
ok(checkFleet([T('A', 'TR-001', 'جاري التنفيذ'), T('B', 'TR-001', 'في الطريق')], FLEET).shared[0].truck === 'TR-001', 'بيقول أنهي عربية');
ok(checkFleet([T('A', 'TR-001', 'ملغاة'), T('B', 'TR-001', 'ملغاة')], FLEET).ok === true, 'الملغاة ما بتتحسبش');
ok(checkFleet([T('A', 'TR-009', 'جاري التنفيذ')], FLEET).ok === false, 'عربية مش في الأسطول = مرفوض');
ok(checkFleet([T('A', 'TR-001', 'جاري التنفيذ'), T('B', 'TR-002', 'جاري التنفيذ'), T('C', 'TR-003', 'جاري التنفيذ'), T('D', 'TR-004', 'جاري التنفيذ')], FLEET).overCapacity === true, 'أكتر من عدد العربيات = مرفوض');
ok(checkFleet([], FLEET).ok === true, 'مفيش رحلات = سليم');
ok(checkFleet(null, FLEET).ok === true, 'مدخلات فاضية ما تكسرش');
let threw = false; try { assertFleet([T('A', 'TR-001', 'جاري التنفيذ'), T('B', 'TR-001', 'جاري التنفيذ')], FLEET); } catch (e) { threw = /زرع مرفوض/.test(e.message); }
ok(threw, 'assertFleet بيرمي رسالة عربية واضحة');
let okThrow = true; try { assertFleet([T('A', 'TR-001', 'جاري التنفيذ')], FLEET); } catch (e) { okThrow = false; }
ok(okThrow, 'assertFleet بيعدي الحالة السليمة');

console.log((fails ? '✗ ' : '✓ ') + checks + ' فحص، ' + fails + ' فشل');
process.exit(fails ? 1 : 0);
