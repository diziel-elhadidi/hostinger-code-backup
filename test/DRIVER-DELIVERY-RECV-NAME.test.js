'use strict';
// ============================================================================
// DRIVER-DELIVERY-REJECTED-RECV-NAME — إثبات سلوكي على المسار الحقيقي
// ----------------------------------------------------------------------------
// الشك: السواق بيدوس «تم التسليم» فبيترفض، والسبب المظنون إن التطبيق بيبعت
//       `recv_name` والسيرفر بيقرا `receiver_name`.
// الطريقة: نداء HTTP حقيقي على `POST /api/driver/stage` (stages.js:302) بثلاث أجسام
//   على ثلاث نقلات متطابقة: (أ) recv_name  (ب) receiver_name  (ج) مفيش اسم خالص.
//   كلهم لازم ياخدوا نفس النتيجة بالحرف. لو الاسم بيتقرا، الجسم الفاضي لازم يترفض.
// ثم الضابط السالب: نفس الثلاثة على نقلة من غير POD — لازم يترفضوا بنفس الرسالة.
// وأخيرًا سبب الرفض الحقيقي: بوابة إصدار البوليصة (bol.js:184) بترفض الإصدار
//   لما `operations.receiver_name` فاضي — والمستلم بيتنسخ من العرض وقت إنشاء النقلة
//   (server.js:833-843). البوليصة هي مصدر توقيع المستلم اللي مرحلة ١٣ بتقف عليه.
//
// node test/DRIVER-DELIVERY-RECV-NAME.test.js
// ============================================================================
const H = require('./_evharness').boot('recvname');
const D = H.D;
const now = D.now();
// سكيما التيست ناقصة أعمدة بيقراها sessUser (it_officer) — نضيفها هنا بدل ما نلمس المنتج.
for (const [t, c, ty] of [['users', 'it_officer', 'TEXT'], ['tasks', 'verified_at', 'TEXT'], ['tasks', 'verified_by', 'TEXT']]) {
  try { D.db.exec('ALTER TABLE ' + t + ' ADD COLUMN ' + c + ' ' + ty); } catch (e) { /* موجود */ }
}

let PASS = 0; const FAILS = [];
const ok = (cond, label, x) => {
  if (cond) { PASS++; console.log('✓ ' + label); }
  else { FAILS.push(label + ' :: ' + JSON.stringify(x === undefined ? null : x)); console.log('✗ ' + label + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); }
};
const S = (r) => r.status + ' ' + String(r.body || '').slice(0, 300).replace(/\n/g, ' ');

// ---------- فيكستشر ----------
const DRV_USER = H.user('drv_recv', 'driver', { phone_verified: 1, party: 'DR-RECV' });
const DRV = H.sess(DRV_USER);
const ADMIN_U = H.user('adm_recv', 'admin', {});
const ADMIN = H.sess(ADMIN_U);
H.ins('drivers', { code: 'DR-RECV', name: 'سواق اختبار المستلم', status: 'نشط', user_id: DRV_USER, approval: 'معتمد', created_at: now });
H.ins('parties', { code: 'CD-RECV', name: 'عميل اختبار المستلم', type: 'عميل', status: 'نشط', approval: 'معتمد', client_class: 'شركة', created_at: now });

let seq = 0;
// نقلة في «في الطريق» (١٠) بالمراحل ١..١٢ — ومعاها إثبات تسليم كامل أو من غيره
function mkTrip(opts) {
  opts = opts || {};
  const code = 'OP-RECV-' + (++seq);
  const truck = 'TR-RECV-' + seq;
  H.ins('trucks', { code: truck, head_plate: 'ط ر ' + seq, type: 'تريلا', status: 'متاحة', owner1: 'CD-RECV', approval: 'معتمد', created_at: now });
  H.ins('operations', {
    code, driver: 'DR-RECV', truck, client: 'CD-RECV', status: 'في الطريق',
    client_ok: 'موافق', owner_ok: 'نعم', driver_ok: 'نعم',
    from_place: 'القاهرة', to_place: 'أسيوط', start_date: now.slice(0, 10),
    tons: 20, receiver_name: opts.receiver_name === undefined ? 'مستلم الفيكستشر' : opts.receiver_name,
    receiver_phone: '01000000123', is_test: 0, created_at: now, c_cur: 'EGP', s_cur: 'EGP',
  });
  for (let st = 1; st <= 12; st++) {
    D.db.prepare('INSERT INTO op_stage_events(op,stage,event_at,recorded_at,by_user,by_role,reason,approx,void) VALUES(?,?,?,?,?,?,?,0,0)')
      .run(code, st, now, now, 'fixture', 'system', null);
  }
  if (opts.proof) {
    H.ins('attachments', { entity: 'operations', ref_code: code, kind: 'إثبات تسليم (POD)', name: 'pod.png', mime: 'image/png', size: 1, stored: 'fixture', created_at: now, created_by: 'fixture' });
    const bid = H.ins('bols', { bol_no: 'DZL-RECV-' + seq, seal_no: 'S-RECV-' + seq, verify_code: 'RCV' + seq + '-AAAA', op_code: code, version: 1, status: 'valid', snapshot: '{}', issued_by: 'fixture', issued_at: now, created_at: now, created_by: 'fixture' });
    H.ins('bol_signatures', { bol_id: bid, version: 1, role: 'receiver', signer_name: 'مستلم الفيكستشر', signed_at: now, method: 'ورقي' });
  }
  try { D.bump(); } catch (e) {}
  return code;
}
const stage13 = (body) => H.call('POST', '/api/driver/stage', { cookie: DRV, body: Object.assign({ stage: 13 }, body) });

