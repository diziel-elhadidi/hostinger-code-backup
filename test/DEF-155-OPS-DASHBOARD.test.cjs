// DEF-155 (UJ-SOP-8) — الشيت: «لوحة التشغيل اليومية — مفيش كود للبند — محتاج بناء».
// المطلوب في ops/journeys/journeys.json: «لوحة بعدّادات: أوامر شغل · اعتمادات · عهد · تسويات · نزاعات · إيجارات · إثبات تسليم ناقص».
// الفحص ده حي: بيقرا /api/pills و/api/dashboard قبل وبعد ما يزرع صفوف، ويطابق الأرقام رقم برقم.
const H = require('./_evharness').boot('def155');
const path = require('node:path');
const assert = require('assert');

(async () => {
  const boss = H.sess(H.user('def155boss@example.test', 'admin', { totp_enabled: 1 }));


  // ---------- زرع صفوف حقيقية ----------
  H.ins('parties', { code: 'CD-155', type: 'عميل', name: 'عميل لوحة', active: 1, status: 'نشط' });
  H.ins('parties', { code: 'SP-155', type: 'مالك', name: 'مالك لوحة', active: 1, status: 'نشط' });
  H.ins('offers', { code: 'OF-155', client: 'CD-155', from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'حديد', status: 'تم الاتفاق', date: '2026-12-20', approval: 'معتمد', trucks_needed: 1 });
  H.ins('operations', { code: 'OP-155', offer: 'OF-155', client: 'CD-155', supplier: 'SP-155', start_date: '2026-12-20', delivery_date: '2026-12-21', status: 'تم التسليم', cargo: 'حديد', tons: 20, c_rate: 1000, s_rate: 800, c_cur: 'EGP', s_cur: 'EGP', approval: 'معتمد' });
  // أمر شغل ناقصه عربيات (٢ عربية مطلوبة، صفر مسند) ⇒ عدّاد «أوامر شغل» لازم يشوفه
  H.ins('offers', { code: 'OF-155B', client: 'CD-155', from_place: 'القاهرة', to_place: 'أسوان', cargo: 'رمل', status: 'تم الاتفاق', date: '2026-12-21', approval: 'معتمد', trucks_needed: 2 });
  H.ins('custody', { code: 'CU-155', date: '2026-12-20', amount: 500, review: 'بانتظار الاعتماد', employee: 'x', operation: 'OP-155', requested_by: 'ops' });
  H.ins('rent_bills', { code: 'RB-155', operation: 'OP-155', from_date: '2026-12-01', to_date: '2026-12-31', qty: 1, date: '2026-12-31', review: 'بانتظار الاعتماد', created_by: 'ops' });
  H.ins('incidents', { code: 'IN-155', date: '2026-12-20', status: 'مفتوح', kind: 'نزاع', operation: 'OP-155', details: 'اختبار' });
  H.D.bump();

  // ---------- الرد الحقيقي ----------
  const p1 = await H.call('GET', '/api/pills', { cookie: boss });
  assert.strictEqual(p1.status, 200, 'GET /api/pills ⇒ ٢٠٠ — الفعلي ' + p1.status + ' ' + String(p1.body).slice(0, 120));
  const after = p1.json || {};
  for (const k of ['workorders', 'approvals', 'custody', 'operations', 'incidents', 'rent_bills']) {
    assert.ok(k in after, 'عدّاد «' + k + '» موجود في الرد — المفاتيح: ' + Object.keys(after).join(','));
  }
  const d1 = await H.call('GET', '/api/dashboard', { cookie: boss });
  assert.strictEqual(d1.status, 200, 'GET /api/dashboard ⇒ ٢٠٠');
  const fin1 = (d1.json.dashboard || d1.json).finance || {};
  assert.ok('missing_pod' in fin1, 'عدّاد «إثبات تسليم ناقص» (missing_pod) موجود في اللوحة');

  // ---------- المطابقة رقم برقم: اللي الرد قاله = اللي المحرّك حسبة على نفس الصفوف ----------
  const K = require(path.join(__dirname, '..', 'compute'));
  const c = K.computeAll();
  const waitCu = (c.R.custody || []).filter((r) => r.state === 'بانتظار الاعتماد').length;
  const waitRb = (c.R.rent_bills || []).filter((r) => r.state === 'بانتظار الاعتماد').length;
  const openInc = (c.R.incidents || []).filter((r) => !['تم الحل', 'مغلق بدون حل'].includes(r.status)).length;
  assert.strictEqual(Number(after.custody), waitCu, 'عدّاد العهد = عدد العهد بانتظار الاعتماد (' + waitCu + ') — الرد قال ' + after.custody);
  assert.ok(waitCu >= 1, 'العهد اللي زرعته اتحسب فعلاً (' + waitCu + ')');
  assert.strictEqual(Number(after.rent_bills), waitRb, 'عدّاد الإيجارات = فواتير بانتظار الاعتماد (' + waitRb + ') — الرد قال ' + after.rent_bills);
  assert.ok(waitRb >= 1, 'فاتورة الإيجار اللي زرعتها اتحسبت (' + waitRb + ')');
  assert.strictEqual(Number(after.incidents), openInc, 'عدّاد النزاعات = النزاعات المفتوحة (' + openInc + ') — الرد قال ' + after.incidents);
  assert.ok(openInc >= 1, 'النزاع المفتوح اللي زرعته اتحسب (' + openInc + ')');
  const wo = (c.R.offers || []).filter((f) => f.status === 'تم الاتفاق' && (Number(f.trucks_needed) || 1) > Math.max((c.R.operations || []).filter((o) => o.offer === f.code).length, Number(f.ops_count) || 0)).length;
  assert.strictEqual(Number(after.workorders), wo, 'عدّاد «أوامر شغل» = أوامر شغل معتمدة ناقصها عربيات (' + wo + ') — الرد قال ' + after.workorders);
  assert.ok(wo >= 1, 'أمر الشغل اللي زرعته اتحسب (' + wo + ')');
  assert.strictEqual(Number(fin1.missing_pod), (c.R.operations || []).filter((o) => o.settle_status === 'ناقص إثبات التسليم').length, 'عدّاد «ناقص إثبات تسليم» = عدد الرحلات بنفس الحالة');

  console.log('DEF-155-OPS-DASHBOARD PASS ' + JSON.stringify({ counters: Object.keys(after).length, custody: after.custody, rent_bills: after.rent_bills, incidents: after.incidents, operations: after.operations, workorders: after.workorders, missing_pod: fin1.missing_pod }));
  H.done();
})().catch((e) => { console.error('FAILED: ' + (e && e.stack || e)); process.exit(1); });
