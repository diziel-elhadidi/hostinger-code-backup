// 2026-12-13: دورة النقلة من ناحية الشريك — قبول/رفض، إثبات تسليم، إقفال. التيست بس.
// القاعدة: أول إثبات تسليم (سواق أو شريك) بيقفل النقلة؛ التاني بيشوفها مقفولة ومين رفعها وامتى.
const D = require('./db');
const iso = (ms) => new Date(ms || Date.now()).toISOString();
const HOURS48 = 48 * 3600 * 1000;

function ensure() {
  const cols = ['closed_by TEXT', 'closed_at TEXT', 'proof_doc_id INTEGER', 'proof_by_role TEXT', 'proof_at TEXT', 'proof_source TEXT', 'dispute_open INTEGER DEFAULT 0', 'dispute_deadline TEXT'];
  for (const c of cols) { try { D.db.exec('ALTER TABLE operations ADD COLUMN ' + c); } catch (e) { /* موجود */ } }
  try { D.db.exec("CREATE TABLE IF NOT EXISTS shipment_events(id INTEGER PRIMARY KEY AUTOINCREMENT, op_code TEXT, at TEXT, kind TEXT, by_role TEXT, by_user TEXT, doc_id INTEGER, note TEXT, source TEXT)"); } catch (e) {}
  for (const c of ['truck TEXT', 'driver TEXT']) { try { D.db.exec('ALTER TABLE shipment_events ADD COLUMN ' + c); } catch (e) { /* موجود */ } }
}

function state(opCode) {
  ensure();
  const r = D.db.prepare('SELECT closed_by, closed_at, proof_doc_id, proof_by_role, proof_at, proof_source, dispute_open, dispute_deadline FROM operations WHERE code=?').get(String(opCode)) || {};
  const dl = r.dispute_deadline || (r.closed_at ? iso(Date.parse(r.closed_at) + HOURS48) : null);
  return {
    proof_by: r.proof_by_role || null, proof_at: r.proof_at || null, proof_source: r.proof_source || null, proof_doc_id: r.proof_doc_id || null,
    closed_by: r.closed_by || null, closed_at: r.closed_at || null,
    dispute_open: !!r.dispute_open, dispute_deadline: dl
  };
}

function event(opCode, kind, byRole, byUser, docId, note, source) {
  ensure();
  let tk = null, dv = null;
  try { const o = D.db.prepare('SELECT truck, driver FROM operations WHERE code=?').get(String(opCode)); if (o) { tk = o.truck || null; dv = o.driver || null; } } catch (e) { tk = null; dv = null; }
  try { D.db.prepare('INSERT INTO shipment_events(op_code,at,kind,by_role,by_user,doc_id,note,source,truck,driver) VALUES(?,?,?,?,?,?,?,?,?,?)').run(String(opCode), iso(), kind, byRole || '', byUser || '', docId || null, String(note || '').slice(0, 300), source || '', tk, dv); } catch (e) { /* السجل ما يوقّعش العملية */ }
}
// قراءة السجل: للرحلة، أو للعربية، أو للسواق. العربية والسواق بيتختموا وقت الحدث نفسه،
// فإن تغيّر سائق الرحلة بعد ذلك يبقى الحدث القديم منسوبًا لمن كان وقتها.
function listFor(q) {
  ensure();
  const w = [], v = [];
  if (q && q.op) { w.push('op_code=?'); v.push(String(q.op)); }
  if (q && q.truck) { w.push('truck=?'); v.push(String(q.truck)); }
  if (q && q.driver) { w.push('driver=?'); v.push(String(q.driver)); }
  if (!w.length) return [];
  const lim = Math.min(200, Math.max(1, +(q && q.limit) || 50));
  try { return D.db.prepare('SELECT op_code, at, kind, by_role, by_user, note, source, truck, driver FROM shipment_events WHERE ' + w.join(' AND ') + ' ORDER BY id DESC LIMIT ' + lim).all(...v); } catch (e) { return []; }
}

