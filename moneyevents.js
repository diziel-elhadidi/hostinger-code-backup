'use strict';
// moneyevents.js — UJ-MONEY-EV-01 (قرار main 2026-12-22: الخيار «ب» — جدول أحداث فلوس مستقل).
// ليه مش مرحلة؟ التسوية وqty_review وc_vat مش مراحل نقل، وحشرهم في مراحل الرحلة (١٤/١٥) بيخرّب
// نموذج المراحل؛ والتدقيق لوحده مش بيرد على «إيه اللي غيّر فلوس العملية دي وامتى».
// القاعدة: الجدول **بيسجّل بس** — مفيش أي حساب أو معادلة أو مبلغ بيتغيّر هنا.
// كل صف بيتكتب جوه نفس الـD.tx اللي بيغيّر الفلوس: لو الـtx رجع، مفيش حدث.
const D = require('./db');

let _ok = false;
function ensure() {
  if (_ok) return;
  D.db.exec(`CREATE TABLE IF NOT EXISTS money_events(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    op_code TEXT NOT NULL,
    kind TEXT NOT NULL,
    amount REAL,
    actor TEXT,
    ts TEXT NOT NULL,
    ref TEXT,
    note TEXT
  );
  CREATE INDEX IF NOT EXISTS money_events_op ON money_events(op_code, id);`);
  _ok = true;
}

const KINDS = ['settle', 'unsettle', 'qty_review', 'c_vat'];

// سطر واحد في السجل. بيرجع id الصف أو 0 لو المدخل ناقص.
function record(e) {
  const o = e || {};
  if (!o.op || !o.kind) return 0;
  ensure();
  const raw = (o.amount === null || o.amount === undefined || o.amount === '') ? null : +o.amount;
  const r = D.db.prepare('INSERT INTO money_events(op_code,kind,amount,actor,ts,ref,note) VALUES(?,?,?,?,?,?,?)')
    .run(String(o.op), String(o.kind), Number.isFinite(raw) ? raw : null,
      String(o.actor || 'system').slice(0, 120), String(o.ts || D.now()),
      o.ref ? String(o.ref).slice(0, 120) : null, o.note ? String(o.note).slice(0, 300) : null);
  return Number((r && r.lastInsertRowid) || 0);
}

// الحقول اللي بتغيّر فلوس العملية من الشاشة العامة — كل حقل بيتسجل بنوعه لو قيمته اتغيّرت
const FIELD_KIND = { settled: 'settle', qty_review: 'qty_review', c_vat: 'c_vat' };
function fromPatch(op, patch, before, u) {
  const p = patch || {}, b = before || {};
  let n = 0;
  for (const f of Object.keys(FIELD_KIND)) {
    if (!(f in p)) continue;
    if (String(b[f] === undefined || b[f] === null ? '' : b[f]) === String(p[f] === undefined || p[f] === null ? '' : p[f])) continue;
    const amt = f === 'c_vat' ? (p.c_vat_amt !== undefined ? p.c_vat_amt : b.c_vat_amt)
      : f === 'qty_review' ? (p.tons !== undefined ? p.tons : b.tons)
        : (p.sinv !== undefined ? p.sinv : b.sinv);
    const actor = (u && (u.username || u.name)) || 'system';
    const note = f + ': ' + String(b[f] === undefined || b[f] === null ? '—' : b[f]) + ' → ' + String(p[f] === undefined || p[f] === null ? '—' : p[f]);
    if (record({ op, kind: FIELD_KIND[f], amount: amt, actor, ref: f, note })) n++;
  }
  return n;
}

function timeline(op) {
  ensure();
  return D.db.prepare('SELECT id, op_code, kind, amount, actor, ts, ref, note FROM money_events WHERE op_code=? ORDER BY id ASC').all(String(op || ''));
}

// مين يشوف: المالية والإدارة والتشغيل بس — التايم لاين فيه مبالغ فلوس وماينفعش يبقى مفتوح لأي حساب
const SEE = ['admin', 'executive', 'accountant', 'fin_mgr', 'acc_mgr', 'operations', 'ops_mgr'];
async function route(ctx) {
  const { res, url, p, method, u, send, forbid } = ctx;
  if (p[0] !== 'money-events') return false;
  if (!u) throw forbid('سجّل الدخول');
  if (!SEE.includes(String(u.role || ''))) throw forbid('سجل أحداث الفلوس للمالية والإدارة والتشغيل');
  const op = String(url.searchParams.get('op') || '').trim();
  if (method === 'GET') { send(res, 200, { ok: true, op, events: timeline(op) }); return true; }
  return false;
}

module.exports = { ensure, record, fromPatch, timeline, route, KINDS, FIELD_KIND, SEE };
