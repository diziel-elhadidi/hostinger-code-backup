'use strict';
// ============================================================================
// test/move-gate.behavior.test.js — MOVE-GATE
//   العيب: بوابة التحرك كانت بترجّع «مسموح» لنقلة **ملغاة** — يعني الشاشة/الفحص يقول
//   النقلة جاهزة تتحرك وهي ملغاة (تضارب مع payoutgate اللي بيرجّع مقفول).
//   الإصلاح `f9798dc7`: الفحص يرجع مقفول (ok:false · why:CANCELED)، والحارس يمرّرها برسالتها.
// ============================================================================
const H = require('./_evharness').boot('movegate');
const D = H.D;
const K = require('../compute');
const PG = require('../paygate');

H.ins('parties', { code: 'C1', type: 'عميل مباشر', name: 'عميل', phone: '01001112223', status: 'نشط', approval: 'معتمد', client_class: 'فرد' });
H.ins('offers', { code: 'OF-1', client: 'C1', date: '2026-12-01', from_place: 'القاهرة', to_place: 'الإسكندرية', cargo: 'أثاث', tons: 10, truck_type: 'تريلا ستارة', status: 'ملغي', state: 'ملغي' });
H.ins('operations', { code: 'OP-X', offer: 'OF-1', client: 'C1', date: '2026-12-02', status: 'ملغاة', c_rate: 15000, tons: 10, price: 15000, calc: 'بالوزن (طن)' });
const comp = K.computeAll();

const r = PG.checkMove('OP-X', comp);
H.ok(!!r && r.ok === false, 'MOVE-GATE: الفحص بيرجّع «مقفول» لنقلة ملغاة (مش مسموح)', r && { ok: r.ok, why: r.why });
H.ok(!!r && String(r.why || '') === 'CANCELED', 'MOVE-GATE: السبب CANCELED صريح', r && r.why);

// الحارس مابيرميش «ناقص ديبوزيت» على نقلة ملغاة — بيمرّرها برسالتها
let g = null, err = null;
try { g = PG.guardMove('OP-X', { username: 'ops', role: 'operations' }, {}, comp); } catch (e) { err = e; }
H.ok(!!(err === null && g && g.ok === true && String(g.why || '') === 'CANCELED'), 'MOVE-GATE: الحارس مابيوقفش النقلة الملغاة برسالة ديبوزيت', err ? String(err.message).slice(0, 80) : (g && { ok: g.ok, why: g.why }));

H.done('MOVE-GATE');
