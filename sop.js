'use strict';
// ============================================================================
// sop.js — إجراءات التشغيل المعيارية (SOP) ومتابعة الالتزام بيها
//   UJ-SOP-10 تقرير الالتزام بالإجراءات.
// الفكرة: كل إجراء = خطوات. الخطوة إما «تلقائية» بتتقري من بيانات النقلة نفسها (بوليصة · إثبات تسليم ·
// تحديد الميعاد · فاتورة عميل · فاتورة مورد · التسوية)، أو «يدوية» بتتعلّم من الشاشة. مفيش تقييم من غير دليل.
// مفيش أرقام في الكود: النِسب بتتحسب من البيانات، والمدد من الإعدادات لو احتجناها.
//
//   GET  /api/sop?month=YYYY-MM        الإجراءات + ملخص الالتزام
//   GET  /api/sop/compliance?month=     تقرير مفصّل لكل إجراء ولكل موظف أوبريشن
//   POST /api/sop/defs                 {code?, name, dept, steps:[{label,key}]}
//   POST /api/sop/steps                {sop, ref_code, step_no, done, note}  (الخطوات اليدوية)
// ============================================================================
let _x = null;
function setDb(x) { _x = x; return module.exports; }
function DB() {
  if (_x) return _x;
  const d = require('./db');
  _x = { db: d.db, getSettings: d.getSettings, setSetting: d.setSetting, noTest: d.noTest };
  try { ensure(); } catch (e) { console.error('sop.ensure', e.message); }
  return _x;
}

// الخطوات التلقائية المتاحة — كل واحدة بتتقري من عمود موجود في جدول النقلات
const AUTO = {
  bol: { label: 'بوليصة عميل صادرة', test: (o) => !!(o.client_bol_no || o.waybill_status === 'صادرة') },
  pod: { label: 'إثبات تسليم (POD)', test: (o) => !!(o.pod || o.paper_waybill_status === 'مستلم') },
  on_time: { label: 'تحديد «تمت في الميعاد؟»', test: (o) => o.on_time === 'نعم' || o.on_time === 'لا' },
  client_invoice: { label: 'فاتورة عميل صادرة', test: (o) => !!o.kinv },
  supplier_invoice: { label: 'فاتورة مورد مسجّلة', test: (o) => !!o.sinv },
  settled: { label: 'تسوية العميل مكتملة', test: (o) => !!(o.settled || o.settle_status === 'مسدد') }
};
const DEPTS = ['operations', 'sales', 'accountant', 'hr', 'data', 'it', 'admin', 'executive'];

function ensure() {
  const x = _x || DB();
  x.db.exec(`CREATE TABLE IF NOT EXISTS sop_defs (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, name TEXT NOT NULL, dept TEXT,
    steps TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, seeded INTEGER NOT NULL DEFAULT 0, by TEXT, at TEXT, updated_at TEXT)`);
  x.db.exec(`CREATE TABLE IF NOT EXISTS sop_steps (id INTEGER PRIMARY KEY AUTOINCREMENT, sop TEXT NOT NULL, ref_code TEXT NOT NULL, step_no INTEGER NOT NULL,
    done INTEGER NOT NULL DEFAULT 0, done_at TEXT, done_by TEXT, note TEXT, UNIQUE(sop, ref_code, step_no))`);
  // الإجراءات الافتراضية = نفس الحقائق اللي النظام أصلاً بيلزم بيها النقلة (مش اختراع إجراءات جديدة)
  if (!x.db.prepare('SELECT 1 FROM sop_defs LIMIT 1').get()) {
    const seed = [
      ['SOP-DELIVERY', 'تسليم نقلة موثّق', 'operations', [{ label: 'بوليصة عميل صادرة', key: 'bol' }, { label: 'إثبات تسليم (POD)', key: 'pod' }, { label: 'تحديد «تمت في الميعاد؟»', key: 'on_time' }]],
      ['SOP-BILLING', 'تحصيل مستندات النقلة', 'accountant', [{ label: 'فاتورة عميل صادرة', key: 'client_invoice' }, { label: 'فاتورة مورد مسجّلة', key: 'supplier_invoice' }, { label: 'تسوية العميل مكتملة', key: 'settled' }]]
    ];
    const st = x.db.prepare('INSERT INTO sop_defs(code,name,dept,steps,active,seeded,by,at,updated_at) VALUES(?,?,?,?,1,1,?,?,?)');
    const at = new Date().toISOString();
    for (const s of seed) st.run(s[0], s[1], s[2], JSON.stringify(s[3]), 'system', at, at);
  }
}

