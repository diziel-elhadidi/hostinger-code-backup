'use strict';
// UJ-PLAN-3 — حقول الخطة من قوائم منسدلة
const fs = require('node:fs'); const path = require('node:path');
const { boot, ok, throws, finish, PLAN } = require('./ujplan-harness.cjs');
const { p } = boot();
const L = p.lists();
ok(Array.isArray(L.frequency) && L.frequency.length === 4, 'قايمة التكرار موجودة (٤ قيم)');
ok(Array.isArray(L.truck_types) && L.truck_types.length > 0, 'أنواع العربيات من الإعدادات مش مكتوبة في الكود');
ok(Array.isArray(L.permit_options) && L.permit_options.includes('لا تصاريح'), 'قايمة التصاريح موجودة');
ok(Array.isArray(L.banned_materials) && L.banned_materials.length >= 5, 'قايمة المواد الممنوعة بتوصل للواجهة', String(L.banned_materials.length));
throws(() => p.create('CL01', Object.assign({}, PLAN, { frequency: 'كل يومين' })), 'تكرار مش في القايمة بيترفض');
throws(() => p.create('CL01', Object.assign({}, PLAN, { frequency: 'كل أسبوع' })), 'خطة متكررة من غير تاريخ أول موعد بتترفض');
ok(p.create('CL01', Object.assign({}, PLAN, { frequency: 'كل أسبوع', next_date: '2026-12-25' }), 'c').next_date === '2026-12-25', 'تاريخ الموعد بيتحفظ');

const META = fs.readFileSync(path.join(__dirname, '..', 'meta.js'), 'utf8');
ok(/transport_plans:\s*\{/.test(META), 'كيان transport_plans معرّف في meta.js');
ok(/F\('frequency','[^']*','select'/.test(META), 'حقل التكرار select في meta');
ok(/F\('truck_type','[^']*','select'/.test(META), 'حقل نوع العربية select في meta');
finish();
