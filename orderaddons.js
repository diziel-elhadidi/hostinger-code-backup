'use strict';
// orderaddons.js — بند CLIENT-ADDON-ON-ACTIVE-ORDER (خدمة إضافية على طلب شغال)
// ---------------------------------------------------------------------------
// العميل بيطلب أي حاجة إضافية من ديزل وهو عنده طلب شغال: الطلب الإضافي **بيتربط بالطلب
// الأصلي** — مفيش طلب جديد، ومفيش صف في offers.
//   دورة الحياة: مطلوب ← متسعّر (ديزل) ← مقبول/مرفوض (العميل) ← منفذ
//   السعر بيتحدد من ديزل بس؛ العميل مايكتبش أي فلوس (PORTAL-PRICE-FIELDS-WRITABLE).
//   الرد ما فيهوش أي حقل داخلي: مفيش تكلفة مورد ولا هامش ولا عمولة ولا رقم سواق.
// الموديول مستقل: كل التبعيات بتتحقن (db / now / audit) عشان الاختبارات تشتغل من غير سيرفر.
const KINDS = ['خدمة إضافية', 'تحميل', 'تفريغ', 'انتظار', 'تصريح', 'تخزين', 'أخرى'];
const STATUS = { REQUESTED: 'مطلوب', PRICED: 'متسعّر', ACCEPTED: 'مقبول', REJECTED: 'مرفوض', DONE: 'منفذ' };
const DEAD_ORDER = ['ملغي', 'ملغاة', 'ملغى', 'مرفوض', 'منتهي', 'مقفول', 'مكتمل'];
const r2 = (x) => Math.round((Number(x || 0) + Number.EPSILON) * 100) / 100;

