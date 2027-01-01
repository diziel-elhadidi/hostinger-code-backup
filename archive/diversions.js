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
// مصدر التحويلة: طلب من العميل أو بلاغ من السائق — الاتنين بيدخلوا نفس المسار
const SOURCE = { CLIENT: 'client', DRIVER: 'driver' };
// مراجعة السعر على النقلة: بتتفتح أول ما التحويلة تتفتح، وبتتقفل عند التنفيذ
const REVIEW = { OPEN: 'مراجعة سعر', CLOSED: 'مقفولة' };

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
      source TEXT NOT NULL DEFAULT 'client',
      reporter TEXT,
      old_distance_km REAL, new_distance_km REAL, delta_km REAL,
      review_state TEXT NOT NULL DEFAULT 'مراجعة سعر',
      review_closed_at TEXT,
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
    db.exec('CREATE INDEX IF NOT EXISTS ix_div_review ON trip_diversions(review_state, status)');
    // أعمدة اتضافت بعد أول نسخة من الجدول (2657-style): CREATE TABLE IF NOT EXISTS مبيكملش جدول موجود
    const want = [
      ['source', "TEXT NOT NULL DEFAULT 'client'"], ['reporter', 'TEXT'],
      ['old_distance_km', 'REAL'], ['new_distance_km', 'REAL'], ['delta_km', 'REAL'],
      ['review_state', "TEXT NOT NULL DEFAULT 'مراجعة سعر'"], ['review_closed_at', 'TEXT'],
    ];
    try {
      const have = new Set(db.prepare("SELECT name FROM pragma_table_info('trip_diversions')").all().map((r) => r.name));
      for (const pair of want) if (!have.has(pair[0])) db.exec('ALTER TABLE trip_diversions ADD COLUMN ' + pair[0] + ' ' + pair[1]);
    } catch (e) { /* الجدول اتولد كامل */ }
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

  // ---------- ١) فتح تحويلة — من العميل أو من بلاغ السائق ----------
  // نفس الكيان ونفس المسار للاتنين: المصدر بيتسجل (source) ومين بلّغ (reporter)،
  // والسبب والتوقيت، والمسافة قبل/بعد. وأول ما تتفتح، النقلة بتتحوّل لـ«مراجعة سعر».
  function openDiversion(party, input, by, source, action) {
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
    const reporter = txt(b.reporter);
    if (source === SOURCE.DRIVER && !reporter) throw fail(400, 'بلاغ السائق محتاج اسم السائق أو كوده');
    const open = db.prepare('SELECT id FROM trip_diversions WHERE op_code=? AND status IN (?,?,?) LIMIT 1')
      .get(op, OPEN[0], OPEN[1], OPEN[2]);
    if (open) throw fail(409, 'فيه طلب تحويل مفتوح على النقلة دي (#' + open.id + ')');
    const oldKm = b.old_distance_km != null ? Number(b.old_distance_km) : null;
    const newKm = b.new_distance_km != null ? Number(b.new_distance_km) : null;
    if (oldKm != null && !(oldKm >= 0)) throw fail(400, 'المسافة القديمة مش سليمة');
    if (newKm != null && !(newKm >= 0)) throw fail(400, 'المسافة الجديدة مش سليمة');
    const at = now();
    const info = db.prepare(`INSERT INTO trip_diversions
      (op_code,party_code,from_place,to_place,new_from,new_to,reason,source,reporter,
       old_distance_km,new_distance_km,delta_km,review_state,cur,status,requested_by,requested_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(op, pcode, txt(b.from_place) || null, oldTo || null, txt(b.new_from) || null, newTo, reason,
        source, reporter || null, oldKm, newKm,
        (oldKm != null && newKm != null) ? r2(newKm - oldKm) : null,
        REVIEW.OPEN, txt(b.cur) || 'EGP', STATUS.REQUESTED, by || null, at, at);
    const id = Number(info.lastInsertRowid);
    audit(by || null, action, 'trip_diversions', String(id), { op_code: op, new_to: newTo, source, reporter: reporter || null });
    return view(rowOf(pcode, id));
  }

  function request(party, input, by) {
    return openDiversion(party, input, by, SOURCE.CLIENT, 'diversion_request');
  }

  // ---------- ٣) بلاغ السائق ----------
  // السائق بيبلّغ من الطريق (طريق مقفول · كمين · تغيير تفريغ). البلاغ بيدخل نفس المسار:
  // تسعير ديزل ← موافقة العميل على السعر ← تنفيذ. السائق ما بيسعّرش وما بيعتمدش.
  function driverReport(party, input, by) {
    return openDiversion(party, input, by, SOURCE.DRIVER, 'diversion_driver_report');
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
    db.prepare('UPDATE trip_diversions SET status=?, applied_by=?, applied_at=?, review_state=?, review_closed_at=?, updated_at=? WHERE id=? AND party_code=? AND status=?')
      .run(STATUS.APPLIED, by || null, at, REVIEW.CLOSED, at, at, r.id, String(party), STATUS.APPROVED);
    audit(by || null, 'diversion_apply', 'trip_diversions', String(r.id), { new_to: r.new_to, approved_price: r2(r.approved_price) });
    return { ok: true, diversion: view(rowOf(party, r.id)), trip_changes: {
      to_place: r.new_to,
      from_place: r.new_from || r.from_place || null,
      distance_km: r.new_distance_km == null ? null : r2(r.new_distance_km),
      delta_km: r.delta_km == null ? null : r2(r.delta_km),
    } };
  }

  // ---------- مراجعة السعر ----------
  // كل تحويلة مفتوحة النقلة بتاعتها في «مراجعة سعر» لحد ما تتنفذ أو تترفض.
  function reviewQueue(filter) {
    const f = filter || {};
    let sql = "SELECT * FROM trip_diversions WHERE review_state=? AND status IN (?,?,?)";
    const args = [REVIEW.OPEN, OPEN[0], OPEN[1], OPEN[2]];
    if (f.source) { sql += ' AND source=?'; args.push(String(f.source)); }
    sql += ' ORDER BY id ASC LIMIT 200';
    return db.prepare(sql).all(...args).map((r) => {
      const v = view(r);
      return { id: v.id, op_code: v.op_code, party_code: v.party_code, source: v.source, reporter: v.reporter,
        new_to: v.new_to, reason: v.reason, status: v.status, review_state: v.review_state,
        old_price: v.old_price, new_price: v.new_price, delta: v.delta, delta_km: v.delta_km, requested_at: v.requested_at };
    });
  }

  // حالة مراجعة السعر لنقلة: مفتوحة (وفيها التحويلة) ولا مقفولة
  function reviewOf(opCode) {
    const op = txt(opCode);
    const open = db.prepare('SELECT * FROM trip_diversions WHERE op_code=? AND review_state=? AND status IN (?,?,?) ORDER BY id DESC LIMIT 1')
      .get(op, REVIEW.OPEN, OPEN[0], OPEN[1], OPEN[2]);
    if (open) return { op_code: op, review_state: REVIEW.OPEN, diversion: view(open) };
    const last = db.prepare('SELECT * FROM trip_diversions WHERE op_code=? ORDER BY id DESC LIMIT 1').get(op);
    return { op_code: op, review_state: last ? last.review_state : null, diversion: last ? view(last) : null };
  }

  return {
    ensure, view, list, rowOf, rowOrThrow,
    request, driverReport, price, approve, reject, apply,
    reviewQueue, reviewOf,
    STATUS, OPEN, SOURCE, REVIEW,
  };
}

let _real = null;
function real() {
  if (_real) return _real;
  const D = require('../db');
  _real = create({
    db: D.db,
    now: () => D.now(),
    audit: (by, action, entity, id, detail) => { try { D.audit(by, action, entity, id, detail); } catch (e) { try { require('../procsafe').note('swallowed_write', e, { where: 'diversions.js:audit' }); } catch (x) {} } },
  });
  return _real;
}

module.exports = { create, get: () => real(), ensure: () => real().ensure(), STATUS, SOURCE, REVIEW };
