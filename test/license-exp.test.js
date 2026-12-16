'use strict';
// قرار 2026-12-16: كاتب trucks.license_exp (validate + write + current) + إصلاح مسار deleted-rows
// اللي كان بيقرا u قبل تعريفها → ReferenceError و500.
// القاعدة اللي بنتحقق منها: «مفيش عمود من غير كاتب» — العمود نازل بترحيل، والكود ده هو الكاتب.
const DIR = require('./_harness').prepare('licexp');
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';
const D = require('../db');
const LI = require('../licinput');
const fs = require('fs'), path = require('path');
const fail = [];
const ok = (n, c, x) => { if (!c) fail.push(n + (x !== undefined ? ' :: ' + x : '')); };

// قاعدة التدريب بتتبني من اللقطة اللي مفيهاش license_exp — الترحيل هو اللي بيضيفه، فبنحاكيه هنا
try { D.db.prepare('ALTER TABLE trucks ADD COLUMN license_exp TEXT').run(); } catch (e) { /* العمود موجود */ }

const v1 = LI.validate({ license_exp: '2027-05-01' });
ok('١ validate بيقبل تاريخ صحيح', v1.errs.length === 0 && v1.patch.license_exp === '2027-05-01', JSON.stringify(v1));
const v2 = LI.validate({ license_exp: '2027-5-1' });
ok('٢ validate بيرفض الصيغة الغلط بالرسالة الحرفية', v2.errs.indexOf('تاريخ انتهاء الرخصة لازم يكون YYYY-MM-DD') >= 0, JSON.stringify(v2.errs));
const v3 = LI.validate({ license_exp: '2027-13-01' });
ok('٣ validate بيرفض تاريخ مستحيل', v3.errs.indexOf('تاريخ انتهاء الرخصة لازم يكون YYYY-MM-DD') >= 0, JSON.stringify(v3.errs));
const v4 = LI.validate({ license_exp: '   ' });
ok('٤ الفراغ مابيضيفش العمود ومش خطأ', v4.patch.license_exp === undefined && v4.errs.length === 0, JSON.stringify(v4));

const ins = (t, o) => {
  const have = new Set(D.db.prepare('PRAGMA table_info("' + t + '")').all().map((r) => r.name));
  const k = Object.keys(o).filter((x) => have.has(x));
  return D.db.prepare('INSERT INTO "' + t + '" (' + k.map((x) => '"' + x + '"').join(',') + ') VALUES (' + k.map(() => '?').join(',') + ')').run(...k.map((x) => o[x]));
};
ins('trucks', { code: 'TR-LIC-1', head_plate: 'ن ق ل 9001', type: 'نقل', gross_kg: 40000, empty_kg: 15000, axles: 4, axle_config: 'A01' });
const n = LI.write('TR-LIC-1', { license_exp: '2027-05-01' }, { username: 'tester' }, 'manual');
const row = D.db.prepare('SELECT license_exp, license_source FROM trucks WHERE code=?').get('TR-LIC-1');
ok('٥ write بيكتب license_exp في القاعدة فعلًا', n === 1 && row && row.license_exp === '2027-05-01', JSON.stringify({ n: n, row: row }));
const n2 = LI.write('TR-LIC-1', { license_exp: '2028-01-31' }, { username: 'tester' }, 'manual');
const row2 = D.db.prepare('SELECT license_exp FROM trucks WHERE code=?').get('TR-LIC-1');
ok('٦ التعديل التاني بيستبدل التاريخ', n2 === 1 && row2.license_exp === '2028-01-31', JSON.stringify({ n2: n2, row: row2 }));

const src = fs.readFileSync(path.join(__dirname, '..', 'licinput.js'), 'utf8');
ok('٧ قايمة الانتظار بترجّع license_exp (snapshot + current)', (src.match(/license_exp: t\.license_exp \|\| null/g) || []).length >= 2, String((src.match(/license_exp: t\.license_exp \|\| null/g) || []).length));

const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
ok('٨ الشاشة فيها خانة تاريخ انتهاء الرخصة وبتتبعتها', /title: 'انتهاء رخصة العربية'/.test(app) && /if \(lx\.value\) body\.license_exp = lx\.value;/.test(app));

const i18n = fs.readFileSync(path.join(__dirname, '..', 'public', 'i18n-en.js'), 'utf8');
ok('٩ مفتاحي الترجمة موجودين', i18n.indexOf('"انتهاء رخصة العربية":"Truck licence expiry"') >= 0 && i18n.indexOf('"تاريخ انتهاء الرخصة لازم يكون YYYY-MM-DD":"Licence expiry must be YYYY-MM-DD"') >= 0);

const srv = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
ok('١٠ deleted-rows بيتعرّف u قبل ما يستخدمها', /if \(p\[0\] === 'deleted-rows'\) \{ const u = getUser\(req\);/.test(srv));
ok('١١ البلوك اتقفل صح (استرجاع + قوسين)', /restoreDeleted\(b\.id, u, clientIp\(req\)\)\), true;\n  \} \}/.test(srv));

if (fail.length) { console.error('FAIL\n' + fail.join('\n')); process.exit(1); }
console.log('OK license-exp 11 checks');
