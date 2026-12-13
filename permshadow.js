'use strict';
// 2026-12-12 — ظل الصلاحيات (shadow): بيسجل مين بيوصل كل راوت من صف (أ) النهاردة، وهل can() هتسمح له.
// مفيش تغيير في السلوك: الدالة بترجع قرار المفتاح بس، والراوت بيكمّل بقواعده القديمة زي ما هي.
const D = require('./db');
const P = require('./perms');

// صف (أ) من قايمة القرار: راوت → شاشة موجودة
const MAP = {
  activities: 'actlog', cargo: 'cargotypes', 'demo-data': 'demo', 'demo-pref': 'demo',
  docs: 'documents', 'driver-accounts': 'drivers', 'driver-links': 'drivers', drvgate: 'drivers',
  'external-trips': 'operations', opslog: 'operations', 'face-approvals': 'users',
  'twofa-admin': 'users', followups: 'leads', hr: 'employees', 'info-map': 'decisions',
  interactions: 'interactions', rating: 'ratings', rent: 'rent_bills', 'sec-alerts': 'security',
  'sec-status': 'security', 'site-stats': 'sitestats', taskcheck: 'tasks', tax_payments: 'tax'
};

let ensured = false;
function ensure() {
  if (ensured) return;
  D.db.exec(`CREATE TABLE IF NOT EXISTS perm_shadow (
    route TEXT, screen TEXT, action TEXT, username TEXT, role TEXT, granted INTEGER,
    hits INTEGER DEFAULT 0, first_at TEXT, last_at TEXT,
    PRIMARY KEY(route, screen, action, username, granted))`);
  ensured = true;
}

function note(p, method, u) {
  const route = String((p && p[0]) || '');
  const screen = MAP[route];
  if (!screen || !u) return null;
  const action = method === 'GET' ? 'view' : 'edit';
  let granted = 0;
  try { granted = P.can(u, screen, action) ? 1 : 0; } catch (e) { granted = 0; }
  ensure();
  const now = new Date().toISOString();
  try {
    D.db.prepare(`INSERT INTO perm_shadow(route,screen,action,username,role,granted,hits,first_at,last_at)
      VALUES(?,?,?,?,?,?,1,?,?)
      ON CONFLICT(route,screen,action,username,granted) DO UPDATE SET hits=hits+1, last_at=excluded.last_at`)
      .run(route, screen, action, String(u.username || ''), String(u.role || ''), granted, now, now);
  } catch (e) { return { screen, action, granted: !!granted }; }
  return { screen, action, granted: !!granted };
}

module.exports = { MAP, note, ensure };
