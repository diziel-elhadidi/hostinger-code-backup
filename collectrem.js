'use strict';
// ============================================================================
// collectrem.js — بند ٢٨٣: مساعدة المكتب — تذكير مواعيد التحصيل
//   GET  /api/collect-reminders   الأطراف اللي عليها متأخرات + حالة التذكير
//   POST /api/collect-reminders {party, state, note?}   «اتبلّغ» أو «مؤجل»
//   كل تغيير بيتسجل في التدقيق بمين وامتى.
// ============================================================================
const D = require('./db');

D.db.exec(`CREATE TABLE IF NOT EXISTS collect_reminders (
  party TEXT NOT NULL,
  cur TEXT NOT NULL,
  state TEXT NOT NULL,
  note TEXT,
  by TEXT,
  at TEXT NOT NULL,
  PRIMARY KEY (party, cur))`);

const STATES = ['اتبلّغ', 'مؤجل'];

function rows() {
  const K = require('./compute');
  const c = K.computeAll();
  const out = [];
  for (const p of c.R.parties) {
    if (!String(p.type || '').startsWith('عميل') || !p._cur) continue;
    for (const x of p._cur.values()) {
      if (!(x.overdue > 0)) continue;
      out.push({ party: p.code, name: p.name || '', cur: x.cur, overdue: Math.round(x.overdue), phone: p.phone || '', sales: p.sales_name || '', credit_limit: p.credit_limit ?? null });
    }
  }
  out.sort((a, b) => b.overdue - a.overdue);
  const st = new Map(D.db.prepare('SELECT party,cur,state,note,by,at FROM collect_reminders').all().map((r) => [r.party + '|' + r.cur, r]));
  return out.slice(0, 300).map((r) => Object.assign(r, { follow: st.get(r.party + '|' + r.cur) || null }));
}

async function route(ctx) {
  const { req, res, p, method, u, send, readBody, bad, forbid } = ctx;
  if (p[0] !== 'collect-reminders') return false;
  if (!u || !['admin', 'executive', 'operations', 'ops_mgr', 'acc_mgr', 'sales_mgr', 'accountant', 'sales'].includes(u.role)) throw forbid('تذكير التحصيل للإدارة والمكتب والمبيعات');
  if (method === 'GET') {
    const list = rows();
    const counts = { all: list.length, none: 0, reminded: 0, later: 0, total: 0 };
    for (const r of list) { counts.total += r.overdue; if (!r.follow) counts.none++; else if (r.follow.state === 'اتبلّغ') counts.reminded++; else counts.later++; }
    return send(res, 200, { rows: list, counts, states: STATES }), true;
  }
  if (method === 'POST') {
    const b = await readBody(req, 4000);
    const party = String((b && b.party) || '').trim().slice(0, 40), cur = String((b && b.cur) || '').trim().slice(0, 8);
    const state = String((b && b.state) || '').trim(), note = String((b && b.note) || '').trim().slice(0, 300) || null;
    if (!party || !cur) throw bad('الطرف والعملة مطلوبين');
    if (!STATES.includes(state)) throw bad('الحالة لازم تكون: ' + STATES.join(' أو '));
    const at = D.now();
    D.tx(() => {
      D.db.prepare('INSERT INTO collect_reminders(party,cur,state,note,by,at) VALUES(?,?,?,?,?,?) ON CONFLICT(party,cur) DO UPDATE SET state=excluded.state,note=excluded.note,by=excluded.by,at=excluded.at').run(party, cur, state, note, u.username, at);
      D.audit(u.username, state === 'مؤجل' ? 'collect_reminder_deferred' : 'collect_reminder_sent', 'collect_reminders', party + '|' + cur, { state, note: note || undefined });
    });
    D.bump();
    return send(res, 200, { ok: true, party, cur, state, at }), true;
  }
  return false;
}

module.exports = { route, rows, STATES };
