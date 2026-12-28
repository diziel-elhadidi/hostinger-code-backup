'use strict';
// ============================================================================
// diversions.js — التحويل لمسار تاني من تطبيق العميل (بند 2682)
// ----------------------------------------------------------------------------
// التحويل = طلب من العميل لتغيير مسار نقلة شغالة (مكان التفريغ أو التحميل).
// المسار الكامل:
//   العميل بيطلب  →  ديزل بتسعّر الفرق  →  **العميل بيوافق على السعر الجديد**  →  ديزل بتنفذ
// القاعدة المحفوظة (قرار محمد ٢٨ ديسمبر، رسالة 285727513): التحويل بيحتاج موافقة العميل
// على السعر الجديد. عشان كده مفيش تنفيذ قبل موافقة صريحة على **نفس السعر** المعروض:
// لو ديزل غيّرت السعر بعد الموافقة، الموافقة بتتشال والطلب بيرجع «معروض».
//
// الموديول مستقل: كل التبعيات بتتحقن (db / now / audit) عشان الاختبارات تشتغل من غير سيرفر.
// حساب فرق السعر مش هنا: الموديول بيستقبل السعر الجديد من ديزل ويحفظه ويطلب موافقة عليه.
// ============================================================================

const STATUS = { REQUESTED: 'مطلوب', PRICED: 'معروض', APPROVED: 'مقبول', REJECTED: 'مرفوض', APPLIED: 'منفذ' };
const OPEN = [STATUS.REQUESTED, STATUS.PRICED, STATUS.APPROVED];

const r2 = (x) => Math.round((Number(x || 0) + Number.EPSILON) * 100) / 100;
const txt = (v) => String(v == null ? '' : v).trim();

