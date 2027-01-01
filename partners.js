'use strict';
// partners.js — WP-27: حوكمة الشركاء والقرارات.
//   • قواعد الحصص والنسب: الحصة الحالية = الحصة الافتتاحية + حركة الحصص، ومجموع الحصص ما يعديش ١٠٠٪.
//   • توزيع الأرباح: بيتحسب من قائمة الدخل (statements.js) — مفيش رقم ربح مكتوب بالإيد.
//   • تقرير شهري للإدارة العليا + أداء الشريك + المستحقات والعمولة.
//   • الشريك نفسه يشوف حصته ومستحقاته بس — الصفوف بتتفلتر على مستوى السيرفر مش الشاشة.
// الملف ده ما بيكتبش أي قيد في دفتر اليومية: التوزيع سجل مستقل، والفلوس بتتصرف بمسار السداد العادي.
const D = require('./db'); const K = require('./compute'); const M = require('./meta');

const FIN_ROLES = ['admin', 'executive', 'fin_mgr', 'acc_mgr', 'accountant'];
const WRITE_ROLES = ['admin', 'executive', 'fin_mgr'];
const num = (v) => { const n = Number(String(v == null ? 0 : v).replace(/[^\d.\-]/g, '')); return Number.isFinite(n) ? n : 0; };
const r2 = (v) => Math.round(num(v) * 100) / 100;
const blank = (v) => v == null || String(v).trim() === '';
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const PERIOD_STATUS_LOCKED = ['معتمد', 'مدفوع'];
// أرباح الشركاء في شجرة الحسابات: مستحق للشركاء (خصم) + توزيعات (حقوق ملكية سالبة)
const PDIST_GRP = 'أرباح موزعة مستحقة للشركاء';
const PDIST_EQ = 'توزيعات أرباح الشركاء';
const PDIST_ACC = 'أرباح موزعة مستحقة للشركاء';
const pctTxt = (v) => { const n = r2(num(v) * 100); return (Number.isInteger(n) ? String(n) : n.toFixed(2)) + '٪'; };

// شريك داخل بحساب شريك؟ (partnergrants بتحط u._pg على الطلب)
const isPartnerAccount = (u) => !!(u && u._pg);
const myPartnerCode = (u) => {
  if (!u) return '';
  const un = String(u.username || '').toLowerCase();
  const rows = D.db.prepare('SELECT code, username FROM partners').all();
  const hit = rows.find((r) => String(r.username || '').toLowerCase() === un && un);
  return hit ? String(hit.code) : '';
};

function monthBounds(month) {
  if (!MONTH_RE.test(String(month || ''))) { const e = new Error('الشهر لازم يكون بالشكل 2026-12'); e.status = 400; throw e; }
  const y = +month.slice(0, 4), m = +month.slice(5, 7);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: month + '-01', to: month + '-' + String(last).padStart(2, '0') };
}
function lastMonth() {
  const d = new Date();
  d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - 1);
  return d.toISOString().slice(0, 7);
}

// ---------- أرقام الشركة من قائمة الدخل ----------
function figures(month, cur) {
  const b = monthBounds(month);
  const S = require('./statements');
  const inc = S.incomeStatement(cur || null, b.from, b.to);
  return {
    period: month, cur: inc.cur, from: b.from, to: b.to,
    revenue: r2(inc.total_revenue), expenses: r2(inc.total_expenses), net_profit: r2(inc.net_profit),
    deferred_revenue: r2(inc.deferred_revenue || 0), profit: r2(inc.net_profit),
    ledger_complete: !((inc.ledger_missing || []).length), missing_ledger_tables: (inc.ledger_missing || []),
  };
}

// ---------- الحصص ----------
function shareMap() {
  const c = K.computeAll();
  const out = new Map();
  for (const p of (c.R.partners || [])) out.set(String(p.code), { row: p, now: r2(p.share_now), opening: r2(p.share_pct), moved: r2(p.share_moved) });
  return out;
}
function totalShares(list) {
  let t = 0;
  for (const s of list) if (String(s.row.status || '') === 'نشط') t = r2(t + s.now);
  return t;
}

// ---------- الأداء والمستحقات ----------
function partyOf(partnerCode) {
  const p = D.getRow('partners', String(partnerCode || ''));
  return p ? String(p.party || '') : '';
}
function performance(partnerCode, month, cur) {
  const party = partyOf(partnerCode);
  if (!party) return { party: null, trips: 0, revenue: 0, margin: 0, by_month: [], note: 'مفيش طرف مرتبط بالشريك — اربطه من شاشة الشركاء عشان الأداء يتحسب.' };
  const b = monthBounds(month);
  const c = K.computeAll();
  // قرار main ٢٢ ديسمبر ٢٠٢٦: كشوف الشريك بتتفلتر بالحالة المحاسبية، مش بالموافقة الإدارية.
  // cinv/sinv بيتصفّروا لحد الاعتماد (compute.js:408 _due) — فالهامش هنا من o.margin
  // (سعر العميل - سعر المورد، محسوب لكل نقلة مالية)، والملغاة مستبعدة.
  const rows = (c.R.operations || []).filter((o) => !K.TEST_FLAG(o) && String(o.status || '') !== 'ملغاة' && (String(o.client || '') === party || String(o.supplier || '') === party));
  const marginOf = (o) => (o.margin != null ? num(o.margin) : r2(num(o.client_price) - num(o.supplier_price)));
  const inMonth = rows.filter((o) => { const d = String(o.start_date || o.date || '').slice(0, 7); return d === month; });
  const sum = (arr, f) => r2(arr.reduce((s, o) => s + num(o[f]), 0));
  const by = new Map();
  for (const o of rows) {
    const m = String(o.start_date || o.date || '').slice(0, 7); if (!m) continue;
    const t = by.get(m) || { month: m, trips: 0, revenue: 0, margin: 0 };
    t.trips++; t.revenue = r2(t.revenue + num(o.cinv)); t.margin = r2(t.margin + marginOf(o));
    by.set(m, t);
  }
  return {
    party, cur: cur || K.BASE, period: month, from: b.from, to: b.to,
    trips: inMonth.length, revenue: sum(inMonth, 'cinv'), margin: r2(inMonth.reduce((s2, o) => s2 + marginOf(o), 0)),
    all_time: { trips: rows.length, revenue: sum(rows, 'cinv'), margin: r2(rows.reduce((s2, o) => s2 + marginOf(o), 0)) },
    by_month: [...by.values()].sort((a, b2) => a.month.localeCompare(b2.month)).slice(-12),
  };
}

