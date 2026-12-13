'use strict';
// سجل أسعار السوق: كل سعر اتقال من مورد أو اتعرض على عميل أو ردّ بيه عميل بيتسجل هنا سطر جديد.
//   السجل بيزيد بس: مفيش تعديل ولا حذف (قاعدة البيانات نفسها بترفض)، وبيانات السطر محفوظة جواه (الخط، البضاعة، الحمولة، اسم الطرف)
//   فبيفضل زي ما هو حتى لو الطلب اتلغى أو اتمسح أو الطرف اتغيّر اسمه. الغرض: معرفة أسعار السوق على كل خط مع الوقت.
//   GET /api/price-log?side=مورد|عميل&q=<بحث>&limit=  → الأسطر (الأحدث أولاً) + ملخص حسب الخط
//   من يرى إيه: أسعار الموردين للإدارة والحسابات والأوبريشن، وأسعار العملاء للإدارة والحسابات والسيلز.
const M = require('./meta'); const D = require('./db'); const curOf = (v) => v || M.BASE_CUR;
const SUP = 'مورد', CLI = 'عميل';
const r2 = (x) => Math.round((x + Number.EPSILON) * 100) / 100;
const norm = (s) => String(s || '').trim().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/\s+/g, ' ');
const sides = (u) => [...(['admin', 'executive'].includes(u.role) || u.role === 'operations' ? [SUP] : []), ...(['admin', 'executive'].includes(u.role) || u.role === 'sales' ? [CLI] : [])];   // 7 ديسمبر: المحاسب اتشال من سجل أسعار السوق

// f: سطر الطلب (كود أو صف). x: { party, price, basis, trucks, via, by, ref, final }
function add(side, kind, f, x) {
  if (typeof f === 'string') f = D.getRow('offers', f); if (!f || !(+x.price > 0)) return; const tons = +f.tons > 0 ? +f.tons : null; const basis = x.basis || 'للنقلة';
  const pallet = /بالت/.test(String(f.unit || '')) || basis === 'للبالتة'; const basis2 = pallet ? 'للبالتة' : basis; const perTruck = pallet ? null : (basis2 === 'للطن' ? (tons ? r2(x.price * tons) : null) : +x.price); const perTon = pallet ? null : (basis2 === 'للطن' ? +x.price : (tons ? r2(x.price / tons) : null));
  const party = x.party || (side === CLI ? f.client : null); const p = party ? D.getRow('parties', party) : null;
  const cur = curOf(side === CLI ? f.currency : f.s_currency);   // سعر العميل بعملة حسابه في الطلب، وسعر المورد بعملة حساب المورد
  D.db.prepare('INSERT INTO price_log(at,side,kind,party,party_name,offer,ref,from_place,to_place,cargo,tons,trucks,price,basis,per_truck,per_ton,via,by,final,currency) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(D.now(), side, kind, party || null, p ? p.name : null, f.code, x.ref || null, f.from_place || null, f.to_place || null, f.cargo || null, tons, x.trucks ?? f.trucks_needed ?? null, +x.price, basis2, perTruck, perTon, x.via || null, x.by || null, x.final ? 1 : 0, cur === M.BASE_CUR ? null : cur);
}

function list(u, url) {
  const allow = sides(u); const want = url.searchParams.get('side'); const use = allow.filter(s => !want || s === want); const q = norm(url.searchParams.get('q')); const limit = Math.min(2000, Math.max(1, +url.searchParams.get('limit') || 300));
  const counts = Object.fromEntries(allow.map(s => [s, D.db.prepare('SELECT COUNT(*) c FROM price_log WHERE side=?').get(s).c]));
  if (!use.length) return { sides: allow, counts, total: 0, rows: [], routes: [] };
  let rows = D.db.prepare(`SELECT * FROM price_log WHERE side IN (${use.map(() => '?').join(',')}) ORDER BY id DESC`).all(...use);
  if (u.role === 'sales' && !u.lead && u.id != null) { const SC = require('./scope'); rows = rows.filter(r => r.side !== CLI || SC.seeCode('parties', r.party, u)); }
  for (const r of rows) r.currency = curOf(r.currency);
  if (q) rows = rows.filter(r => [r.party_name, r.party, r.from_place, r.to_place, r.cargo, r.offer, r.ref, r.kind].some(v => norm(v).includes(q)));
  // ملخص حسب الخط: عدد الأسعار وأقل ومتوسط وأعلى سعر للطن (وللشاحنة) لكل جانب
  const g = new Map();
  for (const r of rows) { if (!r.from_place || !r.to_place) continue; const k = norm(r.from_place) + '>' + norm(r.to_place) + '>' + r.side + '>' + r.currency; const o = g.get(k) || g.set(k, { from_place: r.from_place, to_place: r.to_place, side: r.side, currency: r.currency, n: 0, _t: [], _k: [], last: r.at }).get(k); o.n++; if (r.per_ton != null) o._t.push(r.per_ton); if (r.per_truck != null) o._k.push(r.per_truck); }
  const st = (a) => a.length ? { min: Math.min(...a), avg: r2(a.reduce((x, y) => x + y, 0) / a.length), max: Math.max(...a) } : null;
  const routes = [...g.values()].map(o => ({ from_place: o.from_place, to_place: o.to_place, side: o.side, currency: o.currency, n: o.n, last: o.last, ton: st(o._t), truck: st(o._k) })).sort((a, b) => b.n - a.n || a.from_place.localeCompare(b.from_place)).slice(0, 200);
  return { sides: allow, counts, total: rows.length, rows: rows.slice(0, limit), routes };
}
// PH-13-F03: سعر مقترح للمسعّر = متوسط أسعار العملاء على نفس الخط في السجل (آخر 50 سعر بنفس العملة). اقتراح بس، مش بيتفرض.
function suggest(u, url) {
  if (!sides(u).includes(CLI)) return { n: 0 }; const from = norm(url.searchParams.get('from')), to = norm(url.searchParams.get('to')), cur = curOf(url.searchParams.get('cur') || null); if (!from || !to) return { n: 0 };
  const fake = new URL('http://x/?side=' + encodeURIComponent(CLI) + '&limit=2000'); const rows = list(u, fake).rows.filter(r => norm(r.from_place) === from && norm(r.to_place) === to && r.currency === cur && r.per_truck > 0).slice(0, 50);
  if (!rows.length) return { n: 0 }; const a = rows.map(r => r.per_truck); return { n: rows.length, avg: r2(a.reduce((x, y) => x + y, 0) / a.length), min: Math.min(...a), max: Math.max(...a), last: rows[0].at, currency: cur };
}
async function route(ctx) {
  const { res, url, p, method, u, send, forbid, nf } = ctx; if (p[0] !== 'price-log') return false;
  if (!sides(u).length) throw forbid('سجل أسعار السوق للإدارة والحسابات والأوبريشن والسيلز'); if (method === 'GET' && p[1] === 'suggest') return send(res, 200, suggest(u, url)), true;
  if (method !== 'GET' || p[1]) throw nf('سجل الأسعار للقراءة فقط: لا يُعدَّل ولا يُحذف');
  return send(res, 200, list(u, url)), true;
}
module.exports = { add, route, sides, SUP, CLI };
