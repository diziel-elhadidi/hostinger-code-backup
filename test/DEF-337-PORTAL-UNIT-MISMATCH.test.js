'use strict';
// DEF-337-PORTAL-UNIT-MISMATCH — «بالته» ضد «بالتة» + وحدة الحساب لازم تطابق طريقة الحساب (٣١ ديسمبر ٢٠٢٦، أمر main)
//   العيب اللي اتقاس حيًّا: POST /api/portal/requests بـ unit:'بالته' (القيمة اللي في قايمة الشاشة UI_LISTS.unit)
//   ⇒ 400 «وحدة الحساب: القيمة (بالته) ليست من القائمة» ومفيش طلب بيتعمل، لأن price_units فيها «بالتة» بالـة.
//   والإصلاح: (١) القايمة مصدرها واحد = price_units، (٢) الفرق الإملائي (ة/ه) بيتطابق قبل الرفض،
//   (٣) الوحدة لازم تتوافق مع طريقة الحساب: calc:'بالعدد' + unit:'طن' مش منطقي ⇒ بتتحوّل لعربية وتتسجل.
// node test/DEF-337-PORTAL-UNIT-MISMATCH.test.js
const H = require('./_evharness').boot('def337');
const D = H.D;
const M = require('../meta');
const portal = require('../portal');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 220) : '')); } };
const J = (r) => { try { return JSON.parse(r.body); } catch (e) { return null; } };
const msgOf = (r) => { const j = J(r); return (j && (j.error || j.message || j.msg || j.code)) || String(r.body || '').slice(0, 200); };
const raw = (sql, ...v) => { const { DatabaseSync } = require('node:sqlite'); const d = new DatabaseSync(require('node:path').join(process.env.DATA_DIR, 'app.db')); try { d.prepare(sql).run(...v); } finally { d.close(); } };

const BASE = { price_accepted: true, truck_type: 'جامبو', from_place: 'القاهرة', to_place: 'الإسكندرية', cargo: 'بضائع عامة', tons: 3, from_lat: 30.04, from_lng: 31.23, to_lat: 31.2, to_lng: 29.91, unload_papers: 'تسليم واتساب', ins_type: 'uninsured', cargo_value: 100000, deliver_by: '2027-01-15' };

