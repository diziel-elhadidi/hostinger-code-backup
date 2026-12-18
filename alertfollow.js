'use strict';
// ============================================================================
// alertfollow.js — بند ٢٥٩: متابعة التنبيهات لمساعدة المكتب
//   GET  /api/alert-follow            كل حالات المتابعة (source|ref → state)
//   POST /api/alert-follow {source, ref, state, note?}   تسجيل «اترد عليه» أو «اتصعّد»
//   كل تغيير بيتسجل في التدقيق بمين وامتى (زي أي تغيير صلاحية).
// ============================================================================
const D = require('./db');

D.db.exec(`CREATE TABLE IF NOT EXISTS alert_follow (
  source TEXT NOT NULL,
  ref TEXT NOT NULL,
  state TEXT NOT NULL,
  note TEXT,
  by TEXT,
  at TEXT NOT NULL,
  PRIMARY KEY (source, ref))`);

const STATES = ['اترد عليه', 'مصعّد'];

async function route(ctx) {
  const { req, res, p, method, u, send, readBody, bad, forbid } = ctx;
  if (p[0] !== 'alert-follow') return false;
  if (!u || !['admin', 'executive', 'operations', 'ops_mgr', 'acc_mgr', 'sales_mgr'].includes(u.role)) throw forbid('متابعة التنبيهات للإدارة والمكتب');
  if (method === 'GET') return send(res, 200, { rows: D.db.prepare('SELECT source,ref,state,note,by,at FROM alert_follow ORDER BY at DESC').all(), states: STATES }), true;
  if (method === 'POST') {
    const b = await readBody(req, 4000);
    const source = String((b && b.source) || '').trim().slice(0, 40), ref = String((b && b.ref) || '').trim().slice(0, 80);
    const state = String((b && b.state) || '').trim(), note = String((b && b.note) || '').trim().slice(0, 300) || null;
    if (!source || !ref) throw bad('مصدر التنبيه ومرجعه مطلوبين');
    if (!STATES.includes(state)) throw bad('الحالة لازم تكون: ' + STATES.join(' أو '));
    const at = D.now();
    D.tx(() => {
      D.db.prepare('INSERT INTO alert_follow(source,ref,state,note,by,at) VALUES(?,?,?,?,?,?) ON CONFLICT(source,ref) DO UPDATE SET state=excluded.state, note=excluded.note, by=excluded.by, at=excluded.at').run(source, ref, state, note, u.username, at);
      D.audit(u.username, state === 'مصعّد' ? 'alert_escalated' : 'alert_acked', 'alert_follow', source + '|' + ref, { state, note: note || undefined });
    });
    D.bump();
    return send(res, 200, { ok: true, source, ref, state, at }), true;
  }
  return false;
}

module.exports = { route, STATES };
