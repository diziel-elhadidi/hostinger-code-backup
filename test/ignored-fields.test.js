'use strict';
// ============================================================================
// راوت مايحفظش مايقولش «تم» — الحقل المحسوب/المخفي بيتـرفض بصوت عالي
//   node test/ignored-fields.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const { ignoredWrites } = require('../fieldgate');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };

const FIELDS = [
  { k: 'code', l: 'الكود', auto: true },
  { k: 'supplier_snap', l: 'مورد الشاحنة وقت التنفيذ', noform: true },
  { k: 'supplier_name', l: 'اسم المورد', computed: true },
  { k: 'c_rate', l: 'سعر العميل' },
];
const EX = { code: 'OP-1', supplier_snap: 'OW-017', supplier_name: 'أحمد', c_rate: 100 };

ok(ignoredWrites(FIELDS, { supplier_snap: 'OW-019' }, EX).length === 1, 'تغيير حقل مخفي بيتمسك');
ok(ignoredWrites(FIELDS, { supplier_snap: 'OW-017' }, EX).length === 0, 'نفس القيمة مش خطأ');
ok(ignoredWrites(FIELDS, { supplier_name: 'سامي' }, EX).length === 1, 'حقل محسوب متغيّر بيتمسك');
ok(ignoredWrites(FIELDS, { code: 'OP-9' }, EX).length === 1, 'الكود التلقائي متغيّر بيتمسك');
ok(ignoredWrites(FIELDS, { c_rate: 200 }, EX).length === 0, 'الحقل العادي بيعدي');
ok(ignoredWrites(FIELDS, {}, EX).length === 0, 'مفيش مفاتيح = مفيش اعتراض');
ok(ignoredWrites(null, { x: 1 }, EX).length === 0, 'بدون قائمة حقول مايكسرش');
ok(ignoredWrites(FIELDS, null, EX).length === 0, 'بدون body مايكسرش');
ok(ignoredWrites(FIELDS, { c_rate: '' }, {}) .length === 0, 'سجل جديد بدون قيمة سابقة مايتلخبطش');

const SERVER = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
ok(/fieldgate/.test(SERVER), 'server.js بيستورد fieldgate');
ok(/ignoredWrites\(/.test(SERVER), 'راوت التعديل بيستخدم الوحدة');

console.log((fails ? '✗ ' : '✓ ') + checks + ' فحص، ' + fails + ' فشل');
process.exit(fails ? 1 : 0);