// المستحقات: توزيعات معتمدة ومش مصروفة + عمولة الشهر للشريك التجاري
// UJ-PTN-7 (٢١ ديسمبر ٢٠٢٦): العمولة جزء من المستحق، مش رقم جانبى — عشان تتسحب وتتصرف
function duesFor(partnerCode, month, cur) {
  const rows = D.db.prepare("SELECT code, period, cur, amount, status, paid_at, commission FROM partner_distributions WHERE partner=?").all(String(partnerCode));
  const c = cur || K.BASE;
  const mine = rows.filter((r) => String(r.cur || '') === String(c));
  const net = (r) => num(r.amount) + num(r.commission);
  const due = r2(mine.filter((r) => String(r.status) === 'معتمد' && !r.paid_at).reduce((s, r) => s + net(r), 0));
  const pending = r2(mine.filter((r) => String(r.status) === 'محسوب').reduce((s, r) => s + net(r), 0));
  const paid = r2(mine.filter((r) => String(r.status) === 'مدفوع' || !!r.paid_at).reduce((s, r) => s + net(r), 0));
  const commission = r2(mine.filter((r) => String(r.period) === month).reduce((s, r) => s + num(r.commission), 0));
  return { cur: c, due, pending, paid, commission };
}

// ---------- التوزيع ----------
function plan(month, cur) {
  const f = figures(month, cur);
  const shares = shareMap();
  // UJ-PTN-7: الشريك التجاري (حصة صفر وعمولة) لازم يظهر في الخطة — قبل كده كان بيتشال
  // مع الشرطين «حصة > ٠»، فعمولته ما كانتش بتتحسب ولا بتتسجل ولا تتسحب.
  const active = [...shares.values()].filter((s) => String(s.row.status || '') === 'نشط' && (s.now > 0 || num(s.row.commission_pct) > 0));
  const total = totalShares([...shares.values()]);
  if (total > 1.0001) { const e = new Error('مجموع حصص الشركاء النشطين ' + pctTxt(total) + ' — أكبر من ١٠٠٪. صلّح الحصص الأول.'); e.status = 400; throw e; }
  const rows = active.map((s) => {
    const amount = (f.net_profit > 0 && s.now > 0) ? r2(f.net_profit * s.now) : 0;
    const perf = performance(s.row.code, month, cur);
    const commission = s.row.commission_pct ? r2(perf.margin * num(s.row.commission_pct)) : 0;
    return { partner: String(s.row.code), partner_name: s.row.name || '', share_pct: s.now, net_profit: f.net_profit, amount, commission, cur: f.cur };
  });
  return { figures: f, total_share_pct: total, rows };
}

function commit(month, cur, actor) {
  const p = plan(month, cur);
  const now = D.now();
  const saved = []; const skipped = [];
  D.tx(() => {
    for (const r of p.rows) {
      const ex = D.db.prepare('SELECT * FROM partner_distributions WHERE partner=? AND period=? AND cur=?').get(r.partner, month, r.cur);
      if (ex && PERIOD_STATUS_LOCKED.includes(String(ex.status))) { skipped.push({ partner: r.partner, why: 'السطر ' + ex.status + ' — مفيش تعديل على فلوس معتمدة أو مصروفة' }); continue; }
      if (ex) {
        D.db.prepare('UPDATE partner_distributions SET share_pct=?, net_profit=?, amount=?, commission=?, updated_at=?, updated_by=? WHERE id=?')
          .run(r.share_pct, r.net_profit, r.amount, r.commission, now, actor, ex.id);
        saved.push({ code: ex.code, partner: r.partner, amount: r.amount, status: ex.status });
      } else {
        const code = D.insert('partner_distributions', { period: month, partner: r.partner, cur: r.cur, share_pct: r.share_pct, net_profit: r.net_profit, amount: r.amount, commission: r.commission, status: 'محسوب', note: 'حساب آلي من قائمة الدخل' }, actor);
        saved.push({ code, partner: r.partner, amount: r.amount, status: 'محسوب' });
      }
    }
  });
  D.bump();
  D.audit(actor, 'partner_distribute', 'partner_distributions', month, { cur: p.figures.cur, net_profit: p.figures.net_profit, saved: saved.length, skipped: skipped.length });
  return { ok: true, period: month, figures: p.figures, total_share_pct: p.total_share_pct, saved, skipped };
}

// ---------- نظرة عامة (للإدارة) ----------
function overview(month, cur) {
  const f = figures(month, cur);
  const shares = [...shareMap().values()];
  const rows = shares.map((s) => ({
    code: String(s.row.code), name: s.row.name || '', kind: s.row.kind || '', status: s.row.status || '',
    party: s.row.party || '', username: s.row.username || '',
    opening_pct: s.opening, moved_pct: s.moved, share_pct: s.now,
    capital: r2(s.row.capital), commission_pct: r2(s.row.commission_pct),
    agreement_no: s.row.agreement_no || '', join_date: s.row.join_date || '',
    dues: duesFor(s.row.code, month, cur), performance: performance(s.row.code, month, cur),
    month_amount: f.net_profit > 0 ? r2(f.net_profit * s.now) : 0,
  }));
  const dist = D.db.prepare('SELECT * FROM partner_distributions WHERE period=?').all(month).filter((r) => String(r.cur || '') === String(f.cur));
  const byStatus = {};
  for (const d of dist) byStatus[d.status] = r2((byStatus[d.status] || 0) + num(d.amount));
  return { figures: f, total_share_pct: totalShares(shares), partners: rows, distribution: { count: dist.length, by_status: byStatus, total: r2(dist.reduce((s, d) => s + num(d.amount), 0)) } };
}

