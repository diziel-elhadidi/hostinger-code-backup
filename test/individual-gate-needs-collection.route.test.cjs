'use strict';
// INDIVIDUAL-GATE-NEEDS-COLLECTION — العميل الفرد مايتحركش للتحميل قبل ما العربون يتحصل.
//   العيب المزعوم (b030f08b^): بوابة الفرد «بتشتغل على تحصيل معتمد في الدفتر» — والتحقق الرسمي
//   (b030f08b) قال إن السلوك مطابق لقرار محمد ٢٠٢٦/١٢/٠٧٠ ومش عيب. التيست ده بيقيسه من الراوت
//   الحقيقي (POST /api/op-stages مرحلة ٥) مش من الدالة: فرد بلا تحصيل = مرفوض بسبب العربون،
//   ونفس النقلة بعد تحصيل معتمد = البوابة بتفتح.
//   node test/individual-gate-needs-collection.route.test.cjs
const N = require('./_named')('INDIVIDUAL-GATE-NEEDS-COLLECTION');
const H = require('./_evharness').boot('indgate');

const code = (x) => (typeof x === 'string' ? x : (x && x.code));
const cl = code(H.D.insert('parties', { name: 'عميل فرد', type: 'عميل مباشر', status: 'نشط', phone: '01000000011' }, 'test'));
const tr = code(H.D.insert('trucks', { head_plate: 'IND-1', type: 'تريلا', status: 'متاحة' }, 'test'));
const dr = code(H.D.insert('drivers', { name: 'سواق تجربة', phone: '01000000012', status: 'نشط' }, 'test'));
const of = code(H.D.insert('offers', { client: cl, from_place: 'القاهرة', to_place: 'الإسكندرية', status: 'تم الاتفاق', approval: 'معتمد', date: '2026-12-20', tons: 30, qty_plan: 30, cargo: 'حديد' }, 'test'));
const op = code(H.D.insert('operations', {
  offer: of, client: cl, truck: tr, driver: dr, status: 'جاري التنفيذ', start_date: '2026-12-20',
  c_rate: 100, s_rate: 80, c_cur: 'جنيه', s_cur: 'جنيه', c_class: 'فرد', client_ok: 'موافق', has_custody: 'لا',
}, 'test'));
H.D.bump();

// وضع بوابة العربون = block، وبوابة التحرك (شروط النقلة) متجاوَزة عشان نقيس بوابة العربون نفسها
try { H.D.setSetting('move_pay_gate_mode', 'block'); } catch (e) { }
try { H.D.setSetting('move_gate_since', '2030-01-01'); } catch (e) { }

(async () => {
  const ck = H.sess(H.user('ops1', 'operations'));
  const first = await H.call('POST', '/api/op-stages', { cookie: ck, body: { code: op, stage: 5 } });
  const t1 = String(first.body || '');
  N.ok(first.status === 400 && /عربون|ديبوزيت/.test(t1),
    'فرد بلا تحصيل: تسجيل «تحرك للتحميل» (٥) مرفوض بسبب العربون',
    'status=' + first.status + ' · ' + t1.slice(0, 220));

  // تحصيل معتمد على النقلة يغطي العربون
  H.D.insert('ledger', { code: 'L-IND-1', date: '2026-12-20', type: 'تحصيل من عميل', operation: op, offer: of, party: cl, net: 5000, currency: 'جنيه', review: 'معتمد', void: '', is_test: 0 }, 'test');
  H.D.bump();

  const second = await H.call('POST', '/api/op-stages', { cookie: ck, body: { code: op, stage: 5 } });
  const t2 = String(second.body || '');
  N.ok(!/عربون|ديبوزيت/.test(t2),
    'نفس الفرد بعد تحصيل معتمد: بوابة العربون مابقاش بتمنع',
    'status=' + second.status + ' · ' + t2.slice(0, 220));

  try { H.server.close(); } catch (e) { }
  N.done();
})();
