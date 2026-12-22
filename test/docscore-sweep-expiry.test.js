'use strict';
// test/docscore-sweep-expiry.test.js — UJ-SCORE-02 (توست الناقص): مستند بينتهي بعد ٣ أيام → sweep بيلقطه
// وبعتبره «قريب ينتهي»، ومستند انتهى → «منتهي»، ومفيش تكرار في نفس اليوم.
const H = require('./_evharness').boot('dsexp');
const DS = require('../docscore');

const d = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
H.ins('drivers', { code: 'DRV-T1', name: 'سواق توست', status: 'نشط', license_no: 'L-1', license_exp: d(3) });
H.ins('drivers', { code: 'DRV-T2', name: 'سواق منتهي', status: 'نشط', license_no: 'L-2', license_exp: d(-2) });

const c1 = DS.compute('drivers', 'DRV-T1');
H.ok('compute شايف الرخصة قريبة تنتهي', Array.isArray(c1.expiring_soon) && c1.expiring_soon.length > 0, JSON.stringify(c1.expiring_soon).slice(0, 120));
const soon = (c1.expiring_soon || []).find((x) => /رخصة/.test(String(x.ar || '')));
H.ok('والباقي عليها ٣ أيام', !!soon && Number(soon.days) === 3, JSON.stringify(soon).slice(0, 100));
const c2 = DS.compute('drivers', 'DRV-T2');
H.ok('compute شايف المنتهي', Array.isArray(c2.expired) && c2.expired.length > 0, JSON.stringify(c2.expired).slice(0, 100));

const r = DS.sweep({ warn_days: 30 });
H.ok('sweep لقط المنتهي', r.expired.some((x) => x.code === 'DRV-T2'), 'expired=' + r.expired.length);
H.ok('sweep لقط القريب من الانتهاء', r.expiring.some((x) => x.code === 'DRV-T1'), 'expiring=' + r.expiring.length);
H.ok('sweep عدّهم كإشعارات جديدة', r.fresh >= 2, 'fresh=' + r.fresh);
const r2 = DS.sweep({ warn_days: 30 });
H.ok('نفس اليوم مابيكررش', r2.fresh === 0 && r2.notified === 0, 'fresh ' + r2.fresh + ' notified ' + r2.notified);
H.done();
