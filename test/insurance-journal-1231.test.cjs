// قاعدة (قرار main ٣١ ديسمبر ٢٠٢٦): أي تيست بيستخدم الموديل القديم بيتحوّل للموديل الحالي —
//   مفيش تيست بيتشال عشان «بقى قديم». الفحص بيفضل، الأرقام بس اللي بتتغيّر.
// ٣١ ديسمبر ٢٠٢٦ (CLIENT-PRICE-SINGLE): النقلة اتحوّلت لموديل الأساس B — سعر العميل ١٢٨٬٧٥٠ بدل ١١٥٬٠٠٠
//   (عربية ١٠٠٬٠٠٠ ⇒ B ١٢٥٬٠٠٠) · التأمين المحجوز ١٦٬٢٥٠ بدل ١٣٬٠٠٠ · المالك ١٠٠٬٠٠٠ بدل ٨٣٬٠٠٠.
//   السبب: نفس الفحص (قيد التأمين على حساب مستقل) على الأرقام الصح.
// INSURANCE-JOURNAL — قرار محمد ٣١ ديسمبر ٢٠٢٦: التأمين المحجوز (١٣٪ من سعر العربية) pass-through للمؤمن،
// بيتقيد على **حساب مستقل** (من ح/ إيرادات النقل → إلى ح/ مستحق لشركات التأمين) — مش مدفون جوه عمولة ديزل.
// + نسبة التأمين بقت جزء من تجاوز النقلة (op_split.insurance_reserve_pct) والمجموع مع العمولة لازم يفضل تحت ١٠٠٪.
const H = require('./_evharness').boot('insurance-journal');
const D = H.D, assert = require('assert');
const r2 = (x) => Math.round(x * 100) / 100;

