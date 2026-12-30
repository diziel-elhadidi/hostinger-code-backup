'use strict';
// ============================================================================
// test/client-cargo-types-saved.test.js — CLIENT-CARGO-TYPES-SAVED (٢٨ ديسمبر ٢٠٢٦)
//   بند: «أنواع البضاعة المحفوظة على حساب العميل (إضافة/حذف)».
//   السيرفر كان جاهز من ٢٠٢٦-١٢-٠٧ (portal.js: cargo-types — GET/POST/delete/rename،
//   جدول client_cargo_types). الناقص كان **شاشة** في public/app.js. التيست ده بيقيس
//   السلوك اللي الشاشة بتعتمد عليه على المسارات الحقيقية، وعزل الأطراف.
//   node test/client-cargo-types-saved.test.js
// ============================================================================
const H = require('./_evharness').boot('cargo-types');
const D = require('../db');
const fs = require('node:fs');
const path = require('node:path');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + String(x).slice(0, 240) : '')); } else console.log('✓ ' + l); };

(async () => {
  H.ins('parties', { code: 'CL-CT', name: 'عميل بضاعة', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
  H.ins('parties', { code: 'CL-CT2', name: 'عميل تاني', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
  H.D.bump();
  const ck = H.sess(H.user('ct_client', 'portal', { party: 'CL-CT', perms: JSON.stringify({ owner: true, request: true }) }));
  const ck2 = H.sess(H.user('ct_client2', 'portal', { party: 'CL-CT2', perms: JSON.stringify({ owner: true, request: true }) }));

  // ١) إضافة نوع
  const r1 = await H.call('POST', '/api/portal/cargo-types', { cookie: ck, body: { name: 'حديد' } });
  ok(r1.status === 200, '١) إضافة نوع ٢٠٠', r1.status + ' ' + r1.body.slice(0, 140));
  ok(((r1.json || {}).custom || []).indexOf('حديد') > -1, '١) الرد رجّع القايمة وفيها النوع', JSON.stringify((r1.json || {}).custom));
  ok(!!D.db.prepare("SELECT 1 x FROM client_cargo_types WHERE party_code='CL-CT' AND name='حديد'").get(), '١) النوع اتسجل على الطرف الصح', 'row');

  // ٢) اسم فاضي مرفوض
  const r2 = await H.call('POST', '/api/portal/cargo-types', { cookie: ck, body: { name: '  ' } });
  ok(r2.status === 400, '٢) اسم فاضي ٤٠٠', r2.status + ' ' + r2.body.slice(0, 120));

  // ٣) التكرار مايكررش صف (INSERT OR IGNORE)
  await H.call('POST', '/api/portal/cargo-types', { cookie: ck, body: { name: 'حديد' } });
  const cnt = D.db.prepare("SELECT COUNT(*) c FROM client_cargo_types WHERE party_code='CL-CT' AND name='حديد'").get().c;
  ok(Number(cnt) === 1, '٣) التكرار مابيعملش صف تاني', cnt);

  // ٤) القايمة
  const r4 = await H.call('GET', '/api/portal/cargo-types', { cookie: ck });
  ok(r4.status === 200, '٤) القايمة ٢٠٠', r4.status);
  ok(((r4.json || {}).custom || []).length === 1, '٤) القايمة فيها نوع واحد', JSON.stringify((r4.json || {}).custom));

  // ٥) عزل الأطراف
  const r5 = await H.call('GET', '/api/portal/cargo-types', { cookie: ck2 });
  ok(((r5.json || {}).custom || []).length === 0, '٥) عميل تاني قايمته فاضية', JSON.stringify((r5.json || {}).custom));

  // ٦) الحذف
  const r6 = await H.call('POST', '/api/portal/cargo-types/delete', { cookie: ck, body: { name: 'حديد' } });
  ok(r6.status === 200, '٦) الحذف ٢٠٠', r6.status + ' ' + r6.body.slice(0, 140));
  ok(((r6.json || {}).custom || []).indexOf('حديد') === -1, '٦) النوع اتشال من الرد', JSON.stringify((r6.json || {}).custom));
  ok(!D.db.prepare("SELECT 1 x FROM client_cargo_types WHERE party_code='CL-CT' AND name='حديد'").get(), '٦) النوع اتشال من الجدول', 'gone');

  // ٧) الحذف عند طرف تاني مابيلمسش صفوف غيره
  await H.call('POST', '/api/portal/cargo-types', { cookie: ck2, body: { name: 'أسمنت' } });
  await H.call('POST', '/api/portal/cargo-types/delete', { cookie: ck, body: { name: 'أسمنت' } });
  ok(!!D.db.prepare("SELECT 1 x FROM client_cargo_types WHERE party_code='CL-CT2' AND name='أسمنت'").get(), '٧) حذف عميل مابيشيلش نوع عميل تاني', 'isolated');

  // بنيوي (مش دليل سلوك)
  const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  ok(APP.indexOf("api('portal/cargo-types')") > -1, 'بنيوي: الشاشة بتقرا القايمة', 'get');
  ok(APP.indexOf("api('portal/cargo-types', { method: 'POST'") > -1, 'بنيوي: الشاشة بتضيف', 'post');
  ok(APP.indexOf("api('portal/cargo-types/delete', { method: 'POST'") > -1, 'بنيوي: الشاشة بتحذف', 'delete');
  ok(/items\.push\(\['cargo-types'/.test(APP), 'بنيوي: تاب «أنواع بضاعتي» في التنقل', 'nav');

  console.log('\n' + (fails ? 'FAILED ' + fails + '/' + checks : 'OK ' + checks + '/' + checks));
  H.done(null, { pass: checks - fails, fail: fails });
})();
