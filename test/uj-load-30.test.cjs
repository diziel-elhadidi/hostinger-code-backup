'use strict';
// UJ-LOAD-30 — تنبيه عجز الوزن: لما الفرق يعدّي السماح ومفيش بلاغ عجز
const fs = require('node:fs'); const path = require('node:path');
const { decide } = require('../weightdeficit');
let f = 0; const ok = (c, l, x) => { if (!c) { f++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };

// ١) القرار النقي
const a = decide({ load: 30000, unload: 29500, tol: 0.003 });
ok(a.alert === true && a.why === 'DEFICIT', 'عجز ٥٠٠ كجم فوق السماح ٩٠ كجم → تنبيه');
ok(a.diff === 500 && a.allowed === 90 && a.pct === 1.67, 'الفرق والمسموح والنسبة محسوبين', JSON.stringify(a));
ok(decide({ load: 30000, unload: 29950, tol: 0.003 }).why === 'WITHIN_TOLERANCE', 'فرق ٥٠ كجم جوّه السماح → مفيش تنبيه');
ok(decide({ load: 30000, unload: 29500, tol: 0.003, has_shortage: true }).why === 'SHORTAGE_LOGGED', 'فيه بلاغ عجز مسجل → مفيش تنبيه مكرر');
ok(decide({ load: 30000, unload: 29500, tol: 0.003, already_alerted: true }).why === 'ALREADY_ALERTED', 'اتنبّه قبل كده → مفيش تكرار');
ok(decide({ load: 30000, unload: 31000, tol: 0.003 }).why === 'NO_DEFICIT', 'التفريغ أكبر من التحميل → مفيش عجز');
ok(decide({ load: null, unload: 29500, tol: 0.003 }).why === 'NO_WEIGHTS', 'وزن ناقص → مفيش تنبيه');
ok(decide({ load: 30000, unload: 29500, tol: null }).why === 'NO_TOL', 'مفيش سماحية → مفيش تنبيه');
ok(decide({ load: 30000, unload: 30000, tol: 0.003 }).alert === false, 'تساوي الوزنين → مفيش تنبيه');

// ٢) مش إشعار مكرر من نظام تاني
const W = fs.readFileSync(path.join(__dirname, '..', 'weightdeficit.js'), 'utf8');
ok(/require\('\.\/notify'\)/.test(W) && /NT\.safe\(\(\) => NT\.notify/.test(W), 'بيستخدم notify.js الموجود (مفيش نظام إشعارات جديد)');
ok(/tag = 'wdef-' \+ code/.test(W), 'تاج ثابت للنقلة → إشعار واحد مش كل مرة');
ok(!/INSERT INTO ledger|INSERT INTO shortages|D\.update\(/.test(W), 'التنبيه مابيعملش بلاغ ولا قيد ولا بيعدل صف — إشعار بس');

// ٣) التوصيل بعد التسليم
const SG = fs.readFileSync(path.join(__dirname, '..', 'stages.js'), 'utf8');
ok((SG.match(/weightdeficit'\)\.check\(o\.code, u\.username\)/g) || []).length === 2, 'متحوصّل بعد التسليم في المسارين (السواق + المكتب)', String((SG.match(/weightdeficit'\)\.check\(/g) || []).length));
ok(/st === NUM\.UNLOAD\) \{ try \{ require\('\.\/weightdeficit'\)/.test(SG), 'التوصيل مشروط بمرحلة التسليم');

console.log('\n' + (f ? f + ' ✗' : '0 ✗ — ALL OK'));
process.exit(f ? 1 : 0);
