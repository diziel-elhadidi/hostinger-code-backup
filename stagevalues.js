'use strict';
// ============================================================================
// stagevalues.js — قيم مراحل النقلة (بند TRIP-STAGES-WITH-VALUES)
//   شريط المراحل (جاري التنفيذ · تم التحميل · في الطريق · تم التسليم) كان بيعرض
//   حالة بس. المطلوب: قيمة على كل مرحلة، وتقدير النولون وقيمة البضاعة على النقلة.
//
//   اللي بيتخزن (كله قيمة معلنة، مفيش حساب فلوس هنا — ده بتاع المالية):
//     - قيمة البضاعة المعلنة على النقلة (goods_value) + عملتها + مين وإمتى.
//     - تقدير النولون على النقلة (freight_estimate) + مين وإمتى.
//     - قيمة لكل مرحلة من التلاتة (استلام العهدة · استلام البضاعة · تسليم البضاعة)
//       بسجل append-friendly: قيمة واحدة لكل مرحلة، بتتعدل قبل التسليم بس.
//
//   قواعد ثابتة:
//     ١) القيم مش بتتقبل سالبة، ومفيش قيمة من غير رقم.
//     ٢) بعد «تم التسليم» القيم بتتقفل — تعديل قيمة بضاعة بعد التسليم بيغيّر معنى العهدة.
//     ٣) كل كتابة بتتسجل في التدقيق بالقيمة القديمة والجديدة.
//     ٤) الشريط بيرجّع القيم التراكمية لكل حالة: القيمة اللي معروفة لحد الحالة دي.
// ============================================================================

const STAGES = ['استلام العهدة', 'استلام البضاعة', 'تسليم البضاعة'];
const STRIP = ['جاري التنفيذ', 'تم التحميل', 'في الطريق', 'تم التسليم'];
const DELIVERED = 'تم التسليم';
// المرحلة بتظهر على الشريط من الحالة دي ورايح (تراكمي — القيمة معروفة وبتفضل معروضة)
const STATE_STAGES = {
  'جاري التنفيذ': [],
  'تم التحميل': ['استلام العهدة', 'استلام البضاعة'],
  'في الطريق': ['استلام العهدة', 'استلام البضاعة'],
  'تم التسليم': ['استلام العهدة', 'استلام البضاعة', 'تسليم البضاعة'],
};
const CUR_DEFAULT = 'EGP';

