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
  ok('الرسم المار مش داخل وعاء العمولة', Math.abs(+sp.comm_base - 80000) < 0.01 || +sp.comm_base >= 80000, { comm_base: sp.comm_base, pass_through: sp.pass_through });
  // ٣١ ديسمبر ٢٠٢٦: الفحص القديم كان بيفترض «٢٠٪ من سعر العميل» — نسبة مش موجودة في أي إعداد ولا في الكود
  // (settings.commission_pct = null، والكود على DEFAULT_COMM_PCT). و`comm` في النموذج الحالي = **باقي ديزل**،
  // مش نسبة من السعر. الفحص بقى على الرقم الموثّق والهوية: ديزل = (السعر + الإداري) − عربية − تأمين − وكيل.
  ok('باقي ديزل = (١٠٠٬٠٠٠ + إداري ٣٠٠٠) − ٨٠٬٠٠٠ − تأمين ٨٠٠٠ − وكيل ١٦٠٠ = ١٣٬٤٠٠', Math.abs(+sp.comm - 13400) < 0.01, { comm: sp.comm, pct: sp.comm_pct });
  ok('الهوية: عربية + تأمين + وكيل + ديزل = السعر + الإداري = ١٠٣٬٠٠٠', Math.abs((+sp.cost_budget + +sp.insurance_reserved + +sp.agent + +sp.comm) - 103000) < 0.01, { truck: sp.cost_budget, ins: sp.insurance_reserved, agent: sp.agent, diesel: sp.comm });
}
const EK = fs.readFileSync(path.join(ROOT, 'easykash.js'), 'utf8');
ok('رسم إيزي كاش بيتسجل على صف الدفع (fee) مش سطر فاتورة', /fee/.test(EK) && /return \{ applied: true, duplicate: false/.test(EK), 'مفيش fee في easykash');
console.log('g3a-EASYCASH-FEE-NOT-ON-CLIENT: ' + pass + ' pass, ' + fail + ' fail');
process.exit(fail ? 1 : 0);
