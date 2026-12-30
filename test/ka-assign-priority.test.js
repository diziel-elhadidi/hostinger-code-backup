'use strict';
// test/ka-assign-priority.test.js — أولوية إسناد كبار العملاء (WP-34 / UJ-KA-3)
//   node test/ka-assign-priority.test.js
//
// اللي بيثبته: isKey وorderForAssignment موجودين ومصدّرين من keyaccounts،
//   لأن opsagents.js:394-395 بينادوهم جوه try/catch — فغيابهم بيسيب الإسناد
//   بلا ترتيب ومن غير أي خطأ ظاهر (ده اللي حصل بعد دمج 7510e25f).
const path = require('node:path');
const fs = require('node:fs');

const DIR = path.join(__dirname, '..', '.testdata-kaprio');
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';

try {
  const ep = require.resolve('../envguard');
  require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: {
    ROOTS: {}, assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test',
    stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }),
  } };
} catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}

const KA = require('../keyaccounts');

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

t('keyaccounts بتصدّر isKey (اللي opsagents.js:395 بيناديها)', () => {
  ok(typeof KA.isKey === 'function', 'isKey مش مصدّرة — النداء هيرمي TypeError ويتبلع في catch');
});

t('keyaccounts بتصدّر orderForAssignment (اللي opsagents.js:394 بيناديها)', () => {
  ok(typeof KA.orderForAssignment === 'function', 'orderForAssignment مش مصدّرة — ترتيب الإسناد هيسقط بصمت');
});

t('isKey على عميل مش موجود بترجع {key:false} بدل ما ترمي', () => {
  const r = KA.isKey('NO-SUCH-CLIENT');
  ok(r && r.key === false, 'isKey لازم ترجع key:false');
});

t('orderForAssignment بترتّب بثبات ومابترميش على قايمة فاضية أو صفوف بلا تصنيف', () => {
  const rows = [{ client: 'A' }, { client: 'B' }, { client: 'C' }];
  const out = KA.orderForAssignment(rows, (r) => r.client);
  ok(Array.isArray(out) && out.length === 3, 'لازم ترجع نفس عدد الصفوف');
  ok(out.map((x) => x.client).join(',') === 'A,B,C', 'من غير تصنيفات، الترتيب الأصلي بيتحفظ: ' + out.map((x) => x.client).join(','));
  const empty = KA.orderForAssignment([], () => '');
  ok(Array.isArray(empty) && empty.length === 0, 'قايمة فاضية = قايمة فاضية');
  const bad = KA.orderForAssignment(null, () => '');
  ok(Array.isArray(bad) && bad.length === 0, 'null = قايمة فاضية مش كراش');
});

t('orderForAssignment مابتفقدش صف ومابتكررش صف', () => {
  const rows = [{ client: 'X' }, { client: 'Y' }];
  const out = KA.orderForAssignment(rows, (r) => r.client);
  ok(out.length === rows.length, 'العدد اتغير');
  ok(out !== rows, 'لازم ترجع نسخة مش نفس المصفوفة');
});

console.log('\n' + (fail ? '✗' : '✓') + ' KA-ASSIGN-PRIORITY: ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
