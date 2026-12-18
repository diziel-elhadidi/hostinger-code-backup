'use strict';
// p83: تقرير مصادر الطلبات. القائمة الثابتة في meta.js (req_channels). القيمة الفاضية بتتحسب «أخرى» ومش بتتخبى.
const M = require('./meta'); const D = require('./db');
const SENT = ['مرسل للعميل', 'تفاوض', 'تم الاتفاق', 'مرفوض'];
function build(comp, canSee) {
  const _chs = M.FIXED.req_channels; const chs = (Array.isArray(_chs) && _chs.length) ? _chs : ['أخرى'];   // 2026-12-11: req_channels غير موجودة في بعض النسخ فكانت map تنكسر بـ500
  const norm = (c) => (chs.includes(c) ? c : 'أخرى');
  const by = Object.fromEntries(chs.map(c => [c, { channel: c, requests: 0, offers: 0, agreed: 0, ops: 0, money: 0, signups: 0 }]));
  for (const r of comp.R.offers || []) { if (canSee && !canSee('offers', r)) continue; const x = by[norm(r.channel)]; x.requests++; if (SENT.includes(r.status)) x.offers++; if (r.status === 'تم الاتفاق') x.agreed++; }
  for (const r of comp.R.operations || []) { if (canSee && !canSee('operations', r)) continue; const x = by[norm(r.channel)]; x.ops++; x.money += Number(r.client_price) || 0; }
  try { for (const s of D.db.prepare('SELECT src_channel c, COUNT(*) n FROM signups WHERE 1=1' + D.noTest('signups') + ' GROUP BY 1').all()) by[norm(s.c)].signups += s.n; } catch { /* قبل الترقية */ }
  const rows = chs.map(c => { const x = by[c]; x.money = Math.round(x.money * 100) / 100; return x; });
  const total = rows.reduce((a, x) => { for (const k of ['requests', 'offers', 'agreed', 'ops', 'money', 'signups']) a[k] += x[k]; return a; }, { requests: 0, offers: 0, agreed: 0, ops: 0, money: 0, signups: 0 }); total.money = Math.round(total.money * 100) / 100;
  return { rows, total };
}
module.exports = { build };
