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
  const rows = (c.R.operations || []).filter((o) => !K.TEST_FLAG(o) && (String(o.client || '') === party || String(o.supplier || '') === party));
  const inMonth = rows.filter((o) => { const d = String(o.start_date || o.date || '').slice(0, 7); return d === month; });
  const sum = (arr, f) => r2(arr.reduce((s, o) => s + num(o[f]), 0));
  const by = new Map();
  for (const o of rows) {
    const m = String(o.start_date || o.date || '').slice(0, 7); if (!m) continue;
    const t = by.get(m) || { month: m, trips: 0, revenue: 0, margin: 0 };
    t.trips++; t.revenue = r2(t.revenue + num(o.cinv)); t.margin = r2(t.margin + num(o.cinv) - num(o.sinv));
    by.set(m, t);
  }
  return {
    party, cur: cur || K.BASE, period: month, from: b.from, to: b.to,
    trips: inMonth.length, revenue: sum(inMonth, 'cinv'), margin: r2(sum(inMonth, 'cinv') - sum(inMonth, 'sinv')),
    all_time: { trips: rows.length, revenue: sum(rows, 'cinv'), margin: r2(sum(rows, 'cinv') - sum(rows, 'sinv')) },
    by_month: [...by.values()].sort((a, b2) => a.month.localeCompare(b2.month)).slice(-12),
  };
}

// المستحقات: توزيعات معتمدة ومش مصروفة + عمولة الشهر للشريك التجاري
function duesFor(partnerCode, month, cur) {
  const rows = D.db.prepare("SELECT code, period, cur, amount, status, paid_at, commission FROM partner_distributions WHERE partner=?").all(String(partnerCode));
  const c = cur || K.BASE;
  const mine = rows.filter((r) => String(r.cur || '') === String(c));
  const due = r2(mine.filter((r) => String(r.status) === 'معتمد' && !r.paid_at).reduce((s, r) => s + num(r.amount), 0));
  const pending = r2(mine.filter((r) => String(r.status) === 'محسوب').reduce((s, r) => s + num(r.amount), 0));
  const paid = r2(mine.filter((r) => String(r.status) === 'مدفوع' || !!r.paid_at).reduce((s, r) => s + num(r.amount), 0));
  const commission = r2(mine.filter((r) => String(r.period) === month).reduce((s, r) => s + num(r.commission), 0));
  return { cur: c, due, pending, paid, commission };
}

// ---------- التوزيع ----------
function plan(month, cur) {
  const f = figures(month, cur);
  const shares = shareMap();
  const active = [...shares.values()].filter((s) => String(s.row.status || '') === 'نشط' && s.now > 0);
  const total = totalShares([...shares.values()]);
  if (total > 1.0001) { const e = new Error('مجموع حصص الشركاء النشطين ' + pctTxt(total) + ' — أكبر من ١٠٠٪. صلّح الحصص الأول.'); e.status = 400; throw e; }
  const rows = active.map((s) => {
    const amount = f.net_profit > 0 ? r2(f.net_profit * s.now) : 0;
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
    if (full.share_pct != null && full.share_pct !== '' && (num(full.share_pct) < 0 || num(full.share_pct) > 1)) throw bad('نسبة الحصة لازم تكون بين ٠ و١٠٠٪.');
    if (st === 'نشط' && blank(full.agreement_no)) throw bad('مفيش شريك نشط من غير اتفاقية: اكتب رقم الاتفاقية المرفوعة في المستندات (أو خلّي الحالة «موقوف» لحد ما تتوقّع).');
    if (!existing && kind === 'شريك حصص' && st === 'نشط' && num(full.share_pct) <= 0) throw bad('شريك الحصص لازم تكون له حصة افتتاحية أكبر من صفر — أو سجّل حركة حصص بعد إنشائه.');
    if (!blank(full.username)) {
      const un = String(full.username).trim().toLowerCase();
      if (!/^[A-Za-z][A-Za-z0-9._-]{2,29}$/.test(un)) throw bad('حساب الدخول: ٣ إلى ٣٠ حرف إنجليزي أو أرقام أو . _ - ويبدأ بحرف.');
      const u2 = D.db.prepare('SELECT id, role FROM users WHERE LOWER(username)=?').get(un);
      if (!u2) throw bad('حساب الدخول «' + un + '» مش موجود. اعمل حساب بدور «شريك الشركة» الأول من شاشة المستخدمين.');
      if (String(u2.role) !== 'partner_owner') throw bad('حساب «' + un + '» دوره «' + u2.role + '» مش «شريك الشركة» — حساب الشريك لازم يكون بدور شريك الشركة.');
      const other = D.db.prepare('SELECT code FROM partners WHERE LOWER(username)=? AND code<>?').get(un, String((existing && existing.code) || ''));
      if (other) throw bad('حساب الدخول مربوط بشريك تاني (' + other.code + ').');
    }
    if (st === 'منسحب') {
      if (blank(full.exit_date)) throw bad('الانسحاب لازم له تاريخ انسحاب.');
      const sh = existing ? shareMap().get(String(existing.code)) : null;
      const nowPct = sh ? sh.now : num(full.share_pct);
      if (nowPct > 0) throw bad('الشريك لسه له حصة ' + pctTxt(nowPct) + ' — سجّل حركة تخفيض/استرداد تنقلها لصفر قبل ما تسجّل الانسحاب.');
    }
  }
  if (e === 'partner_shares') {
    const pct = num(full.pct);
    if (!(pct > 0) || pct > 1) throw bad('نسبة الحركة لازم تكون أكبر من صفر وأقل من أو تساوي ١٠٠٪.');
    const kind = String(full.kind || '');
    const target = D.getRow('partners', String(full.partner || ''));
    if (!target) throw bad('الشريك غير موجود.');
    if (String(target.status) === 'منسحب') throw bad('الشريك ' + target.code + ' منسحب — مفيش حركة حصص عليه.');
    if (kind === 'نقل') {
      if (blank(full.from_partner)) throw bad('حركة النقل لازم تحدد الشريك المنقول منه.');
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
  if (e === 'partner_meetings') {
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
  return null;
}

// ---------- المسارات ----------
async function route(ctx) {
  const { req, res, url, p, method, u, send, readBody, bad, forbid } = ctx;
  if (p[0] !== 'partners') return false;
  if (!u) { const e = new Error('سجّل الدخول'); e.status = 401; throw e; }
  const known = ['overview', 'me', 'distribute', 'report', 'performance'];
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

module.exports = { route, checkRow, rowFilter, figures, plan, commit, overview, monthlyReport, performance, duesFor, shareMap, totalShares, quorumFromAttendees, selfView, myPartnerCode, isPartnerAccount, monthBounds, lastMonth };
