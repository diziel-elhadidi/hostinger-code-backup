'use strict';
// ============================================================================
// PRICE-HAND-VS-OFFER (١ يناير ٢٠٢٧، قرار main)
//
// قرار محمد ٢٨ ديسمبر: سعر العرض المقبول مقدّس — ممنوع أي حد يغيّره. فالسعر السارٍ = سعر العرض.
// بس `c_rate` المكتوب بإيد مايتجاهلش **بصمت**: لو مختلف، لازم يبان.
//   «الفلوس بتضيع في الفرق اللي محدش شافه، مش في القاعدة.»
//
// المطلوب: السعر = العرض · تحذير واحد بيذكر الرقمين · فرق > ١٠٪ = «تنبيه محاسب» ·
//   ومن غير اختلاف = صفر تحذير.
// ============================================================================
process.env.DIZIEL_CACHE_MIN_MS = '0';
const H = require('./_evharness').boot('pricediv');
const D = H.D;
const K = require('../compute');
const ins = (t, o) => { try { H.ins(t, o); return true; } catch (e) { console.log('ERR ' + t + ': ' + e.message); return false; } };

ins('parties', { code: 'P-CD', name: 'عميل', type: 'عميل مباشر', status: 'نشط' });
ins('parties', { code: 'P-SD', name: 'مورد', type: 'مورد', status: 'نشط' });

const mk = (tag, agreedPrice, handRate) => {
  ins('offers', { code: 'OF-' + tag, client: 'P-CD', status: 'مقبول' });
  ins('supplier_quotes', { code: 'SQ-' + tag, offer: 'OF-' + tag, supplier: 'P-SD', client_price: agreedPrice, accepted_via: 'العميل', status: 'مقبول' });
  const row = { code: 'OP-' + tag, status: 'تم التسليم', offer: 'OF-' + tag, client: 'P-CD', qty: 1 };
  if (handRate != null) row.c_rate = handRate;
  ins('operations', row);
};

mk('D1', 5000, 6000);   // فرق ٢٠٪ — تنبيه محاسب
mk('D2', 5000, 5050);   // فرق ١٪ — تحذير عادي
mk('D3', 5000, 5000);   // مفيش فرق
mk('D4', 5000, null);   // مفيش مكتوب خالص
D.bump();
const R = K.computeAll();
const op = (c) => R.maps.ops.get(c) || {};
const d1 = op('OP-D1').price_divergence, d2 = op('OP-D2').price_divergence, d3 = op('OP-D3').price_divergence, d4 = op('OP-D4').price_divergence;

H.ok('١) السعر السارٍ = سعر العرض (٦٠٠٠ المكتوب مابيغيّرش ٥٠٠٠)', Number(op('OP-D1').client_price) === 5000, op('OP-D1').client_price);
H.ok('٢) تحذير واحد على النقلة بيذكر الرقمين', !!d1 && d1.hand === 6000 && d1.agreed === 5000, d1);
H.ok('٢ب) ونص التحذير فيه الرقمين وبوضوح إن العرض هو السارٍ', !!d1 && /6000/.test(d1.message) && /5000/.test(d1.message) && /العرض هو السارٍ/.test(d1.message), d1 && d1.message);
H.ok('٣) فرق ٢٠٪ ⇒ «تنبيه محاسب»', !!d1 && d1.level === 'تنبيه محاسب' && d1.pct === 20, d1 && { level: d1.level, pct: d1.pct });
H.ok('٤) فرق ١٪ ⇒ «تحذير» مش تنبيه محاسب', !!d2 && d2.level === 'تحذير', d2 && { level: d2.level, pct: d2.pct });

// الضابط السالب
H.ok('٥) الضابط: مفيش اختلاف ⇒ صفر تحذير', !d3, d3 || 'مفيش');
H.ok('٦) الضابط: مفيش سعر مكتوب ⇒ صفر تحذير', !d4, d4 || 'مفيش');

// العدّاد في /api/health
const pd = K.priceDivergences();
H.ok('٧) العدّاد: ٢ نقلات فيها اختلاف، واحدة منهم > ١٠٪', pd.count === 2 && pd.over_10pct === 1, { count: pd.count, over_10pct: pd.over_10pct });

(async () => {
  const r = await H.call('GET', '/api/health');
  let j = {}; try { j = JSON.parse(String(r.body)); } catch (e) { }
  const h = j.price_divergence;
  H.ok('٨) /api/health بيطلّع التحذير (عدد + عيّنة)', !!h && h.count === 2 && Array.isArray(h.sample) && h.sample.length >= 1, h);
  // ٩) audit: صف واحد على الأكثر للنقلة (سقف دقيقة)
  const n1 = D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action LIKE 'price_hand_vs_offer%'").get().c;
  K.computeAll(); K.computeAll();
  const n2 = D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action LIKE 'price_hand_vs_offer%'").get().c;
  H.ok('٩) التحذير بيتسجل في audit مرة واحدة (مش مع كل بناء)', n1 === 1 && n2 === 1, { before: n1, after: n2 });
  const a = D.db.prepare("SELECT action, detail FROM audit WHERE action LIKE 'price_hand_vs_offer%' ORDER BY id DESC LIMIT 1").get();
  H.ok('١٠) صف الـaudit فيه الرقمين', !!a && /6000/.test(String(a.detail)) && /5000/.test(String(a.detail)), a);
  H.done(null, { pass: H.T.pass, fail: H.T.fail.length });
})();
