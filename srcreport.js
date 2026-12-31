'use strict';
// p83: تقرير مصادر الطلبات — وقناة الوصول نفسها (UJ-AQC-1 · UJ-MK-09، 2026-12-21).
// القايمة واحدة من acqchannels.js (قبل كده كانت بتقرا قايمة ناقصة من meta، فكانت كل القنوات بتقع في «أخرى»).
// القيمة الفاضية تُحسب «أخرى» ولا تُخفى.
//
// UJ-MK-09: التحويل من قناة لعميل = تسجيلات القناة اللي بقى ليها طرف (parties) في سجل التسجيل نفسه
// (signups.ref = كود الطرف اللي اتعمل وقت الاعتماد). الرقم واحد ومحسوب في مكان واحد هنا.
const D = require('./db'); const CH = require('./acqchannels'); const K = require('./compute');
const SENT = ['مرسل للعميل', 'تفاوض', 'تم الاتفاق', 'مرفوض'];
const APPROVED = 'معتمد';

function build(comp, canSee) {
  const chs = CH.LIST;
  const by = Object.fromEntries(chs.map((c) => [c, { channel: c, requests: 0, offers: 0, agreed: 0, ops: 0, money: 0, signups: 0, approved: 0, clients: 0 }]));
  for (const r of comp.R.offers || []) { if (canSee && !canSee('offers', r)) continue; const x = by[CH.norm(r.channel)]; x.requests++; if (SENT.includes(r.status)) x.offers++; if (r.status === 'تم الاتفاق') x.agreed++; }
  for (const r of comp.R.operations || []) { if (canSee && !canSee('operations', r)) continue; if (String(r.status || '') === 'ملغاة') continue; if (K.TEST_FLAG(r) && !D.isTestEnv()) continue; const x = by[CH.norm(r.channel)]; x.ops++; x.money += Number(r.client_price) || 0; }
  try {
    for (const s of D.db.prepare('SELECT src_channel c, COUNT(*) n, COALESCE(SUM(status=?),0) ok FROM signups WHERE 1=1' + D.noTest('signups') + ' GROUP BY 1').all(APPROVED)) {
      const x = by[CH.norm(s.c)]; x.signups += s.n; x.approved += s.ok;
    }
  } catch (e) { /* قبل الترقية */ }
  // UJ-MK-09: التسجيل اللي بقى عميل — من سجل التسجيل نفسه (kind='client' + ref = كود الطرف)
  try {
    for (const s of D.db.prepare("SELECT s.src_channel c, COUNT(*) n FROM signups s JOIN parties p ON p.code=s.ref WHERE s.kind='client' AND COALESCE(s.ref,'')<>''" + D.noTest('signups', 's') + D.noTest('parties', 'p') + ' GROUP BY 1').all()) {
      by[CH.norm(s.c)].clients += s.n;
    }
  } catch (e) { /* قبل الترقية */ }
  const rows = chs.map((c) => {
    const x = by[c]; x.money = Math.round(x.money * 100) / 100;
    x.conv_pct = x.signups ? Math.round((x.clients / x.signups) * 1000) / 10 : null;   // مفيش تسجيلات ⇒ null مش صفر
    return x;
  });
  const total = rows.reduce((a, x) => { for (const k of ['requests', 'offers', 'agreed', 'ops', 'money', 'signups', 'approved', 'clients']) a[k] += x[k]; return a; }, { requests: 0, offers: 0, agreed: 0, ops: 0, money: 0, signups: 0, approved: 0, clients: 0 });
  total.money = Math.round(total.money * 100) / 100;
  total.conv_pct = total.signups ? Math.round((total.clients / total.signups) * 1000) / 10 : null;
  return { rows, total, channels: chs };
}
module.exports = { build };
