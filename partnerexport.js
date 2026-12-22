'use strict';
// partnerexport.js — UJ-PTN-5: تبادل/تصدير بيانات الشريك.
//   قبل كده: شاشة الشريك (partners/me) بتعرض حصته وتوزيعاته وبس — مفيش أي زر تصدير،
//   والتصدير الموجود public-api.js /partner/summary بمفتاح API للإدارة، وpartners.js:347 بيرفض حساب الشريك.
//   هنا: الشريك نفسه بيصدّر بياناته المتفق عليها (حصته · نصيبه الشهري · توزيعاته · مستحقاته · أداؤه)
//   كملف CSV من حسابه. قراءة بس، والبيانات من نفس selfView اللي الشاشة بتقرا منه — مفيش مصدر تاني.
const CSV_HEAD = ['الفترة', 'الحصة %', 'نصيبي من أرباح الشهر', 'العمولة', 'مستحق معتمد', 'بانتظار الاعتماد', 'حالة السداد'];

function csvCell(v) {
  const s = v == null ? '' : String(v);
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
const csvLine = (arr) => arr.map(csvCell).join(',');

// دالة نقية: بتاخد رد selfView زي ما هو، وترجّع نص CSV
function build(self) {
  const d = self || {}, p = d.partner || {};
  const lines = [];
  lines.push(csvLine(['بيانات الشريك — تصدير']));
  lines.push(csvLine(['الشريك', p.name || p.code || '']));
  lines.push(csvLine(['الكود', p.code || '']));
  lines.push(csvLine(['الفترة', d.period || '']));
  lines.push(csvLine(['العملة', d.cur || 'EGP']));
  lines.push(csvLine(['الحصة %', p.share_pct == null ? '' : Math.round(Number(p.share_pct) * 10000) / 100]));
  lines.push(csvLine(['نصيبي من أرباح الشهر', p.month_amount == null ? '' : p.month_amount]));
  lines.push(csvLine(['مستحق معتمد', (p.dues && p.dues.due) || 0]));
  lines.push(csvLine(['بانتظار الاعتماد', (p.dues && p.dues.pending) || 0]));
  if (d.company) {
    lines.push(csvLine(['إيراد الشركة', d.company.revenue == null ? '' : d.company.revenue]));
    lines.push(csvLine(['صافي ربح الشركة', d.company.net_profit == null ? '' : d.company.net_profit]));
  }
  if (p.performance && p.performance.party) lines.push(csvLine(['أدائي — نقلات الشهر', p.performance.trips || 0, 'إيراد', p.performance.revenue || 0, 'هامش', p.performance.margin || 0]));
  lines.push('');
  lines.push(csvLine(CSV_HEAD));
  for (const r of d.distribution || []) {
    lines.push(csvLine([r.period || '', r.share_pct == null ? '' : Math.round(Number(r.share_pct) * 10000) / 100, r.amount == null ? '' : r.amount, r.commission == null ? '' : r.commission, '', '', r.paid_at ? 'مصروف ' + String(r.paid_at).slice(0, 10) : (r.status || '')]));
  }
  return lines.join('\r\n') + '\r\n';
}

async function route({ req, res, p, method, u, forbid, nf, bad, url }) {
  if (!p || p[0] !== 'partners' || p[1] !== 'me' || p[2] !== 'export') return false;
  if (method !== 'GET') throw nf();
  const PR = require('./partners');
  if (!PR.myPartnerCode(u)) throw forbid('التصدير لحساب شريك مربوط بسجل شريك');
  let q = {}; try { q = Object.fromEntries(new URL(String(url || ''), 'http://x').searchParams); } catch (e) { q = {}; }
  const month = /^\d{4}-\d{2}$/.test(String(q.month || '')) ? String(q.month) : PR.lastMonth();
  const cur = String(q.cur || 'EGP').toUpperCase().slice(0, 3);
  const self = PR.selfView(u, month, cur);
  if (!self || !self.partner) throw bad('مفيش سجل شريك مربوط بحسابك');
  const csv = build(self);
  const name = 'partner-' + String(self.partner.code || 'me') + '-' + month + '.csv';
  res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': "attachment; filename*=UTF-8''" + encodeURIComponent(name), 'Cache-Control': 'private, no-store' });
  res.end('\ufeff' + csv);   // BOM عشان إكسل يفتح العربي صح
  return true;
}

module.exports = { route, build, csvCell, CSV_HEAD };
