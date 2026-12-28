// UJ-DOCSCORE-PARTY — نسبة توثيق الحساب + الإعفاء من العربون (قرار محمد 282241170 · ٢٨ ديسمبر ٢٠٢٦)
// «الإعفاء = فئة شركة + بيانات كاملة» · «١٠٠٪ بس تعفي — مفيش استثناء» · الشركة: سجل تجاري · بطاقة ضريبية · عنوان · تليفون موثّق · عقد موقّع · الفرد: رقم قومي + تليفون موثّق
const H = require('./_evharness').boot('ujv-docscore-party');
const D = H.D, DS = require('../docscore'), PG = require('../paygate');
const assert = require('assert');
D.setSetting('move_pay_gate_mode', 'block'); if (D.bump) D.bump();
let n = 0;
function party(cls, fields, opt) {
  n += 1; const code = 'PT-' + n;
  H.ins('parties', Object.assign({ code, name: code, type: 'عميل', client_class: cls, status: 'نشط' }, fields || {}));
  if (opt && opt.phone) {
    H.ins('users', { username: 'u' + n, name: 'u' + n, role: 'client', party: code, phone: opt.phone, phone_verified: opt.verified ? '1' : '0', active: 1 });
  }
  if (opt && opt.contract) {
    H.ins('client_contracts', { party_code: code, kind: 'نقل', status: 'موقّع', signed_at: opt.contract, contract_no: 'C-' + n, created_at: '2026-12-27T09:00:00Z' });
  }
  if (D.bump) D.bump();
  return D.getRow('parties', code);
}
function move(code, cls) {
  const comp = { maps: { ops: new Map([[code, { code, status: 'تحت التشغيل', c_class: cls, client: code, client_price: 1000, c_cur: 'EGP' }]]) }, R: { ledger: [] } };
  return PG.checkMove(code, comp);
}
const FULL = { commercial_reg: 'CR-1', tax_no: 'TX-1', address: 'القاهرة' };
// ١) شركة فاضية: صفر · مش معفية · البوابة بتطلب عربون
let p = party('شركة', {});
let s = DS.partyScore(p);
assert.strictEqual(s.pct, 0, 'شركة فاضية = ٠٪ — الفعلي ' + s.pct);
assert.strictEqual(s.missing.length, 5, 'الناقص ٥ بنود — الفعلي ' + s.missing.length);
assert.strictEqual(s.exempt, false, 'الفاضي ما يعفيش');
let mv = move(p.code, 'شركة');
assert.strictEqual(mv.why === 'CLIENT_EXEMPT', false, 'البوابة مش معفية للشركة الفاضية');
// ٢) شركة بثلاثة حقول = ٦٠٪ · مش معفية
p = party('شركة', FULL); s = DS.partyScore(p);
assert.strictEqual(s.pct, 60, '٣ من ٥ = ٦٠٪ — الفعلي ' + s.pct);
assert.strictEqual(s.exempt, false, '٦٠٪ ما تعفيش');
// ٣) تليفون موثّق = ٨٠٪ · لسه مش معفية (أقرب حالة لـ٩٩٪: ٤ من ٥)
p = party('شركة', Object.assign({}, FULL, { phone: '+201000000001' }), { phone: '+201000000001', verified: true });
s = DS.partyScore(p);
assert.strictEqual(s.pct, 80, '٤ من ٥ = ٨٠٪ — الفعلي ' + s.pct);
assert.strictEqual(s.exempt, false, '٨٠٪ ما تعفيش');
mv = move(p.code, 'شركة');
assert.strictEqual(mv.ok, false, 'البوابة مقفولة عند ٨٠٪');
// ٤) تليفون غير موثّق مايتحسبش
const p2 = party('شركة', Object.assign({}, FULL, { phone: '+201000000002' }), { phone: '+201000000002', verified: false });
assert.strictEqual(DS.partyScore(p2).pct, 60, 'تليفون غير موثّق مايزودش النسبة');
// ٥) عقد موقّع = ١٠٠٪ ⇒ إعفاء
p = party('شركة', Object.assign({}, FULL, { phone: '+201000000003' }), { phone: '+201000000003', verified: true, contract: '2026-12-27T10:00:00Z' });
s = DS.partyScore(p);
assert.strictEqual(s.pct, 100, '١٠٠٪ — الفعلي ' + s.pct);
assert.strictEqual(s.exempt, true, 'شركة ١٠٠٪ = معفية');
mv = move(p.code, 'شركة');
assert.strictEqual(mv.ok, true, 'البوابة مفتوحة للشركة الكاملة');
assert.strictEqual(mv.why, 'CLIENT_EXEMPT', 'السبب: إعفاء فئة — الفعلي ' + mv.why);
// ٦) فرد برقم قومي وتليفون موثّق = ١٠٠٪ بس مش معفي
const pi = party('فرد', { national_id: '29001011234567', phone: '+201000000004' }, { phone: '+201000000004', verified: true });
const si = DS.partyScore(pi);
assert.strictEqual(si.pct, 100, 'الفرد ١٠٠٪ — الفعلي ' + si.pct);
assert.strictEqual(si.total, 2, 'الفرد بندين — الفعلي ' + si.total);
assert.strictEqual(si.exempt, false, 'الفرد ما يتعفيش ولو ١٠٠٪');
assert.strictEqual(move(pi.code, 'فرد').why === 'CLIENT_EXEMPT', false, 'بوابة الفرد مقفولة');
// ٧) فرد برقم قومي مش ١٤ رقم = مايتحسبش
const pi2 = party('فرد', { national_id: '123' });
assert.strictEqual(DS.partyScore(pi2).pct, 0, 'رقم قومي غلط مايتحسبش');
// ٨) مصنع / مقاول / مكتب / فاضي: ١٠٠٪ ومش معفيين
for (const cls of ['مصنع', 'مقاول', 'مكتب', '']) {
  const pc = party(cls, Object.assign({}, FULL, { phone: '+201000000009' }), { phone: '+201000000009', verified: true, contract: '2026-12-27T10:00:00Z' });
  const sc = DS.partyScore(pc);
  assert.strictEqual(sc.pct, 100, cls + ' ١٠٠٪ — الفعلي ' + sc.pct);
  assert.strictEqual(sc.exempt, false, 'الفئة «' + cls + '» ما تتكفيش');
  assert.strictEqual(move(pc.code, cls).why === 'CLIENT_EXEMPT', false, 'بوابة «' + cls + '» مقفولة');
}
console.log('UJ-DOCSCORE-PARTY PASS', JSON.stringify({ cases: n, exemptOnly: 'شركة+100%', removedClass: 'مصنع' }));
H.done();
