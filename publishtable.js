'use strict';
// ============================================================================
// publishtable.js — بند ٢٧٩: جدول النشر بعد موافقة المالك
//   GET /api/publish-table   البنود المعتمدة وحالة نشرها في النظام (مش إعلان داخلي)
//   المصدر: dev_plan (الحالة + تاريخ الرفع + المسؤول)
// ============================================================================
const D = require('./db');

const ROLES = ['admin', 'executive', 'operations', 'ops_mgr', 'acc_mgr', 'sales_mgr'];

// حالة النشر من حالة البند نفسها — مفيش حقل جديد مخترع
const STATE = {
  'تم الرفع': 'منشور',
  'تحت الرفع': 'مستني الرفع',
  'معتمد': 'معتمد',
  'جاهز، ينتظر إعداد المالك': 'معتمد',
  'منفذ': 'منفذ',
  'تم من الوكيل': 'منفذ'
};
const IN = Object.keys(STATE);

// آخر نشر على التيست وآخر نشر على برود — من سجل النشر وملفات الـsha، مش من الخطة
const fs = require('fs'), path = require('path');
const DEPLOY_LOG = process.env.DEPLOY_LOG || '/home/u203575446/private-backups-diziel/deploy.log';
const TEST_SHA = process.env.TEST_SHA || '/home/u203575446/domains/test.diziel.app/nodejs/.deployed_sha';
const PROD_SHA = process.env.PROD_SHA || '/home/u203575446/domains/dashboard.diziel.app/hbuilds/.deployed_sha';

function lastDeploy() {
  const out = { test: null, prod: null };
  try {
    const lines = fs.readFileSync(DEPLOY_LOG, 'utf8').trim().split('\n').slice(-4000);
    for (const l of lines) {
      const m = l.match(/^(\S+) (TEST|PROD)_DEPLOY_OK(?: target=(\S+))?/);
      if (!m) continue;
      const k = m[2] === 'TEST' ? 'test' : 'prod';
      out[k] = { at: m[1], sha: (m[3] || '').slice(0, 7) || null, src: 'سجل النشر' };
    }
  } catch (e) { }
  for (const [k, p] of [['test', TEST_SHA], ['prod', PROD_SHA]]) {
    if (out[k]) continue;
    try { const st = fs.statSync(p); const sha = fs.readFileSync(p, 'utf8').trim().slice(0, 7); out[k] = { at: new Date(st.mtimeMs).toISOString().replace(/\.\d+Z$/, 'Z'), sha: sha || null, src: 'ملف الـsha' }; } catch (e) { }
  }
  return out;
}

function rows() {
  const q = IN.map(() => '?').join(',');
  const list = D.db.prepare(`SELECT id, title, status, owner, owner_kind, dept, deployed_at, updated_at
    FROM dev_plan WHERE status IN (${q}) ORDER BY COALESCE(deployed_at, updated_at) DESC, id DESC`).all(...IN);
  return list.map((r) => ({
    id: r.id, title: r.title, owner: r.owner || '', owner_kind: r.owner_kind || '',
    dept: r.dept || '', state: STATE[r.status] || r.status, status: r.status, deployed_at: r.deployed_at || null
  }));
}

async function route(ctx) {
  const { res, p, method, u, send, forbid } = ctx;
  if (p[0] !== 'publish-table') return false;
  if (!u || !ROLES.includes(u.role)) throw forbid('جدول النشر للإدارة والمكتب');
  if (method === 'GET') {
    const list = rows();
    const counts = { all: list.length, published: 0, waiting: 0, approved: 0, executed: 0 };
    for (const r of list) { if (r.state === 'منشور') counts.published++; else if (r.state === 'مستني الرفع') counts.waiting++; else if (r.state === 'معتمد') counts.approved++; else counts.executed++; }
    return send(res, 200, { rows: list, counts, deploy: lastDeploy() }), true;
  }
  return false;
}

module.exports = { route, rows, STATE, lastDeploy };
