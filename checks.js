'use strict';
// ============================================================================
// checks.js — سجل الفحوصات الآلية (بند ٢٥٩)
//   أي فحص آلي بيلاقي مشكلة بيسجّلها هنا، مش في إشعارات المستخدم.
//   الشاشة «متابعة التنبيهات» بتقرا اللي فشل من هنا.
//   GET /api/check-runs   آخر تشغيل لكل فحص
// ============================================================================
const D = require('./db');

D.db.exec(`CREATE TABLE IF NOT EXISTS check_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  at TEXT NOT NULL,
  ok INTEGER NOT NULL,
  summary TEXT,
  detail TEXT)`);
D.db.exec('CREATE INDEX IF NOT EXISTS check_runs_name_at ON check_runs(name, at)');

function log(name, ok, summary, detail) {
  try {
    D.db.prepare('INSERT INTO check_runs(name,at,ok,summary,detail) VALUES(?,?,?,?,?)')
      .run(String(name || 'فحص').slice(0, 60), D.now(), ok ? 1 : 0, String(summary || '').slice(0, 300), detail == null ? null : JSON.stringify(detail).slice(0, 4000));
  } catch (e) { /* الفحص ما يفشّلش نفسه عشان سطر سجل */ }
}

// آخر تشغيل لكل فحص
function latest() {
  return D.db.prepare(`SELECT c.id, c.name, c.at, c.ok, c.summary, c.detail FROM check_runs c
    JOIN (SELECT name, MAX(id) AS id FROM check_runs GROUP BY name) m ON m.id = c.id ORDER BY c.at DESC`).all();
}

async function route(ctx) {
  const { res, p, method, u, send, forbid } = ctx;
  if (p[0] !== 'check-runs') return false;
  if (!u || !['admin', 'executive', 'operations', 'ops_mgr', 'acc_mgr', 'sales_mgr'].includes(u.role)) throw forbid('سجل الفحوصات للإدارة والمكتب');
  if (method === 'GET') return send(res, 200, { rows: latest() }), true;
  return false;
}

module.exports = { log, latest, route };
