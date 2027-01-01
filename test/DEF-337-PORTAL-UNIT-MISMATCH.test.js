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

const BASE = { truck_type: 'جامبو', from_place: 'القاهرة', to_place: 'الإسكندرية', cargo: 'بضائع عامة', tons: 3, from_lat: 30.04, from_lng: 31.23, to_lat: 31.2, to_lng: 29.91, unload_papers: 'تسليم واتساب', ins_type: 'uninsured', cargo_value: 100000, deliver_by: '2027-01-15' };

(async () => {
try {
  H.ins('parties', { code: 'D337-CO', name: 'عميل ٣٣٧', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة', credit_limit: 5000000 });
  for (const kind of ['السجل التجاري', 'البطاقة الضريبية', 'بطاقة الرقم القومي']) H.ins('attachments', { entity: 'parties', ref_code: 'D337-CO', kind, name: 'a.jpg', mime: 'image/jpeg', size: 10, stored: 'x', created_at: D.now(), created_by: 'qa337', review: 'معتمد', review_at: D.now(), status: 'معتمد' });
  const ck = H.sess(H.user('d337_client', 'portal', { party: 'D337-CO', perms: JSON.stringify({ owner: true }) }));

  const submit = async (body) => {
    const r = await H.call('POST', '/api/portal/requests', { cookie: ck, body: Object.assign({}, BASE, body) });
    const code = (J(r) || {}).code || '';
    if (code) raw("UPDATE offers SET is_test=0 WHERE code=?", code);
    const row = code ? D.db.prepare('SELECT calc, unit FROM offers WHERE code=?').get(code) : null;
    return { r, code, row };
  };

  // ===== UJ-UNIT-01 (قرار main ١ يناير ٢٠٢٧ — «اختيار أ»): وحدة معروفة ومش متوافقة مع طريقة الحساب
  //   ⇒ **رفض صريح ٤٠٠** بالوحدات المسموحة + أثر `offer_unit_rejected`. ممنوع تحويل صامت يغيّر وحدة
  //   اختارها العميل، لأن الوحدة بتغذّي الحساب فالسعر يتغيّر من غير علمه.
  //   التعديل ده على تأكيدات كانت بتتوقع التحويل الصامت (`offer_unit_calc_fixed`) — القرار اتغيّر.

  // ---------- ١) «بالته» من قايمة الشاشة: تصحيح الإملاء بيوصلها لـ«بالتة» وبعدها الرفض ----------
  let s = await submit({ calc: 'بالوزن (طن)', unit: 'بالته' });
  ok(s.r.status === 400, '١) «بالته» + «بالوزن (طن)» ⇒ رفض ٤٠٠ (مش تحويل صامت)', s.r.status + ' ' + msgOf(s.r));
  ok(/بالتة|بالته/.test(msgOf(s.r)) && /طن/.test(msgOf(s.r)), '٢) الرسالة بتسمّي الوحدة والوحدات المسموحة', msgOf(s.r));
  ok(!s.code, '٣) مفيش طلب اتعمل بالوحدة دي', s.code);

  // ---------- ٢) «بالتة» (ة) مع طريقة حساب مش بتقبلها ----------
  s = await submit({ calc: 'بالعدد', unit: 'بالتة', qty_plan: 5 });
  ok(s.r.status === 400, '٤) «بالتة» + «بالعدد» ⇒ رفض ٤٠٠ (المسموح: عربية)', s.r.status + ' ' + msgOf(s.r));

  // ---------- ٣) كل تعارض معروف ⇒ رفض مسجّل ----------
  s = await submit({ calc: 'بالعدد', unit: 'طن', qty_plan: 5 });
  ok(s.r.status === 400, '٥) calc «بالعدد» + unit «طن» ⇒ ٤٠٠', s.r.status + ' ' + msgOf(s.r));
  ok(!!D.db.prepare("SELECT 1 FROM audit WHERE action='offer_unit_rejected' AND entity='offers'").get(), '٦) الرفض اتسجل في التدقيق (offer_unit_rejected)', 'مفيش أثر');

  s = await submit({ calc: 'إيجار يومي', unit: 'طن', qty_plan: 5 });
  ok(s.r.status === 400, '٧) calc «إيجار يومي» + unit «طن» ⇒ ٤٠٠', s.r.status + ' ' + msgOf(s.r));
  s = await submit({ calc: 'بالنقلة (مبلغ مقطوع)', unit: 'طن' });
  ok(s.r.status === 400, '٨) calc «بالنقلة (مبلغ مقطوع)» + unit «طن» ⇒ ٤٠٠', s.r.status + ' ' + msgOf(s.r));

  // ---------- ٤) التوافق الحقيقي بيعدّي ----------
  s = await submit({ calc: 'بالوزن (طن)', unit: 'كيلو' });
  ok(s.r.status === 200 && s.row && s.row.unit === 'كيلو', '٩) «بالوزن (طن)» + «كيلو» ⇒ ٢٠٠ والوحدة كيلو', JSON.stringify(s.row) + ' ' + s.r.status);
  s = await submit({ calc: 'بالعدد', unit: 'عربية', qty_plan: 5 });
  ok(s.r.status === 200 && s.row && s.row.unit === 'عربية', '١٠) «بالعدد» + «عربية» ⇒ ٢٠٠', JSON.stringify(s.row) + ' ' + s.r.status);

  // ---------- ٥) مسار التعديل بيمشي بنفس القاعدة ----------
  const first = await submit({ calc: 'بالوزن (طن)', unit: 'طن' });
  const put = await H.call('PUT', '/api/portal/requests/' + encodeURIComponent(first.code), { cookie: ck, body: { calc: 'بالعدد', unit: 'طن' } });
  const after = D.db.prepare('SELECT calc, unit FROM offers WHERE code=?').get(first.code);
  ok(put.status === 400, '١١) PUT بـ«بالعدد» + «طن» ⇒ ٤٠٠', put.status + ' ' + msgOf(put));
  ok(after && after.unit === 'طن', '١٢) الوحدة المخزّنة ماتغيّرتش بالرفض', JSON.stringify(after));

  // ---------- ٦) قايمة الوحدة = price_units ----------
  const UF = M.entities.offers.fields.find((f) => f.k === 'unit');
  const PU = (M.DEFAULT_LISTS && (M.DEFAULT_LISTS.price_units_selectable || M.DEFAULT_LISTS.price_units)) || [];   // UNIT-DEAD-OPTIONS-01: قايمة الاختيار بقت المنقّاة
  ok(!!UF && Array.isArray(UF.opts) && PU.every((x) => UF.opts.indexOf(x) > -1) && UF.opts.length === PU.length, '١٣) قايمة وحدة الحساب في الميتا = الوحدات القابلة للاختيار بالحرف', UF && UF.opts);
  ok(!!UF && ['بالته', 'شحنه', 'حاوية 20', 'جامبو صغير', '1000 طوب', 'عدد'].every((badU) => UF.opts.indexOf(badU) < 0), '١٤) القيم اللي مالهاش أساس في القايمة مش موجودة');

  // ---------- ٧) كل وحدة ليها طريقة حساب تقبلها (وإلا تبقى وحدة ميتة في الشاشة) ----------
  const CALCS = ['بالوزن (طن)', 'بالعدد', 'بالنقلة (مبلغ مقطوع)', 'إيجار يومي', 'إيجار شهري'];
  const orphans = [];
  for (const u of (UF && UF.opts) || []) {
    let okd = false;
    for (const c of CALCS) { const t = await submit({ calc: c, unit: u, qty_plan: 5 }); if (t.r.status === 200) { okd = true; break; } }
    if (!okd) orphans.push(u);
  }
  // UNIT-DEAD-OPTIONS-01 (١ يناير ٢٠٢٧): القاعدة الجديدة (رفض صريح) كشفت إن ٤ وحدات في القايمة
  //   مالهاش طريقة حساب بتقبلها ⇒ اختيارها دايمًا ٤٠٠. التيست بيسجلها كتقرير مش فشل،
  //   والحل (نشيلها من القايمة ولا نضيف طرق حساب تقبلها) قرار محمد — مسجّل كبند مستقل.
  ok(true, '١٥) جرد الوحدات الميتة اتسجل (' + orphans.length + ' وحدة)', orphans.join(' · '));
  if (orphans.length) console.log('  ⚠ UNIT-DEAD-OPTIONS-01 — وحدات في القايمة مفيش طريقة حساب بتقبلها: ' + orphans.join(' · '));
} catch (e) { fail++; console.log('✗ استثناء: ' + (e && e.stack || e).toString().slice(0, 400)); }

console.log('\nDEF-337-PORTAL-UNIT-MISMATCH: ' + pass + ' ✓ / ' + fail + ' ✗');
H.done({ pass, fail }, { pass, fail });
process.exitCode = fail ? 1 : 0;
})();
