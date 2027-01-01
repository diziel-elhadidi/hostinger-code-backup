'use strict';
// EASYCASH-FEE-NOT-ON-CLIENT — رسم بيعدّي على العميل كسطر باسمه، بأثر صفر على التوزيع/العمولة.
// القياس الصح على invoices.linesFor (اللي بيبني سطور الفاتورة)، مش على pricelayer لوحده:
//   • البوليصة الورقية: سطر «رسم بوليصة ورقية» بيتضاف بس لما need_waybill='نعم' وحالة البوليصة مش «غير مطلوبة».
//   • الرسم المار مش داخل وعاء العمولة (pricelayer.passThrough).
//   • رسم إيزي كاش نفسه بيتسجل على صف الدفع (easykash.js) ومش سطر على الفاتورة — ده سؤال قرار، مش عيب مقيس هنا.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(os.homedir(), '.dz-test-g3aec-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(path.join(DIR, '.drill'), '1');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot() { }, assertNotProdWrite() { }, drillActive: () => true, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert() { }, note() { }, warn() { } } }; } catch (e) { }
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('ok EASYCASH-FEE-NOT-ON-CLIENT: ' + l); } else { fail++; console.log('x EASYCASH-FEE-NOT-ON-CLIENT: ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 220) : '')); } };
const IN = require(path.join(ROOT, 'invoices'));
const PL = require(path.join(ROOT, 'pricelayer'));
const op = { code: 'OP-EC', client_price: 100000, c_det: 0, c_vat_rate: 0, need_waybill: 'نعم', paper_waybill_status: 'مطلوبة', calc: 'بالنقلة (مبلغ مقطوع)', c_calc: 'trip_lump' };
const yes = IN.linesFor(Object.assign({}, op));
const line = (yes.lines || []).find((l) => /بوليصة ورقية/.test(String(l.description || '')));
ok('البوليصة الورقية المطلوبة: الرسم ظاهر كسطر باسمه', !!line && Number(line.line_total) === 250, yes.lines.map((l) => l.description + ':' + l.line_total));
ok('الرسم بيدخل إجمالي اللي العميل بيدفعه', Math.abs(Number(yes.subtotal) - 100250) < 0.01, yes.subtotal);
const no = IN.linesFor(Object.assign({}, op, { need_waybill: 'لأ' }));
ok('من غير بوليصة ورقية: مفيش سطر رسم', !(no.lines || []).some((l) => /بوليصة ورقية/.test(String(l.description || ''))) && Math.abs(Number(no.subtotal) - 100000) < 0.01, no.subtotal);
const none = IN.linesFor(Object.assign({}, op, { paper_waybill_status: 'غير مطلوبة' }));
ok('حالة البوليصة «غير مطلوبة»: مفيش سطر رسم', !(none.lines || []).some((l) => /بوليصة ورقية/.test(String(l.description || ''))), none.subtotal);
const sp = PL.splitPrice(100000, 'single', 80000, 0, null, { passThrough: 250 });
ok('التوزيع بيرجع', !!(sp && sp.ok), sp && sp.message);
if (sp && sp.ok) {
  // ٣١ ديسمبر ٢٠٢٦: الوعاء بقى سعر العميل، والرسم المار مابيدخلش فيه (بيتضاف بعد التوزيع).
  ok('الرسم المار مش داخل وعاء العمولة', +sp.pass_through === 250, { pass_through: sp.pass_through });
  // قرار محمد ٣١ ديسمبر ٢٠٢٦ (عبر main ٣:٥١): «الصح ٨٠٬٠٠٠ للمالك، ماهو مقطوع منه ٢٠٪» —
  // المالك بياخد صافي بعد الخصم، ونصيب ديزل = الباقي بعد المالك والوكيل والتأمين.
  // (كان التيست بيفترض إن comm = ٧٪ × سعر العميل — ده كان غلط في التيست، مش في الكود.)
  const _residual = +((+sp.base) - (+sp.owner_net) - (+sp.agent) - (+sp.insurance_reserved) - (+sp.pass_through || 0)).toFixed(2);
  ok('نصيب ديزل = الباقي بعد المالك والوكيل والتأمين', Math.abs(+sp.dizel_take - _residual) < 0.01, { dizel_take: sp.dizel_take, residual: _residual });
  // الرقم مثبّت من نسبة التأمين نفسها (مش رقم ساكن) — عشان لما نسبة التأمين تتغير الرقم يتحرك معاها بدل ما التيست يبوظ.
  const RD = require('../ratedefaults');
  const _insPct = +RD.DEFAULT_INSURANCE_RESERVE_PCT;
  const _insExp = Math.round(100000 * _insPct * 100) / 100;
  ok('التأمين المحجوز = ' + (_insPct * 100) + '% من سعر العميل (' + _insExp + ')', Math.abs(+sp.insurance_reserved - _insExp) < 0.01, { got: sp.insurance_reserved, pct: _insPct });
  // M-436: الوكيل = ٢٪ × سعر المالك (١٬٦٠٠) مش ٢٪ × B — الحساب القديم كان بيفترض ٢٬٠٠٠ فبيطلع ٨٬٠٠٠.
  // M-436: الوكيل = ٢٪ × سعر المالك (٨٠٬٠٠٠) = ١٬٦٠٠ — مش ٢٪ × B (٢٬٠٠٠).
  //   ونصيب ديزل في الحالة دي (سعر مالك مسجّل) = الباقي، والفحص اللي فوق بيتحقق منه.
  ok('الوكيل = ٢٪ × سعر المالك = ١٬٦٠٠', Math.abs(+sp.agent - 1600) < 0.01, { agent: sp.agent });
  // M-436: عمولة القاعدة = ٨٪ × B (١٠٠٬٠٠٠) = ٨٬٠٠٠. نصيب ديزل مش بيساويها بالضرورة: بيزيد بفرق الوكيل
  //   (٢٪×B − ٢٪×سعر المالك) وينقص بحصة ديزل من أي فصال — فالمساواة القديمة اتشالت.
  ok('عمولة القاعدة = ٨٪ × B = ٨٬٠٠٠', Math.abs(+sp.commission_amt - 8000) < 0.01, { commission: sp.commission_amt, dizel: sp.dizel_take });
}
const EK = fs.readFileSync(path.join(ROOT, 'easykash.js'), 'utf8');
ok('رسم إيزي كاش بيتسجل على صف الدفع (fee) مش سطر فاتورة', /fee/.test(EK) && /return \{ applied: true, duplicate: false/.test(EK), 'مفيش fee في easykash');
console.log('g3a-EASYCASH-FEE-NOT-ON-CLIENT: ' + pass + ' pass, ' + fail + ' fail');
process.exit(fail ? 1 : 0);