//   ١) قبول/رفض — يجب أن تكون النقلة مسندة لهذا الشريك (الفلاتر تحدث قبل النداء في portal.js)
function accept(op, byRole, byUser, ok, reason) {
  ensure();
  if (!ok && String(reason || '').trim().length < 3) throw Object.assign(new Error('اكتب سبب الرفض'), { status: 400 });
  const st = state(op.code);
  if (st.closed_at) throw Object.assign(new Error('النقلة مقفولة — اترفع لها إثبات تسليم'), { status: 409 });
  if (ok) {
    if (op.status && op.status !== 'جديدة' && op.status !== 'مقبولة من المورد') throw Object.assign(new Error('النقلة ليست في حالة تسمح بالقبول (' + op.status + ')'), { status: 409 });
    D.update('operations', op.code, { status: 'جاري التنفيذ' }, byUser);
  } else {
    D.update('operations', op.code, { status: 'مرفوضة من المورد', reason: String(reason).slice(0, 300) }, byUser);
  }
  event(op.code, ok ? 'accept' : 'reject', byRole, byUser, null, reason, 'partner-web');
  return { ok: true, status: ok ? 'جاري التنفيذ' : 'مرفوضة من المورد' };
}

// ٢) إثبات التسليم — الملف يتخزن في مكانه (attachments) والقاعدة بتشيل المعرّف بس
// SIGN-POD-NOT-LINKED-TO-CLOSE (٢ يناير ٢٠٢٧): نفس الآلية بقت تخدم السواق والمستلم كمان — مش البورتال بس.
//   الوسيطين الجداد (اختياريين) بيحددوا نوع المرفق ومصدر الإثبات؛ الافتراضي زي ما كان بالحرف.
function pod(op, byRole, byUser, body, storeUpload, audit, kind, source) {
  ensure();
  const st = state(op.code);
  if (st.closed_at) return { ok: false, locked: true, closed_by: st.closed_by, closed_at: st.closed_at, proof_by: st.proof_by, proof_at: st.proof_at };
  const f = storeUpload(body.name, body.data);
  const _kind = String(kind || 'pod_partner'); const _src = String(source || 'partner-web');
  const ins = D.db.prepare("INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,note,created_at,created_by) VALUES('operations',?,?,?,?,?,?,?,?,?)")
    .run(op.code, _kind, f.name, f.mime, f.size, f.stored, String(body.note || '').slice(0, 300), iso(), byUser || '');
  const docId = ins.lastInsertRowid;
  const now = iso();
  D.db.prepare('UPDATE operations SET proof_doc_id=?, proof_by_role=?, proof_at=?, proof_source=?, closed_by=?, closed_at=?, dispute_deadline=? WHERE code=?')
    .run(docId, byRole, now, _src, byRole + ':' + (byUser || ''), now, iso(Date.now() + HOURS48), op.code);
  try { D.audit(byUser, 'field_diff', 'operations', op.code, { fields: [{ f: 'proof_doc_id', before: '', after: String(docId), kind: 'text' }, { f: 'closed_by', before: '', after: byRole, kind: 'text' }], reason: String(body.note || ''), task_ref: (D.reqCtx.getStore() || {}).task_ref || null }); } catch (e) {}
  event(op.code, 'pod', byRole, byUser, docId, body.note, _src);
  return { ok: true, doc: docId, closed_by: byRole, closed_at: now, dispute_deadline: iso(Date.now() + HOURS48) };
}

