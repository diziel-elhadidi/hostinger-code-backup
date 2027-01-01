'use strict';
// invprospects.js — UJ-INV-3 «المستثمر المحتمل» (WP-28 ملف المستثمرين)
// سجل المستثمرين المحتملين: مين · جه منين · في أنهي مرحلة · مين مسؤول · الخطوة الجاية إمتى.
// المرحلة من قايمة ثابتة، والانتقال بيتم للأمام مرحلة مرحلة (مفيش قفز ولا رجوع من غير سبب).
//   GET  /api/investor-prospects              { rows }
//   POST /api/investor-prospects              { name, contact, source?, stage? }
//   POST /api/investor-prospects/:code/stage  { stage, reason? }
const D = require('./db');
const STAGES = ['تم التعريف', 'اجتماع أول', 'العناية الواجبة', 'شروط مبدئية', 'اتفاق', 'مرفوض'];
const err = (m) => { const e = new Error(m); e.status = 400; return e; };
const nf = (m) => { const e = new Error(m); e.status = 404; return e; };

let _ready = false;
function ensure() {
  if (_ready) return true;
  D.db.exec(`CREATE TABLE IF NOT EXISTS inv_prospects(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL, contact TEXT, source TEXT,
    stage TEXT NOT NULL DEFAULT 'تم التعريف',
    owner TEXT, next_at TEXT, notes TEXT,
    created_at TEXT, created_by TEXT, updated_at TEXT, updated_by TEXT)`);
  _ready = true;
  return true;
}
const rowOf = (code) => { ensure(); try { return D.db.prepare('SELECT * FROM inv_prospects WHERE code=?').get(String(code || '')) || null; } catch (e) { return null; } };
function list() { ensure(); try { return D.db.prepare('SELECT * FROM inv_prospects ORDER BY id DESC').all(); } catch (e) { return []; } }
function nextCode() { ensure(); const n = list().length + 1; return 'INV-' + String(n).padStart(3, '0'); }
function create(body, u) {
  ensure();
  const name = String((body && body.name) || '').trim().slice(0, 160);
  if (!name) throw err('اسم المستثمر المحتمل مطلوب');
  const contact = String((body && body.contact) || '').trim().slice(0, 160);
  if (!contact) throw err('بيانات التواصل مطلوبة — مستثمر من غير تواصل مش سجل');
  const stage = String((body && body.stage) || STAGES[0]);
  if (STAGES.indexOf(stage) < 0) throw err('مرحلة غير معروفة — المتاح: ' + STAGES.join(' · '));
  const at = D.now(), by = (u && u.username) || 'system';
  let code = nextCode();
  while (rowOf(code)) code = 'INV-' + String(Number(code.slice(4)) + 1).padStart(3, '0');
  const id = Number(D.db.prepare('INSERT INTO inv_prospects(code,name,contact,source,stage,owner,next_at,notes,created_at,created_by) VALUES(?,?,?,?,?,?,?,?,?,?)')
    .run(code, name, contact, String((body && body.source) || '').slice(0, 120) || null, stage, String((body && body.owner) || by).slice(0, 80), String((body && body.next_at) || '').slice(0, 10) || null, String((body && body.notes) || '').slice(0, 500) || null, at, by).lastInsertRowid);
  try { D.audit(by, 'inv_prospect_create', 'inv_prospects', code, { name }); } catch (e) { }
  return { ok: true, id, code, name, stage };
}
function setStage(code, body, u) {
  ensure();
  const r = rowOf(code); if (!r) throw nf('المستثمر المحتمل غير موجود');
  const to = String((body && body.stage) || '');
  if (STAGES.indexOf(to) < 0) throw err('مرحلة غير معروفة — المتاح: ' + STAGES.join(' · '));
  const from = STAGES.indexOf(r.stage), toI = STAGES.indexOf(to);
  if (toI === from) return { ok: true, code: r.code, stage: r.stage, unchanged: true };
  const forward = toI === from + 1;
  const reject = to === 'مرفوض';
  const reason = String((body && body.reason) || '').trim();
  if (!forward && !reject && !reason) throw err('الانتقال من «' + r.stage + '» لـ«' + to + '» يجب أن كتابة سبب');
  const at = D.now(), by = (u && u.username) || 'system';
  D.db.prepare('UPDATE inv_prospects SET stage=?,updated_at=?,updated_by=?,notes=? WHERE id=?')
    .run(to, at, by, reason ? (String(r.notes || '') + ' | ' + r.stage + ' → ' + to + ': ' + reason).slice(0, 900) : r.notes, r.id);
  try { D.audit(by, 'inv_prospect_stage', 'inv_prospects', r.code, { from: r.stage, to, reason: reason || null }); } catch (e) { }
  return { ok: true, code: r.code, from: r.stage, stage: to };
}
async function route(ctx) {
  const { p, method, u, send, readBody } = ctx;
  if (!p || p[0] !== 'investor-prospects') return false;
  if (!u) throw forbidLogin();
  if (method === 'GET' && p[1]) { const r = rowOf(p[1]); if (!r) throw nf('المستثمر المحتمل غير موجود'); send(ctx.res, 200, r); return true; }
  if (method === 'GET') { send(ctx.res, 200, { rows: list(), stages: STAGES }); return true; }
  if (method === 'POST' && p[1] && p[2] === 'stage') { const b = await readBody(ctx.req, 8192); send(ctx.res, 200, setStage(p[1], b, u)); return true; }
  if (method === 'POST') { const b = await readBody(ctx.req, 8192); send(ctx.res, 200, create(b, u)); return true; }
  return false;
}
function forbidLogin() { const e = new Error('يتطلب تسجيل الدخول'); e.status = 403; return e; }
module.exports = { ensure, list, rowOf, create, setStage, route, STAGES };
