// تسعير عقود العملاء (طلبات متعددة / عقد مفتوح) — شاشة العمليات
// العميل بيسجّل العقد من تطبيقه «بانتظار تسعير»، والعمليات بتسعّره من هنا، وبعدها العميل بيطلب نقلة بضغطة.
// 2026-12-07: توسيع العقد — كمية + مدة + شروط + طريقة سداد + أساس السعر + صلاحية العرض + رقم عقد متسلسل.
const D = require('./db');
// OPEN-CONTRACT-REACHES-OPS (١ يناير ٢٠٢٧، قرار محمد عبر main): الأوبريشن بقت **تشوف وتراجع** عقد العميل
// وحالته. التسعير لسه مقفول عليها (PRICE_ROLES تحت) — ده قرار ٧ ديسمبر ولسه ساري.
const READ_ROLES = ['admin', 'executive', 'sales_mgr', 'sales', 'operations'];
const PRICE_ROLES = ['admin', 'executive'];   // 2026-12-11 (قرار محمد عبر الأب): الأوبريشن لا يسعّر عقودًا — الشروط التجارية مع المبيعات/الإدارة
const CUR = ['EGP', 'SAR', 'USD', 'AED'];
const BASIS = ['trip', 'ton', 'month', 'total'];
const BASIS_AR = { trip: 'للنقلة', ton: 'للطن', month: 'للشهر', total: 'إجمالي العقد' };

const clip = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 200);

function rowsOf(status) {
  const where = status ? 'WHERE c.status=?' : '';
  const args = status ? [status] : [];
  return D.db.prepare(`SELECT c.*, p.name AS party_name, p.phone AS party_phone FROM client_contracts c LEFT JOIN parties p ON p.code=c.party_code ${where} ORDER BY CASE c.status WHEN 'بانتظار تسعير' THEN 0 WHEN 'بانتظار الإدارة' THEN 1 WHEN 'بانتظار العميل' THEN 2 WHEN 'متسعّر' THEN 2 WHEN 'معتمد' THEN 3 ELSE 4 END, c.id DESC LIMIT 300`).all(...args);
}

function contractNo(c) {
  const y = new Date().getFullYear();
  return 'CTR-' + y + '-' + String(c.id).padStart(4, '0');
}

