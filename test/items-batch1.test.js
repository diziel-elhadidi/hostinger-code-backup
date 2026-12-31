'use strict';
// test/items-batch1.test.js — تيستات إثبات لبنود الشيت (دفعة ١):
//   UJ-AR-01 أرشفة السجلات · UJ-AR-03 مين يمسح · UJ-HR-9 قرارات قسم الموظفين
// بيئة البيانات بتيجي من المشغّل (DATA_DIR على مجلد دريل) — التيست مابيعملهاش بنفسه.
process.env.NODE_ENV = process.env.NODE_ENV || 'test';
const D = require('../db');
let pass = 0, fail = 0;
const ok = (c, id, label, x) => { if (c) { pass++; console.log('ok ' + id + ' — ' + label); } else { fail++; console.log('x ' + id + ' — ' + label + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 160) : '')); } };

// ---------- UJ-AR-01: الأرشيف بدل الحذف ----------
const AR = require('../archive');
const NEED = ['drivers', 'parties', 'trucks', 'operations', 'users', 'offers', 'leads'];
ok(NEED.every((t) => AR.TABLES.includes(t)), 'UJ-AR-01', 'الأرشيف مغطي السبع كيانات', AR.TABLES);
const cols = (t) => { try { return D.db.prepare('PRAGMA table_info(' + t + ')').all().map((r) => r.name); } catch (e) { return []; } };
const withCol = NEED.filter((t) => cols(t).includes('is_archived'));
ok(withCol.length === NEED.length, 'UJ-AR-01', 'كل كيان فيه عمود is_archived', { withCol, NEED });

// ---------- UJ-AR-03: مفيش مسح تلقائي بدون إعداد صريح ----------
const AD = require('../autodelete');
const before = D.getSettings() || {};
ok(AD.allowed() === false, 'UJ-AR-03', 'المسح التلقائي مقفول افتراضيًا', before.auto_delete);
D.setSetting('auto_delete', 0);
ok(AD.allowed() === false, 'UJ-AR-03', 'القيمة صفر = ممنوع');
D.setSetting('auto_delete', 1);
ok(AD.allowed() === true, 'UJ-AR-03', 'القيمة ١ = مسموح (بأمر صريح)');
D.setSetting('auto_delete', '');
ok(AD.allowed() === false, 'UJ-AR-03', 'إلغاء الإعداد يرجّع المنع');

// ---------- UJ-HR-9: قرارات قسم الموظفين ----------
const DEC = require('../decisions');
const bad = (m) => Object.assign(new Error(m), { status: 400 });
ok(!!DEC.DEPTS.hr, 'UJ-HR-9', 'قسم الموظفين معرّف');
const throws = (fn, label) => { let e = null; try { fn(); } catch (x) { e = x; } ok(!!e, 'UJ-HR-9', label, e ? e.message : 'مفيش خطأ'); };
throws(() => DEC.save({ dept: 'nope', subject: 'x', kind: 'x', status: 'معتمد', title: 'x' }, 'u', bad), 'قسم غير معروف → مرفوض');
throws(() => DEC.save({ dept: 'hr', subject: '', kind: 'أخرى', status: 'معتمد', title: 'x' }, 'u', bad), 'قرار من غير موضوع → مرفوض');
throws(() => DEC.save({ dept: 'hr', subject: 'EM-001', kind: 'أخرى', status: 'معتمد', title: 'x', owner: '', due_on: '2026-12-30' }, 'u', bad), 'قرار من غير مسؤول تنفيذ → مرفوض');
throws(() => DEC.save({ dept: 'hr', subject: 'EM-001', kind: 'أخرى', status: 'معتمد', title: 'x', owner: 'محمد', due_on: '' }, 'u', bad), 'قرار من غير تاريخ استحقاق → مرفوض');
D.db.prepare("INSERT OR IGNORE INTO employees(code,name,status) VALUES('EM-001','موظف تيست','نشط')").run();
const saved = DEC.save({ dept: 'hr', subject: 'EM-001', kind: DEC.KINDS.hr[0], status: 'معتمد', title: 'قرار تيست', owner: 'محمد', due_on: '2026-12-30' }, 'tester', bad);
ok(!!saved && !!saved.id, 'UJ-HR-9', 'قرار صحيح بيتسجل ويرجع id', saved && saved.id);
const listed = DEC.list('hr');
ok(listed.some((r) => r.id === (saved && saved.id)), 'UJ-HR-9', 'القرار بيظهر في قايمة قسمه', listed.length);
ok(!DEC.list('sales').some((r) => r.id === (saved && saved.id)), 'UJ-HR-9', 'مش بيظهر في قسم تاني');
ok(typeof DEC.canUse === 'function' && typeof DEC.canWrite === 'function', 'UJ-HR-9', 'صلاحيات القراءة والكتابة معرّفة');

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
