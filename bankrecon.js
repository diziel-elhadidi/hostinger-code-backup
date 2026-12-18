'use strict';
// bankrecon.js — 2026-12-18 (قرار محمد: «الإقفال الشهري يشترط مطابقة بنكية»)
// القاعدة هنا نقية وقابلة للاختبار دون قاعدة بيانات: تأخذ الحسابات والكشوف وسطورها،
// وتُرجع قائمة مشاكل الإقفال للشهر. periodlock.lock يستخدمها قبل الإقفال.
// شرط الإقفال: كل حساب بنكي شغّال له كشف يغطي الشهر، وكل سطور الكشف مطابقة أو متجاهلة بقرار.

const RESOLVED = ['matched', 'settled', 'ignored'];

function monthOf(v) { const s = String(v == null ? '' : v).trim(); return /^\d{4}-\d{2}/.test(s) ? s.slice(0, 7) : ''; }

// الكشف يغطي الشهر؟ (الفترة من/إلى؛ ولو لا توجد فترة نستخدم تاريخ الاستيراد)
function covers(st, month) {
  const from = monthOf(st && st.period_from), to = monthOf(st && st.period_to);
  if (from && to) return from <= month && month <= to;
  if (from) return from <= month;
  if (to) return to >= month;
  return monthOf(st && (st.imported_at || st.created_at)) === month;
}

function problems({ accounts, statements, lines, month } = {}) {
  const m = monthOf(month);
  if (!m) return [{ kind: 'bad_month', msg: 'الشهر غير صحيح' }];
  const accs = (accounts || []).filter((a) => a && a.active !== 0 && a.active !== false && String(a.active || '') !== 'لا');
  const sts = statements || []; const lns = lines || [];
  const out = [];
  for (const a of accs) {
    const mine = sts.filter((s) => String(s.account_id) === String(a.id) && covers(s, m));
    const label = String(a.label || a.code || a.id);
    if (!mine.length) { out.push({ account: label, kind: 'no_statement', msg: 'لا يوجد كشف بنكي للشهر على حساب ' + label }); continue; }
    const ids = new Set(mine.map((s) => String(s.id)));
    const open = lns.filter((l) => ids.has(String(l.statement_id)) && !RESOLVED.includes(String(l.match_status || 'unmatched')));
    if (open.length) out.push({ account: label, kind: 'unmatched', count: open.length, msg: open.length + ' سطر غير مطابق على حساب ' + label });
  }
  return out;
}

module.exports = { problems, covers, RESOLVED, monthOf };