// تقرير شهري للإدارة العليا: أرقام الشهر + نصيب كل شريك + اللي اتصرف
function monthlyReport(month, cur) {
  const o = overview(month, cur);
  const f = o.figures;
  const active = o.partners.filter((p) => String(p.status || '') === 'نشط');
  const distributed = o.distribution.total;
  return {
    title: 'تقرير الشركاء الشهري — ' + month,
    period: month, cur: f.cur,
    company: { revenue: f.revenue, expenses: f.expenses, net_profit: f.net_profit, deferred_revenue: f.deferred_revenue },
    shares: { total_pct: o.total_share_pct, partners: active.length },
    partners: active.filter((p) => p.share_pct > 0).map((p) => ({ code: p.code, name: p.name, share_pct: p.share_pct, amount: p.month_amount, due: p.dues.due, pending: p.dues.pending, commission: p.dues.commission })),
    distribution: { total: distributed, by_status: o.distribution.by_status, undistributed: r2(f.net_profit > 0 ? f.net_profit - distributed : 0) },
    notes: [
      'الأرقام من قائمة الدخل الرسمية (statements.js) مش من إدخال يدوي.',
      'التوزيع سجل مستقل — ما بيكتبش قيد في دفتر اليومية، والصرف بيتم بمسار السداد العادي.',
      o.total_share_pct > 1.0001 ? 'تحذير: مجموع الحصص أكبر من ١٠٠٪.' : 'مجموع الحصص في الحدود.',
    ],
  };
}

// ---------- الشريك نفسه ----------
function selfView(u, month, cur) {
  const code = myPartnerCode(u);
  if (!code) return { ok: true, partner: null, message: 'حسابك مش مربوط بسجل شريك — الإدارة تربطه من شاشة الشركاء (حقل «حساب الدخول»).' };
  const o = overview(month, cur);
  const me = o.partners.find((p) => p.code === code);
  // أرقام الشركة (الإيراد وصافي الربح) محتاجة منحة «الأرباح والهوامش» — حصة الشريك ومستحقاته له دايمًا
  const profitsOk = !isPartnerAccount(u) || !!(u._pg && u._pg.sensitive && u._pg.sensitive.profits);
  return {
    ok: true, period: month, cur: o.figures.cur, partner: me || null,
    company: profitsOk ? { revenue: o.figures.revenue, net_profit: o.figures.net_profit } : null,
    company_hidden: !profitsOk,
    distribution: D.db.prepare('SELECT code, period, cur, share_pct, amount, commission, status, paid_at FROM partner_distributions WHERE partner=? ORDER BY period DESC LIMIT 24').all(code),
  };
}

