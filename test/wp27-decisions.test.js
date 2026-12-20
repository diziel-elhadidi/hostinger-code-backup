'use strict';
// test/wp27-decisions.test.js — WP-27 §٩: مسؤول التنفيذ وتاريخ الاستحقاق في سجل القرارات
const path = require('node:path'); const fs = require('node:fs');
const DIR = process.env.WP27D_DIR || path.join(__dirname, '..', '.testdata', 'wp27dec');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
let eg = null; try { eg = require.resolve('../envguard'); } catch (e) {}
if (eg) require.cache[eg] = { id: eg, filename: eg, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } };
const D = require('../db'); const DC = require('../decisions');
let fails = 0, passes = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else { passes++; console.log('✓ ' + l); } };
const bad = (m) => { const e = new Error(m); e.status = 400; throw e; };
const badThrow = (fn, frag, l) => { try { fn(); ok(false, l, 'ما رفضش'); } catch (e) { ok(String(e.message).includes(frag), l, 'رسالة غير متوقعة: ' + e.message); } };

console.log('— قرار جديد —');
badThrow(() => DC.save({ dept: 'executive', subject: 'شركة النيل', kind: 'قرار إداري', title: 'اعتماد خصم', status: 'معتمد' }, 'admin', bad), 'مسؤول تنفيذ', 'قرار جديد من غير مسؤول تنفيذ بيترفض');
badThrow(() => DC.save({ dept: 'executive', subject: 'شركة النيل', kind: 'قرار إداري', title: 'اعتماد خصم', status: 'معتمد', owner: 'أحمد' }, 'admin', bad), 'تاريخ استحقاق', 'قرار جديد من غير استحقاق بيترفض');
badThrow(() => DC.save({ dept: 'executive', subject: 'شركة النيل', kind: 'قرار إداري', title: 'x', status: 'معتمد', owner: 'أحمد', due_on: '2026-13-99' }, 'admin', bad), 'تاريخ الاستحقاق غير صحيح', 'تاريخ استحقاق غلط بيترفض');
const r1 = DC.save({ dept: 'executive', subject: 'شركة النيل', kind: 'قرار إداري', title: 'اعتماد خصم ٥٪', status: 'معتمد', owner: 'أحمد صابر', due_on: '2026-12-01' }, 'admin', bad);
ok(!!r1 && r1.id > 0, 'قرار كامل اتحفظ');

console.log('\n— القديم ما اتكسرش —');
const legacy = D.db.prepare("INSERT INTO dept_decisions(dept,subject,kind,title,status,decided_on,by,updated_at,created_at) VALUES('executive','شركة قديمة','قرار إداري','قرار قديم من غير مسؤول','معتمد','2026-11-01','admin',datetime('now'),datetime('now'))").run();
ok(Number(legacy.lastInsertRowid) > 0, 'قرار قديم (من غير مسؤول ولا استحقاق) لسه بيتحفظ');
const upd = DC.save({ id: r1.id, dept: 'executive', subject: 'شركة النيل', kind: 'قرار إداري', title: 'اعتماد خصم ٥٪', status: 'منفذ', owner: 'أحمد صابر', due_on: '2026-12-01' }, 'admin', bad);
ok(!!upd, 'تعديل قرار قديم/جديد شغال');

console.log('\n— التأخير منفصل عن الحالة —');
const rows = DC.list('executive');
const late = rows.find((r) => r.title === 'اعتماد خصم ٥٪');
ok(late.overdue === false, 'قرار حالته «منفذ» مش متأخر حتى لو الاستحقاق فات', JSON.stringify({ st: late.status, due: late.due_on, ov: late.overdue }));
D.db.prepare("UPDATE dept_decisions SET status='معتمد', due_on='2020-01-01' WHERE id=?").run(r1.id);
const late2 = DC.list('executive').find((r) => r.id === r1.id);
ok(late2.overdue === true, 'قرار «معتمد» فات استحقاقه = متأخر');
ok(late2.due_in_days < 0, 'عدد الأيام للاستحقاق سالب لما يكون فات');
const legacyRow = DC.list('executive').find((r) => r.title === 'قرار قديم من غير مسؤول');
ok(legacyRow && legacyRow.overdue === false && legacyRow.owner == null, 'القرار القديم من غير استحقاق مش بيتحسب متأخر');

console.log('\n— الوثيقة —');
const gd = fs.readFileSync(path.join(__dirname, '..', 'governance-docs.js'), 'utf8');
ok(/مسؤول التنفيذ/.test(gd) && /تاريخ الاستحقاق/.test(gd), 'الوثيقة بتتكلم عن مسؤول التنفيذ والاستحقاق (والسجل بقى بيدعمهم)');
ok(!/الجلسة الثانية ٣٣٪/.test(gd), 'نصاب الجلسة الثانية بقى زي الكود (٥٠٪) مش ٣٣٪');
ok(/لا يُخفَّض النصاب/.test(gd), 'الوثيقة بتقول صراحة إن النصاب ما يتخفّضش');
const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
ok(app.includes("'مسؤول التنفيذ'") && app.includes("'الاستحقاق'"), 'الشاشة فيها عمودي مسؤول التنفيذ والاستحقاق');
ok(app.includes('قرار متأخر عن تاريخ استحقاقه'), 'الشاشة فيها تنبيه للقرارات المتأخرة');

console.log('\n' + (fails ? 'FAILED' : 'ALL PASS') + ': ✓' + passes + ' ✗' + fails);
process.exit(fails ? 1 : 0);
