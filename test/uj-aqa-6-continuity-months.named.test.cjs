'use strict';
// UJ-AQA-6 (٣١ ديسمبر ٢٠٢٦): عدّ الشهور النشطة في agentacq.continuity كان بيرجّع ١ بدل ٢ لنقلتين في
// شهرين مختلفين — لأن الشهور كانت بتتحسب بـsetUTCMonth على تاريخ النهارده، فلو النهارده ٢٩/٣٠/٣١
// الشهر المستهدف يتدحرج ويطلع مفتاح مكرر وشهر ناقص. الفحص بينادي continuity الحقيقي بتاريخ مثبّت.
const N = require('./_named')('UJ-AQA-6');
const H = require('./_ujops');
const { D } = H.boot('aqa6');
const AQ = require('../agentacq');
const t = D.now();
const ins = (tbl, o) => { const have = new Set(D.db.prepare('PRAGMA table_info("' + tbl + '")').all().map((r) => r.name)); const k = Object.keys(o).filter((x) => have.has(x)); return D.db.prepare('INSERT INTO "' + tbl + '" (' + k.map((x) => '"' + x + '"').join(',') + ') VALUES (' + k.map(() => '?').join(',') + ')').run(...k.map((x) => o[x])); };
ins('drivers', { code: 'DR-AQA', name: 'سواق استمرارية', phone: '01000000700', status: 'نشط', approval: 'معتمد', created_at: t });
ins('parties', { code: 'CD-AQA', name: 'عميل استمرارية', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', created_at: t });
ins('trucks', { code: 'TR-AQA', head_plate: 'TRK-AQA', status: 'متاحة', approval: 'معتمد', created_at: t });
// نقلتين منفّذتين في شهرين مختلفين (أكتوبر ونوفمبر ٢٠٢٦)
ins('operations', { code: 'OP-AQA-1', client: 'CD-AQA', truck: 'TR-AQA', driver: 'DR-AQA', status: 'تم التسليم', start_date: '2026-10-05', delivery_date: '2026-10-06', created_at: t });
ins('operations', { code: 'OP-AQA-2', client: 'CD-AQA', truck: 'TR-AQA', driver: 'DR-AQA', status: 'تم التسليم', start_date: '2026-11-20', delivery_date: '2026-11-21', created_at: t });
N.ok(D.db.prepare("SELECT COUNT(*) c FROM operations WHERE driver='DR-AQA'").get().c === 2, 'النقلتين مزروعين فعلًا', 'DR-AQA');
// اليوم الأخير في الشهر — الحالة اللي بتولّد العيب
const c = AQ.continuity('DR-AQA', 6, 'driver', '2026-12-31');
N.ok(c && c.trips === 2, 'continuity شاف النقلتين', JSON.stringify({ trips: c && c.trips, months: c && c.months }));
const keys = Object.keys(c.buckets);
N.ok(keys.length === 6, 'عدد الشهور في الدلاء = ٦ (مفيش مفتاح مكرر ولا شهر ناقص)', JSON.stringify(keys));
N.ok(JSON.stringify(keys) === JSON.stringify(['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12']), 'الشهور متتالية صح', JSON.stringify(keys));
N.ok(c.active_months === 2, 'active_months = ٢ (كان ١)', c.active_months);
N.ok(c.buckets['2026-10'] === 1 && c.buckets['2026-11'] === 1, 'كل شهر فيه نقلته', JSON.stringify(c.buckets));
// ويوم عادي في نص الشهر لازم يدي نفس النتيجة
const c2 = AQ.continuity('DR-AQA', 6, 'driver', '2026-12-15');
N.ok(c2.active_months === 2 && Object.keys(c2.buckets).length === 6, 'نفس النتيجة في نص الشهر', JSON.stringify({ a: c2.active_months, k: Object.keys(c2.buckets) }));
N.done();