// ---------- قواعد الحفظ (بتتنادى من prepare في server.js) ----------
function checkRow(e, out, full, existing, bad) {
  if (e === 'partners') {
    const st = String(full.status || '');
    const kind = String(full.kind || '');
    if (full.share_pct != null && full.share_pct !== '' && (num(full.share_pct) < 0 || num(full.share_pct) > 1)) throw bad('نسبة الحصة يجب أن تكون بين ٠ و١٠٠٪.');
    if (st === 'نشط' && blank(full.agreement_no)) throw bad('مفيش شريك نشط من غير اتفاقية: اكتب رقم الاتفاقية المرفوعة في المستندات (أو خلّي الحالة «موقوف» لحد ما تتوقّع).');
    if (!existing && kind === 'شريك حصص' && st === 'نشط' && num(full.share_pct) <= 0) throw bad('شريك الحصص يجب أن تكون له حصة افتتاحية أكبر من صفر — أو سجّل حركة حصص بعد إنشائه.');
    if (!blank(full.username)) {
      const un = String(full.username).trim().toLowerCase();
      if (!/^[A-Za-z][A-Za-z0-9._-]{2,29}$/.test(un)) throw bad('حساب الدخول: ٣ إلى ٣٠ حرف إنجليزي أو أرقام أو . _ - ويبدأ بحرف.');
      const u2 = D.db.prepare('SELECT id, role FROM users WHERE LOWER(username)=?').get(un);
      if (!u2) throw bad('حساب الدخول «' + un + '» مش موجود. اعمل حساب بدور «شريك الشركة» الأول من شاشة المستخدمين.');
      if (String(u2.role) !== 'partner_owner') throw bad('حساب «' + un + '» دوره «' + u2.role + '» مش «شريك الشركة» — حساب الشريك لازم يكون بدور شريك الشركة.');
      const other = D.db.prepare('SELECT code FROM partners WHERE LOWER(username)=? AND code<>?').get(un, String((existing && existing.code) || ''));
      if (other) throw bad('حساب الدخول مربوط بشريك آخر (' + other.code + ').');
    }
    if (st === 'منسحب') {
      if (blank(full.exit_date)) throw bad('الانسحاب يجب له تاريخ انسحاب.');
      const sh = existing ? shareMap().get(String(existing.code)) : null;
      const nowPct = sh ? sh.now : num(full.share_pct);
      if (nowPct > 0) throw bad('الشريك لسه له حصة ' + pctTxt(nowPct) + ' — سجّل حركة تخفيض/استرداد تنقلها لصفر قبل ما تسجّل الانسحاب.');
    }
  }
  if (e === 'partner_shares') {
    const pct = num(full.pct);
    // اتفاقية الشريك §٦: نقل الحصة لطرف خارجي أو إصدار حصة لشريك جديد = موافقة ٧٥٪ من الحصص
    {
      const kind0 = String(full.kind || '');
      const target0 = D.getRow('partners', String(full.partner || ''));
      const sm0 = shareMap();
      const before0 = target0 && sm0.has(String(target0.code)) ? sm0.get(String(target0.code)).now : 0;
      const outside = !target0 || before0 <= 0;   // شريك جديد أو مفيش حصة سابقة = طرف خارجي
      if (['نقل', 'إصدار'].includes(kind0) && outside) {
        const c = num(full.consent_pct);
        if (!(c >= 0.75)) throw bad('نقل حصة لطرف خارجي أو إصدار حصة جديدة يجب أن موافقة ٧٥٪ من الحصص — سجّل نسبة الموافقة في «موافقة الشركاء %» (الحالي ' + pctTxt(c) + ').');
        if (blank(full.consent_ref)) throw bad('سجّل مرجع الموافقة (رقم المحضر أو مستند التوقيعات) — موافقة من غير مستند مش موافقة.');
      }
    }
    if (!(pct > 0) || pct > 1) throw bad('نسبة الحركة يجب أن تكون أكبر من صفر وأقل من أو تساوي ١٠٠٪.');
    const kind = String(full.kind || '');
    const target = D.getRow('partners', String(full.partner || ''));
    if (!target) throw bad('الشريك غير موجود.');
    if (String(target.status) === 'منسحب') throw bad('الشريك ' + target.code + ' منسحب — مفيش حركة حصص عليه.');
    if (kind === 'نقل') {
      if (blank(full.from_partner)) throw bad('حركة النقل يجب تحديد الشريك المنقول منه.');
      if (String(full.from_partner) === String(full.partner)) throw bad('الشريك المنقول منه والمنقول له واحد.');
      const from = D.getRow('partners', String(full.from_partner));
      if (!from) throw bad('الشريك المنقول منه غير موجود.');
      const sm = shareMap();
      const fromNow = sm.has(String(from.code)) ? sm.get(String(from.code)).now : 0;
      if (fromNow - pct < -0.0001) throw bad('الشريك ' + from.code + ' حصته الحالية ' + pctTxt(fromNow) + ' — مش ممكن ينقل ' + pctTxt(pct) + '.');
      const cur2 = totalShares([...sm.values()]);
      if (cur2 > 1.0001) throw bad('مجموع الحصص ' + pctTxt(cur2) + ' — أكبر من ١٠٠٪ قبل الحركة.');
    } else if (kind === 'تخفيض' || kind === 'استرداد') {
      const sm = shareMap();
      const nowPct = sm.has(String(target.code)) ? sm.get(String(target.code)).now : 0;
      if (nowPct - pct < -0.0001) throw bad('حصة ' + target.code + ' الحالية ' + pctTxt(nowPct) + ' — مش ممكن تخفيض ' + pctTxt(pct) + '.');
    } else {
      const sm = shareMap();
      const cur2 = r2(totalShares([...sm.values()]) + pct);
      if (cur2 > 1.0001) throw bad('إصدار ' + pctTxt(pct) + ' يخلي مجموع الحصص ' + pctTxt(cur2) + ' — أكبر من ١٠٠٪.');
    }
  }
  if (e === 'partner_withdrawals') {
    const st = String(full.status || '');
    if (!existing && ['معتمد', 'مصروف'].includes(st)) throw bad('السحب بيتسجل «مسودة» أو «بانتظار الاعتماد»، والاعتماد والصرف ليهم خطواتهم.');
    if (existing && String(existing.status) === 'مصروف') throw bad('السحب اتصرف — مينفعش يتعدل. الإلغاء بعكس مستند.');
    if (existing && String(existing.status) === 'معتمد' && st === 'معتمد' && num(full.amount) !== num(existing.amount)) throw bad('مبلغ السحب المعتمد ما يتعدلش — الغِ السحب واطلب مبلغ جديد.');
  }
  if (e === 'partner_meetings') {
    // بعد الاعتماد المحضر مقفول: التصحيح بملحق اجتماع جديد بتاريخ جديد (نظام الاجتماعات §٨)
    if (existing && String(existing.status) === 'معتمد') throw bad('الاجتماع ' + String(existing.code || '') + ' معتمد — التعديل بعد الاعتماد ممنوع. أي تصحيح بيتسجل بملحق اجتماع جديد بتاريخ جديد.');
    // النصاب بيتحسب الأول من أسماء الحاضرين، وبعدين الاعتماد بيتفحص على الرقم المحسوب
    let qOk = String(full.quorum_ok || '');
    if (!blank(full.attendees)) {
      const q = quorumFromAttendees(String(full.attendees));
      out.quorum_pct = q.pct;
      if (!('quorum_ok' in out) && blank(full.quorum_ok)) { out.quorum_ok = q.ok ? 'نعم' : 'لا'; qOk = out.quorum_ok; }
    }
    const st = String(full.status || '');
    if (st === 'معتمد') {
      if (blank(full.decisions)) throw bad('الاجتماع ما يتعتمدش من غير قرارات مكتوبة.');
      if (qOk !== 'نعم') throw bad('الاجتماع ما يتعتمدش والنصاب مش مكتمل.');
    }
  }
}

// النصاب من أسماء/أكواد الحاضرين: كل شريك موجود في نص الحضور بتتحسب حصته
function quorumFromAttendees(text) {
  const sm = shareMap();
  const t = String(text || '');
  let pct = 0; const found = [];
  for (const [code, s] of sm) {
    if (String(s.row.status || '') !== 'نشط') continue;
    const nm = String(s.row.name || '');
    if (t.includes(code) || (nm && t.includes(nm))) { pct = r2(pct + s.now); found.push(code); }
  }
  return { pct, ok: pct >= 0.5, partners: found };
}

// ---------- فلترة الصفوف لحساب الشريك (بتتنادى من مسار الكيانات العام) ----------
function rowFilter(u, e) {
  if (!isPartnerAccount(u)) return null;
  const code = myPartnerCode(u);
  if (e === 'partners') return (r) => !!code && String(r.code) === code;
  if (e === 'partner_distributions') return (r) => !!code && String(r.partner) === code;
  if (e === 'partner_shares') return (r) => !!code && (String(r.partner) === code || String(r.from_partner) === code);
  if (e === 'partner_withdrawals') return (r) => !!code && String(r.partner) === code;
  return null;
}

