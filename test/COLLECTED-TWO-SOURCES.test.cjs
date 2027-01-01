// COLLECTED-TWO-SOURCES — المتحصل من مصدر واحد (ledger) في البوابتين (قرار main ١ يناير ٢٠٢٧)
// الضابط السالب: إيصال معتمد بلا نقلة ⇒ يتحسب · إيصال مربوط بنقلة ⇒ ما يتحسبش.
const _path = require('node:path'), _fs = require('node:fs');
const DIR = _path.join(__dirname, '..', '.testdatacts');
_fs.rmSync(DIR, { recursive: true, force: true }); _fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
// تجاوز حارس البيئة (نفس نمط test/530) — قاعدة عزل جوه الشجرة
let egPath = null; try { egPath = require.resolve('../envguard'); } catch (e) { egPath = null; }
if (egPath) require.cache[egPath] = { id: egPath, filename: egPath, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {},
    drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test',
    envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } };

const D = require('../db');
const CG = require('../credit-gate');
let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else console.log('✓ ' + l); };

// إعدادات: الرصيد الدائن من الإيصالات شغال (وإلا prepaidOf مش بيتقرأ أصلًا)
try { D.saveSettings(Object.assign({}, D.getSettings() || {}, { credit_balance_from_receipts: 'on' })); } catch (e) {}

const CL = 'CL-CTS-1';
const ins = (net, operation, review, type, voidf) => D.db.prepare(
  'INSERT INTO ledger(date,type,party,net,currency,review,void,operation,notes) VALUES(?,?,?,?,?,?,?,?,?)'
).run('2027-01-01', type || 'تحصيل من عميل', CL, net, 'جنيه', review || 'معتمد', voidf || '', operation || '', 'اختبار');

try { D.db.prepare('DELETE FROM ledger WHERE party=?').run(CL); } catch (e) {}

// ١) إيصال معتمد بلا نقلة ⇒ رصيد دائن
ins(1000, '', 'معتمد');
ok(CG.prepaidOf(CL) === 1000, '١) قيد معتمد بلا نقلة ⇒ ١٠٠٠', CG.prepaidOf(CL));

// ٢) قيد مربوط بنقلة ⇒ مش رصيد دائن
ins(500, 'OP-X', 'معتمد');
ok(CG.prepaidOf(CL) === 1000, '٢) قيد مربوط بنقلة ما بيتحسبش', CG.prepaidOf(CL));

// ٣) قيد غير معتمد ⇒ ما بيتحسبش
ins(700, '', 'معلّق');
ok(CG.prepaidOf(CL) === 1000, '٣) قيد معلّق ما بيتحسبش', CG.prepaidOf(CL));

// ٤) قيد ملغي ⇒ ما بيتحسبش
ins(900, '', 'معتمد', 'تحصيل من عميل', 'نعم');
ok(CG.prepaidOf(CL) === 1000, '٤) قيد ملغي ما بيتحسبش', CG.prepaidOf(CL));

// ٥) نوع تاني (مش تحصيل من عميل) ⇒ ما بيتحسبش
ins(300, '', 'معتمد', 'مصروف');
ok(CG.prepaidOf(CL) === 1000, '٥) نوع تاني ما بيتحسبش', CG.prepaidOf(CL));

// ٦) عميل تاني ⇒ ما يختلطش
ok(CG.prepaidOf('CL-OTHER') === 0, '٦) عميل تاني ⇒ صفر');

console.log(fail ? ('COLLECTED-TWO-SOURCES: ' + fail + ' فحص فاشل') : 'COLLECTED-TWO-SOURCES PASS');
process.exit(fail ? 1 : 0);
