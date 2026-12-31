'use strict';
// ============================================================================
// test/CLIENT-ADDRESSES.test.js — بند «عناوين العميل»
// الفحص سلوكي على راوت البوابة اللي العميل بيستخدمه فعلًا:
//   POST /api/portal/addresses · /<id>/update · /<id>/delete
// ومقيس عليه عزل الملكية: عميل تاني مايلمسش عنوان مش بتاعه.
//   node test/CLIENT-ADDRESSES.test.js
// ============================================================================
const { boot } = require('./_evharness');
const H = boot('cliaddr');
const ok = H.ok;

function client(tag, name) {
  const pc = H.D.insert('parties', { code: 'CL-AD-' + tag, name: name, type: 'عميل مباشر', status: 'نشط', phone: '0100000' + tag, is_test: 0 }, 'test');
  const uid = H.user('qa-cli-' + tag, 'portal', { party: pc });
  return { pc: pc, ck: H.sess(uid) };
}
const A = client('01', 'عميل عناوين ١');
const B = client('02', 'عميل عناوين ٢');

(async () => {
  const add = await H.call('POST', '/api/portal/addresses', { cookie: A.ck, body: { label: 'المخزن', line: '١٢ شارع الجيش، طنطا', city: 'طنطا', is_default: true } });
  ok(add.status === 200 && add.json && add.json.ok === true, 'العميل يضيف عنوان من البوابة (٢٠٠)', JSON.stringify({ status: add.status, err: add.json && add.json.error }));
  const list1 = (add.json && add.json.addresses) || [];
  ok(list1.length === 1 && String(list1[0].line || list1[0].addr || '').includes('شارع الجيش'), 'العنوان رجع في قايمة عناوين العميل', JSON.stringify(list1).slice(0, 200));
  ok(!!list1[0] && Number(list1[0].is_default) === 1, 'العنوان الأول اتحط افتراضي', JSON.stringify(list1[0] || {}).slice(0, 160));

  const add2 = await H.call('POST', '/api/portal/addresses', { cookie: A.ck, body: { label: 'الفرع', line: '٥ شارع البحر، المنصورة', city: 'المنصورة', is_default: true } });
  const list2 = (add2.json && add2.json.addresses) || [];
  const defs = list2.filter((x) => Number(x.is_default) === 1);
  ok(list2.length === 2 && defs.length === 1 && String(defs[0].line || defs[0].addr || '').includes('شارع البحر'), 'الافتراضي واحد بس وبيتحوّل للعنوان الجديد', JSON.stringify(list2.map((x) => ({ l: x.label, d: x.is_default }))));

  const id = list2.find((x) => String(x.line || x.addr || '').includes('شارع الجيش')) ;
  const upd = await H.call('POST', '/api/portal/addresses/' + (id && id.id) + '/update', { cookie: A.ck, body: { line: '١٢ شارع الجيش، الدور ٣، طنطا' } });
  const list3 = (upd.json && upd.json.addresses) || [];
  ok(upd.status === 200 && list3.some((x) => String(x.line || x.addr || '').includes('الدور ٣')), 'العميل يعدّل عنوانه', JSON.stringify({ status: upd.status, err: upd.json && upd.json.error }));

  // عزل الملكية: عميل تاني بيحاول يحذف عنوان الأول
  const foreign = await H.call('POST', '/api/portal/addresses/' + (id && id.id) + '/delete', { cookie: B.ck });
  const stillA = H.D.db.prepare('SELECT COUNT(*) c FROM client_places WHERE party_code=?').get(A.pc).c;
  ok(Number(stillA) === 2, 'عميل تاني مايقدرش يحذف عنوان مش بتاعه', JSON.stringify({ status: foreign.status, متبقي: stillA }));

  const del = await H.call('POST', '/api/portal/addresses/' + (id && id.id) + '/delete', { cookie: A.ck });
  const after = H.D.db.prepare('SELECT COUNT(*) c FROM client_places WHERE party_code=?').get(A.pc).c;
  ok(del.status === 200 && Number(after) === 1, 'العميل يحذف عنوانه', JSON.stringify({ status: del.status, متبقي: after }));

  H.done();
})();