// ---------- المسارات ----------
async function route(ctx) {
  const { req, res, url, p, method, u, send, readBody, bad, forbid } = ctx;
  if (p[0] !== 'partners') return false;
  if (!u) { const e = new Error('سجّل الدخول'); e.status = 401; throw e; }
  const known = ['overview', 'me', 'distribute', 'report', 'performance', 'fund', 'withdrawals', 'movements', 'withdraw'];
  if (!known.includes(String(p[1] || ''))) return false;   // /api/partners و /api/partners/PT-001 مسار الكيانات العام
  const q = url.searchParams;
  const month = String(q.get('month') || lastMonth());
  const cur = String(q.get('cur') || K.BASE || 'EGP');
  const partner = isPartnerAccount(u);
  const fin = FIN_ROLES.includes(String(u.role || ''));

  if (method === 'GET' && p[1] === 'me') return send(res, 200, selfView(u, month, cur)), true;
  if (method === 'GET' && p[1] === 'overview') {
    if (partner) return send(res, 200, selfView(u, month, cur)), true;
    if (!fin) throw forbid('شاشة الشركاء للماليات والإدارة فقط');
    return send(res, 200, overview(month, cur)), true;
  }
  if (method === 'GET' && p[1] === 'performance') {
    if (!partner && !fin) throw forbid('أداء الشريك للماليات والإدارة فقط');
    const code = partner ? myPartnerCode(u) : String(q.get('partner') || '');
    if (!code) throw bad('حدد الشريك');
    return send(res, 200, performance(code, month, cur)), true;
  }
  if (method === 'GET' && p[1] === 'report') {
    if (partner) throw forbid('التقرير الشهري للإدارة العليا');
    if (!fin) throw forbid('التقرير الشهري للإدارة العليا');
    return send(res, 200, monthlyReport(month, cur)), true;
  }
  if (method === 'GET' && p[1] === 'fund') {
    if (partner) return send(res, 200, selfView(u, month, cur)), true;
    if (!fin) throw forbid('خزنة أرباح الشركاء للماليات والإدارة فقط');
    return send(res, 200, fund(cur)), true;
  }
  if (method === 'GET' && p[1] === 'movements') {
    const code = partner ? myPartnerCode(u) : String(q.get('partner') || '');
    if (!code) throw bad('حدد الشريك');
    if (!partner && !fin) throw forbid('سجل حركة الشريك للماليات والإدارة فقط');
    return send(res, 200, movements(code, cur)), true;
  }
  if (method === 'GET' && p[1] === 'withdrawals') {
    if (partner) throw forbid('قايمة السحوبات للماليات والإدارة');
    if (!fin) throw forbid('قايمة السحوبات للماليات والإدارة');
    return send(res, 200, { cur, withdrawals: fund(cur).withdrawals }), true;
  }
  if (method === 'POST' && p[1] === 'withdraw' && !p[2]) {
    if (partner) throw forbid('طلب السحب بيتعمل من الإدارة المالية');
    if (!WRITE_ROLES.includes(String(u.role || ''))) throw forbid('طلب السحب للمدير المالي أو الإدارة');
    const b = await readBody(req);
    return send(res, 200, requestWithdrawal(b || {}, u.username)), true;
  }
  if (method === 'POST' && p[1] === 'withdraw' && p[2] && p[3]) {
    if (partner) throw forbid('السحب بيتنفذ من الإدارة المالية');
    if (!WRITE_ROLES.includes(String(u.role || ''))) throw forbid('تنفيذ السحب للمدير المالي أو الإدارة');
    const b = await readBody(req);
    const code = decodeURIComponent(p[2]);
    if (p[3] === 'approve') return send(res, 200, approveWithdrawal(code, u.username)), true;
    if (p[3] === 'pay') return send(res, 200, payWithdrawal(code, b || {}, u.username)), true;
    if (p[3] === 'cancel') return send(res, 200, cancelWithdrawal(code, b || {}, u.username)), true;
    throw bad('إجراء غير معروف على السحب');
  }
  if (method === 'POST' && p[1] === 'distribute' && p[2] === 'approve') {
    if (partner) throw forbid('اعتماد التوزيع للإدارة المالية');
    if (!WRITE_ROLES.includes(String(u.role || ''))) throw forbid('اعتماد التوزيع للمدير المالي أو الإدارة');
    const b = await readBody(req);
    return send(res, 200, approvePeriod(String((b && b.period) || month), String((b && b.cur) || cur), u.username)), true;
  }
  if (method === 'POST' && p[1] === 'distribute') {
    if (partner) throw forbid('توزيع الأرباح للإدارة المالية');
    if (!WRITE_ROLES.includes(String(u.role || ''))) throw forbid('توزيع الأرباح للمدير المالي أو الإدارة');
    const b = await readBody(req);
    const m2 = String((b && b.month) || month), c2 = String((b && b.cur) || cur);
    if (b && b.commit === true) return send(res, 200, commit(m2, c2, u.username)), true;
    const pl = plan(m2, c2);
    return send(res, 200, Object.assign({ ok: true, dry_run: true }, pl)), true;
  }
  return false;
}

module.exports = { route, checkRow, rowFilter, figures, plan, commit, overview, monthlyReport, performance, duesFor, shareMap, totalShares, quorumFromAttendees, selfView, myPartnerCode, isPartnerAccount, monthBounds, lastMonth, approvePeriod, distributionEntries, ledgerFund, PDIST_GRP, PDIST_EQ, PDIST_ACC, fund, balanceOf, movements, requestWithdrawal, approveWithdrawal, payWithdrawal, cancelWithdrawal };

// ================= سحب وتوزيع الأرباح (WP-27 تكملة) =================
// خزنة الأرباح الموزعة: وعاء مستقل عن الخزينة التشغيلية، رصيده = التوزيعات المعتمدة − المسحوب.
// ما بيكتبش قيد في دفتر اليومية (نفس قاعدة التوزيع)، والفلوس بتتحرك من مسار السداد العادي.
const WITHDRAW_INFLIGHT = ['بانتظار الاعتماد', 'معتمد'];
const WITHDRAW_PAID = 'مصروف';
const CUR_OK = (c) => /^[A-Z]{3}$/.test(String(c || ''));

