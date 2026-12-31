'use strict';
// ============================================================================
// test/todo-01m9nfqme9wn5g3mpwxtqxkcr6.test.js (٢٨ ديسمبر ٢٠٢٦ — بند فلوس ٩ · EX-110)
//   «خطوات الرحلة + إشارة العميل لكل خطوة + السعر الاسترشادي القابل للتعديل».
//   الناقص كان: «السعر الاسترشادي القابل للتعديل» مش متحقق.
//
//   قرار محمد عبر main: يتعدّل من **التشغيل والإدارة بس** · العميل **يشوفه ومش يعدّله** ·
//   كل تعديل **مسجّل في التدقيق بمين وامتى وقديم/جديد**.
//   الفحص سلوكي على المسارات الحقيقية:
//     POST /api/offers/<code>/indicative   (التشغيل/الإدارة)
//     GET  /api/offers/<code>/indicative
//     GET  /api/portal/requests/<code>     (العميل يشوف)
//     PUT  /api/portal/requests/<code>     (العميل مابيكتبش)
//   node test/todo-01m9nfqme9wn5g3mpwxtqxkcr6.test.js
// ============================================================================
const H = require('./_evharness').boot('indicative');
const D = require('../db');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + String(x).slice(0, 240) : '')); } else console.log('✓ ' + l); };
const CH = { 'x-app-area': 'client' };

