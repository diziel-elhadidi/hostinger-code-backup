// DEF-124 — «fieldgate.js ضاع منه ignoredWrites في دمج staff-path ⇒ ٥٠٠».
// الفحص بيمشي على المسار الحقيقي PUT /api/parties/:code (server.js:5101):
//   كتابة حقل محسوب/مخفي داخل النظام ⇒ **٤٠٠ برسالة عربية** والقيمة مااتغيرتش — مش ٢٠٠ كاذبة ومش ٥٠٠.
const H = require('./_evharness').boot('def124');
const D = H.D;

(async () => {
  let pass = 0, fail = 0;
  const ok = (n, c, x) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x === undefined ? '' : ' — ' + JSON.stringify(x))); } };
  const adm = H.user('adm_d124', 'admin');
  const ck = H.sess(adm);

  // طرف تجريبي مزروع مباشرة (مسارات الإنشاء ليها شروط تانية — الفحص هنا على بوابة الحقول)
  try { D.db.prepare("INSERT OR REPLACE INTO employees(code,name,role,status,created_at) VALUES('EM-002','سيلز واحد','سيلز','نشط',?)").run(new Date().toISOString()); } catch (e) {}
  H.ins('parties', { code: 'PT-D124', name: 'طرف DEF-124', type: 'عميل مباشر', owner: 'EM-002', approval: 'معتمد', is_test: 0 });
  const code = 'PT-D124';
  ok('الطرف التجريبي اتزرع', !!D.db.prepare('SELECT 1 AS x FROM parties WHERE code=?').get(code));

  const before = D.db.prepare('SELECT det_profile_c, notes FROM parties WHERE code=?').get(code);

  // ١) حقل مخفي/محسوب داخل النظام ⇒ رفض ٤٠٠ برسالة، مش ٥٠٠ ومش ٢٠٠
  const bad = await H.call('PUT', '/api/parties/' + code, { cookie: ck, body: { det_profile_c: 'X-124' } });
  let bb = {}; try { bb = JSON.parse(bad.body); } catch (e) {}
  ok('كتابة حقل محسوب من الواجهة = ٤٠٠ (مش ٥٠٠)', bad.status === 400, { status: bad.status, body: String(bad.body).slice(0, 180) });
  ok('الرسالة بتقول إن الحقل بيتحسب جوه النظام ومفيش حفظ', /بيتحسب جوه النظام/.test(String(bb.error || '')), bb.error);
  const after = D.db.prepare('SELECT det_profile_c FROM parties WHERE code=?').get(code);
  ok('القيمة مااتغيرتش في القاعدة', String(after.det_profile_c || '') === String(before.det_profile_c || ''), { before: before.det_profile_c, after: after.det_profile_c });

  // ٢) حقل عادي مسموح ⇒ ٢٠٠ والقيمة بتتغير (البوابة مش بتمنع كل حاجة)
  const good = await H.call('PUT', '/api/parties/' + code, { cookie: ck, body: { notes: 'ملاحظة DEF-124' } });
  const after2 = D.db.prepare('SELECT notes FROM parties WHERE code=?').get(code);
  ok('حقل عادي = ٢٠٠ والقيمة اتغيرت', good.status === 200 && after2.notes === 'ملاحظة DEF-124', { status: good.status, notes: after2.notes });

  console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
  H.done(null, { pass, fail });
})().catch((e) => { console.log('✗ الفحص وقع — ' + String((e && e.stack) || e)); H.done(null, { pass: 0, fail: 1 }); });