function distributionsOf(partnerCode, cur) {
  return D.db.prepare('SELECT code, period, cur, share_pct, net_profit, amount, commission, status, paid_at FROM partner_distributions WHERE partner=?').all(String(partnerCode))
    .filter((r) => String(r.cur || '') === String(cur));
}
function withdrawalsOf(partnerCode, cur) {
  return D.db.prepare('SELECT code, date, partner, period, amount, cur, method, ref_no, receipt_doc, status, approved_by, approved_at, paid_by, paid_at, note FROM partner_withdrawals WHERE partner=?').all(String(partnerCode))
    .filter((r) => String(r.cur || '') === String(cur));
}

// اعتماد توزيع فترة: «محسوب» → «معتمد» — بعد كده بيدخل خزنة الأرباح كرصيد مستحق للشريك
function approvePeriod(month, cur, actor) {
  const c = cur || K.BASE;
  const rows = D.db.prepare("SELECT * FROM partner_distributions WHERE period=? AND cur=? AND status='محسوب'").all(String(month), c);
  if (!rows.length) { const e = new Error('مفيش سطور توزيع «محسوب» لفترة ' + month + ' بالعملة ' + c + ' — احسب التوزيع الأول.'); e.status = 400; throw e; }
  const plan2 = plan(month, c);
  const drift = r2(plan2.figures.net_profit) - r2(rows[0].net_profit);
  if (Math.abs(drift) > 0.01) { const e = new Error('صافي الربح اتغيّر بعد حساب التوزيع (كان ' + r2(rows[0].net_profit) + ' وبقى ' + r2(plan2.figures.net_profit) + '). أعد حساب التوزيع قبل الاعتماد.'); e.status = 400; throw e; }
  const now = D.now();
  let n = 0;
  for (const r of rows) { D.db.prepare("UPDATE partner_distributions SET status='معتمد', updated_at=?, updated_by=? WHERE id=?").run(now, actor, r.id); n++; }
  D.audit(actor, 'partner_distribute_approve', 'partner_distributions', String(month), { cur: c, rows: n, amount: r2(rows.reduce((s, r) => s + num(r.amount), 0)), net_profit: r2(rows[0].net_profit) });
  D.bump();
  return { ok: true, period: String(month), cur: c, approved: n, amount: r2(rows.reduce((s, r) => s + num(r.amount), 0)) };
}

// ---------- أرباح الشركاء في شجرة الحسابات ----------
// التوزيع المعتمد والمسحوب مصدرهما واحد: القيود اللي بتتولد هنا هي نفسها اللي بتظهر في دفتر اليومية
// (journal.js بينادي الدالة دي)، فرصيد الخزنة = رصيد حساب الالتزام في الشجرة، مش رقم محسوب في مكان تاني.
function partnerNameOf() { return new Map(D.db.prepare('SELECT code, name FROM partners').all().map((r) => [String(r.code), String(r.name || r.code)])); }

function distributionEntries() {
  const out = []; const nm = partnerNameOf();
  const dist = D.db.prepare("SELECT code, period, cur, partner, amount, commission, status, updated_at, paid_at FROM partner_distributions WHERE status IN ('معتمد','مدفوع')").all();
  for (const d of dist) {
    // UJ-PTN-7: العمولة بتتقيد مع التوزيع — التزام واحد للشريك، فالصندوق والرصيد بيتطابقوا
    const amount = r2(num(d.amount) + num(d.commission)); if (!(amount > 0)) continue;
    const code = String(d.partner); const name = nm.get(code) || code;
    const date = String(d.updated_at || d.paid_at || (String(d.period) + '-28')).slice(0, 10);
    out.push({ date, ref: d.code, kind: 'توزيع أرباح الشركاء', text: 'اعتماد توزيع أرباح ' + d.period + ' — ' + name, cur: String(d.cur || K.BASE), partner: code,
      lines: [
        { account: PDIST_EQ, group: PDIST_EQ, party: null, debit: amount, credit: 0 },
        { account: PDIST_ACC + ' — ' + name, group: PDIST_GRP, party: code, debit: 0, credit: amount },
      ] });
  }
  const wd = D.db.prepare("SELECT code, date, partner, amount, cur, method, status, paid_at FROM partner_withdrawals WHERE status='مصروف'").all();
  for (const w of wd) {
    const amount = r2(w.amount); if (!(amount > 0)) continue;
    const code = String(w.partner); const name = nm.get(code) || code;
    const date = String(w.paid_at || w.date || '').slice(0, 10);
    out.push({ date, ref: w.code, kind: 'صرف أرباح الشركاء', text: 'صرف أرباح ' + name + (w.method ? ' — ' + w.method : ''), cur: String(w.cur || K.BASE), partner: code,
      lines: [
        { account: PDIST_ACC + ' — ' + name, group: PDIST_GRP, party: code, debit: amount, credit: 0 },
        { account: 'النقدية — ' + (w.method || 'غير محدد'), group: 'النقدية', party: null, debit: 0, credit: amount },
      ] });
  }
  return out;
}

// رصيد الخزنة من القيود نفسها: دائن − مدين على مجموعة «أرباح موزعة مستحقة للشركاء»
function ledgerFund(cur) {
  const c = cur || K.BASE;
  const rows = distributionEntries().filter((e) => e.cur === c);
  const per = new Map();
  let earned = 0, paid = 0;
  for (const e of rows) for (const l of e.lines) {
    if (l.group !== PDIST_GRP) continue;
    const k = String(l.party || ''); const x = per.get(k) || per.set(k, { earned: 0, paid: 0 }).get(k);
    x.earned = r2(x.earned + l.credit); x.paid = r2(x.paid + l.debit);
    earned = r2(earned + l.credit); paid = r2(paid + l.debit);
  }
  return { cur: c, earned, paid, balance: r2(earned - paid), per_partner: per, entries: rows };
}

