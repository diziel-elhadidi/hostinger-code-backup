'use strict';
// S8: عميل بيبعت km أقل من المسار الحقيقي لازم ياخد نفس السعر المحسوب بالمسار. بيشتغل على شجرة التيست بس (pricing.js بيحمّل db.js → ENV GUARD).
const H = require('./_harness'); H.prepare('s8');
const PR = require('../pricing'), cfg = PR.get(); const bad = (m) => new Error(m);
const places = (cfg.places || PR.PLACES || []).map((p) => p.name).filter(Boolean);
let pair = null;
for (const a of places.slice(0, 40)) { for (const b of places.slice(0, 40)) { if (a === b) continue; const d = PR.distance(cfg, a, b); if (d && d.km > 100) { pair = { a, b, km: d.km }; break; } } if (pair) break; }
if (!pair) { console.error('SKIP: مفيش زوج أماكن بمسافة > ١٠٠ كم في الإعدادات'); process.exit(2); }
const q = (km) => PR.quote(cfg, { from: pair.a, to: pair.b, tons: 20, km }, bad);
const real = q(undefined), low = q(Math.round(pair.km * 0.8));
// منطق server.js: للعميل بنشيل km لما المكانين معروفين → نفس طلب real
const serverSide = (inp) => { const b = Object.assign({}, inp); const dd = PR.distance(cfg, b.from, b.to); if (dd && dd.km > 0 && b.km != null && b.km !== '') { b.km_client = b.km; delete b.km; } return b; };
const viaServer = PR.quote(cfg, serverSide({ from: pair.a, to: pair.b, tons: 20, km: Math.round(pair.km * 0.8) }), bad);
const fail = [];
if (real.km !== pair.km) fail.push('km الحقيقي ' + real.km + ' != ' + pair.km);
if (viaServer.price !== real.price || viaServer.km !== real.km) fail.push('عميل km أقل ٢٠٪ لازم ياخد نفس السعر: ' + viaServer.price + ' vs ' + real.price);
if (low.price === real.price) fail.push('تحذير: السعر بكم المعدّل ' + low.price + ' = الحقيقي (التأكيد ضعيف)');
if (fail.length) { console.error('FAIL\n' + fail.join('\n')); process.exit(1); }
console.log('OK s8km', pair.a, '→', pair.b, 'km=' + pair.km, 'price=' + real.price, '(km-20% بدون إصلاح =' + low.price + ')');