(async () => {
  H.ins('parties', { code: 'CL-IJ', name: 'عميل تأمين', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', is_test: 0 });
  H.ins('parties', { code: 'SP-IJ', name: 'مالك العربية', type: 'مورد', status: 'نشط', approval: 'معتمد', is_test: 0 });
  H.ins('offers', { code: 'OF-IJ', client: 'CL-IJ', client_name: 'عميل تأمين', status: 'تم الاتفاق', approval: 'معتمد', market: 'نعم',
    date: '2026-12-29', from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'حديد', tons: 20, price: 128750, trucks_needed: 1, is_test: 0 });
  H.ins('operations', { code: 'OP-IJ', client: 'CL-IJ', client_name: 'عميل تأمين', offer: 'OF-IJ', supplier: 'SP-IJ', supplier_price: 100000,
    c_rate: 128750, s_rate: 100000, c_cur: 'جنيه', s_cur: 'جنيه', price: 128750, agreed_price: 128750,
    status: 'جاري التنفيذ', approval: 'معتمد', from_place: 'القاهرة', to_place: 'أسيوط', start_date: '2026-12-29', delivery_date: '2027-01-10', is_test: 0 });
  D.bump();

  const K = require('../compute'); const J = require('../journal'); const TS = require('../tripsplit');
  const c = K.computeAll();
  const o = c.maps.ops.get('OP-IJ');
  assert.ok(o, 'النقلة اتحسبت');
  assert.strictEqual(r2(o.insurance_reserved), 16250, 'المحجوز ١٣٪ × B ١٢٥٬٠٠٠ = ١٦٬٢٥٠ — الفعلي ' + o.insurance_reserved);
  assert.strictEqual(r2(o.truck_take), 100000, 'ونصيب المالك سعره المسجّل كامل ١٠٠٬٠٠٠ — الفعلي ' + o.truck_take);

  const out = J.build({ showTest: true });
  const rows = Array.isArray(out) ? out : (out.entries || out.rows || []);
  const ent = rows.filter((e) => /تأمين محجوز/.test(String(e.text || e.description || '')) && String(e.ref || e.code || '') === 'OP-IJ');
  assert.ok(ent.length >= 1, 'القيد موجود في الدفتر — الصفوف: ' + rows.length);
  const e0 = ent[0];
  const lines = e0.lines || e0.line || [];
  const dr = lines.find((l) => /إيرادات النقل/.test(String(l.account || '')));
  const cr = lines.find((l) => /مستحق لشركات التأمين/.test(String(l.account || '')));
  assert.ok(dr, 'مدين على إيرادات النقل');
  assert.ok(cr, 'دائن على مستحق لشركات التأمين');
  assert.strictEqual(r2(dr.debit), 16250, 'المدين ١٦٬٢٥٠ — الفعلي ' + dr.debit);
  assert.strictEqual(r2(cr.credit), 16250, 'الدائن ١٦٬٢٥٠ — الفعلي ' + cr.credit);
  // القيد مستقل: نوعه لوحده ومش مدموج في قيد الفاتورة، ومش متكرر على نفس النقلة
  assert.strictEqual(String(e0.kind || ''), 'تأمين محجوز', 'نوع القيد «تأمين محجوز» مش «فاتورة عميل» — الفعلي ' + e0.kind);
  assert.strictEqual(ent.length, 1, 'قيد واحد بس على النقلة (مفيش إضافة مرتين) — الفعلي ' + ent.length);
  const invEntries = rows.filter((e) => String(e.kind || '') === 'فاتورة عميل' && String(e.ref || e.code || '') === 'OP-IJ');
  assert.ok(!invEntries.some((e) => (e.lines || []).some((l) => /مستحق لشركات التأمين/.test(String(l.account || '')))), 'قيد الفاتورة مافيهوش سطر التأمين المحجوز');

  // تجاوز نسبة التأمين لنقلة: ١٠٪ بدل ١٣٪ ⇒ المحجوز ١٠٬٠٠٠
  TS.setOverride('OP-IJ', { insurance_reserve_pct: 10, reason: 'اتفاق خاص مع المالك على التأمين' }, { username: 'tester' });
  D.bump();
  const c2 = K.computeAll(); const o2 = c2.maps.ops.get('OP-IJ');
  assert.strictEqual(r2(o2.insurance_reserved), 12500, 'بعد التجاوز ١٠٪: المحجوز ١٢٬٥٠٠ (١٠٪ × B ١٢٥٬٠٠٠) — الفعلي ' + o2.insurance_reserved);
  assert.strictEqual(r2(o2.truck_take), 100000, 'والمالك ما اتغيّرش: ١٠٠٬٠٠٠ — الفعلي ' + o2.truck_take);
  const row = D.db.prepare('SELECT insurance_reserve_pct, insurance_reserved, set_by FROM op_split WHERE operation=?').get('OP-IJ');
  assert.strictEqual(r2(row.insurance_reserve_pct), 0.10, 'التجاوز محفوظ على النقلة');
  // المبلغ المحجوز بيتحسب وقت الحساب من سعر العربية (سعر المورد محسوب مش مخزّن على النقلة)،
  // فاللي بيتحفظ على op_split هو **النسبة** (اللي الدفتر والحساب بيقراها) + مين غيّرها.
  assert.ok(row.insurance_reserved == null || r2(row.insurance_reserved) === 12500, 'لو المبلغ اتسجل يبقى ١٢٬٥٠٠ — الفعلي ' + row.insurance_reserved);
  assert.strictEqual(row.set_by, 'tester', 'ومين غيّره مسجّل');
  // المجموع ≥ ١٠٠٪ مرفوض
  let rejected = null;
  try { TS.setOverride('OP-IJ', { insurance_reserve_pct: 95, reason: 'محاولة مجموع غلط على النقلة' }, { username: 'tester' }); }
  catch (e) { rejected = e.message; }
  assert.ok(rejected && /١٠٠/.test(rejected), 'مجموع العمولة + التأمين ≥ ١٠٠٪ مرفوض — الفعلي ' + rejected);

  console.log('INSURANCE-JOURNAL PASS ' + JSON.stringify({ reserved: r2(o.insurance_reserved), owner: r2(o.truck_take), debit: r2(dr.debit), credit: r2(cr.credit), override_reserved: r2(o2.insurance_reserved), rejected: !!rejected }));
  H.done();
})().catch((e) => { console.error('FAILED: ' + (e && e.stack || e)); process.exit(1); });
