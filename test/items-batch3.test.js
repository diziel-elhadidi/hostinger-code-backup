'use strict';
// test/items-batch3.test.js — UJ-PLN-9 خطة التطوير (إنشاء · قراءة · تجميد بقرار مرجعي)
process.env.NODE_ENV = process.env.NODE_ENV || 'test';
// 2026-12-21: مجلد بيانات دريل بدل <repo>/data — البوابة بتنسخ الكود لمسار مش معروف للحارس
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('itemb3-');
const D = require('../db');
const DP = require('../devplan');
let pass = 0, fail = 0;
const ok = (c, id, label, x) => { if (c) { pass++; console.log('ok ' + id + ' — ' + label); } else { fail++; console.log('x ' + id + ' — ' + label + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 160) : '')); } };
const bad = (m) => Object.assign(new Error(m), { status: 400 });
const throws = (fn, label) => { let e = null; try { fn(); } catch (x) { e = x; } ok(!!e, 'UJ-PLN-9', label, e ? e.message : 'مفيش خطأ'); };

throws(() => DP.savePlan({ name: '' }, 'tester', bad), 'خطة من غير اسم → مرفوض');
const made = DP.savePlan({ name: 'خطة تيست UJ-PLN-9', note: 'من التيست', owner: 'محمد' }, 'tester', bad);
ok(!!made && !!made.id, 'UJ-PLN-9', 'خطة صحيحة بتتسجل وترجع id', made && made.id);
const got = DP.planOf(made.id);
ok(!!got && got.name === 'خطة تيست UJ-PLN-9', 'UJ-PLN-9', 'الخطة بتتقرأ بالمعرّف بنفس الاسم', got && got.name);
ok(!!got && got.kind === 'custom', 'UJ-PLN-9', 'الخطة المخصصة نوعها custom (مش خطة نظام)', got && got.kind);
const all = DP.plans();
ok(Array.isArray(all) && all.some((p) => p.id === made.id), 'UJ-PLN-9', 'الخطة بتظهر في قايمة الخطط', all && all.length);
const n = DP.removePlanDef(999999);
ok(n === 0, 'UJ-PLN-9', 'حذف خطة مش موجودة بيرجع ٠ (مش استثناء)', n);

D.db.prepare('DELETE FROM dev_plans WHERE id=?').run(made.id);
console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
