'use strict';
// test/3294-offer-count-internal.named.test.cjs — 3294 OFFER-COUNT-INTERNAL
//   العيب: totals.offers = ٥٧ ومجموع الحالات = ٥١ — الفرق ٦ صفوف كانت بتتشال من التوزيع ومحسوبة في الإجمالي.
//   اللي بيتأكد: مجموع دلاء الحالات = الإجمالي دايمًا، والصفوف اللي بلا كود ليها دلو صريح.
const H = require('./_evharness').boot('offercount');
const D = require('../db');
const K = require('../owner-room-kpis');
const M = require('../meta');
const LIST = M.FIXED.offer_status;

// ٤ عروض سليمة + ٢ صفوف بلا كود (اللي كانت بتعمل الفرق)
const mk = (code, st) => H.ins('offers', { code, client: 'CD-3294', status: st, date: '2026-12-20' });
mk('OF-A', LIST[0]); mk('OF-B', LIST[0]); mk('OF-C', LIST[1]); mk('OF-D', 'حالة غريبة');
H.ins('offers', { client: 'CD-3294', status: LIST[0], date: '2026-12-20' });
H.ins('offers', { client: 'CD-3294', status: LIST[0], date: '2026-12-21' });

const rows = D.allRows('offers');
const b = K.statusBuckets(rows, LIST);
H.ok('3294 · الإجمالي بيعدّ كل الصفوف', b.total === rows.length, 'total=' + b.total + ' · rows=' + rows.length);
H.ok('3294 · مجموع الحالات = الإجمالي (مفيش صف بيسقط)', b.sum === b.total && b.ok === true, 'sum=' + b.sum + ' · total=' + b.total + ' · ok=' + b.ok);
// الجدول بيدّي كود تلقائي، فبنختبر حالة «صف بلا كود» على الدالة نفسها بصف مصطنع
const withNoCode = K.statusBuckets(rows.concat([{ client: 'X', status: LIST[0] }, { client: 'Y', status: LIST[0] }]), LIST);
H.ok('3294 · الصفوف اللي بلا كود ليها دلو صريح ومحسوبة في الإجمالي', withNoCode.skipped === 2 && withNoCode.buckets.some((x) => x.label === 'صفوف بلا كود' && x.n === 2) && withNoCode.sum === withNoCode.total, 'skipped=' + withNoCode.skipped + ' · sum=' + withNoCode.sum + ' · total=' + withNoCode.total);
H.ok('3294 · الحالة اللي برّه القايمة داخلة «غير محدد»', b.buckets.some((x) => x.label === 'غير محدد' && x.n === 1), JSON.stringify(b.buckets));

// ولو مفيش صفوف بلا كود: مفيش دلو زيادة
const clean = K.statusBuckets(rows.filter((r) => r.code), LIST);
H.ok('3294 · من غير صفوف بلا كود مفيش دلو «بلا كود»', !clean.buckets.some((x) => x.label === 'صفوف بلا كود') && clean.ok, JSON.stringify(clean.buckets.map((x) => x.label)));

H.done();