function create(opts) {
  const o = opts || {};
  const db = o.db;
  if (!db) throw new Error('orderaddons: db مطلوب');
  const now = typeof o.now === 'function' ? o.now : () => new Date().toISOString();
  const audit = typeof o.audit === 'function' ? o.audit : () => {};

  function ensure() {
    db.exec(`CREATE TABLE IF NOT EXISTS order_addons (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_code TEXT NOT NULL,
      party_code TEXT NOT NULL,
      kind TEXT NOT NULL,
      description TEXT NOT NULL,
      qty REAL NOT NULL DEFAULT 1,
      price REAL, cur TEXT, status TEXT NOT NULL,
      reason TEXT,
      priced_by TEXT, priced_at TEXT,
      decided_at TEXT, fulfilled_at TEXT,
      created_by TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    )`);
    db.exec('CREATE INDEX IF NOT EXISTS ix_oad_order ON order_addons(order_code)');
    db.exec('CREATE INDEX IF NOT EXISTS ix_oad_party ON order_addons(party_code)');
  }

  function orderOf(party, code) {
    try { return db.prepare('SELECT * FROM offers WHERE code=? AND client=?').get(String(code || ''), String(party || '')) || null; } catch (e) { return null; }
  }

  function rowOf(party, id) {
    return db.prepare('SELECT * FROM order_addons WHERE id=? AND party_code=?').get(Math.trunc(+id), String(party)) || null;
  }

  function view(r) {
    if (!r) return null;
    return {
      id: r.id, order_code: r.order_code, kind: r.kind, description: r.description,
      qty: r.qty == null ? null : +r.qty,
      // السعر مايظهرش غير بعد تسعير ديزل — «مطلوب» معناه لسه مفيش رقم
      price: r.price == null ? null : +r.price, cur: r.cur || null,
      status: r.status, reason: r.reason || null,
      priced_at: r.priced_at || null, decided_at: r.decided_at || null, fulfilled_at: r.fulfilled_at || null,
      created_at: r.created_at, updated_at: r.updated_at,
      can_accept: r.status === STATUS.PRICED,
      can_reject: r.status === STATUS.PRICED,
      can_fulfil: r.status === STATUS.ACCEPTED,
    };
  }

  function listFor(party, orderCode) {
    const rows = orderCode
      ? db.prepare('SELECT * FROM order_addons WHERE party_code=? AND order_code=? ORDER BY id DESC').all(String(party), String(orderCode))
      : db.prepare('SELECT * FROM order_addons WHERE party_code=? ORDER BY id DESC LIMIT 100').all(String(party));
    return rows.map(view);
  }

  // العميل بيطلب الإضافة — على طلب شغال بتاعه بس
  function add(party, orderCode, input, by) {
    const b = input || {};
    const ord = orderOf(party, orderCode);
    if (!ord) { const e = new Error('الطلب مش على حسابك'); e.status = 404; throw e; }
    if (DEAD_ORDER.includes(String(ord.status || '').trim())) { const e = new Error('الطلب الأصلي مقفول أو ملغي — مينفعش يتضاف عليه. اعمل طلب جديد.'); e.status = 409; throw e; }
    const kind = String(b.kind || KINDS[0]).trim();
    if (!KINDS.includes(kind)) { const e = new Error('نوع الإضافة غير معروف — اختار من القايمة'); e.status = 400; throw e; }
    const description = String(b.description || '').trim().slice(0, 300);
    if (!description) { const e = new Error('اكتب المطلوب الإضافي.'); e.status = 400; throw e; }
    const qty = b.qty == null || b.qty === '' ? 1 : Number(b.qty);
    if (!isFinite(qty) || qty <= 0) { const e = new Error('الكمية لازم رقم أكبر من صفر'); e.status = 400; throw e; }
    const at = now();
    // price مش من إدخال العميل: بيتجاهل حتى لو اتبعت
    const info = db.prepare(`INSERT INTO order_addons
      (order_code,party_code,kind,description,qty,price,cur,status,created_by,created_at,updated_at)
      VALUES (?,?,?,?,?,NULL,NULL,?,?,?,?)`)
      .run(String(orderCode), String(party), kind, description, qty, STATUS.REQUESTED, by || null, at, at);
    const id = Number(info.lastInsertRowid);
    audit(by || null, 'addon_request', 'order_addons', String(id), { order: String(orderCode), kind });
    return view(rowOf(party, id));
  }

  // ديزل بتسعّر — من هنا بس بيظهر رقم
  function price(party, id, amount, by, meta) {
    const r = rowOf(party, id);
    if (!r) { const e = new Error('الإضافة غير موجودة'); e.status = 404; throw e; }
    if (r.status !== STATUS.REQUESTED) { const e = new Error('الإضافة دي اتسعرت أو اتقررت خلاص'); e.status = 409; throw e; }
    const v = Number(amount);
    if (!isFinite(v) || v <= 0) { const e = new Error('سعر الإضافة لازم رقم أكبر من صفر'); e.status = 400; throw e; }
    const at = now();
    db.prepare('UPDATE order_addons SET price=?, cur=?, status=?, priced_by=?, priced_at=?, updated_at=? WHERE id=?')
      .run(r2(v), String((meta && meta.cur) || 'EGP').slice(0, 8), STATUS.PRICED, by || null, at, at, r.id);
    audit(by || null, 'addon_price', 'order_addons', String(r.id), { price: r2(v) });
    return view(rowOf(party, r.id));
  }

  function decide(party, id, accept, input, by) {
    const r = rowOf(party, id);
    if (!r) { const e = new Error('الإضافة غير موجودة'); e.status = 404; throw e; }
    if (r.status !== STATUS.PRICED) { const e = new Error('الإضافة لسه ماتسعرتش — مفيش قرار قبل السعر'); e.status = 409; throw e; }
    const reason = String((input && input.reason) || '').trim().slice(0, 200);
    if (!accept && reason.length < 5) { const e = new Error('سبب الرفض إجباري (٥ حروف على الأقل)'); e.status = 400; throw e; }
    const at = now();
    db.prepare('UPDATE order_addons SET status=?, reason=?, decided_at=?, updated_at=? WHERE id=?')
      .run(accept ? STATUS.ACCEPTED : STATUS.REJECTED, reason || null, at, at, r.id);
    audit(by || null, accept ? 'addon_accept' : 'addon_reject', 'order_addons', String(r.id), { reason: reason || null });
    return view(rowOf(party, r.id));
  }

  function fulfil(party, id, by) {
    const r = rowOf(party, id);
    if (!r) { const e = new Error('الإضافة غير موجودة'); e.status = 404; throw e; }
    if (r.status !== STATUS.ACCEPTED) { const e = new Error('الإضافة لازم تكون مقبولة قبل التنفيذ'); e.status = 409; throw e; }
    const at = now();
    db.prepare('UPDATE order_addons SET status=?, fulfilled_at=?, updated_at=? WHERE id=?').run(STATUS.DONE, at, at, r.id);
    audit(by || null, 'addon_fulfil', 'order_addons', String(r.id), {});
    return view(rowOf(party, r.id));
  }

  // مسارات البوابة — بتتوصّل في portal.js بسطر واحد
  function serve(p, method, c) {
    if (!p || p[1] !== 'order-addons') return false;
    const { u, b, send, nf, forbid, context } = c;
    if (!u) { const e = new Error('سجّل الدخول'); e.status = 401; throw e; }
    const x = context(u); if (!x) throw nf('الطرف المرتبط بالحساب غير موجود');
    if (x.kind !== 'client') throw forbid('الخدمات الإضافية لحسابات العملاء');
    const party = x.p.code;
    const seg = p[2] || '';
    if (method === 'GET' && !seg) return send(c.res, 200, { addons: listFor(party, (c.query || {}).order) }), true;
    if (method === 'POST' && !seg) {
      const body = b || {};
      if (!body.order) { const e = new Error('رقم الطلب مطلوب'); e.status = 400; throw e; }
      return send(c.res, 200, add(party, body.order, body, u.username)), true;
    }
    const id = seg && /^\d+$/.test(seg) ? +seg : null;
    const act = p[3] || '';
    if (id && method === 'POST' && act === 'accept') return send(c.res, 200, decide(party, id, true, b || {}, u.username)), true;
    if (id && method === 'POST' && act === 'reject') return send(c.res, 200, decide(party, id, false, b || {}, u.username)), true;
    return false;
  }

  return { ensure, KINDS, STATUS, add, price, decide, fulfil, listFor, view, rowOf, orderOf, serve };
}

let _real = null;
function real() {
  if (_real) return _real;
  const D = require('./db');
  _real = create({ db: D.db, now: () => D.now(), audit: (by, a, ent, id, det) => { try { D.audit(by, a, ent, id, det); } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'orderaddons.js:real' }); } catch (x) {} } } });
  return _real;
}

module.exports = Object.assign({ create, real, KINDS, STATUS }, { ensure: () => real().ensure(), serve: (...a) => real().serve(...a) });
