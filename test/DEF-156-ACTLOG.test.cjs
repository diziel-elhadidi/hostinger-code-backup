// DEF-156 (UJ-SOP-9) — الشيت: «سجل التشغيل — مفيش كود للبند — محتاج بناء · مفيش سجل تشغيل مستقل (فيه سجل تدقيق فقط)».
// المطلوب في ops/journeys/journeys.json: «سجل تدقيق وسجل نشاط موحد لكل فعل»، والدليل: audit + actlog.
// الفحص ده حي: بيعمل فعل حقيقي على السيرفر (اعتماد فاتورة إيجار) ويدوّر عليه في السجلين.
const H = require('./_evharness').boot('def156');
const assert = require('assert');
const path = require('node:path');

(async () => {
  H.ins('parties', { code: 'CD-156', type: 'عميل', name: 'عميل سجل', active: 1, status: 'نشط' });
  H.ins('offers', { code: 'OF-156', client: 'CD-156', from_place: 'القاهرة', to_place: 'المنيا', cargo: 'أسمنت', status: 'تم الاتفاق', date: '2026-12-01', approval: 'معتمد' });
  H.ins('operations', { code: 'OP-156', offer: 'OF-156', client: 'CD-156', start_date: '2026-12-01', status: 'تم التسليم', cargo: 'أسمنت', calc: 'إيجار شهري', c_rate: 900, s_rate: 700, c_cur: 'EGP', s_cur: 'EGP', approval: 'معتمد' });

  const ops = H.sess(H.user('def156ops@example.test', 'operations'));
  const bossUid = H.user('def156boss@example.test', 'admin', { totp_enabled: 1 });
  H.ins('fin_permits', { username: 'def156boss@example.test', capability: 'payments', active: 1, granted_by: 'test', granted_at: H.D.now(), reason: 'اختبار' });
  // سجل النشاط مقفول بمنحة من المالك (30 يوم) — بنمنحها بمسار المنتج نفسه (itperms.grant) مش بـSQL.
  const g = require(path.join(__dirname, '..', 'itperms')).grant('owner-test', 'def156boss@example.test', 'actlog', 30);
  assert.ok(!g || !g.err, 'منحة «سجل النشاط» اتمنحت — ' + JSON.stringify(g));
  const boss = H.sess(bossUid);

  // ---------- فعل حقيقي ----------
  let c = await H.call('POST', '/api/rent_bills', { cookie: ops, body: { operation: 'OP-156', from_date: '2026-12-01', to_date: '2026-12-31', qty: 1, date: '2026-12-31' } });
  assert.strictEqual(c.status, 200, 'تسجيل فاتورة إيجار ⇒ ٢٠٠ — ' + c.status + ' ' + String(c.body).slice(0, 140));
  const bill = c.json.code;
  let a = await H.call('POST', '/api/rent_bills/' + encodeURIComponent(bill) + '/approve', { cookie: boss, body: { note: '' } });
  assert.strictEqual(a.status, 200, 'اعتماد الفاتورة ⇒ ٢٠٠ — ' + a.status + ' ' + String(a.body).slice(0, 140));

  // ---------- (١) سجل النشاط الموحد بيلاقي الفعل ----------
  let L = await H.call('GET', '/api/actlog?act=rent_approve', { cookie: boss });
  assert.strictEqual(L.status, 200, 'GET /api/actlog ⇒ ٢٠٠ — ' + L.status + ' ' + String(L.body).slice(0, 140));
  const rows = (L.json && L.json.rows) || [];
  const hit = rows.find((r) => String(r.code) === bill);
  assert.ok(hit, 'الفعل «rent_approve» على الفاتورة ' + bill + ' ظاهر في سجل النشاط — اللي لقيت: ' + JSON.stringify(rows.slice(0, 3).map((r) => r.action + ':' + r.code)));
  assert.strictEqual(String(hit.entity), 'rent_bills', 'السجل مسجّل الكيان — ' + hit.entity);
  assert.ok(hit.at && hit.user, 'السجل فيه وقت ومستخدم — ' + hit.at + ' / ' + hit.user);

  // ---------- (٢) نفس الفعل في سجل التدقيق (مصدرين، فعل واحد) ----------
  let A = await H.call('GET', '/api/audit?entity=rent_bills&code=' + encodeURIComponent(bill), { cookie: boss });
  assert.strictEqual(A.status, 200, 'GET /api/audit ⇒ ٢٠٠ — ' + A.status + ' ' + String(A.body).slice(0, 140));
  assert.ok(String(A.body).includes('rent_approve'), 'نفس الفعل موجود في سجل التدقيق كمان');

  // ---------- (٣) السجل الموحد بيجمع أكتر من مصدر (تدقيق + نسخ + بريد) ----------
  const all = await H.call('GET', '/api/actlog', { cookie: boss });
  const srcs = new Set(((all.json && all.json.rows) || []).map((r) => r.src));
  assert.ok(srcs.has('تدقيق'), 'مصدر «تدقيق» موجود في السجل الموحد — المصادر: ' + [...srcs].join(','));
  assert.ok(all.json.retention_days >= 300, 'سياسة الاحتفاظ مسجّلة — ' + all.json.retention_days + ' يوم');

  // ---------- (٤) فلتر النص بيشتغل ----------
  const q = await H.call('GET', '/api/actlog?q=' + encodeURIComponent(bill), { cookie: boss });
  assert.ok(((q.json && q.json.rows) || []).some((r) => String(r.code) === bill), 'الفلتر النصي بيرجّع الفاتورة');

  console.log('DEF-156-ACTLOG PASS ' + JSON.stringify({ bill, action: hit.action, entity: hit.entity, sources: [...srcs], retention_days: all.json.retention_days, total: all.json.total }));
  H.done();
})().catch((e) => { console.error('FAILED: ' + (e && e.stack || e)); process.exit(1); });