// ٢-ب) ربط إثبات **موجود** بالقفل — SIGN-RECV-NOT-LINKED-TO-CLOSE (٢ يناير ٢٠٢٧)
//   المستلم بيسجل استلامه من لينك عام (مفيش مستخدم مسجل وممكن مفيش صورة)، فمش ينفع نستدعي pod()
//   اللي بيخزّن ملف جديد ويعمل مرفق تاني. الدالة دي بتاخد معرّف المرفق اللي اتكتب بالفعل وبتقفل بيه
//   بنفس أعمدة القفل ونفس سطر التدقيق والحدث — مسار واحد للحقيقة، مصدرين للنداء.
function linkProof(opCode, byRole, byUser, docId, note, source) {
  ensure();
  const code = String((opCode && opCode.code) || opCode || '');
  const st = state(code);
  if (st.closed_at) return { ok: false, locked: true, closed_by: st.closed_by, closed_at: st.closed_at };
  if (!docId) return { ok: false, need_doc: true };
  const now = iso(); const _src = String(source || 'partner-web');
  D.db.prepare('UPDATE operations SET proof_doc_id=?, proof_by_role=?, proof_at=?, proof_source=?, closed_by=?, closed_at=?, dispute_deadline=? WHERE code=?')
    .run(docId, byRole, now, _src, byRole + ':' + (byUser || ''), now, iso(Date.now() + HOURS48), code);
  try { D.audit(byUser, 'field_diff', 'operations', code, { fields: [{ f: 'proof_doc_id', before: '', after: String(docId), kind: 'text' }, { f: 'closed_by', before: '', after: byRole, kind: 'text' }], reason: String(note || '') }); } catch (e) { }
  event(code, 'pod', byRole, byUser, docId, note, _src);
  return { ok: true, doc: docId, closed_by: byRole, closed_at: now, dispute_deadline: iso(Date.now() + HOURS48) };
}

//   ٣) إقفال الشريك — يقبل فقط إن كان هو من رفع الإثبات أو لا إثبات من أحد آخر
// CLOSE-ON-READ-RETRO (٢ يناير ٢٠٢٧): نافذة النزاع للنقلة القديمة تتحسب من **وقت التسليم الفعلي**
// مش من لحظة الإقفال — وإلا نقلة اتسلمت من ٣ شهور تفتح نزاع من النهاردة.
// الوقت من op_stage_events (مرحلة ١٥ = التسليم) وإلا proof_at. مش من now ومش من updated_at.
function deliveredAtOf(code) {
  try { const r = D.db.prepare('SELECT MAX(event_at) e FROM op_stage_events WHERE op=? AND stage=15').get(String(code)); if (r && r.e) return String(r.e); } catch (e) { }
  try { const r = D.db.prepare('SELECT proof_at FROM operations WHERE code=?').get(String(code)); if (r && r.proof_at) return String(r.proof_at); } catch (e) { }
  return null;
}
// retro=false ⇒ الإقفال الحيّ زي ما هو بالحرف (now + ٤٨).
// retro=true ⇒ التسليم + ٤٨ · ولو الوقت مش معروف ⇒ null (نافذة مقفولة — الأمان في اتجاه محمد).
function deadlineFor(code, retro) {
  if (!retro) return iso(Date.now() + HOURS48);
  const d = deliveredAtOf(code);
  const t = d ? Date.parse(d) : NaN;
  if (!isFinite(t)) return null;
  return iso(t + HOURS48);
}
function close(op, byRole, byUser, docId, note, opts) { const _o = opts || {};
  ensure();
  const st = state(op.code);
  if (st.closed_at && st.closed_by && !String(st.closed_by).startsWith(byRole)) return { ok: false, locked: true, closed_by: st.closed_by, closed_at: st.closed_at };
  // TRIP-NEVER-CLOSES-ON-OFFICE-POD (٢ يناير ٢٠٢٧): البوابة (portal.js:3333/3355) كانت بتبعت pod_doc_id
  //   والدالة بتتجاهله خالص وبتشترط proof_doc_id، واللي بيتكتب من pflow.pod أو linkProof بس. يعني POD
  //   مرفوع من المكتب = مرفق موجود ومحدش شايفه ⇒ النقلة عمرها ما تتقفل، والفاتورة بترفض بـINVOICE_TRIP_NOT_CLOSED
  //   (invoices.js:841 بتشترط closed_at). الإصلاح: لو proof_doc_id فاضي والمستند اللي جاي موجود ومربوط
  //   **بنفس النقلة**، نتبنّاه ونقفل. مسار pflow.pod وlinkProof زي ما هما، والقرار:
  //   مستند مش على النقلة دي = مرفوض (مش بنقفل نقلة بمرفق نقلة تانية).
  let adopt = null;
  if (!st.proof_doc_id && docId != null && String(docId).trim() !== '') {
    const n = Number(docId);
    if (Number.isInteger(n) && n > 0) {
      try { adopt = D.db.prepare("SELECT id FROM attachments WHERE id=? AND entity='operations' AND ref_code=?").get(n, op.code) || null; } catch (e) { adopt = null; }
    }
  }
  if (!st.proof_doc_id && !adopt) return { ok: false, need_pod: true };
  const now = iso();
  const _dl = deadlineFor(op.code, !!_o.retro);   // CLOSE-ON-READ-RETRO: القديمة من وقت التسليم
  const _doc = st.proof_doc_id || adopt.id;
  if (adopt) {
    D.db.prepare('UPDATE operations SET proof_doc_id=?, proof_by_role=?, proof_at=?, proof_source=? WHERE code=?').run(adopt.id, byRole, now, 'close-adopted-pod', op.code);
    try { D.audit(byUser, 'pod_adopted_on_close', 'operations', op.code, { doc: adopt.id, role: byRole }); } catch (e) {}
  }
  D.db.prepare('UPDATE operations SET closed_by=?, closed_at=COALESCE(closed_at,?), dispute_deadline=COALESCE(dispute_deadline,?) WHERE code=?').run(byRole + ':' + (byUser || ''), now, _dl, op.code);
  event(op.code, 'close', byRole, byUser, _doc, note, 'partner-web');
  return { ok: true, status: op.status, proof_doc_id: _doc, adopted: !!adopt };
}