function create(o) {
  const opts = o || {};
  if (!opts.db) throw new Error('stagevalues: db مطلوب');
  const db = opts.db;
  const now = typeof opts.now === 'function' ? opts.now : () => new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  const audit = typeof opts.audit === 'function' ? opts.audit : () => {};

  const fail = (status, message, code) => { const e = new Error(message); e.status = status; if (code) e.code = code; return e; };
  const txt = (v) => (v == null ? '' : String(v).trim());
  const num = (v) => {
    if (v === '' || v == null) return null;
    const n = Number(v);
    if (!Number.isFinite(n)) return NaN;
    return Math.round(n * 100) / 100;
  };
  const NI = require('./numinput');   // أرقام عربية/فواصل — قراءة آمنة
  const money = (v) => NI.toMoney(v);

  let ready = false;
  function ensure() {
    if (ready) return;
    const cols = [
      ['goods_value', 'REAL'], ['goods_value_cur', 'TEXT'], ['goods_value_by', 'TEXT'], ['goods_value_at', 'TEXT'],
      ['freight_estimate', 'REAL'], ['freight_est_by', 'TEXT'], ['freight_est_at', 'TEXT'],
    ];
    try {
      const have = new Set(db.prepare('PRAGMA table_info(operations)').all().map((r) => r.name));
      for (const [c, t] of cols) if (!have.has(c)) db.exec('ALTER TABLE operations ADD COLUMN ' + c + ' ' + t);
    } catch (e) { /* الجدول لسه ما اتعملش — التيست بيعمله */ }
    db.exec(`CREATE TABLE IF NOT EXISTS trip_stage_values (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      operation TEXT NOT NULL,
      stage TEXT NOT NULL,
      value REAL NOT NULL,
      cur TEXT NOT NULL DEFAULT 'EGP',
      note TEXT,
      at TEXT NOT NULL,
      by TEXT
    )`);
    db.exec('CREATE UNIQUE INDEX IF NOT EXISTS ux_tsv_op_stage ON trip_stage_values(operation, stage)');
    db.exec('CREATE INDEX IF NOT EXISTS ix_tsv_op ON trip_stage_values(operation)');
    ready = true;
  }

  function opOf(code) {
    ensure();
    const c = txt(code);
    if (!c) throw fail(400, 'رقم النقلة مطلوب');
    const r = db.prepare('SELECT * FROM operations WHERE code=?').get(c);
    if (!r) throw fail(404, 'النقلة غير موجودة');
    return r;
  }
  const locked = (r) => txt(r.status) === DELIVERED;

  // ---------- قيمة البضاعة + تقدير النولون على النقلة ----------
  function declare(code, input, by) {
    const r = opOf(code);
    const b = input || {};
    if (locked(r)) throw fail(409, 'النقلة اتسلمت — قيمة البضاعة وتقدير النولون مقفولين بعد التسليم');
    const gRaw = b.goods_value, fRaw = b.freight_estimate;
    if (gRaw == null && fRaw == null) throw fail(400, 'مفيش قيمة جاية — قيمة البضاعة أو تقدير النولون مطلوبين');
    const cur = txt(b.cur) || txt(r.goods_value_cur) || CUR_DEFAULT;
    const at = now();
    const before = { goods_value: money(r.goods_value), freight_estimate: money(r.freight_estimate), cur: txt(r.goods_value_cur) || null };
    let gv = money(r.goods_value), fe = money(r.freight_estimate);
    if (gRaw != null) {
      gv = num(gRaw);
      if (Number.isNaN(gv)) throw fail(400, 'قيمة البضاعة مش رقم');
      if (gv < 0) throw fail(400, 'قيمة البضاعة مش سالبة');
    }
    if (fRaw != null) {
      fe = num(fRaw);
      if (Number.isNaN(fe)) throw fail(400, 'تقدير النولون مش رقم');
      if (fe < 0) throw fail(400, 'تقدير النولون مش سالب');
    }
    db.prepare(`UPDATE operations SET goods_value=?, goods_value_cur=?, goods_value_by=?, goods_value_at=?,
      freight_estimate=?, freight_est_by=?, freight_est_at=? WHERE code=?`)
      .run(gv, cur, by || null, at, fe, by || null, at, r.code);
    audit(by || null, 'trip_values_declare', 'operations', String(r.code), {
      before, after: { goods_value: gv, freight_estimate: fe, cur },
      goods_changed: gRaw != null, freight_changed: fRaw != null,
    });
    return get(r.code);
  }

  // ---------- قيمة لكل مرحلة ----------
  function setStage(code, stage, input, by) {
    const r = opOf(code);
    const s = txt(stage);
    if (!STAGES.includes(s)) throw fail(400, 'مرحلة مش معروفة «' + s + '» (المعروف: ' + STAGES.join(' · ') + ')');
    if (locked(r)) throw fail(409, 'النقلة اتسلمت — قيم المراحل مقفولة بعد التسليم');
    const b = input || {};
    const v = num(b.value);
    if (v === null) throw fail(400, 'قيمة المرحلة مطلوبة');
    if (Number.isNaN(v)) throw fail(400, 'قيمة المرحلة مش رقم');
    if (v < 0) throw fail(400, 'قيمة المرحلة مش سالبة');
    const cur = txt(b.cur) || CUR_DEFAULT;
    const at = now();
    const old = db.prepare('SELECT * FROM trip_stage_values WHERE operation=? AND stage=?').get(r.code, s);
    if (old) {
      db.prepare('UPDATE trip_stage_values SET value=?, cur=?, note=?, at=?, by=? WHERE id=?')
        .run(v, cur, txt(b.note) || null, at, by || null, old.id);
    } else {
      db.prepare('INSERT INTO trip_stage_values (operation,stage,value,cur,note,at,by) VALUES (?,?,?,?,?,?,?)')
        .run(r.code, s, v, cur, txt(b.note) || null, at, by || null);
    }
    audit(by || null, old ? 'trip_stage_value_change' : 'trip_stage_value_set', 'operations', String(r.code), {
      stage: s, before: old ? money(old.value) : null, after: v, cur,
    });
    return get(r.code);
  }

  // ---------- القراءة ----------
  function stagesOf(code) {
    ensure();
    return db.prepare('SELECT stage,value,cur,note,at,by FROM trip_stage_values WHERE operation=?').all(txt(code))
      .map((x) => ({ stage: x.stage, value: money(x.value), cur: x.cur, note: x.note, at: x.at, by: x.by }));
  }

  function get(code) {
    const r = opOf(code);
    const stages = stagesOf(r.code);
    const byStage = {};
    for (const s of STAGES) byStage[s] = null;
    for (const x of stages) byStage[x.stage] = x;
    const sum = money(stages.reduce((a, x) => a + Number(x.value || 0), 0));
    // سعر النقلة: operations.price لو موجود، وإلا client_price (اسم العمود الحقيقي في قاعدة الأوبس)
    const price = r.price != null ? money(r.price) : (r.client_price != null ? money(r.client_price) : null);
    return {
      operation: r.code,
      status: txt(r.status) || null,
      goods_value: money(r.goods_value),
      goods_value_cur: txt(r.goods_value_cur) || null,
      goods_value_at: r.goods_value_at || null,
      goods_value_by: r.goods_value_by || null,
      freight_estimate: money(r.freight_estimate),
      freight_est_at: r.freight_est_at || null,
      freight_est_by: r.freight_est_by || null,
      price,
      stages: byStage,
      stage_total: sum,
      // فرق مجموع المراحل عن سعر النقلة — معلومة للعرض، مفيش رفض هنا (الفلوس بتاعة المالية)
      stage_vs_price: price == null ? null : money(sum - Number(price)),
      complete: STAGES.every((s) => byStage[s]),
      locked: locked(r),
    };
  }

  // شريط المراحل بالقيم: كل حالة ومعاها القيم المعروفة لحد الحالة دي
  function strip(code) {
    const v = get(code);
    const states = STRIP.map((state, i) => {
      const allowed = STATE_STAGES[state] || [];
      const values = allowed.map((s) => v.stages[s]).filter(Boolean);
      return {
        state, index: i,
        current: v.status === state,
        passed: STRIP.indexOf(v.status) > i,
        values,
        total: money(values.reduce((a, x) => a + Number(x.value || 0), 0)),
      };
    });
    return {
      operation: v.operation, status: v.status, states,
      goods_value: v.goods_value, freight_estimate: v.freight_estimate,
      stage_total: v.stage_total, price: v.price, stage_vs_price: v.stage_vs_price,
      complete: v.complete, locked: v.locked,
    };
  }

  function relationOf(code) {
    ensure();
    try {
      return db.prepare('SELECT o.code, o.status, o.truck, f.client, t.agent FROM operations o LEFT JOIN offers f ON f.code=o.offer LEFT JOIN trucks t ON t.code=o.truck WHERE o.code=?').get(String(code || ''));
    } catch (e) { return null; }
  }
  function canSee(party, code) {
    const p = txt(party);
    if (!p) return false;
    const r = relationOf(code);
    if (!r) return false;
    return p === String(r.client || '') || p === String(r.agent || '');
  }
  function serve(p, method, c) {
    if (!p || p[1] !== 'trip') return false;
    const { party, b, send, forbid } = c || {};
    const code = String(p[2] || ''), act = String(p[3] || '');
    if (!code) return false;
    if (!canSee(party, code)) throw forbid('النقلة دي مش بتاعتك');
    if (method === 'GET' && act === 'stages') return send(c.res, 200, strip(code)), true;
    if (method === 'POST' && act === 'stage-value') return send(c.res, 200, setStage(code, (b && b.stage) || '', b || {}, party)), true;
    return false;
  }
  function serveStaff(p, method, c) {
    if (!p || p[0] !== 'trips') return false;
    const { isStaff, b, send } = c || {};
    if (!isStaff) throw Object.assign(new Error('قيم المراحل للستاف'), { status: 403 });
    const code = String(p[1] || ''), act = String(p[2] || '');
    if (!code) return false;
    if (method === 'GET' && act === 'stages') return send(c.res, 200, strip(code)), true;
    if (method === 'POST' && act === 'values') return send(c.res, 200, declare(code, b || {}, (c.u && c.u.username) || 'staff')), true;
    if (method === 'POST' && act === 'stage-value') return send(c.res, 200, setStage(code, (b && b.stage) || '', b || {}, (c.u && c.u.username) || 'staff')), true;
    return false;
  }

  return { ensure, declare, setStage, get, strip, stagesOf, serve, serveStaff, canSee, relationOf, STAGES: STAGES.slice(), STRIP: STRIP.slice() };
}

module.exports = { create, STAGES, STRIP, STATE_STAGES };