(async () => {
try {
  H.ins('parties', { code: 'D337-CO', name: 'عميل ٣٣٧', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة', credit_limit: 5000000 });
  // الفيكستشر كان ناقص مستند إجباري على الشركة كمان: «بطاقة الرقم القومي» (المسؤول) — البوابة
  // بتطلبه مع السجل التجاري والبطاقة الضريبية، والغياب كان بيوقف كل الحالات قبل كود الوحدة.
  for (const kind of ['السجل التجاري', 'البطاقة الضريبية', 'بطاقة الرقم القومي']) H.ins('attachments', { entity: 'parties', ref_code: 'D337-CO', kind, name: 'a.jpg', mime: 'image/jpeg', size: 10, stored: 'x', created_at: D.now(), created_by: 'qa337', review: 'معتمد', review_at: D.now(), status: 'معتمد' });
  const ck = H.sess(H.user('d337_client', 'portal', { party: 'D337-CO', perms: JSON.stringify({ owner: true }) }));

  const submit = async (body) => {
    const r = await H.call('POST', '/api/portal/requests', { cookie: ck, body: Object.assign({}, BASE, body) });
    const code = (J(r) || {}).code || '';
    if (code) raw("UPDATE offers SET is_test=0 WHERE code=?", code);
    const row = code ? D.db.prepare('SELECT calc, unit FROM offers WHERE code=?').get(code) : null;
    return { r, code, row };
  };

  // ---------- ١) «بالته» من قايمة الشاشة: كانت ٤٠٠، بقت طلب يتعمل ----------
  let s = await submit({ calc: 'بالوزن (طن)', unit: 'بالته' });
  ok(s.r.status === 200, '١) وحدة «بالته» (ه) من القايمة القديمة ⇒ الطلب بيتعمل (كان ٤٠٠)', s.r.status + ' ' + msgOf(s.r));
  ok(s.row && s.row.unit === 'طن', '٢) الوحدة اتخزنت «طن» (calc = بالوزن)', JSON.stringify(s.row));

  // ---------- ٢) «بالتة» (ة) المقبولة أصلًا لسه شغالة ----------
  s = await submit({ calc: 'بالعدد', unit: 'بالتة', qty_plan: 5 });
  ok(s.r.status === 200, '٣) «بالتة» (ة) لسه مقبولة', s.r.status + ' ' + msgOf(s.r));

  // ---------- ٣) الوحدة لازم تطابق طريقة الحساب ----------
  s = await submit({ calc: 'بالعدد', unit: 'طن', qty_plan: 5 });
  ok(s.r.status === 200 && s.row && s.row.unit === 'عربية', '٤) calc «بالعدد» + unit «طن» ⇒ الوحدة بقت «عربية»', JSON.stringify(s.row) + ' ' + s.r.status);
  ok(!!D.db.prepare("SELECT 1 FROM audit WHERE action='offer_unit_calc_fixed' AND entity='offers' AND code=?").get(s.code), '٥) التحويل اتسجل في التدقيق بكود الطلب', s.code);

  s = await submit({ calc: 'إيجار يومي', unit: 'طن', qty_plan: 5 });
  ok(s.r.status === 200 && s.row && s.row.unit === 'عربية', '٦) calc «إيجار يومي» + unit «طن» ⇒ «عربية»', JSON.stringify(s.row));
  s = await submit({ calc: 'بالنقلة (مبلغ مقطوع)', unit: 'طن' });
  ok(s.r.status === 200 && s.row && s.row.unit === 'عربية', '٧) calc «بالنقلة (مبلغ مقطوع)» + unit «طن» ⇒ «عربية»', JSON.stringify(s.row));

  // ---------- ٤) الوزن: طن أو كيلو مقبولين، «عربية» مش منطقية ----------
  s = await submit({ calc: 'بالوزن (طن)', unit: 'كيلو' });
  ok(s.r.status === 200 && s.row && s.row.unit === 'كيلو', '٨) calc «بالوزن (طن)» + unit «كيلو» ⇒ بيفضل كيلو (مش بيتقلب لطن)', JSON.stringify(s.row));
  s = await submit({ calc: 'بالوزن (طن)', unit: 'عربية' });
  ok(s.r.status === 200 && s.row && s.row.unit === 'طن', '٩) calc «بالوزن (طن)» + unit «عربية» ⇒ «طن»', JSON.stringify(s.row));

  // ---------- ٥) مسار التعديل برضه بيصحّح ----------
  const first = await submit({ calc: 'بالوزن (طن)', unit: 'طن' });
  const put = await H.call('PUT', '/api/portal/requests/' + encodeURIComponent(first.code), { cookie: ck, body: { calc: 'بالعدد', unit: 'طن' } });
  const after = D.db.prepare('SELECT calc, unit FROM offers WHERE code=?').get(first.code);
  ok(put.status === 200 && after && after.unit === 'عربية', '١٠) PUT /api/portal/requests/<code> بيفرض «عربية» مع «بالعدد»', put.status + ' ' + JSON.stringify(after));

  // ---------- ٦) قايمة الوحدة اللي التطبيق بياخدها = price_units، ومفيش قيمة مرفوضة ----------
  const UF = M.entities.offers.fields.find((f) => f.k === 'unit');
  const PU = (M.DEFAULT_LISTS && M.DEFAULT_LISTS.price_units) || [];
  ok(!!UF && Array.isArray(UF.opts) && PU.every((x) => UF.opts.indexOf(x) > -1) && UF.opts.length === PU.length, '١١) قايمة وحدة الحساب في الميتا = price_units بالظبط', JSON.stringify(UF && UF.opts) + ' vs ' + JSON.stringify(PU));
  ok(!!UF && ['بالته', 'شحنه', 'حاوية 20', 'جامبو صغير', '1000 طوب', 'عدد'].every((bad) => UF.opts.indexOf(bad) < 0), '١٢) القيم اللي مالهاش أساس مش في القايمة', JSON.stringify(UF && UF.opts));
  const lists = { unit: (UF && UF.opts) || [] };

  // ---------- ٧) كل قيمة في القايمة بتعدّي على السيرفر ----------
  const bad = [];
  for (const u of (lists && lists.unit) || []) {
    const t = await submit({ calc: 'بالوزن (طن)', unit: u });
    if (t.r.status !== 200) bad.push(u + ' ⇒ ' + t.r.status + ' ' + msgOf(t.r));
  }
  ok(bad.length === 0, '١٤) كل وحدة في القايمة بتقبلها بوابة الطلب', bad.join(' · '));
} catch (e) { fail++; console.log('✗ استثناء: ' + (e && e.stack || e).toString().slice(0, 400)); }

console.log('\nDEF-337-PORTAL-UNIT-MISMATCH: ' + pass + ' ✓ / ' + fail + ' ✗');
H.done({ pass, fail }, { pass, fail });
process.exitCode = fail ? 1 : 0;
})();
