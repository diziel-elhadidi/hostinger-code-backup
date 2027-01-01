'use strict';
// القوائم المالية الرسمية: ميزان المراجعة، قائمة الدخل، المركز المالي، دفتر الخزينة.
// مبنية فوق دفتر اليومية (journal.js) — نفس القيود المزدوجة المشتقة من الحركة، فالأرقام مطابقة لكشوف الحساب.
// كل عملة لها قوائمها وحدها (لا تحويل)، مثل باقي النظام.
const JR = require('./journal'); const K = require('./compute'); const M = require('./meta'); const { round2, N } = K;
const A = JR.ACC;
// تصنيف مجموعات دفتر اليومية إلى أصول / خصوم / إيرادات / مصروفات
const GTYPE = {
  'العملاء': 'asset', 'النقدية': 'asset', [A.wait]: 'asset', [A.wht_in]: 'asset',
  'الموردين': 'liability', [A.hold]: 'liability', [A.vat]: 'liability', [A.wht_out]: 'liability', [A.tax_settle]: 'liability', [A.wo]: 'liability',
  [A.ins_rev]: 'revenue', [A.ins_cost]: 'expense', [A.ins_pay]: 'liability', [A.rev]: 'revenue', [A.comm]: 'revenue', [A.other_rev]: 'revenue',
  [A.cost]: 'expense', [A.other_cost]: 'expense', [A.exp]: 'expense',
  'مصروف الإهلاك': 'expense', 'مجمع إهلاك الأصول': 'asset',   // ٢٨ ديسمبر ٢٠٢٦: الإهلاك مصروف، والمجمع أصل سالب
  // أرباح الشركاء (WP-27): مستحق للشركاء = خصم، والتوزيع = حقوق ملكية سالبة
  'أرباح موزعة مستحقة للشركاء': 'liability', 'توزيعات أرباح الشركاء': 'equity',
};
const typeOf = (g) => GTYPE[g] || 'asset';
const TYPE_AR = { asset: 'الأصول', liability: 'الخصوم', equity: 'حقوق الملكية', revenue: 'الإيرادات', expense: 'المصروفات والتكاليف' };

// تجميع قيود دفتر اليومية لعملة واحدة خلال فترة، على مستوى المجموعة والحساب
function aggregate(cur, from, to, showTest) {
  const all = JR.build(showTest ? { showTest: true } : undefined); const base = K.BASE; cur = cur || base;
  const _missingLedger = (typeof JR.missingLedger === 'function') ? JR.missingLedger() : [];
  let rows = all.filter(e => e.cur === cur);
  if (from) rows = rows.filter(e => e.date >= from);
  if (to) rows = rows.filter(e => e.date <= to);
  // ٢٨ ديسمبر ٢٠٢٦ (قرار محمد): الإهلاك مصروف في قائمة الدخل. قيوده في gl_entries (مصدر واحد للحساب
  // في depreciation.js) وبتتضاف هنا كقيود دفتر — من غير ما تغيّر أي مبلغ مدفوع فعلاً.
  try { const DEP = require('./depreciation'); rows = rows.concat(DEP.entriesFor(from, to).filter(e => (e.cur || K.BASE) === cur)); } catch (e) { /* القوائم تكمل حتى لو الإهلاك لسه مش مبني */ }
  const G = new Map(), Acc = new Map();
  for (const e of rows) for (const l of e.lines) {
    const t = typeOf(l.group);
    const g = G.get(l.group) || G.set(l.group, { group: l.group, type: t, debit: 0, credit: 0 }).get(l.group);
    g.debit = round2(g.debit + l.debit); g.credit = round2(g.credit + l.credit);
    const a = Acc.get(l.account) || Acc.set(l.account, { account: l.account, group: l.group, type: t, party: l.party || null, debit: 0, credit: 0 }).get(l.account);
    a.debit = round2(a.debit + l.debit); a.credit = round2(a.credit + l.credit);
  }
  const groups = [...G.values()].map(g => ({ ...g, balance: round2(g.debit - g.credit) })).sort((a, b) => a.group.localeCompare(b.group, 'ar'));
  const accounts = [...Acc.values()].map(a => ({ ...a, balance: round2(a.debit - a.credit) })).sort((a, b) => a.group.localeCompare(b.group, 'ar') || a.account.localeCompare(b.account, 'ar'));
  return { cur, currencies: [...new Set([base, ...all.map(e => e.cur)])], groups, accounts, ledger_missing: _missingLedger };
}

// ميزان المراجعة: أرصدة كل الحسابات حتى تاريخ (تراكمي)
function trialBalance(cur, to, showTest, from) {
  const { groups, accounts, currencies } = aggregate(cur, from || null, to, showTest);
  const dr = round2(groups.reduce((s, g) => s + g.debit, 0)), crd = round2(groups.reduce((s, g) => s + g.credit, 0));
  return { cur: cur || K.BASE, currencies, from: from || null, to: to || null, groups: groups.map(g => ({ ...g, type_ar: TYPE_AR[g.type] })), accounts, total_debit: dr, total_credit: crd, diff: round2(dr - crd), balanced: Math.abs(dr - crd) < 0.01 };
}

