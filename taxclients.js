'use strict';
// taxclients.js — UJ-TX-07 (2026-12-22): تقرير ضريبي لكل عميل — موديول منفصل بقصد.
// السبب: tax.js هو موديول الضريبة الأصلي (حساب الضريبة + السداد + الخصم والتحصيل)، وأي تعديل
// جواه بيستبدل ملف موجود وقت الدمج (وده اللي حصل في ٢٢ ديسمبر: tax.js وinstallments.js اتريفرتوا).
// فالملف ده بيضيف التقرير الجديد **من غير ما يلمس tax.js**: بياخد items() من tax.js وcompute من compute.js
// وبيعرض GET /api/tax-clients (وليس /api/tax/*) — فالميزتين شغالين مع بعض.
const M = require('./meta');
const K = require('./compute');
const TAX = require('./tax');
const { N, round2 } = K;
const items = (c) => TAX.items(c);

// UJ-TX-07 (2026-12-22): تقرير ضريبي لكل عميل — كل ضريبة قيمة مضافة مؤكدة على العميل مجمّعة،
// مع رقمه الضريبي/القومي، وتفصيل شهري، والضريبة اللي العميل خصمها مننا (خصم وتحصيل) كعمود منفصل.
//   طرف · فترة (من/إلى) · نوع (قيمة مضافة / خصم وتحصيل) · إجمالي (قبل الضريبة) · ضريبة · صافي (إجمالي + ضريبة)
const MAX_ROWS = 50000;   // نفس سقف الدفتر: فوق كده 413
function clients(curArg, opts) {
  const o = opts || {}; const from = String(o.from || '').slice(0, 10), to = String(o.to || '').slice(0, 10), only = String(o.party || '').trim();
  const c = K.computeAll(); const allIts = items(c);
  const curs = [...new Set([K.BASE, ...allIts.map(x => x.cur)])]; const cur = curs.includes(curArg) ? curArg : K.BASE;
  const par = c.maps.par || new Map();
  const inRange = (d) => { const x = String(d || c.today).slice(0, 10); return (!from || x >= from) && (!to || x <= to); };
  const m = new Map();
  const rowOf = (code, nm) => m.get(code) || m.set(code, { party: code, party_name: nm || code, tax_no: '', national_id: '', documents: 0, base: 0, vat: 0, net: 0, wht_withheld: 0, months: [] }).get(code);
  for (const x of allIts) {
    if (x.cur !== cur || !inRange(x.date)) continue;
    if (only && String(x.party || '') !== only) continue;
    const p = par.get(x.party) || {};
    const r = rowOf(x.party, x.party_name || p.name);
    r.party_name = x.party_name || p.name || r.party_name;
    r.tax_no = p.tax_no || r.tax_no || '';
    r.national_id = p.national_id || r.national_id || '';
    r.documents++; r.base = round2(r.base + N(x.base)); r.vat = round2(r.vat + N(x.vat)); r.net = round2(r.net + N(x.base) + N(x.vat));
    const mo = String(x.date || c.today).slice(0, 7);
    let mm = r.months.find((z) => z.period === mo);
    if (!mm) { mm = { period: mo, documents: 0, base: 0, vat: 0, net: 0, wht_withheld: 0 }; r.months.push(mm); }
    mm.documents++; mm.base = round2(mm.base + N(x.base)); mm.vat = round2(mm.vat + N(x.vat)); mm.net = round2(mm.net + N(x.base) + N(x.vat));
  }
  // ضريبة خصمها العملاء مننا (خصم وتحصيل) — نفس مصدر قيود الحسابات
  for (const l of (c.R.ledger || [])) {
    if (l._void || l.merged || l.type !== M.WHT_C || l.cur !== cur || N(l.total) === 0) continue;
    if (!inRange(l.date)) continue;
    if (only && String(l.party || '') !== only) continue;
    const r = rowOf(l.party, (par.get(l.party) || {}).name);
    r.wht_withheld = round2(r.wht_withheld + N(l.total));
    const mo = String(l.date || c.today).slice(0, 7);
    let mm = r.months.find((z) => z.period === mo);
    if (!mm) { mm = { period: mo, documents: 0, base: 0, vat: 0, net: 0, wht_withheld: 0 }; r.months.push(mm); }
    mm.wht_withheld = round2(mm.wht_withheld + N(l.total));
  }
  const rows = [...m.values()].map((r) => Object.assign(r, { months: r.months.sort((a, b) => b.period.localeCompare(a.period)) }))
    .filter((r) => r.vat !== 0 || r.wht_withheld !== 0)
    .sort((a, b) => b.vat - a.vat || String(a.party_name).localeCompare(String(b.party_name), 'ar'));
  const totals = rows.reduce((a, r) => ({ base: round2(a.base + r.base), vat: round2(a.vat + r.vat), net: round2(a.net + r.net), wht_withheld: round2(a.wht_withheld + r.wht_withheld), documents: a.documents + r.documents }), { base: 0, vat: 0, net: 0, wht_withheld: 0, documents: 0 });
  return { currency: cur, currencies: curs, from: from || null, to: to || null, party: only || null, rows, totals, count: rows.length };
}

