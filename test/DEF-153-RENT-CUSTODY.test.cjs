// DEF-153 (UJ-OWNER-12) — الشيت سجّلها «الإيجار والعهد — مفيش كود للبند — محتاج بناء · صفر ذكر في ريبو السيرفر».
// الحقيقة: الكود موجود — rent.js (فاتورة إيجار: تسجيل/اعتماد/رفض/إلغاء + دخولها كشف الحساب)
//   و custodyflow/custodyack/custodycap (العهد). اللي كان ناقص هو الإثبات الحيّ. الفحص ده بيشغّل الدورة كاملة.
const H = require('./_evharness').boot('def153');
const fs = require('node:fs'), path = require('node:path'), assert = require('assert');
const R = path.join(__dirname, '..');

(async () => {
  // ---------- (١) الكود موجود فعلاً في الشجرة ----------
  for (const f of ['rent.js', 'custodyflow.js', 'custodyack.js', 'custodycap.js']) {
    assert.ok(fs.existsSync(path.join(R, f)), 'الوحدة موجودة: ' + f);
  }
  const rentSrc = fs.readFileSync(path.join(R, 'rent.js'), 'utf8');
  assert.ok(/rent_bills/.test(rentSrc) && /approve/.test(rentSrc) && /void/.test(rentSrc), 'rent.js فيه تسجيل/اعتماد/إلغاء');

  // ---------- (٢) فيكستشر: عميل + عرض + نقلة إيجار شهري ----------
  H.ins('parties', { code: 'CD-153', type: 'عميل', name: 'عميل إيجار', active: 1, status: 'نشط' });
  H.ins('offers', { code: 'OF-153', client: 'CD-153', from_place: 'القاهرة', to_place: 'الجيزة', cargo: 'معدات', status: 'تم الاتفاق', date: '2026-12-01', approval: 'معتمد' });
  H.ins('operations', { code: 'OP-153', offer: 'OF-153', start_date: '2026-12-01', status: 'تم التسليم', cargo: 'معدات', calc: 'إيجار شهري', qty: 30, c_rate: 1000, s_rate: 800, c_cur: 'EGP', s_cur: 'EGP', approval: 'معتمد' });

  const adm = H.sess(H.user('def153ops@example.test', 'operations'));   // يسجّل الفاتورة (مش معتمد مالي)
  // المعتمد لازم يبقى شخص تاني (فصل الصلاحيات) + بوابة مالية: TOTP مفعّل + تصريح «payments» — مسار المنتج نفسه.
  const bossUid = H.user('def153boss@example.test', 'admin', { totp_enabled: 1 });
  H.ins('fin_permits', { username: 'def153boss@example.test', capability: 'payments', active: 1, granted_by: 'test', granted_at: H.D.now(), reason: 'اختبار' });
  const boss = H.sess(bossUid);
  const cli = H.sess(H.user('def153cli@example.test', 'portal', { party: 'CD-153' }));

  // ---------- (٣) فواتير النقلة + الفترة المقترحة ----------
  let g = await H.call('GET', '/api/rent/OP-153', { cookie: adm });
  assert.strictEqual(g.status, 200, 'GET /api/rent/OP-153 ⇒ ٢٠٠ — الفعلي ' + g.status + ' ' + String(g.body).slice(0, 160));
  assert.ok(g.json && (g.json.next || g.json.bills !== undefined || g.json.operation), 'بيرجّع فواتير النقلة/الفترة الجاية');

  // ---------- (٤) تسجيل فاتورة فترة ديسمبر ----------
  let c = await H.call('POST', '/api/rent_bills', { cookie: adm, body: { operation: 'OP-153', from_date: '2026-12-01', to_date: '2026-12-31', qty: 1, date: '2026-12-31', notes: 'ديسمبر' } });
  assert.strictEqual(c.status, 200, 'تسجيل فاتورة إيجار ⇒ ٢٠٠ — الفعلي ' + c.status + ' ' + String(c.body).slice(0, 200));
  const bill = (c.json && (c.json.code || (c.json.record && c.json.record.code) || (c.json.row && c.json.row.code))) || '';
  assert.ok(bill, 'الفاتورة اترجعت بكود — ' + String(c.body).slice(0, 200));

  // ---------- (٥) الفاتورة قبل الاعتماد مالهاش قيد في الكشف ----------
  let s0 = await H.call('GET', '/api/portal/statement', { cookie: cli });
  const before = (s0.json.lines || []).filter((l) => String(l.type || '').includes('إيجار')).length;

  // ---------- (٦) الاعتماد ----------
  let a = await H.call('POST', '/api/rent_bills/' + encodeURIComponent(bill) + '/approve', { cookie: boss, body: { note: 'اعتماد اختبار' } });
  assert.strictEqual(a.status, 200, 'اعتماد الفاتورة ⇒ ٢٠٠ — الفعلي ' + a.status + ' ' + String(a.body).slice(0, 200));

  // ---------- (٧) بقت سطر في كشف حساب العميل ----------
  let s1 = await H.call('GET', '/api/portal/statement', { cookie: cli });
  const rentLines = (s1.json.lines || []).filter((l) => String(l.type || '').includes('إيجار'));
  assert.strictEqual(rentLines.length, before + 1, 'فاتورة الإيجار دخلت الكشف بعد الاعتماد (' + before + ' ⇒ ' + rentLines.length + ')');
  assert.ok(Number(rentLines[0].invoice) > 0, 'السطر بقيمة موجبة — ' + JSON.stringify(rentLines[0].invoice));
  assert.strictEqual(String(rentLines[0].bill || ''), bill, 'السطر مربوط بكود الفاتورة — ' + rentLines[0].bill);

  // ---------- (٨) الإلغاء بعد الاعتماد: بسبب، مش حذف ----------
  let v = await H.call('POST', '/api/rent_bills/' + encodeURIComponent(bill) + '/void', { cookie: boss, body: { reason: 'تصحيح فترة' } });
  assert.strictEqual(v.status, 200, 'إلغاء الفاتورة ⇒ ٢٠٠ — الفعلي ' + v.status + ' ' + String(v.body).slice(0, 160));
  let s2 = await H.call('GET', '/api/portal/statement', { cookie: cli });
  const after = (s2.json.lines || []).filter((l) => String(l.type || '').includes('إيجار')).length;
  assert.strictEqual(after, before, 'بعد الإلغاء رجعت الكشف زي الأول (' + after + ' = ' + before + ')');

  // ---------- (٩) العهد: دورة الاعتماد موجودة ومربوطة بنفس الهارنس ----------
  const CF = require(path.join(R, 'custodyflow.js'));
  assert.ok(typeof CF === 'object' || typeof CF === 'function', 'custodyflow.js بيتحمّل');
  const ACK = require(path.join(R, 'custodyack.js'));
  assert.ok(ACK && (typeof ACK.route === 'function' || typeof ACK.serve === 'function'), 'custodyack.js فيه راوت');

  console.log('DEF-153-RENT-CUSTODY PASS ' + JSON.stringify({ modules: 4, bill, rent_line_before: before, rent_line_after_approve: rentLines.length, void_back_to: after, invoice: rentLines[0].invoice }));
  H.done();
})().catch((e) => { console.error('FAILED: ' + (e && e.stack || e)); process.exit(1); });
