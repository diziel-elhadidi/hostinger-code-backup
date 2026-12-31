'use strict';
// DEF-030 (CLIENT-TENDERS-TAB): تاب المناقصات في بوابة العميل ما يسرّبش أي رقم داخلي
// (price_total / تكلفة / هامش / سعر مورد) لعميل مالوش صلاحية الأرقام، ويوريها لما تكون عنده.
const DIR = require('./_drill').mk('def030-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const H = require('./_evharness').boot('def030');
const CT = require('../clienttenders');
let n = 0, bad = 0;
const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('✗ ' + m + (x !== undefined ? ' :: ' + String(x).slice(0, 220) : '')); } else console.log('✓ ' + m); };
const nums = (o) => JSON.stringify(o).match(/price_total|cost|margin|supplier_price/g) || [];

(async () => {
  try {
    H.ins('parties', { code: 'CL-T30', name: 'عميل مناقصات', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة' });
    H.ins('tenders', { code: 'TN-30', ref_no: 'R30', title: 'مناقصة نقل', issuer_party: 'CL-T30', status: 'مفتوحة', deadline: '2026-12-31', price_total: 250000 });
    H.ins('tender_items', { tender: 'TN-30', seq: 1, from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, trips: 3 });

    // ١) القايمة من غير صلاحية الأرقام
    const list = CT.listFor('CL-T30', {});
    ok(list.total === 1, '١) المناقصة ظاهرة في التاب', list.total);
    ok(nums(list).length === 0, '٢) مفيش أي حقل فلوس في القايمة', nums(list).join(','));
    ok(list.items && list.items[0] && list.items[0].lanes_count === 1, '٣) بنود المناقصة بتوصل من غير أرقام فلوس', JSON.stringify((list.items && list.items[0]) || {}).slice(0, 140));

    // ٢) نفس القايمة لعميل عنده صلاحية الأرقام
    const list2 = CT.listFor('CL-T30', { accounts: true });
    const withPrice = (list2.items || []).find((r) => r.code === 'TN-30');
    ok(withPrice && withPrice.price_total === 250000, '٤) صاحب صلاحية الأرقام بيشوف قيمة مناقصته', withPrice && withPrice.price_total);

    // ٣) كارت المناقصة ما بيسرّبش أرقام أبدًا
    const card = CT.cardFor('CL-T30', 'TN-30');
    ok(card && nums(card).length === 0, '٥) كارت المناقصة من غير أي حقل فلوس', nums(card).join(','));

    // ٤) على السيرفر: عميل بلا صلاحية الأرقام
    const uid = H.user('tender-client', 'portal', { party: 'CL-T30' });
    const ck = H.sess(uid);
    const r = await H.call('GET', '/api/portal/tenders', { cookie: ck });
    ok(r.status === 200, '٦) المسار بيرد للعميل', r.status);
    const leak = JSON.stringify(r.json || {}).match(/cost|margin|supplier_price|internal/gi) || [];
    ok(leak.length === 0, '٧) رد السيرفر من غير أي رقم داخلي (تكلفة/هامش/سعر مورد)', leak.join(','));
    const rc = await H.call('GET', '/api/portal/tenders/TN-30', { cookie: ck });
    ok(rc.status === 200 && nums(rc.json).length === 0, '٨) كارت السيرفر من غير فلوس', rc.status + ' ' + nums(rc.json).join(','));
  } catch (e) { bad++; n++; console.log('✗ استثناء: ' + (e && e.message)); }
  try { H.done(null, { pass: n - bad, fail: bad }); } catch (x) { }
  if (bad) process.exitCode = 1;
})();
