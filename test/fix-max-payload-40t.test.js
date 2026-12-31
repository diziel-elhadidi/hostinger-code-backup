'use strict';
// ============================================================================
// test/fix-max-payload-40t.test.js — TRUCK-MAX-PAYLOAD-40T (٣١ ديسمبر ٢٠٢٦)
//   قرار محمد ١٥ ديسمبر (`ingressevent-01M9WJN9QS3CGX1HBM71Z2CF8M`): ٤٠ طن صافي أقصى حمولة.
//   الفحص: السقف مطبّق على الحمولة المطلوبة في المطابقة وفي النشر، والرسالة بتقول الرقم.
//   node test/fix-max-payload-40t.test.js
// ============================================================================
const B = require('./_barrier').boot('max-payload-40');
const T = require('./_barrier').harness('TRUCK-MAX-PAYLOAD-40T');
const LB = require('../loadboard');

const truck = { status: 'متاحة', approval: 'معتمد', type: 'تريلا', body_type: 'ستائر', payload_tons: 50 };

// (١) المطابقة: ٤١ طن مرفوض، ٤٠ مقبول
const over = LB.matchTruck({ tons: 41, truck_type: 'تريلا', body_type: 'ستائر' }, truck);
T.ok(over.ok === false, '١ · حمل ٤١ طن مايتطابقش مع أي عربية', over.why);
T.ok(over.why.join(' ').indexOf('٤٠ طن') >= 0, '١ · والسبب بيقول السقف ٤٠ طن صافي', over.why);
const edge = LB.matchTruck({ tons: 40, truck_type: 'تريلا', body_type: 'ستائر' }, truck);
T.ok(edge.ok === true, '٢ · ٤٠ طن بالظبط مسموح (السقف شامل)', edge.why);
const under = LB.matchTruck({ tons: 25, truck_type: 'تريلا', body_type: 'ستائر' }, truck);
T.ok(under.ok === true, '٢ · ٢٥ طن مسموح', under.why);
T.ok(LB.MAX_NET_TONS === 40, '٣ · الثابت نفسه ٤٠', LB.MAX_NET_TONS);

// (٣) النشر: ٤١ طن يترفض برسالة واضحة، ٤٠ يعدي
const u = { username: 'qa_payload', role: 'admin' };
let thrown = null;
try { LB.create({ from_place: 'القاهرة', to_place: 'الإسكندرية', tons: 41 }, u); } catch (e) { thrown = e; }
T.ok(!!thrown && thrown.status === 400, '٤ · النشر بـ٤١ طن مرفوض (٤٠٠)', thrown && thrown.message);
T.ok(!!thrown && String(thrown.message).indexOf('٤٠ طن') >= 0, '٤ · والرسالة بتقول السقف ٤٠ طن صافي', thrown && thrown.message);
let okRow = null, okErr = null;
try { okRow = LB.create({ from_place: 'القاهرة', to_place: 'الإسكندرية', tons: 40 }, u); } catch (e) { okErr = e; }
T.ok(!!okRow && okRow.tons === 40, '٥ · النشر بـ٤٠ طن عدّى واتخزن', okErr ? okErr.message : (okRow && okRow.tons));
T.done();
