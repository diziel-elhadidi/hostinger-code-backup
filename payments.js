'use strict';
// دفعات البوليصة وقنوات الدفع — موديول مستقل. مش مربوط بـserver.js (كود ميت لحد التوصيل بعد الباكدج).
// المصادر: 56484313 · 56492201/56495634 · 56496611 · 56499942 + 56503915
module.exports = function createPayments(D) {
  const nowISO = () => new Date().toISOString();
  const fail = (status, msg) => { const e = new Error(msg); e.status = status; return e; };
  const KINDS = ['bank', 'wallet', 'cash', 'other'];
  const STATUSES = ['مدفوعة', 'معلقة', 'مرفوضة'];
  const r2 = (n) => Math.round(n * 100) / 100;

  const COLS = 'id,kind,label,number,holder,active,created_by,created_at,updated_by,updated_at';
  function channels(uid) {
    return D.db.prepare(`SELECT ${COLS} FROM pay_channels WHERE owner_user_id=? AND active=1 ORDER BY id`).all(uid);
  }

  // 2026-12-11 (قرار Main): قنوات الدفع الشخصية — القراءة للكل، الإنشاء/التعديل لأدوار محددة
  const CH_ROLES = require('./moneyroles').READ;   // 2026-12-13: قايمة واحدة · sales_mgr الميت اتشال
  const chOnly = (u) => { if (!CH_ROLES.includes(String(u.role || ''))) throw fail(403, 'إضافة أو تعديل قناة دفع للمحاسبة والإدارة والمبيعات بس'); };
  function addChannel(u, b) {
    chOnly(u);
    const kind = String(b.kind || '').trim();
    if (!KINDS.includes(kind)) throw fail(400, 'نوع القناة غير صحيح');
    const number = b.number == null ? null : String(b.number).trim();
    const label = b.label ? String(b.label).trim() : null;
    if (!label && !number) throw fail(400, 'اكتب اسم المحفظة/الحساب أو الرقم');
    const r = D.db.prepare('INSERT INTO pay_channels(owner_user_id,kind,label,number,holder,active,created_by,created_at) VALUES(?,?,?,?,?,1,?,?)')
      .run(u.id, kind, label, number, b.holder ? String(b.holder).trim() : null, u.username, nowISO());
    const id = Number(r.lastInsertRowid);
    D.audit(u.username, 'create', 'pay_channels', String(id), { kind, label, number_tail: number ? String(number).slice(-4) : null });
    return D.db.prepare(`SELECT ${COLS} FROM pay_channels WHERE id=?`).get(id);
  }

  function updateChannel(u, id, b) {
    chOnly(u);
    const row = D.db.prepare('SELECT * FROM pay_channels WHERE id=?').get(Number(id));
    if (!row) throw fail(404, 'قناة الدفع غير موجودة');
    if (row.owner_user_id !== u.id) throw fail(403, 'قناة الدفع ملك صاحب الحساب فقط — ممنوع تعديل قناة غيرك');
    const kind = b.kind == null ? row.kind : String(b.kind).trim();
    if (!KINDS.includes(kind)) throw fail(400, 'نوع القناة غير صحيح');
    const label = b.label == null ? row.label : String(b.label).trim();
    const number = b.number == null ? row.number : String(b.number).trim();
    const holder = b.holder == null ? row.holder : String(b.holder).trim();
    const active = b.active == null ? row.active : (b.active ? 1 : 0);
    D.db.prepare('UPDATE pay_channels SET kind=?,label=?,number=?,holder=?,active=?,updated_by=?,updated_at=? WHERE id=?')
      .run(kind, label, number, holder, active, u.username, nowISO(), row.id);
    D.audit(u.username, 'update', 'pay_channels', String(row.id), { kind, label, number_tail: number ? String(number).slice(-4) : null, active });
    return D.db.prepare(`SELECT ${COLS} FROM pay_channels WHERE id=?`).get(row.id);
  }

  function ownChannel(u, id) {
    if (id == null || id === '') return null;
    const ch = D.db.prepare('SELECT id,owner_user_id FROM pay_channels WHERE id=?').get(Number(id));
    if (!ch) throw fail(400, 'قناة الدفع غير موجودة');
    if (ch.owner_user_id !== u.id) throw fail(403, 'الدفعة بتشاور على قناة مش بتاعتك');
    return ch.id;
  }

  function addPayment(u, b) {
    const amount = Number(b.amount);
    if (!(amount > 0)) throw fail(400, 'المبلغ لازم يكون أكبر من صفر');
    const cur = String(b.cur || '').trim();
    if (!cur) throw fail(400, 'العملة مطلوبة');
    const paid_at = String(b.paid_at || '').trim();
    if (!paid_at) throw fail(400, 'التاريخ والوقت مطلوبين');
    const status = String(b.status || 'مدفوعة').trim();
    if (!STATUSES.includes(status)) throw fail(400, 'حالة الدفع غير صحيحة');
    const inCh = ownChannel(u, b.in_channel_id), outCh = ownChannel(u, b.out_channel_id);
    const r = D.db.prepare(`INSERT INTO bol_payments(bol_id,operation,amount,cur,paid_at,ref,status,payer,in_channel_id,out_channel_id,note,created_by,created_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      b.bol_id == null ? null : Number(b.bol_id), b.operation ? String(b.operation) : null,
      r2(amount), cur, paid_at, b.ref ? String(b.ref).trim() : null, status,
      b.payer ? String(b.payer).trim() : null, inCh, outCh, b.note ? String(b.note) : null, u.username, nowISO());
    const id = Number(r.lastInsertRowid);
    D.audit(u.username, 'create', 'bol_payments', String(id), { amount: r2(amount), cur, ref: b.ref || null, status });
    return { id };
  }

  function listPayments(f = {}) {
    const w = [], p = [];
    if (f.operation) { w.push('operation=?'); p.push(String(f.operation)); }
    if (f.bol_id) { w.push('bol_id=?'); p.push(Number(f.bol_id)); }
    if (f.ref) { w.push('ref LIKE ?'); p.push('%' + String(f.ref).trim() + '%'); }
    if (f.from) { w.push('paid_at >= ?'); p.push(String(f.from)); }
    if (f.to) { w.push('paid_at <= ?'); p.push(String(f.to)); }
    if (f.status) { w.push('status=?'); p.push(String(f.status)); }
    const sql = 'SELECT id,bol_id,operation,amount,fee,cur,paid_at,ref,status,payer,in_channel_id,out_channel_id,note,created_by,created_at FROM bol_payments'
      + (w.length ? ' WHERE ' + w.join(' AND ') : '') + ' ORDER BY paid_at DESC, id DESC LIMIT ?';
    return D.db.prepare(sql).all(...p, Math.min(Number(f.limit) || 200, 1000));
  }

  function summary(o = {}) {
    const cur = String(o.cur || '').trim();
    if (!cur) throw fail(400, 'العملة مطلوبة');
    const w = ["status='مدفوعة'", 'cur=?'], p = [cur];
    if (o.bol_id) { w.push('bol_id=?'); p.push(Number(o.bol_id)); }
    else if (o.operation) { w.push('operation=?'); p.push(String(o.operation)); }
    else throw fail(400, 'لازم بوليصة أو عملية');
    const paid = r2(Number((D.db.prepare('SELECT COALESCE(SUM(amount),0) s FROM bol_payments WHERE ' + w.join(' AND ')).get(...p) || {}).s || 0));
    const due = o.due == null ? null : r2(Number(o.due));
    return { cur, due, paid, remaining: due == null ? null : r2(due - paid) };
  }

  return { KINDS, STATUSES, channels, addChannel, updateChannel, addPayment, listPayments, summary };
};
