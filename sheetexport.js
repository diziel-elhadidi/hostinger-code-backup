'use strict';
// ============================================================================
// sheetexport.js — تصدير أعداد وإجماليات لشيت «ذاكرة ديزل» (٣١ ديسمبر ٢٠٢٦).
//   قراءة بس · من غير أي بيانات شخصية (مفيش أسماء ولا أكواد أطراف ولا أرقام قومية/تليفونات).
//   الأعداد من computeAll (نفس مصدر الشاشات) · الإجماليات المالية من القاعدة بنفس تعريف الشاشات.
// ============================================================================
const D = require('./db');

function rows() {
  const K = require('./compute');
  const c = K.computeAll();
  const maps = c.maps || {};
  const today = String(c.today || '');
  const par = maps.par, off = maps.off, ops = maps.ops;
  const cnt = (m, f) => { let n = 0; try { (m || new Map()).forEach((v) => { if (!f || f(v)) n++; }); } catch (e) {} return n; };
  const num = (x) => { const v = +x; return isFinite(v) ? v : 0; };
  const sum = (m, f) => { let s = 0; try { (m || new Map()).forEach((v) => { s += num(f(v)); }); } catch (e) {} return s; };
  const one = (sql, ...p) => { try { const r = D.db.prepare(sql).get(...p); return r ? r : {}; } catch (e) { return {}; } };
  const out = [];
  const add = (t, n, s) => out.push([t, String(n), (s === null || s === undefined || s === '') ? '' : String(Math.round(s * 100) / 100), today]);

  add('الأطراف', cnt(par), '');
  add('العملاء', cnt(par, (p) => /عميل/.test(String(p.type || ''))), '');
  add('الملاك', cnt(par, (p) => String(p.type || '') === 'مالك فرد'), '');
  add('الوكلاء', cnt(par, (p) => String(p.type || '') === 'بروكر'), '');
  add('الموردين', cnt(par, (p) => String(p.type || '') === 'مورد'), '');
  add('السواقين', cnt(maps.drv), '');
  add('الشاحنات', cnt(maps.trk), '');
  add('المقطورات', cnt(maps.trl), '');
  add('العروض', cnt(off), '');
  add('النقلات', cnt(ops), '');
  const inv = one("SELECT COUNT(*) n, COALESCE(SUM(total),0) s FROM invoices");
  add('الفواتير', num(inv.n), num(inv.s));
  const invl = one("SELECT COUNT(*) n, COALESCE(SUM(amount),0) s FROM invoice_lines");
  add('سطور الفواتير', num(invl.n), num(invl.s));
  const led = one("SELECT COUNT(*) n, COALESCE(SUM(amount),0) s FROM ledger");
  add('الدفتر', num(led.n), num(led.s));
  const cus = one("SELECT COUNT(*) n, COALESCE(SUM(amount),0) s FROM custody");
  add('العهود', num(cus.n), num(cus.s));
  const exp = one("SELECT COUNT(*) n, COALESCE(SUM(amount),0) s FROM expenses");
  add('المصروفات', num(exp.n), num(exp.s));
  const pay = one("SELECT COUNT(*) n, COALESCE(SUM(amount),0) s FROM owner_payables");
  add('المستحقات', num(pay.n), num(pay.s));
  const pmt = one("SELECT COUNT(*) n, COALESCE(SUM(amount),0) s FROM payment_receipts");
  add('المدفوعات', num(pmt.n), num(pmt.s));
  const usr = one("SELECT COUNT(*) n FROM users WHERE COALESCE(is_archived,0)=0");
  add('المستخدمين', num(usr.n), '');
  const ntf = one("SELECT COUNT(*) n FROM notifications");
  add('الإشعارات', num(ntf.n), '');
  const debt = one("SELECT COALESCE(SUM(amount),0) s FROM ledger WHERE type='تحصيل من عميل'");
  add('المديونية الكلية', '', num(debt.s));
  const late = one("SELECT COUNT(*) n, COALESCE(SUM(amount),0) s FROM invoices WHERE COALESCE(status,'') NOT IN ('مدفوعة','ملغية') AND COALESCE(due_date,'') <> '' AND due_date < date('now')");
  add('المتأخر', num(late.n), num(late.s));
  return out;
}

function csv() {
  const head = ['الجدول', 'العدد', 'الإجمالي', 'آخر تحديث'];
  const esc = (v) => { const s = String(v == null ? '' : v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const lines = [head.map(esc).join(',')];
  for (const r of rows()) lines.push(r.map(esc).join(','));
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}
module.exports = { rows, csv };
