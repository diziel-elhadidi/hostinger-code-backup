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
    date: '2026-12-29', from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'حديد', tons: 20, price: 115000, trucks_needed: 1, is_test: 0 });
  // FIXTURE-MODEL-CONSISTENT (١ يناير ٢٠٢٧): s_rate هو سعر العربية اللي المالك بياخده (٨٠٬٠٠٠)، والأساس B = s_rate ÷ نسبة المالك
  //   = ١٠٠٬٠٠٠. الفيكستشر القديم كان s_rate = ١٠٠٬٠٠٠ ⇒ B = ١٢٥٬٠٠٠ ⇒ تأمين ١٦٬٢٥٠ فوق سعر عميل ١١٥٬٠٠٠ ⇒ نصيب ديزل سالب
  //   (DIESEL_NEGATIVE -3250). الأرقام اللي التيست بيقيسها (١٣٬٠٠٠ · ٨٠٬٠٠٠ · ١٠٬٠٠٠) هي أرقام الموديل الصح — الفيكستشر هو اللي كان غلط.
  H.ins('operations', { code: 'OP-IJ', client: 'CL-IJ', client_name: 'عميل تأمين', offer: 'OF-IJ', supplier: 'SP-IJ', supplier_price: 80000,
    c_rate: 115000, s_rate: 80000, c_cur: 'جنيه', s_cur: 'جنيه', price: 115000, agreed_price: 115000,
    status: 'جاري التنفيذ', approval: 'معتمد', from_place: 'القاهرة', to_place: 'أسيوط', start_date: '2026-12-29', delivery_date: '2027-01-10', is_test: 0 });
  D.bump();

  const K = require('../compute'); const J = require('../journal'); const TS = require('../tripsplit');
  const c = K.computeAll();
  const o = c.maps.ops.get('OP-IJ');
  assert.ok(o, 'النقلة اتحسبت');
  assert.strictEqual(r2(o.insurance_reserved), 13000, 'المحجوز ١٣٪ × ١٠٠٬٠٠٠ = ١٣٬٠٠٠ — الفعلي ' + o.insurance_reserved);
  assert.strictEqual(r2(o.truck_take), 80000, 'ونصيب المالك ٨٠٬٠٠٠ (بعد خصم الـ٢٠٪) — الفعلي ' + o.truck_take);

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
  assert.strictEqual(r2(dr.debit), 13000, 'المدين ١٣٬٠٠٠ — الفعلي ' + dr.debit);
  assert.strictEqual(r2(cr.credit), 13000, 'الدائن ١٣٬٠٠٠ — الفعلي ' + cr.credit);
  // القيد مستقل: نوعه لوحده ومش مدموج في قيد الفاتورة، ومش متكرر على نفس النقلة
  assert.strictEqual(String(e0.kind || ''), 'تأمين محجوز', 'نوع القيد «تأمين محجوز» مش «فاتورة عميل» — الفعلي ' + e0.kind);
  assert.strictEqual(ent.length, 1, 'قيد واحد بس على النقلة (مفيش إضافة مرتين) — الفعلي ' + ent.length);
  const invEntries = rows.filter((e) => String(e.kind || '') === 'فاتورة عميل' && String(e.ref || e.code || '') === 'OP-IJ');
  assert.ok(!invEntries.some((e) => (e.lines || []).some((l) => /مستحق لشركات التأمين/.test(String(l.account || '')))), 'قيد الفاتورة مافيهوش سطر التأمين المحجوز');

  // تجاوز نسبة التأمين لنقلة: ١٠٪ بدل ١٣٪ ⇒ المحجوز ١٠٬٠٠٠
  TS.setOverride('OP-IJ', { insurance_reserve_pct: 10, reason: 'اتفاق خاص مع المالك على التأمين' }, { username: 'tester' });
  D.bump();
  const c2 = K.computeAll(); const o2 = c2.maps.ops.get('OP-IJ');
  assert.strictEqual(r2(o2.insurance_reserved), 10000, 'بعد التجاوز ١٠٪: المحجوز ١٠٬٠٠٠ — الفعلي ' + o2.insurance_reserved);
  // OLD-MODEL-MONEY-TESTS-08: كان المالك بياخد فرق القسط (٨٣٬٠٠٠). الموديل المقفول: المالك ٨٠٪ × الأساس
  //   مايتغيّرش بالقسط، والفرق بيروح نصيب ديزل.
  assert.strictEqual(r2(o2.truck_take), 80000, 'والمالك ٨٠٬٠٠٠ (القسط مايلمسش نصيب العربية) — الفعلي ' + o2.truck_take);
  // INS-RESERVED-DERIVED (قرار محمد ١ يناير ٢٠٢٧): العمود اتشال — الصف بيحفظ النسبة بس
  const row = D.db.prepare('SELECT insurance_reserve_pct, set_by FROM op_split WHERE operation=?').get('OP-IJ');
  assert.strictEqual(r2(row.insurance_reserve_pct), 0.10, 'التجاوز محفوظ على النقلة');
  // المبلغ المحجوز بيتحسب وقت الحساب من سعر العربية (سعر المورد محسوب مش مخزّن على النقلة)،
  // فاللي بيتحفظ على op_split هو **النسبة** (اللي الدفتر والحساب بيقراها) + مين غيّرها.
  const _cols = D.db.prepare('PRAGMA table_info(op_split)').all().map((c) => c.name);
  assert.ok(!_cols.includes('insurance_reserved'), 'عمود المبلغ المحجوز اتشال من op_split (المصدر = النسبة)');
  assert.strictEqual(row.set_by, 'tester', 'ومين غيّره مسجّل');
  // المجموع ≥ ١٠٠٪ مرفوض
  let rejected = null;
  try { TS.setOverride('OP-IJ', { insurance_reserve_pct: 95, reason: 'محاولة مجموع غلط على النقلة' }, { username: 'tester' }); }
  catch (e) { rejected = e.message; }
  assert.ok(rejected && /١٠٠/.test(rejected), 'مجموع العمولة + التأمين ≥ ١٠٠٪ مرفوض — الفعلي ' + rejected);

  console.log('INSURANCE-JOURNAL PASS ' + JSON.stringify({ reserved: r2(o.insurance_reserved), owner: r2(o.truck_take), debit: r2(dr.debit), credit: r2(cr.credit), override_reserved: r2(o2.insurance_reserved), rejected: !!rejected }));
  H.done();
})().catch((e) => { console.error('FAILED: ' + (e && e.stack || e)); process.exit(1); });