// CSV للتقرير: سطر لكل طرف × شهر × نوع (قيمة مضافة / خصم وتحصيل)
function clientsCsv(data) {
  const esc = (v) => { const t = v == null ? '' : String(v); return /[",\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
  const out = ['الطرف,الكود,الرقم الضريبي,الفترة,النوع,عدد المستندات,الإجمالي,الضريبة,الصافي'];
  for (const r of data.rows) for (const m of r.months) {
    if (m.vat !== 0) out.push([r.party_name, r.party, r.tax_no || r.national_id || '', m.period, 'قيمة مضافة', m.documents, m.base, m.vat, m.net].map(esc).join(','));
    if (m.wht_withheld !== 0) out.push([r.party_name, r.party, r.tax_no || r.national_id || '', m.period, 'خصم وتحصيل', '', '', m.wht_withheld, ''].map(esc).join(','));
  }
  out.push(['الإجمالي', '', '', '', '', data.totals.documents, data.totals.base, data.totals.vat, data.totals.net].map(esc).join(','));
  return out.join('\n');
}


// ---------------------------------------------------------------------------
// UJ-TX-07 (2026-12-25): GET /api/tax/by-party — نفس تقرير الضريبة لكل عميل، لكن بالشكل اللي
// شاشة الضرايب (`public/app.js` لوحة «تقرير ضريبي لكل عميل») بتنادي عليه فعلاً.
// العيب اللي الملف ده بيقفله: الشاشة كانت بتنادي /api/tax/by-party والراوت مش موجود،
// والغلط متبلّع في catch فاضي فاللوحة بتطلع فاضية بصمت.
// المصدر واحد: نفس items() بتاع tax.js اللي التقرير التاني بيقرا منه — مفيش مصدر تاني للأرقام.
//   GET /api/tax/by-party?month=YYYY-MM&cur=الجنيه
//   { rows:[{party,client,party_name,tax_no,invoices,base,vat,rate,last}], totals:{invoices,base,vat,rate,clients} }
function byParty(curArg, month, opts) {
  const o = opts || {};
  const mo = /^\d{4}-\d{2}$/.test(String(month || '')) ? String(month) : null;
  const from = mo ? mo + '-01' : (String(o.from || '').slice(0, 10) || null);
  // ٢٩ ديسمبر ٢٠٢٦ (عيوب برود — main ١:١٦ص): كان `mo + '-31'`، فالتقرير بيبني تاريخ نهاية **مستحيل**
  //   (2026-11-31 · 2026-02-31). التاريخ المستحيل بيخلي المقارنة النصية `d > to` تسقط أي يوم بين
  //   آخر يوم حقيقي و«31» — يعني صفوف آخر الشهر تختفي من التقرير في الشهور القصيرة.
  //   بقى آخر يوم حقيقي في الشهر: Date.UTC(y, mo, 0) = يوم ٠ من الشهر اللي بعده = آخر يوم في mo.
  const monthEnd = (m) => {
    const y = +String(m).slice(0, 4), mm = +String(m).slice(5, 7);
    return m + '-' + String(new Date(Date.UTC(y, mm, 0)).getUTCDate()).padStart(2, '0');
  };
  const to = mo ? monthEnd(mo) : (String(o.to || '').slice(0, 10) || null);
  const c = K.computeAll(); const allIts = items(c);
  const curs = [...new Set([K.BASE, ...allIts.map((x) => x.cur)])]; const cur = curs.includes(curArg) ? curArg : K.BASE;
  const par = c.maps.par || new Map();
  const m = new Map();
  const rowOf = (code, nm) => m.get(code) || m.set(code, { party: code, client: nm || code, party_name: nm || code, tax_no: '', invoices: 0, base: 0, vat: 0, rate: null, last: null }).get(code);
  for (const x of allIts) {
    if (x.cur !== cur) continue;
    const d = String(x.date || c.today).slice(0, 10);
    if (from && d < from) continue;
    if (to && d > to) continue;
    const p = par.get(x.party) || {};
    const r = rowOf(x.party, x.party_name || p.name);
    r.party_name = x.party_name || p.name || r.party_name;
    r.client = r.party_name;
    r.tax_no = p.tax_no || p.national_id || r.tax_no || '';
    r.invoices++; r.base = round2(r.base + N(x.base)); r.vat = round2(r.vat + N(x.vat));
    if (!r.last || d > r.last) r.last = d;
  }
  const rows = [...m.values()].map((r) => Object.assign(r, { rate: r.base ? round2((r.vat / r.base) * 100) : null }))
    .filter((r) => r.vat !== 0 || r.invoices > 0)
    .sort((a, b) => b.vat - a.vat || String(a.party_name).localeCompare(String(b.party_name), 'ar'));
  const totals = rows.reduce((a, r) => ({ invoices: a.invoices + r.invoices, base: round2(a.base + r.base), vat: round2(a.vat + r.vat) }), { invoices: 0, base: 0, vat: 0 });
  totals.rate = totals.base ? round2((totals.vat / totals.base) * 100) : null;
  totals.clients = rows.length;
  return { currency: cur, currencies: curs, month: mo, from: from || null, to: to || null, rows, totals, count: rows.length };
}

// راوت /api/tax/by-party — نفس بوابة القراءة بتاعة التقرير التاني (إدارة وحسابات بس).
async function routeByParty(ctx) {
  const { res, url, method, u, send, forbid, nf } = ctx;
  const role = String((u && u.role) || '');
  if (!READ.includes(role)) throw forbid('تقرير الضريبة لكل عميل للإدارة والحسابات فقط');
  if (method !== 'GET') throw nf('مسار تقرير الضريبة للقراءة فقط');
  const q = (k) => (url && url.searchParams.get(k)) || null;
  return send(res, 200, byParty(q('cur'), q('month'), { from: q('from'), to: q('to') })), true;
}

const READ = ['accountant', 'admin', 'executive', 'fin_mgr', 'acc_mgr', 'reviewer'];

async function route({ req, res, url, p, method, u, send, readBody, bad, forbid, nf }) {
  if (!p || p[0] !== 'tax-clients') return false;
  const role = String((u && u.role) || '');
  if (!READ.includes(role)) throw forbid('تقرير الضريبة لكل عميل للإدارة والحسابات فقط');
  if (method !== 'GET') throw nf('مسار تقرير الضريبة للقراءة فقط');
  const q = (k) => (url && url.searchParams.get(k)) || null;
  const data = clients(q('cur'), { from: q('from'), to: q('to'), party: q('party') });
  if (data.count > MAX_ROWS) {
    res.writeHead(413, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('التقرير أكبر من ' + MAX_ROWS + ' صف — ضيّق الفترة أو اختار طرف أو عملة');
    return true;
  }
  if (String(q('format') || '').toLowerCase() === 'csv') {
    const csv = clientsCsv(data);
    if (csv.split('\n').length > MAX_ROWS) {
      res.writeHead(413, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('التصدير أكبر من ' + MAX_ROWS + ' صف — ضيّق الفترة أو اختار طرف أو عملة');
      return true;
    }
    res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="tax-per-client.csv"', 'Cache-Control': 'no-store' });
    res.end('\ufeff' + csv);
    return true;
  }
  return send(res, 200, data), true;
}

module.exports = { clients, clientsCsv, byParty, routeByParty, MAX_ROWS, route, READ };