const N = (v) => { const n = +v; return Number.isFinite(n) ? n : 0; };
const pct = (a, b) => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);
const day = (v) => String(v || '').slice(0, 10);
function todayStr() { const d = new Date(); const p = (n) => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); }
function monthRange(m) {
  const mm = /^\d{4}-\d\d$/.test(String(m || '')) ? String(m) : todayStr().slice(0, 7);
  const y = +mm.slice(0, 4), mo = +mm.slice(5, 7);
  const last = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  return { month: mm, from: mm + '-01', to: mm + '-' + String(last).padStart(2, '0'), days: last };
}
function opsRows(from, to) {
  const x = DB();
  const w = x.noTest('operations', 'o');
  return x.db.prepare("SELECT o.* FROM operations o WHERE COALESCE(o.status,'') NOT IN ('ملغاة') AND COALESCE(NULLIF(o.delivery_date,''), o.start_date) >= ? AND COALESCE(NULLIF(o.delivery_date,''), o.start_date) <= ?" + w).all(from, to);
}
function defs() {
  const x = DB();
  return x.db.prepare('SELECT * FROM sop_defs ORDER BY id').all().map((d) => Object.assign({}, d, { steps: parseSteps(d.steps) }));
}
function parseSteps(s) { try { const a = JSON.parse(s); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
function saveDef(b, u) {
  const x = DB();
  const name = String(b.name || '').trim().slice(0, 160);
  if (!name) throw new Error('اكتب اسم الإجراء');
  const dept = DEPTS.includes(String(b.dept)) ? String(b.dept) : 'operations';
  const steps = (Array.isArray(b.steps) ? b.steps : []).slice(0, 30).map((s, i) => ({ label: String((s && s.label) || ('خطوة ' + (i + 1))).slice(0, 160), key: s && AUTO[String(s.key)] ? String(s.key) : null }));
  if (!steps.length) throw new Error('الإجراء لازم يكون فيه خطوة واحدة على الأقل');
  const code = String(b.code || '').trim().slice(0, 40) || ('SOP-' + Date.now().toString(36).toUpperCase());
  const at = new Date().toISOString();
  const ex = x.db.prepare('SELECT id FROM sop_defs WHERE code=?').get(code);
  if (ex) x.db.prepare('UPDATE sop_defs SET name=?, dept=?, steps=?, active=?, by=?, updated_at=? WHERE code=?').run(name, dept, JSON.stringify(steps), b.active === 0 ? 0 : 1, (u && (u.username || u.name)) || '', at, code);
  else x.db.prepare('INSERT INTO sop_defs(code,name,dept,steps,active,seeded,by,at,updated_at) VALUES(?,?,?,?,?,0,?,?,?)').run(code, name, dept, JSON.stringify(steps), b.active === 0 ? 0 : 1, (u && (u.username || u.name)) || '', at, at);
  return { ok: true, code, steps: steps.length };
}
function setStep(b, u) {
  const x = DB();
  const sop = String(b.sop || '').trim(), ref = String(b.ref_code || '').trim();
  const step = Math.round(+b.step_no);
  if (!sop || !ref || !(step >= 0)) throw new Error('بيانات الخطوة ناقصة');
  const done = b.done === false || b.done === 0 || b.done === '0' ? 0 : 1;
  x.db.prepare('INSERT INTO sop_steps(sop,ref_code,step_no,done,done_at,done_by,note) VALUES(?,?,?,?,?,?,?) ON CONFLICT(sop,ref_code,step_no) DO UPDATE SET done=excluded.done, done_at=excluded.done_at, done_by=excluded.done_by, note=excluded.note')
    .run(sop, ref, step, done, done ? new Date().toISOString() : null, (u && (u.username || u.name)) || '', String(b.note || '').slice(0, 500));
  return { ok: true, sop, ref_code: ref, step_no: step, done: !!done };
}
function manualMap(sop) {
  const x = DB();
  const m = new Map();
  try { for (const r of x.db.prepare('SELECT ref_code,step_no,done FROM sop_steps WHERE sop=?').all(sop)) m.set(r.ref_code + '|' + r.step_no, !!r.done); } catch (e) { }
  return m;
}
function evaluate(o, steps, manual, sop) {
  const missing = [];
  steps.forEach((s, i) => {
    let okStep;
    if (s.key && AUTO[s.key]) okStep = !!AUTO[s.key].test(o);
    else okStep = manual.get(String(o.code) + '|' + i) === true;
    if (!okStep) missing.push({ step: i, label: s.label, auto: !!s.key });
  });
  return missing;
}
function compliance(month) {
  const m = monthRange(month);
  const rows = opsRows(m.from, m.to);
  const list = defs().filter((d) => +d.active === 1);
  const out = list.map((d) => {
    const manual = manualMap(d.code);
    const perOp = rows.map((o) => ({ code: o.code, emp: o.ops_emp_name || '', client: o.client_name || '', missing: evaluate(o, d.steps, manual, d.code) }));
    const full = perOp.filter((x) => x.missing.length === 0);
    const stepMiss = d.steps.map((s, i) => ({ step: i, label: s.label, auto: !!s.key, missing: perOp.filter((x) => x.missing.some((y) => y.step === i)).length }));
    const byEmp = new Map();
    for (const x of perOp) { const k = x.emp || '—'; const e = byEmp.get(k) || { name: k, ops: 0, ok: 0 }; e.ops++; if (!x.missing.length) e.ok++; byEmp.set(k, e); }
    return {
      code: d.code, name: d.name, dept: d.dept, steps: d.steps.length, ops: perOp.length,
      compliant: full.length, pct: pct(full.length, perOp.length), steps_detail: stepMiss,
      by_employee: [...byEmp.values()].map((e) => ({ name: e.name, ops: e.ops, ok: e.ok, pct: pct(e.ok, e.ops) })).sort((a, b) => b.ops - a.ops),
      breaches: perOp.filter((x) => x.missing.length).slice(0, 30)
    };
  });
  const totalOps = rows.length;
  const weighted = out.length && totalOps ? Math.round((out.reduce((a, r) => a + (r.pct || 0), 0) / out.length) * 10) / 10 : null;
  return { month: m.month, ops: totalOps, sops: out.length, overall_pct: weighted, rows: out };
}
function summary(month) {
  const c = compliance(month);
  return { month: c.month, ops: c.ops, sops: c.sops, overall_pct: c.overall_pct, defs: defs().map((d) => ({ code: d.code, name: d.name, dept: d.dept, steps: d.steps.length, active: !!d.active, seeded: !!d.seeded })), rows: c.rows.map((r) => ({ code: r.code, name: r.name, pct: r.pct, compliant: r.compliant, ops: r.ops })) };
}

const READ_ROLES = ['admin', 'executive', 'sales', 'operations', 'accountant', 'data'];
function isReader(u) { if (!u) return false; if (READ_ROLES.includes(u.role)) return true; try { return ['sales_mgr', 'ops_mgr', 'acc_mgr', 'fleet_mgr', 'partner_owner'].includes(require('./roles').fullRole(u)); } catch (e) { return false; } }
const isBoss = (u) => !!u && (u.role === 'admin' || u.role === 'executive');
async function route(ctx) {
  const { req, res, url, p, method, u, send, readBody, forbid, bad } = ctx;
  if (p[0] !== 'sop') return false;
  if (!isReader(u)) throw forbid('تقارير الإجراءات للإدارة والأقسام المسؤولة بس');
  const q = url.searchParams;
  const guard = (fn) => { try { return fn(); } catch (e) { throw bad(e.message || 'خطأ'); } };
  if (method === 'GET' && p.length === 1) { send(res, 200, summary(q.get('month'))); return true; }
  if (method === 'GET' && p[1] === 'compliance') { send(res, 200, compliance(q.get('month'))); return true; }
  if (method === 'GET' && p[1] === 'defs') { send(res, 200, { rows: defs(), auto_keys: Object.keys(AUTO).map((k) => ({ key: k, label: AUTO[k].label })) }); return true; }
  if (method === 'POST' && p[1] === 'defs') { if (!isBoss(u) && u.role !== 'operations') throw forbid('تعريف الإجراءات للإدارة أو الأوبريشن'); const b = await readBody(req); send(res, 200, guard(() => saveDef(b, u))); return true; }
  if (method === 'POST' && p[1] === 'steps') { const b = await readBody(req); send(res, 200, guard(() => setStep(b, u))); return true; }
  return false;
}
module.exports = { setDb, ensure, defs, saveDef, setStep, compliance, summary, route, AUTO };
