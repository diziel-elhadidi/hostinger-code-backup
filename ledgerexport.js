'use strict';
// ledgerexport.js — UJ-LEDGER-PAGE: تصدير دفتر الحسابات كامل (CSV) بدل ما الشاشة تحمّل ١١ ميجا.
// نفس فلاتر الشاشة (من/إلى/الطرف/النوع/بحث)، ونفس صلاحية قراءة الدفتر. قراءة بس، مفيش أي كتابة.
const D = require('./db');
const SEE = ['admin', 'executive', 'accountant', 'fin_mgr', 'acc_mgr'];
const MAX_ROWS = 50000;   // سقف التصدير — فوقه 413 مع طلب تضييق الفترة
const cell = (v) => { const s = v == null ? '' : String(v); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };

function rows(q) {
  const w = [], a = [];
  // ٢٩ ديسمبر ٢٠٢٦ (عيوب برود — main ١:١٦ص): `?month=` كان **بيتجاهَل** (مفيش قراءة ليه خالص)،
  //   فالشاشة تطلب شهر وترجع كل الصفوف. وأي قيمة زي `2026-13` كانت بتعدي ٢٠٠ لأن محدش بيتحقق.
  //   بقى: الشهر بيتقرا، وصيغته لازم YYYY-MM بشهر ٠١–١٢، وإلا ٤٠٠ برسالة.
  const month = String(q.get('month') || '').trim();
  if (month) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
      const e = new Error('الشهر لازم يكون بصيغة YYYY-MM بشهر من 01 لـ12 — القيمة اللي وصلت: ' + month.slice(0, 20));
      e.status = 400; e.code = 'LEDGER_MONTH_INVALID'; e.en = 'Month must be YYYY-MM with month 01-12';
      throw e;
    }
    w.push('substr(date,1,7)=?'); a.push(month);
  }
  const from = String(q.get('from') || '').slice(0, 10), to = String(q.get('to') || '').slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(from)) { w.push('substr(date,1,10)>=?'); a.push(from); }
  if (/^\d{4}-\d{2}-\d{2}$/.test(to)) { w.push('substr(date,1,10)<=?'); a.push(to); }
  for (const k of ['party', 'type']) { const v = String(q.get(k) || '').trim(); if (v) { w.push(k + '=?'); a.push(v); } }
  const s = String(q.get('q') || '').trim();
  if (s) { w.push('(code LIKE ? OR COALESCE(notes,\'\') LIKE ? OR COALESCE(ref_no,\'\') LIKE ?)'); a.push('%' + s + '%', '%' + s + '%', '%' + s + '%'); }
  const where = w.length ? ' WHERE ' + w.join(' AND ') : '';
  return { where, a };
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
  const { where, a } = rows(q);
  // سقف صريح: التصدير مش هيوقع السيرفر — فوق ٥٠ ألف صف بنرفض ونطلب تضييق الفترة
  const total = D.db.prepare('SELECT COUNT(*) c FROM ledger' + where).get(...a).c;
  if (total > MAX_ROWS) { const e = new Error('التصدير محدود بـ' + MAX_ROWS.toLocaleString('en-US') + ' صف والفلتر الحالي فيه ' + total.toLocaleString('en-US') + ' صف. ضيِّق الفترة أو حدد الطرف/النوع.'); e.status = 413; e.en = 'Export limited to ' + MAX_ROWS + ' rows — narrow the date range.'; throw e; }
  const list = D.db.prepare('SELECT * FROM ledger' + where + ' ORDER BY date DESC, id DESC LIMIT ' + MAX_ROWS).all(...a);
  res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': "attachment; filename*=UTF-8''ledger.csv", 'Cache-Control': 'private, no-store' });
  res.end('\ufeff' + csv(list));
  return true;
}

module.exports = { route, rows, csv };