// رصيد الشريك: مستحق − مسحوب − معلّق
function balanceOf(partnerCode, cur) {
  const c = cur || K.BASE;
  const dist = distributionsOf(partnerCode, c);
  // UJ-PTN-7: العمولة جزء من رصيد الشريك — مش رقم على جنب ما يتسحبش
  const net = (r) => num(r.amount) + num(r.commission);
  const earned = r2(dist.filter((r) => ['معتمد', 'مدفوع'].includes(String(r.status))).reduce((s, r) => s + net(r), 0));
  const legacyPaid = r2(dist.filter((r) => String(r.status) === 'مدفوع' || !!r.paid_at).reduce((s, r) => s + net(r), 0));
  const wd = withdrawalsOf(partnerCode, c);
  const paidW = r2(wd.filter((r) => String(r.status) === WITHDRAW_PAID).reduce((s, r) => s + num(r.amount), 0));
  const inflight = r2(wd.filter((r) => WITHDRAW_INFLIGHT.includes(String(r.status))).reduce((s, r) => s + num(r.amount), 0));
  const paid = r2(paidW + legacyPaid);
  const unapproved = r2(dist.filter((r) => String(r.status) === 'محسوب').reduce((s, r) => s + net(r), 0));
  return { cur: c, earned, paid, paid_withdrawals: paidW, legacy_paid: legacyPaid, inflight, unapproved, available: r2(earned - paid - inflight), drafts: r2(wd.filter((r) => String(r.status) === 'مسودة').reduce((s, r) => s + num(r.amount), 0)) };
}

// صفوف الخزنة: كل شريك ورصيده + إجمالي الخزنة
function fund(cur) {
  const c = cur || K.BASE;
  const shares = [...shareMap().values()];
  const led = ledgerFund(c);
  const rows = shares.map((s) => {
    const b = balanceOf(s.row.code, c);
    const lp = led.per_partner.get(String(s.row.code)) || { earned: 0, paid: 0 };
    return Object.assign({ code: String(s.row.code), name: s.row.name || '', status: s.row.status || '', share_pct: s.now, commission_pct: r2(s.row.commission_pct) }, b,
      { ledger_earned: r2(lp.earned), ledger_paid: r2(lp.paid), ledger_balance: r2(lp.earned - lp.paid), available: r2(lp.earned - lp.paid - b.inflight) });
  });
  const active = rows.filter((r) => String(r.status) === 'نشط');
  const totals = {
    earned: r2(led.earned),          // من الشجرة
    paid: r2(led.paid),              // من الشجرة
    ledger_balance: r2(led.balance), // رصيد حساب الالتزام = المتاح قبل المعلّق
    inflight: r2(rows.reduce((s, r) => s + r.inflight, 0)),
    available: r2(rows.reduce((s, r) => s + r.available, 0)),
    unapproved: r2(rows.reduce((s, r) => s + r.unapproved, 0)),
  };
  // توزيعات اتحسبت ولسه محتاجة اعتماد — الخزنة ما بتحسبهاش مستحق لحد ما تُعتمد
  const pend = D.db.prepare("SELECT period, cur, COUNT(*) n, SUM(amount) amount FROM partner_distributions WHERE cur=? AND status='محسوب' GROUP BY period, cur ORDER BY period DESC").all(c);
  const periods_unapproved = pend.map((x) => ({ period: String(x.period), cur: String(x.cur), rows: +x.n, amount: r2(x.amount) }));
  const pending = D.db.prepare("SELECT code, date, partner, period, amount, cur, method, ref_no, receipt_doc, status, approved_by, approved_at, paid_by, paid_at, note FROM partner_withdrawals WHERE cur=? AND status<>'ملغى' ORDER BY date DESC, id DESC").all(c);
  const nameOf = new Map(rows.map((r) => [r.code, r.name]));
  for (const p of pending) p.partner_name = nameOf.get(String(p.partner)) || String(p.partner);
  return { cur: c, totals, partners: rows, active_count: active.length, withdrawals: pending, periods_unapproved, ledger: { account: '2100', name: PDIST_ACC, group: PDIST_GRP, equity_group: PDIST_EQ, balance: r2(led.balance) }, as_of: K.todayISO() };
}

// سجل حركة الشريك: توزيعات + سحوبات برصيد جارٍ
function movements(partnerCode, cur) {
  const c = cur || K.BASE;
  const rows = [];
  for (const d of distributionsOf(partnerCode, c)) if (['معتمد', 'مدفوع'].includes(String(d.status))) rows.push({ date: String(d.period) + '-28', kind: 'توزيع أرباح', ref: d.code, in: r2(d.amount), out: 0, status: d.status, by: '' });
  for (const w of withdrawalsOf(partnerCode, c)) if ([WITHDRAW_PAID, 'معتمد', 'بانتظار الاعتماد'].includes(String(w.status))) rows.push({ date: w.date || '', kind: 'سحب', ref: w.code, in: 0, out: r2(w.amount), status: w.status, by: w.paid_by || w.approved_by || '' });
  rows.sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.ref).localeCompare(String(b.ref)));
  let bal = 0;
  for (const r of rows) { bal = r2(bal + r.in - r.out); r.balance = bal; }
  return { partner: String(partnerCode), cur: c, rows, balance: bal };
}

function wdRow(code) { return D.db.prepare('SELECT * FROM partner_withdrawals WHERE code=?').get(String(code || '')); }

