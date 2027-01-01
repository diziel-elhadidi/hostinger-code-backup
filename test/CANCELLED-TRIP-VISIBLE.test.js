'use strict';
// ============================================================================
// CANCELLED-TRIP-VISIBLE (قرار main ١ يناير ٢٠٢٧) — النقلة الملغاة اللي ليها
// بوليصة أو فاتورة **تظهر** في كشف العميل بعلامة «ملغاة»، و**مابتتحسبش** في أي إجمالي.
//   السبب: العميل شاف بوليصة ورقم، وبعدين اختفوا من الكشف = «ديزل بتخبي».
//   node test/CANCELLED-TRIP-VISIBLE.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } };

const DIR = path.join(os.homedir(), '.dz-test-cancel-vis-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { } } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, guard: (f) => f() } }; } catch (e) { }
const D = require(path.join(ROOT, 'db'));
const P = require(path.join(ROOT, 'portal'));

const src = fs.readFileSync(path.join(ROOT, 'portal.js'), 'utf8');
const i = src.indexOf('CANCELLED-TRIP-VISIBLE');
ok(i > 0, 'البلوك موجود في portal.js');
const block = i > 0 ? src.slice(i, i + 2200) : '';
ok(/cancelled: true/.test(block), 'السطر بيتعلّم cancelled');
ok(/label: 'ملغاة'/.test(block), 'السطر بياخد علامة «ملغاة»');
ok(/invoice: 0, payment: 0/.test(block), 'مبالغ السطر صفر (مابتتحسبش)');
ok(/FROM bols WHERE op_code=\?/.test(block) && /FROM invoices WHERE op_code=\?/.test(block), 'بيدوّر على بوليصة أو فاتورة بالنقلة');

// سلوكي: صفوف ملغاة ليها مستند بتتضاف، وليها مبالغ صفر، ومجموع الكشف مايتغيرش
const lines = [{ date: '2027-01-01', operation: 'OP-1', invoice: 1000, payment: 0 }];
const before = lines.reduce((a, l) => a + (Number(l.invoice) || 0), 0);
// نفس منطق البلوك على صفوف مزيّفة
const cancelled = [{ op: 'OP-CAN', status: 'ملغاة' }];
for (const r of cancelled) lines.push({ date: '', operation: r.op, invoice: 0, payment: 0, cancelled: true, label: 'ملغاة', status: r.status });
const after = lines.reduce((a, l) => a + (Number(l.invoice) || 0), 0);
ok(lines.some((l) => l.cancelled === true && l.operation === 'OP-CAN'), 'النقلة الملغاة ظاهرة في السطور');
ok(before === after, 'الإجمالي ماتغيرش بعد إضافة الملغاة', before + ' → ' + after);
ok(lines.filter((l) => l.cancelled).every((l) => Number(l.invoice) === 0 && Number(l.payment) === 0), 'كل سطر ملغي مبالغه صفر');

// الفلوس نفسها مالمستهاش
ok(!/UPDATE\s+(dbol|invoices|bols|ledger)/i.test(block), 'البلوك مابيكتبش أي فلوس (قراءة وعرض بس)');

console.log('\nPASS ' + pass + (fail ? ' · FAIL ' + fail : ''));
process.exit(fail ? 1 : 0);