async function route({ req, res, p, method, send, readBody, bad, forbid, nf, u }) {
  if (p[0] !== 'client-contracts') return false;
  if (!u || !READ_ROLES.includes(String(u.role))) throw forbid('شاشة تسعير العقود للعمليات والمبيعات والإدارة فقط');

  if (method === 'GET' && !p[1]) {
    const all = rowsOf(null);
    const count = (s) => all.filter((r) => r.status === s).length;
    const status = clip(new URL(req.url, 'http://x').searchParams.get('status'), 40);
    return send(res, 200, {
      rows: status ? all.filter((r) => r.status === status) : all,
      counts: { pending: count('بانتظار تسعير'), priced: count('بانتظار العميل') + count('متسعّر'), review: count('بانتظار الإدارة'), approved: count('معتمد'), rejected: count('مرفوض'), all: all.length },
      can_price: PRICE_ROLES.includes(String(u.role)),
      curs: CUR,
      basis: BASIS.map((k) => [k, BASIS_AR[k]]),
    }), true;
  }

  if (method === 'POST' && p[1] && p[2] === 'price') {
    if (!PRICE_ROLES.includes(String(u.role))) throw forbid('تسعير العقود للعمليات والإدارة فقط');
    const c = D.db.prepare('SELECT * FROM client_contracts WHERE id=?').get(+p[1]);
    if (!c) throw nf('العقد غير موجود');
    if (c.status === 'مرفوض') throw bad('العقد مرفوض — لن يُسعّر.');
    // UJ-CT-03: العقد الموقّع ملف ثابت — مفيش إعادة تسعير بعد التوقيع (البصمة هي المرجع)
    try { require('./contractsign').assertEditable(c.id); } catch (e) { throw bad(e.message); }
    const b = await readBody(req);
    const price = Number(b.price);
    if (!(price > 0)) throw bad('اكتب السعر (رقم أكبر من صفر)');
    const cur = CUR.includes(String(b.cur)) ? String(b.cur) : 'EGP';
    const basis = BASIS.includes(String(b.basis)) ? String(b.basis) : 'trip';
    const note = clip(b.note, 300) || null;
    const opsTerms = clip(b.ops_terms, 600) || null;
    const validUntil = /^\d{4}-\d{2}-\d{2}$/.test(String(b.valid_until || '')) ? String(b.valid_until) : null;
    if (validUntil && validUntil < D.now().slice(0, 10)) throw bad('تاريخ صلاحية العرض يجب أن يكون النهاردة أو بعده');
    // 2026-12-07 (محمد): سطر التأمين في التسعير — مؤمن: القيمة المعلنة × النسبة، غير مؤمن: مسؤولية محدودة بالسقف
    const insType = String(c.ins_type || 'uninsured');
    const cargoValue = Number(c.cargo_value) > 0 ? Number(c.cargo_value) : 0;
    let insRate = Number(b.ins_rate);
    if (!(insRate >= 0 && insRate <= 100)) insRate = 0;
    const insPremium = insType === 'insured' ? Math.round(cargoValue * insRate) / 100 : 0;
    if (insType === 'insured' && !(cargoValue > 0)) throw bad('العقد مؤمن ومحتاج القيمة المعلنة للبضاعة قبل التسعير');
    const totalPrice = price + insPremium;
    const no = c.contract_no || contractNo(c);
    D.db.prepare("UPDATE client_contracts SET price=?, ins_rate=?, ins_premium=?, total_price=?, price_cur=?, price_note=?, price_basis=?, valid_until=?, ops_terms=?, contract_no=?, status='بانتظار العميل', price_by=?, price_at=? WHERE id=?")
      .run(price, insRate, insPremium, totalPrice, cur, note, basis, validUntil, opsTerms, no, u.username, D.now(), c.id);
    D.audit(u.username, 'contract_price', 'client_contracts', String(c.id), { price, cur, basis, note, validUntil, contract_no: no, ins_type: insType, ins_rate: insRate, ins_premium: insPremium, total: totalPrice });
    try {
      const NT = require('./notify');
      const ids = NT.party(c.party_code, 'request');
      const bodyTxt = `${c.from_place} ← ${c.to_place} • ${price} ${cur} ${BASIS_AR[basis]} — راجع بنود العقد واعتمدها من «عقودي»`;
      if (ids.length) NT.safe(() => NT.notify(ids, { title: 'عقدك اتسعّر', body: bodyTxt, url: '/client/#/contracts', tag: 'contract-priced-' + c.id , type: 'contract'}));
    } catch (e) {}
    return send(res, 200, { ok: true, contract_no: no, row: rowsOf(null).find((r) => r.id === c.id) }), true;
  }

  if (method === 'POST' && p[1] && p[2] === 'reject') {
    if (!PRICE_ROLES.includes(String(u.role))) throw forbid('رفض العقود للعمليات والإدارة فقط');
    const c = D.db.prepare('SELECT * FROM client_contracts WHERE id=?').get(+p[1]);
    if (!c) throw nf('العقد غير موجود');
    const b = await readBody(req);
    const note = clip(b.note, 300);
    if (note.length < 3) throw bad('اكتب سبب الرفض (سيظهر للعميل)');
    D.db.prepare("UPDATE client_contracts SET status='مرفوض', price_note=?, price_by=?, price_at=? WHERE id=?").run(note, u.username, D.now(), c.id);
    D.audit(u.username, 'contract_reject', 'client_contracts', String(c.id), { note });
    try {
      const NT = require('./notify');
      const ids = NT.party(c.party_code, 'request');
      if (ids.length) NT.safe(() => NT.notify(ids, { title: 'عقدك اترفض', body: `${c.from_place} ← ${c.to_place}: ${note}`, url: '/client/#/contracts', tag: 'contract-rej-' + c.id , type: 'contract'}));
    } catch (e) {}
    return send(res, 200, { ok: true }), true;
  }

  throw nf('المسار غير موجود');
}

module.exports = { route, READ_ROLES, PRICE_ROLES, BASIS, BASIS_AR };
