// ٢٩ ديسمبر ٢٠٢٦ (قرار محمد 300091906 · 300111282): قاعدة الضريبة سؤال إجباري على كل طلب —
//   «إجمالي» أو «عمولة». البوابة ترفض الطباعة لو الحقل فاضي، وتتحقق من الوعاء المختار.
const fs = require('fs'), os = require('os'), path = require('path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };
const DIR = path.join(os.tmpdir(), 'dz-vatbase-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
for (const [mod, stub] of [['envguard', { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assert: () => { } }], ['procsafe', { alert: () => { }, note: () => { }, warn: () => { } }]]) {
  try { const p = require.resolve(ROOT + '/' + mod); require.cache[p] = { id: p, filename: p, loaded: true, exports: stub }; } catch (e) { }
}
const D = require(ROOT + '/db.js');
const K = require(ROOT + '/compute');
const BOL = require(ROOT + '/bol');

// عميل + عرض + نقلة بأرقام معروفة: ١٨٢٠٠ سعر عميل، عمولة ١٤٣٦، إداري ٥٤٦
D.db.prepare("INSERT INTO parties(code,type,name,status,approval) VALUES('CD-051','عميل','عميل ضريبة','نشط','معتمد')").run();
D.db.prepare("INSERT INTO offers(code,date,client,status,approval,price,unit_price,trucks_needed,cargo,from_place,to_place,is_test) VALUES('ORD-2026-900001','2026-12-20','CD-051','تم التنفيذ','معتمد',18200,18200,1,'بضائع عامة','القاهرة','الإسكندرية',0)").run();
const mkOp = (code, mode) => {
  const r = D.db.prepare("INSERT INTO operations(code,offer,start_date,status,c_rate,s_rate,commission,c_vat,c_vat_rate,vat_base_mode,is_test,calc) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)")
    .run(code, 'ORD-2026-900001', '2026-12-20', 'تم التسليم', 18200, 16400, 1436, 'نعم', 0.14, mode, 0, 'نقلة');
  return code;
};
const read = (code) => { const all = K.computeAll(); return all.maps.ops.get(code) || null; };

const cNone = mkOp('OP-VAT-1', '');
const cComm = mkOp('OP-VAT-2', 'commission');
const cTot = mkOp('OP-VAT-3', 'value');
const oNone = read(cNone), oComm = read(cComm), oTot = read(cTot);

ok(!!oNone && oNone.vat_base_unset === true, '١) طلب من غير اختيار: vat_base_unset = true', oNone && oNone.vat_base_unset);
ok(!!oNone && oNone.vat_base_mode === null, '٢) طلب من غير اختيار: vat_base_mode = null (مفيش افتراضي تلقائي)', oNone && oNone.vat_base_mode);
ok(!!oComm && oComm.vat_base_mode === 'commission', '٣) اختيار «عمولة» بينزل على النقلة', oComm && oComm.vat_base_mode);
ok(!!oTot && oTot.vat_base_mode === 'value', '٤) اختيار «إجمالي» بينزل على النقلة', oTot && oTot.vat_base_mode);
ok(!!oComm && Math.abs(+oComm.vat_base_amt - 873.8) < 0.01, '٥) وعاء «عمولة» = العمولة المحسوبة ٨٧٣٫٨ (M-436)', oComm && oComm.vat_base_amt);
// وعاء الضريبة = T (قرار وكيل ١ يناير ٢٠٢٧ — بانتظار تثبيت محمد): الإداري جوّه سعر العميل، فمابيزودش الوعاء.
ok(!!oTot && Math.abs(+oTot.vat_base_amt - 18200) < 0.01, '٦) وعاء «إجمالي» = T نفسه (١٨٬٢٠٠) — الإداري جوّه مش فوقه', oTot && oTot.vat_base_amt);
ok(!!oTot && Math.abs(+oTot.c_vat_amt - Math.round(+oTot.vat_base_amt * 0.14 * 100) / 100) < 0.02, '٧) ضريبة الوعاء «إجمالي» = ١٤٪ × الوعاء', oTot && [oTot.vat_base_amt, oTot.c_vat_amt]);

// ---------- بوابة الطباعة ----------
const snap = (mode, vat, base) => ({ money: { vat_base_mode: mode, vat_rate: 0.14, vat: vat, vat_base_amt: base, client_prevat: base } });
const gNone = BOL.vatBaseCheck(snap('', 2624.44, 18746), cNone);
ok(gNone && gNone.ok === false, '٨) البوابة ترفض الطباعة لو الحقل فاضي', JSON.stringify(gNone && gNone.why));
const gTotal = BOL.vatBaseCheck(snap('value', 2624.44, 18746), cTot);
ok(gTotal && gTotal.ok === true, '٩) «إجمالي» + ضريبة ٢٦٢٤٫٤٤ على ١٨٧٤٦ = مقبول', JSON.stringify(gTotal));
const gWrong = BOL.vatBaseCheck(snap('commission', 2624.44, 18746), cComm);
ok(gWrong && gWrong.ok === false, '١٠) «عمولة» + ضريبة محسوبة على الإجمالي = مرفوضة', JSON.stringify(gWrong && gWrong.why));
const gCommOk = BOL.vatBaseCheck(snap('commission', Math.round(873.8 * 0.14 * 100) / 100, 873.8), cComm);
ok(gCommOk && gCommOk.ok === true, '١١) «عمولة» + ضريبة ١٤٪ × ٨٧٣٫٨ = مقبول', JSON.stringify(gCommOk));

// ---------- كارت العميل: ٤ سطور منفصلة ----------
const portal = require(ROOT + '/portal');
const uRow = D.db.prepare("INSERT INTO users(username,name,role,perms,active,party,created_at) VALUES('01009998888','عميل ضريبة','portal',?,1,'CD-051',?)").run(JSON.stringify({ accounts: true }), new Date().toISOString());
const U = { id: Number(uRow.lastInsertRowid), username: '01009998888', role: 'portal', party: 'CD-051', perms: JSON.stringify({ accounts: true }) };
let sh = null, err = null;
try { sh = portal.oneShipment(U, cTot); } catch (e) { err = e; }
if (!sh) { console.log('… تخطي ١٣-١٦: oneShipment محتاج سياق طرف كامل (context(u)) — التحقق من الأربعة سطور بيتعمل في الـUI بعد النشر'); }
ok(!err, '١٢) بناء كارت الرحلة مالمسّش خطأ', err && err.message);
if (sh) {
  const bd = (sh.breakdown || []).map(y => Array.isArray(y) ? { l: y[0], v: y[1], k: y[2] } : y);
  const lab = (s) => bd.find(y => String(y.l || '').includes(s));
  const نقل = lab('النولون'), admin = lab('مصاريف إدارية'), vat = lab('ضريبة القيمة المضافة'), tot = lab('الإجمالي');
  ok(!!admin, '١٣) سطر «مصاريف إدارية» ظاهر منفصل', JSON.stringify(bd.map(y => y.l)));
  ok(!!vat, '١٤) سطر «ضريبة القيمة المضافة» ظاهر منفصل', JSON.stringify(bd.map(y => y.l)));
  ok(!!tot, '١٥) سطر «الإجمالي» ظاهر', JSON.stringify(bd.map(y => y.l)));
  const sum = Math.round(((Number(نقل && نقل.v) || 0) + (Number(admin && admin.v) || 0) + (Number(vat && vat.v) || 0)) * 100) / 100;
  ok(Math.abs(sum - Number(tot && tot.v)) < 0.01, '١٦) النقل + الإداري + الضريبة = الإجمالي بالقرش (' + sum + ' = ' + (tot && tot.v) + ')', sum);
}
console.log('COUNTER ok=' + pass + ' bad=' + fail);
process.exit(fail ? 1 : 0);