// قائمة الدخل: الإيرادات − المصروفات والتكاليف عن الفترة
function incomeStatement(cur, from, to, showTest) {
  const { groups, currencies, ledger_missing } = aggregate(cur, from, to, showTest);
  const rev = groups.filter(g => g.type === 'revenue').map(g => ({ group: g.group, amount: round2(g.credit - g.debit) })).filter(x => x.amount);
  const exp = groups.filter(g => g.type === 'expense').map(g => ({ group: g.group, amount: round2(g.debit - g.credit) })).filter(x => x.amount);
  const tR = round2(rev.reduce((s, x) => s + x.amount, 0)), tE = round2(exp.reduce((s, x) => s + x.amount, 0));
  // الإيراد المؤجل: رصيد حساب الإيراد المؤجل (لم يُعترف به بعد) — يظهر كسطر منفصل عن الإيراد المعترف به
  const wo = groups.find(g => g.group === A.wo); const deferred = wo ? round2(wo.credit - wo.debit) : 0;
  return { cur: cur || K.BASE, currencies, from: from || null, to: to || null, ledger_missing: (typeof ledger_missing !== 'undefined' ? ledger_missing : []), revenue: rev, expenses: exp, total_revenue: tR, total_expenses: tE, recognized_revenue: tR, deferred_revenue: deferred, total_invoiced_revenue: round2(tR + deferred), net_profit: round2(tR - tE) };
}

// المركز المالي: الأصول = الخصوم + حقوق الملكية (الأرباح المحتجزة) حتى تاريخ
function balanceSheet(cur, to) {
  const { groups, currencies } = aggregate(cur, null, to);
  const assets = groups.filter(g => g.type === 'asset').map(g => ({ group: g.group, amount: round2(g.debit - g.credit) })).filter(x => x.amount);
  const liab = groups.filter(g => g.type === 'liability').map(g => ({ group: g.group, amount: round2(g.credit - g.debit) })).filter(x => x.amount);
  const income = round2(groups.filter(g => g.type === 'revenue').reduce((s, g) => s + (g.credit - g.debit), 0) - groups.filter(g => g.type === 'expense').reduce((s, g) => s + (g.debit - g.credit), 0));
  const tA = round2(assets.reduce((s, x) => s + x.amount, 0)), tL = round2(liab.reduce((s, x) => s + x.amount, 0));
  const eqGroups = groups.filter((g) => g.type === 'equity').map((g) => ({ group: g.group, amount: round2(g.credit - g.debit) })).filter((x) => x.amount);
  const equity = [{ group: 'الأرباح المحتجزة (صافي النتيجة حتى التاريخ)', amount: income }, ...eqGroups];
  const tEq = round2(income + eqGroups.reduce((s2, x) => s2 + x.amount, 0));
  return { cur: cur || K.BASE, currencies, to: to || null, assets, liabilities: liab, equity, total_assets: tA, total_liabilities: tL, total_equity: tEq, net_profit: income, balanced: Math.abs(tA - (tL + tEq)) < 0.01, diff: round2(tA - (tL + tEq)) };
}

// دفتر الخزينة: حركة النقدية (وارد/منصرف) برصيد جارٍ
function cashbook(cur, from, to) {
  const all = JR.build(); const base = K.BASE; cur = cur || base;
  const es = all.filter(e => e.cur === cur && e.lines.some(l => l.group === 'النقدية')).sort((a, b) => (a.date || '').localeCompare(b.date || '') || a.no - b.no);
  let bal = 0, opening = 0; const out = [];
  for (const e of es) {
    const before = from && e.date < from, after = to && e.date > to;
    for (const l of e.lines) if (l.group === 'النقدية') {
      bal = round2(bal + l.debit - l.credit);
      if (before) { opening = bal; continue; } if (after) continue;
      out.push({ date: e.date, text: e.text, account: l.account, in: round2(l.debit), out: round2(l.credit), balance: bal, ref: e.ref });
    }
  }
  return { cur: cur || K.BASE, currencies: [...new Set([base, ...all.map(e => e.cur)])], from: from || null, to: to || null, opening, closing: bal, rows: out };
}

async function route({ res, url, p, method, u, send, forbid }) {
  if (p[0] !== 'statements') return false;
  if (!M.FINANCE.includes(u.role) && u.role !== 'reviewer') throw forbid('القوائم المالية للإدارة والحسابات فقط');
  require('./fintestkey').requireActive(forbid);   // بند 433: على بيئة التيست بس، محتاج مفتاح مؤقت (ساعة) مفعّل
  const q = url.searchParams; const cur = q.get('cur') || null, from = q.get('from') || null, to = q.get('to') || null;
  if (method === 'GET' && p[1] === 'trial-balance') return send(res, 200, Object.assign(trialBalance(cur, to, u.role === 'admin' && q.get('show_test') === '1', from), (u.role === 'admin' && q.get('show_test') === '1') ? { demo_included: true } : {})), true;   // 2026-12-14: الأدمن يقدر يشوف صفوف الاختبار في الميزان (زي الدفتر وقائمة الدخل)
  if (method === 'GET' && p[1] === 'income') return send(res, 200, Object.assign(incomeStatement(cur, from, to, u.role === 'admin' && q.get('show_test') === '1'), u.role === 'admin' && q.get('show_test') === '1' ? { demo_included: true } : {})), true;   // وضع بيانات العرض (50408590): للأدمن فقط وقائمة الدخل بس
  if (method === 'GET' && p[1] === 'balance-sheet') return send(res, 200, balanceSheet(cur, to)), true;
  if (method === 'GET' && p[1] === 'cashbook') return send(res, 200, cashbook(cur, from, to)), true;
  return false;
}
module.exports = { route, trialBalance, incomeStatement, balanceSheet, cashbook };