function create(opts) {
  const o = opts || {};
  const db = o.db;
  if (!db) throw new Error('diversions: db مطلوب');
  const now = typeof o.now === 'function' ? o.now : () => new Date().toISOString();
  const audit = typeof o.audit === 'function' ? o.audit : () => {};
  const fail = (status, message, code) => { const e = new Error(message); e.status = status; if (code) e.code = code; return e; };

  function ensure() {
    db.exec(`CREATE TABLE IF NOT EXISTS trip_diversions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      op_code TEXT NOT NULL,
      party_code TEXT NOT NULL,
      from_place TEXT, to_place TEXT,
      new_from TEXT, new_to TEXT NOT NULL,
      reason TEXT NOT NULL,
      old_price REAL, new_price REAL, delta REAL, cur TEXT NOT NULL DEFAULT 'EGP',
      status TEXT NOT NULL DEFAULT 'مطلوب',
      requested_by TEXT, requested_at TEXT NOT NULL,
      priced_by TEXT, priced_at TEXT,
      approved_price REAL, approved_by TEXT, approved_at TEXT,
      rejected_reason TEXT, rejected_at TEXT,
      applied_by TEXT, applied_at TEXT,
      updated_at TEXT NOT NULL
    )`);
    db.exec('CREATE INDEX IF NOT EXISTS ix_div_op ON trip_diversions(op_code, status)');
    db.exec('CREATE INDEX IF NOT EXISTS ix_div_party ON trip_diversions(party_code, status)');
  }

  function rowOf(party, id) {
    return db.prepare('SELECT * FROM trip_diversions WHERE id=? AND party_code=?').get(Number(id) || 0, String(party)) || null;
  }
  function rowOrThrow(party, id) {
    const r = rowOf(party, id);
    if (!r) throw fail(404, 'طلب التحويل غير موجود');
    return r;
  }

  function view(r) {
    if (!r) return null;
    const v = Object.assign({}, r);
    v.old_price = r.old_price == null ? null : r2(r.old_price);
    v.new_price = r.new_price == null ? null : r2(r.new_price);
    v.delta = r.delta == null ? null : r2(r.delta);
    v.approved_price = r.approved_price == null ? null : r2(r.approved_price);
    // السعر اللي العميل وافق عليه هو اللي بيمشي: أي تغيير بعده بيبان هنا
    v.approval_stale = !!(r.approved_price != null && r.new_price != null && r2(r.approved_price) !== r2(r.new_price));
    return v;
  }

  function list(party, filter) {
    const f = filter || {};
    let sql = 'SELECT * FROM trip_diversions WHERE party_code=?';
    const args = [String(party)];
    if (f.status) { sql += ' AND status=?'; args.push(String(f.status)); }
    if (f.op_code) { sql += ' AND op_code=?'; args.push(String(f.op_code)); }
    sql += ' ORDER BY id DESC LIMIT 200';
    return db.prepare(sql).all(...args).map(view);
  }

  // ---------- ١) العميل بيطلب التحويل ----------
  function request(party, input, by) {
    const b = input || {};
    const pcode = txt(party);
    if (!pcode) throw fail(400, 'التحويل لازم يكون على طرف');
    const op = txt(b.op_code);
    if (!op) throw fail(400, 'رقم النقلة مطلوب للتحويل');
    const newTo = txt(b.new_to);
    if (!newTo) throw fail(400, 'مكان التفريغ الجديد مطلوب');
    const oldTo = txt(b.to_place);
    if (oldTo && newTo === oldTo) throw fail(400, 'المكان الجديد هو نفس المكان الحالي — مفيش تحويل');
    const reason = txt(b.reason);
    if (reason.length < 5) throw fail(400, 'سبب التحويل مطلوب (٥ حروف على الأقل)');
    const open = db.prepare('SELECT id FROM trip_diversions WHERE op_code=? AND status IN (?,?,?) LIMIT 1')
      .get(op, OPEN[0], OPEN[1], OPEN[2]);
    if (open) throw fail(409, 'فيه طلب تحويل مفتوح على النقلة دي (#' + open.id + ')');
    const at = now();
    const info = db.prepare(`INSERT INTO trip_diversions
      (op_code,party_code,from_place,to_place,new_from,new_to,reason,cur,status,requested_by,requested_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(op, pcode, txt(b.from_place) || null, oldTo || null, txt(b.new_from) || null, newTo, reason,
        txt(b.cur) || 'EGP', STATUS.REQUESTED, by || null, at, at);
    const id = Number(info.lastInsertRowid);
    audit(by || null, 'diversion_request', 'trip_diversions', String(id), { op_code: op, new_to: newTo });
    return view(rowOf(pcode, id));
  }

  // ---------- ٢) ديزل بتسعّر (الحساب مش هنا — بييجي رقم جاهز) ----------
  function price(party, id, input, by) {
    const r = rowOrThrow(party, id);
    if (r.status === STATUS.APPLIED || r.status === STATUS.REJECTED) throw fail(409, 'الطلب «' + r.status + '» — ماينفعش يتسعّر');
    const b = input || {};
    const newPrice = Number(b.new_price);
    if (!(newPrice >= 0)) throw fail(400, 'السعر الجديد مطلوب (صفر مسموح لو مفيش فرق)');
    const oldPrice = b.old_price != null ? Number(b.old_price) : (r.old_price != null ? Number(r.old_price) : null);
    if (oldPrice != null && !(oldPrice >= 0)) throw fail(400, 'السعر القديم مش سليم');
    const at = now();
    db.prepare(`UPDATE trip_diversions SET old_price=?, new_price=?, delta=?, status=?, priced_by=?, priced_at=?,
      approved_price=NULL, approved_by=NULL, approved_at=NULL, updated_at=? WHERE id=? AND party_code=?`)
      .run(oldPrice == null ? null : r2(oldPrice), r2(newPrice), oldPrice == null ? null : r2(newPrice - oldPrice),
        STATUS.PRICED, by || null, at, at, r.id, String(party));
    audit(by || null, 'diversion_price', 'trip_diversions', String(r.id), { new_price: r2(newPrice), delta: oldPrice == null ? null : r2(newPrice - oldPrice) });
    return view(rowOf(party, r.id));
  }

  // ---------- ٣) العميل بيوافق على السعر الجديد ----------
  function approve(party, id, by) {
    const r = rowOrThrow(party, id);
    if (r.status !== STATUS.PRICED) throw fail(409, 'الطلب «' + r.status + '» — الموافقة على السعر بتبقى بعد التسعير بس');
    if (r.new_price == null) throw fail(409, 'مفيش سعر معروض على الطلب ده');
    const at = now();
    db.prepare('UPDATE trip_diversions SET status=?, approved_price=?, approved_by=?, approved_at=?, updated_at=? WHERE id=? AND party_code=? AND status=?')
      .run(STATUS.APPROVED, r2(r.new_price), by || null, at, at, r.id, String(party), STATUS.PRICED);
    audit(by || null, 'diversion_approve', 'trip_diversions', String(r.id), { approved_price: r2(r.new_price) });
    return view(rowOf(party, r.id));
  }

  function reject(party, id, reason, by) {
    const r = rowOrThrow(party, id);
    if (!OPEN.includes(r.status)) throw fail(409, 'الطلب «' + r.status + '» — ماينفعش يترفض');
    const why = txt(reason);
    if (why.length < 3) throw fail(400, 'سبب الرفض مطلوب (٣ حروف على الأقل)');
    const at = now();
    db.prepare('UPDATE trip_diversions SET status=?, rejected_reason=?, rejected_at=?, updated_at=? WHERE id=? AND party_code=?')
      .run(STATUS.REJECTED, why, at, at, r.id, String(party));
    audit(by || null, 'diversion_reject', 'trip_diversions', String(r.id), { reason: why });
    return view(rowOf(party, r.id));
  }

  // ---------- ٤) ديزل بتنفذ — بس على سعر العميل وافق عليه ----------
  function apply(party, id, by) {
    const r = rowOrThrow(party, id);
    if (r.status !== STATUS.APPROVED) throw fail(409, 'الطلب «' + r.status + '» — التنفيذ بعد موافقة العميل على السعر بس');
    if (r.approved_price == null || r2(r.approved_price) !== r2(r.new_price)) {
      throw fail(409, 'السعر المعروض اتغيّر بعد موافقة العميل — لازم موافقة جديدة على السعر الحالي');
    }
    const at = now();
    db.prepare('UPDATE trip_diversions SET status=?, applied_by=?, applied_at=?, updated_at=? WHERE id=? AND party_code=? AND status=?')
      .run(STATUS.APPLIED, by || null, at, at, r.id, String(party), STATUS.APPROVED);
    audit(by || null, 'diversion_apply', 'trip_diversions', String(r.id), { new_to: r.new_to, approved_price: r2(r.approved_price) });
    return { ok: true, diversion: view(rowOf(party, r.id)), trip_changes: { to_place: r.new_to, from_place: r.new_from || r.from_place || null } };
  }

  return {
    ensure, view, list, rowOf, rowOrThrow,
    request, price, approve, reject, apply,
    STATUS, OPEN,
  };
}

let _real = null;
function real() {
  if (_real) return _real;
  const D = require('./db');
  _real = create({
    db: D.db,
    now: () => D.now(),
    audit: (by, action, entity, id, detail) => { try { D.audit(by, action, entity, id, detail); } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'diversions.js:audit' }); } catch (x) {} } },
  });
  return _real;
}

module.exports = { create, get: () => real(), ensure: () => real().ensure(), STATUS };