(async () => {
  const today = H.D.now().slice(0, 10);
  H.ins('parties', { code: 'CL-IN', name: 'عميل استرشادي', type: 'عميل شركة', status: 'نشط', approval: 'معتمد' });
  H.ins('offers', { code: 'OF-IN', client: 'CL-IN', status: 'جاري التسعير', approval: 'معتمد', date: today, from_place: 'القاهرة', to_place: 'أسيوط', trucks_needed: 1, tons: 10 });
  H.D.bump();
  const ckOps = H.sess(H.user('in_ops', 'operations', {}));
  const ckClient = H.sess(H.user('in_client', 'portal', { party: 'CL-IN', perms: JSON.stringify({ owner: true, accounts: true, requests: true }) }));

  // ١) التشغيل بيحدد السعر الاسترشادي
  const r1 = await H.call('POST', '/api/offers/OF-IN/indicative', { cookie: ckOps, body: { price: 12500, note: 'تقدير مبدئي للمسار' } });
  ok(r1.status === 200, '١) التشغيل حدد السعر الاسترشادي ٢٠٠', r1.status + ' ' + String(r1.body).slice(0, 160));
  const v1 = r1.json || {};
  ok(Number(v1.price) === 12500, '١) والسعر متسجل', v1.price);
  ok(v1.note === 'تقدير مبدئي للمسار', '١) والملاحظة', v1.note);
  ok(!!v1.by && !!v1.at, '١) ومين وامتى', JSON.stringify([v1.by, v1.at]));

  // ٢) التدقيق فيه القديم والجديد
  const a1 = D.db.prepare("SELECT * FROM audit WHERE action='indicative_price' AND code='OF-IN' ORDER BY id DESC LIMIT 1").get();
  ok(!!a1, '٢) التعديل اتسجل في التدقيق', 'audit');
  let det = {}; try { det = JSON.parse(a1.detail || '{}'); } catch (e) { det = {}; }
  ok(det.from === null && Number(det.to) === 12500, '٢) والقديم/الجديد مسجلين', JSON.stringify(det));

  // ٣) التعديل التاني بيسجل القديم
  const r2 = await H.call('POST', '/api/offers/OF-IN/indicative', { cookie: ckOps, body: { price: 13000 } });
  ok(r2.status === 200 && Number((r2.json || {}).price) === 13000, '٣) تعديل تاني ٢٠٠', r2.status);
  const a2 = D.db.prepare("SELECT * FROM audit WHERE action='indicative_price' AND code='OF-IN' ORDER BY id DESC LIMIT 1").get();
  let det2 = {}; try { det2 = JSON.parse(a2.detail || '{}'); } catch (e) { det2 = {}; }
  ok(Number(det2.from) === 12500 && Number(det2.to) === 13000, '٣) والقديم في التعديل التاني = ١٢٥٠٠', JSON.stringify(det2));

  // ٤) العميل بيشوفه في طلبه
  //     compute بيكاش ~ثانية (سلوك معروف: أي تيست بيقرا بعد كتابة لازم يستنى الـcache)،
  //     فبنستنى قبل القراءة بدل ما نقرا نسخة قديمة ونقول إن الميزة ضاعت.
  await new Promise((r) => setTimeout(r, 1200));
  const r3 = await H.call('GET', '/api/portal/requests/OF-IN', { cookie: ckClient, headers: CH });
  ok(r3.status === 200, '٤) العميل بيفتح طلبه', r3.status + ' ' + String(r3.body).slice(0, 160));
  const j3 = r3.json || {};
  ok(j3.indicative && Number(j3.indicative.price) === 13000, '٤) وبيشوف السعر الاسترشادي', JSON.stringify(j3.indicative) + ' | keys=' + Object.keys(j3).length + ' | status=' + j3.status);

  // ٥) العميل مايعدّلش: الدور مرفوض
  const r4 = await H.call('POST', '/api/offers/OF-IN/indicative', { cookie: ckClient, headers: CH, body: { price: 1 } });
  ok(r4.status === 403 || r4.status === 400, '٥) العميل مايقدرش يعدّل السعر الاسترشادي', r4.status + ' ' + String(r4.body).slice(0, 120));
  const still = D.db.prepare('SELECT indicative_price FROM offers WHERE code=?').get('OF-IN');
  ok(Number(still.indicative_price) === 13000, '٥) والقيمة ما اتغيّرتش', still.indicative_price);

  // ٦) ولو حاول يبعته في تعديل الطلب، بيتشال من الجسم
  const r5 = await H.call('PUT', '/api/portal/requests/OF-IN', { cookie: ckClient, headers: CH, body: { notes: 'ملاحظة', indicative_price: 1 } });
  const after = D.db.prepare('SELECT indicative_price FROM offers WHERE code=?').get('OF-IN');
  ok(Number(after.indicative_price) === 13000, '٦) إرسال الحقل من العميل مابيغيّرش القيمة', after.indicative_price + ' (PUT ' + r5.status + ')');

  // ٧) رقم غلط مرفوض
  const r6 = await H.call('POST', '/api/offers/OF-IN/indicative', { cookie: ckOps, body: { price: -5 } });
  ok(r6.status >= 400 && r6.status < 500, '٧) سعر سالب مرفوض', r6.status);
  const r7 = await H.call('POST', '/api/offers/NOPE/indicative', { cookie: ckOps, body: { price: 100 } });
  ok(r7.status === 404, '٧) طلب غير موجود ٤٠٤', r7.status);

  // ٨) المسح: قيمة فاضية بتشيل السعر (وبتتسجل)
  const r8 = await H.call('POST', '/api/offers/OF-IN/indicative', { cookie: ckOps, body: { price: '' } });
  ok(r8.status === 200 && (r8.json || {}).price === null, '٨) المسح ٢٠٠ والسعر null', r8.status + ' ' + JSON.stringify((r8.json || {}).price));
  const r9 = await H.call('GET', '/api/portal/requests/OF-IN', { cookie: ckClient, headers: CH });
  ok(!(r9.json || {}).indicative, '٨) والعميل مابيشوفش سعر استرشادي بعد المسح', JSON.stringify((r9.json || {}).indicative));

  console.log((fails ? 'FAILED ' : 'OK ') + (checks - fails) + '/' + checks);
  H.done();
})().catch((e) => { console.log('✗ استثناء: ' + (e && e.stack || e)); console.log('FAILED 1'); process.exit(1); });
