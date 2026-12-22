'use strict';
// ledgerexport.js — UJ-LEDGER-PAGE: تصدير دفتر الحسابات كامل (CSV) بدل ما الشاشة تحمّل ١١ ميجا.
// نفس فلاتر الشاشة (من/إلى/الطرف/النوع/بحث)، ونفس صلاحية قراءة الدفتر. قراءة بس، مفيش أي كتابة.
const D = require('./db');
const SEE = ['admin', 'executive', 'accountant', 'fin_mgr', 'acc_mgr'];
const cell = (v) => { const s = v == null ? '' : String(v); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };

function rows(q) {
  const w = [], a = [];
  const from = String(q.get('from') || '').slice(0, 10), to = String(q.get('to') || '').slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(from)) { w.push('substr(date,1,10)>=?'); a.push(from); }
  if (/^\d{4}-\d{2}-\d{2}$/.test(to)) { w.push('substr(date,1,10)<=?'); a.push(to); }
  for (const k of ['party', 'type']) { const v = String(q.get(k) || '').trim(); if (v) { w.push(k + '=?'); a.push(v); } }
  const s = String(q.get('q') || '').trim();
  if (s) { w.push('(code LIKE ? OR COALESCE(notes,\'\') LIKE ? OR COALESCE(ref_no,\'\') LIKE ?)'); a.push('%' + s + '%', '%' + s + '%', '%' + s + '%'); }
  const where = w.length ? ' WHERE ' + w.join(' AND ') : '';
  return D.db.prepare('SELECT * FROM ledger' + where + ' ORDER BY date DESC, id DESC LIMIT 200000').all(...a);
}

function csv(list) {
  const cols = ['code', 'date', 'type', 'party', 'operation', 'net', 'vat', 'total', 'method', 'ref_no', 'notes'];
  const out = [cols.join(',')];
  for (const r of list) out.push(cols.map(c => cell(r[c])).join(','));
  return out.join('\r\n') + '\r\n';
}

async function route({ res, p, method, u, forbid, nf, url }) {
  if (!p || p[0] !== 'ledger' || p[1] !== 'export') return false;
  if (method !== 'GET') throw nf();
  if (!u || !SEE.includes(String(u.role))) throw forbid('تصدير الدفتر للإدارة والحسابات فقط');
  const q = new URL(String(url || ''), 'http://x').searchParams;
  const list = rows(q);
  res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': "attachment; filename*=UTF-8''ledger.csv", 'Cache-Control': 'private, no-store' });
  res.end('\ufeff' + csv(list));
  return true;
}

module.exports = { route, rows, csv };