function requestWithdrawal(b, actor) {
  const partner = D.getRow('partners', String((b && b.partner) || ''));
  if (!partner) { const e = new Error('الشريك غير موجود'); e.status = 400; throw e; }
  if (String(partner.status) === 'منسحب') { const e = new Error('الشريك ' + partner.code + ' منسحب — مفيش سحب.'); e.status = 400; throw e; }
  const amount = r2(num(b && b.amount));
  if (!(amount > 0)) { const e = new Error('اكتب مبلغ السحب.'); e.status = 400; throw e; }
  const cur = String((b && b.cur) || K.BASE);
  if (!CUR_OK(cur)) { const e = new Error('عملة غير معروفة'); e.status = 400; throw e; }
  const bal = balanceOf(partner.code, cur);
  if (amount > bal.available + 0.011) {
    const e = new Error('المبلغ أكبر من المتاح للشريك ' + (partner.name || partner.code) + ': المتاح ' + bal.available + ' ' + cur + ' (مستحق ' + bal.earned + ' − مسحوب ' + bal.paid + ' − معلّق ' + bal.inflight + ').');
    e.status = 400; throw e;
  }
  const status = ['مسودة', 'بانتظار الاعتماد'].includes(String((b && b.status) || '')) ? String(b.status) : 'بانتظار الاعتماد';
  const code = D.insert('partner_withdrawals', {
    date: /^\d{4}-\d{2}-\d{2}$/.test(String((b && b.date) || '')) ? b.date : K.todayISO(),
    partner: partner.code, period: String((b && b.period) || '').slice(0, 40) || null, amount, cur,
    method: String((b && b.method) || '').slice(0, 40) || null, ref_no: String((b && b.ref_no) || '').slice(0, 120) || null,
    receipt_doc: String((b && b.receipt_doc) || '').slice(0, 120) || null, status, note: String((b && b.note) || '').slice(0, 300) || null,
  }, actor);
  D.audit(actor, 'partner_withdraw_request', 'partner_withdrawals', code, { partner: partner.code, amount, cur, status });
  D.bump();
  return { ok: true, code, status, balance: balanceOf(partner.code, cur) };
}

function approveWithdrawal(code, actor) {
  const w = wdRow(code); if (!w) { const e = new Error('السحب غير موجود'); e.status = 404; throw e; }
  if (!['مسودة', 'بانتظار الاعتماد'].includes(String(w.status))) { const e = new Error('السحب ' + code + ' حالته «' + w.status + '» — مينفعش يتعتمد.'); e.status = 400; throw e; }
  const bal = balanceOf(w.partner, w.cur);
  if (num(w.amount) > bal.available + 0.011) { const e = new Error('المتاح للشريك اتغيّر: المتاح دلوقتي ' + bal.available + ' ' + w.cur + ' والمطلوب ' + w.amount + '. ارفض السحب واطلب مبلغ جديد.'); e.status = 400; throw e; }
  D.db.prepare("UPDATE partner_withdrawals SET status='معتمد', approved_by=?, approved_at=?, updated_at=?, updated_by=? WHERE code=?").run(actor, D.now(), D.now(), actor, code);
  D.audit(actor, 'partner_withdraw_approve', 'partner_withdrawals', code, { partner: w.partner, amount: w.amount, cur: w.cur });
  D.bump();
  return { ok: true, code, status: 'معتمد' };
}

function payWithdrawal(code, b, actor) {
  const w = wdRow(code); if (!w) { const e = new Error('السحب غير موجود'); e.status = 404; throw e; }
  if (String(w.status) !== 'معتمد') { const e = new Error('السحب ' + code + ' لازم يكون «معتمد» قبل الصرف (حالته «' + w.status + '»).'); e.status = 400; throw e; }
  const method = String((b && b.method) || w.method || '').trim();
  if (!method) { const e = new Error('اكتب طريقة الصرف (تحويل بنكي / إنستاباي / كاش).'); e.status = 400; throw e; }
  const ref = String((b && b.ref_no) || w.ref_no || '').trim();
  if (!ref && method !== 'كاش' && method !== 'نقدي') { const e = new Error('طريقة «' + method + '» محتاجة مرجع التحويل أو رقم الشيك.'); e.status = 400; throw e; }
  const receipt = String((b && b.receipt_doc) || w.receipt_doc || '').trim();
  if (!receipt) { const e = new Error('الصرف لازم يتسجل معاه إيصال/مستند (رقم المستند في مستودع المستندات).'); e.status = 400; throw e; }
  D.db.prepare("UPDATE partner_withdrawals SET status='مصروف', method=?, ref_no=?, receipt_doc=?, paid_by=?, paid_at=?, updated_at=?, updated_by=? WHERE code=?").run(method, ref || null, receipt, actor, D.now(), D.now(), actor, code);
  D.audit(actor, 'partner_withdraw_pay', 'partner_withdrawals', code, { partner: w.partner, amount: w.amount, cur: w.cur, method, ref });
  D.bump();
  return { ok: true, code, status: 'مصروف', balance: balanceOf(w.partner, w.cur) };
}

function cancelWithdrawal(code, b, actor) {
  const w = wdRow(code); if (!w) { const e = new Error('السحب غير موجود'); e.status = 404; throw e; }
  if (String(w.status) === WITHDRAW_PAID) { const e = new Error('السحب ' + code + ' اتصرف — الإلغاء بعكس مستند، مش بإلغاء السجل.'); e.status = 400; throw e; }
  if (String(w.status) === 'ملغى') return { ok: true, code, status: 'ملغى', already: true };
  const reason = String((b && b.reason) || '').slice(0, 300);
  D.db.prepare("UPDATE partner_withdrawals SET status='ملغى', note=COALESCE(NULLIF(?,''),note), updated_at=?, updated_by=? WHERE code=?").run(reason, D.now(), actor, code);
  D.audit(actor, 'partner_withdraw_cancel', 'partner_withdrawals', code, { partner: w.partner, amount: w.amount, reason });
  D.bump();
  return { ok: true, code, status: 'ملغى' };
}

// ROLE-LISTS-EXPORTED (١ يناير ٢٠٢٧): القوايم دي كانت حبيسة جوه الملف — مفيش مصدر واحد
// للصلاحيات بسببها. تصدير بحت، مفيش سلوك بيتغيّر.
try { module.exports.FIN_ROLES = FIN_ROLES; } catch (e) {}
try { module.exports.WRITE_ROLES = WRITE_ROLES; } catch (e) {}
