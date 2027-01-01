'use strict';
// csvrows.js — قارئ CSV واحد للمشروع (نص → مصفوفة صفوف).
// كان جوه intlprice.js، واتنقل هنا عشان أي موديول يقدر يقرأ CSV من غير ما يفتح قاعدة بيانات
// (intlprice بيعمل require لـdb في أول سطر). intlprice.csvRows فضل موجود وبيستدعي نفس الدالة.
function csvRows(text) {
  text = String(text || '').replace(/^﻿/, ''); const first = text.split(/\r?\n/)[0] || ''; const sep = first.includes('\t') ? '\t' : (first.split(';').length > first.split(',').length ? ';' : ',');
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) { const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; continue; }
    if (ch === '"') q = true; else if (ch === sep) { row.push(cell); cell = ''; } else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; } else cell += ch; }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
module.exports = { csvRows };