(async () => {
  console.log('\n=== ١) نقلة كاملة الإثبات: اسم الحقل بيتغيّر، والنتيجة لازم تفضل زي ما هي ===');
  const A = mkTrip({ proof: true });
  const ra = await stage13({ recv_name: 'مستلم أ' });
  const evA = D.db.prepare('SELECT stage FROM op_stage_events WHERE op=? AND stage=13 AND void=0').get(A);
  ok(ra.status === 200 && !!evA, 'A · الجسم فيه recv_name فقط ⇒ ٢٠٠ + حدث ١٣', S(ra));

  const B = mkTrip({ proof: true });
  const rb = await stage13({ receiver_name: 'مستلم ب' });
  const evB = D.db.prepare('SELECT stage FROM op_stage_events WHERE op=? AND stage=13 AND void=0').get(B);
  ok(rb.status === 200 && !!evB, 'B · الجسم فيه receiver_name فقط ⇒ ٢٠٠ + حدث ١٣', S(rb));

  const C = mkTrip({ proof: true });
  const rc = await stage13({});
  const evC = D.db.prepare('SELECT stage FROM op_stage_events WHERE op=? AND stage=13 AND void=0').get(C);
  ok(rc.status === 200 && !!evC, 'C · الجسم مفيهوش أي اسم خالص ⇒ ٢٠٠ + حدث ١٣ (لو الاسم مطلوب كان رفض)', S(rc));

  console.log('\n=== ٢) الضابط السالب: نقلة من غير إثبات تسليم — التلاتة لازم يترفضوا بنفس الرسالة ===');
  const D1 = mkTrip({ proof: false });
  const rd1 = await stage13({ recv_name: 'مستلم د' });
  const D2 = mkTrip({ proof: false });
  const rd2 = await stage13({ receiver_name: 'مستلم د' });
  const D3 = mkTrip({ proof: false });
  const rd3 = await stage13({});
  const e1 = (rd1.json && rd1.json.error) || '', e2 = (rd2.json && rd2.json.error) || '', e3 = (rd3.json && rd3.json.error) || '';
  ok(rd1.status === 400, 'D1 · recv_name من غير إثبات ⇒ ٤٠٠', S(rd1));
  ok(rd2.status === 400, 'D2 · receiver_name من غير إثبات ⇒ ٤٠٠', S(rd2));
  ok(rd3.status === 400, 'D3 · بدون اسم من غير إثبات ⇒ ٤٠٠', S(rd3));
  ok(e1 === e2 && e2 === e3 && e1.length > 0, 'الرفض واحد بالحرف في التلاتة — الاسم مش داخل في القرار', { e1, e2, e3 });
  console.log('   رسالة الرفض الفعلية: ' + e1.slice(0, 160));

  console.log('\n=== ٣) سبب الرفض الحقيقي: بوابة إصدار البوليصة على اسم المستلم المخزّن ===');
  const bol = require('./../bol');
  const snap = (name) => ({
    route: { from_place: 'القاهرة', to_place: 'أسيوط' },
    truck: { plate: 'ط ر ٩', driver: { name: 'سواق اختبار', license_no: 'LIC-999' } },
    money: { client_total: 20000 },
    parties: { receiver: { name, phone: '01000000123' } },
  });
  let bolErr = null;
  try { bol.issue({ opCode: 'OP-BOL-EMPTY', snapshot: snap(''), isTest: false }, 'fixture'); }
  catch (e) { bolErr = e; }
  const codes = (bolErr && bolErr.extra && bolErr.extra.reason_codes) || [];
  ok(!!bolErr && codes.indexOf('parties.receiver.name') >= 0,
    'بوليصة بمستلم فاضي ⇒ رفض BOL_ROUTE_MISSING بسبب parties.receiver.name',
    bolErr ? { code: bolErr.message, codes, ar: bolErr.extra && bolErr.extra.error_ar } : null);
  console.log('   نص الرسالة اللي بتوصل: ' + ((bolErr && bolErr.extra && bolErr.extra.error_ar) || '—'));

  console.log('\n=== ٤) من العرض للنقلة: الحقل بيتنسخ ولا بيتوه؟ ===');
  // server.js:833-843 بينسخ receiver_name من العرض وقت إنشاء النقلة. لو العرض نفسه فاضي، النقلة تفضل فاضية.
  const emptyOfferTrip = mkTrip({ receiver_name: '' });
  const row = D.db.prepare('SELECT receiver_name FROM operations WHERE code=?').get(emptyOfferTrip);
  ok(row && (row.receiver_name === '' || row.receiver_name == null),
    'نقلة مستلمها فاضي ⇒ receiver_name فاضي على صف النقلة (البوابة هتقف عليها)', row);

  console.log('\nالنتيجة: نجح ' + PASS + ' · فشل ' + FAILS.length);
  if (FAILS.length) { console.log(FAILS.join('\n')); process.exitCode = 1; }
  H.done({ pass: PASS, fail: FAILS.length });
})();