// BACKFILL-CLOSED-AT (٢ يناير ٢٠٢٧، قرار main): الإقفال حالة مش حدث لحظة.
const POD_KINDS = ['إثبات تسليم (POD)', 'pod', 'pod_partner', 'إثبات تسليم'];
function podDocOf(opCode) {
  try { const r = D.db.prepare("SELECT id FROM attachments WHERE entity='operations' AND ref_code=? AND kind IN ('" + POD_KINDS.join("','") + "') ORDER BY id DESC LIMIT 1").get(String(opCode || '')); return r ? r.id : null; } catch (e) { return null; }
}
function ensureClosed(opCode, byUser, opts) {
  const o = opts || {};
  const code = String(opCode || '').trim(); if (!code) return null;
  const row = (() => { try { return D.db.prepare('SELECT code, status, closed_at FROM operations WHERE code=?').get(code); } catch (e) { return null; } })();
  if (!row) return null;
  if (row.closed_at) return { ok: true, already: true, closed_at: row.closed_at };
  if (!o.delivered && String(row.status || '') !== 'تم التسليم') return null;
  const doc = podDocOf(code);
  if (!doc) return null;
  try { return close({ code: code }, 'operations', byUser || 'system', doc, 'إقفال تلقائي — إثبات تسليم موجود', { retro: true }); }
  catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'pflow.ensureClosed' }); } catch (x) {} return null; }
}
function backfillCount() {
  try {
    const rows = D.db.prepare("SELECT code FROM operations WHERE COALESCE(status,'')='تم التسليم' AND COALESCE(closed_at,'')=''").all();
    let withPod = 0; for (const r of rows) if (podDocOf(r.code)) withPod++;
    return { delivered_open: rows.length, with_pod: withPod, without_pod: rows.length - withPod };
  } catch (e) { return { delivered_open: 0, with_pod: 0, without_pod: 0, error: String((e && e.message) || e) }; }
}
module.exports = { ensure, state, accept, pod, linkProof, close, event, listFor, ensureClosed, backfillCount, podDocOf, deliveredAtOf, deadlineFor };
