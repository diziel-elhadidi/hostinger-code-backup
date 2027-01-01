'use strict';
// ============================================================================
// test/ui-design-tender-client.test.js — UI-DESIGN-TENDER-CLIENT (٢٨ ديسمبر ٢٠٢٦)
//   بند «مناقصات العميل» في قايمة الواجهة: السيرفر كان جاهز من قبل
//   (portal.js: /api/portal/tenders و/api/portal/tenders/:code · clienttenders.js)،
//   والناقص كان شاشة العميل في public/app.js. التيست ده بيقيس السلوك الحقيقي:
//   العميل صاحب المناقصة بيشوف قايمته وكارته، ومناقصة طرف تاني مش بتظهرله،
//   ومفيش أي رقم مورد/تكلفة/هامش في أي رد.
//   والفحص الأخير **بنيوي** (نص في app.js) — مش دليل سلوك، مكتوب صريح كده.
//   node test/ui-design-tender-client.test.js
// ============================================================================
const H = require('./_evharness').boot('tender-client');
const D = require('../db');
const fs = require('node:fs');
const path = require('node:path');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + String(x).slice(0, 240) : '')); } else console.log('✓ ' + l); };

(async () => {
  H.ins('parties', { code: 'CL-TD', name: 'عميل مناقصات', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
  H.ins('parties', { code: 'CL-TD2', name: 'عميل تاني', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
  const today = H.D.now().slice(0, 10);
  H.ins('tenders', { code: 'TN-1', ref_no: 'R-1', title: 'مناقصة نقل حديد', issuer_party: 'CL-TD', status: 'جديدة', deadline: '2027-01-15', price_total: 5000, scope_desc: 'نقل حديد من القاهرة لأسيوط' });
  H.ins('tenders', { code: 'TN-2', ref_no: 'R-2', title: 'مناقصة طرف تاني', issuer_party: 'CL-TD2', status: 'جديدة', deadline: '2027-01-20', price_total: 9000 });
  H.ins('tender_items', { tender: 'TN-1', seq: 1, from_place: 'القاهرة', to_place: 'أسيوط', truck_type: 'نقل', cargo: 'حديد', tons: 20, trips: 1 });
  H.ins('tender_items', { tender: 'TN-1', seq: 2, from_place: 'أسيوط', to_place: 'القاهرة', truck_type: 'نقل', cargo: 'فارغ', tons: 20, trips: 1 });
  H.D.bump();

  const ck = H.sess(H.user('td_client', 'portal', { party: 'CL-TD', perms: JSON.stringify({ owner: true }) }));

  const r1 = await H.call('GET', '/api/portal/tenders', { cookie: ck });
  ok(r1.status === 200, '١) قايمة المناقصات ٢٠٠', r1.status + ' ' + r1.body.slice(0, 140));
  const j1 = r1.json || {};
  const items = j1.items || [];
  ok(items.length === 1, '١) قايمته فيها مناقصة واحدة بس (مناقصة الطرف التاني مش ظاهرة)', JSON.stringify(items.map((x) => x.code)));
  const t1 = items[0] || {};
  ok(t1.code === 'TN-1', '١) الكود الصح', t1.code);
  ok(t1.open === true, '١) الحالة مفتوحة', t1.status);
  ok(t1.lanes_count === 2, '١) عدد المسارات ٢', t1.lanes_count);
  ok(j1.open_count === 1 && j1.total === 1, '١) العدادات من السيرفر', JSON.stringify({ o: j1.open_count, t: j1.total }));
  const leak = ['cost', 'margin', 'supplier_price', 'take', 'commission', 'nawlon', 'supplier_total'].filter((k) => k in t1);
  ok(leak.length === 0, '١) مفيش أي حقل تكلفة/هامش/سعر مورد في القايمة', leak.join(','));

  const r2 = await H.call('GET', '/api/portal/tenders/TN-1', { cookie: ck });
  ok(r2.status === 200, '٢) كارت المناقصة ٢٠٠', r2.status + ' ' + r2.body.slice(0, 140));
  const c2 = r2.json || {};
  ok((c2.lanes || []).length === 2, '٢) الكارت فيه المسارين', (c2.lanes || []).length);
  ok(String((c2.lanes || [])[0].from || '').length > 0, '٢) المسار فيه نقطة البداية', JSON.stringify((c2.lanes || [])[0] || {}));
  const leak2 = ['cost', 'margin', 'supplier_price', 'take', 'commission', 'nawlon', 'supplier_total'].filter((k) => k in c2);
  ok(leak2.length === 0, '٢) الكارت مابيسرّبش أرقام موردين', leak2.join(','));

  const r3 = await H.call('GET', '/api/portal/tenders/TN-2', { cookie: ck });
  ok(r3.status === 404 || r3.status === 403 || !r3.json || r3.json.code == null, '٣) مناقصة طرف تاني مش بتتفتح', r3.status + ' ' + r3.body.slice(0, 120));

  // بنيوي (مش دليل سلوك): الشاشة موجودة وبتنده المسارين
  const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  ok(APP.indexOf("api('portal/tenders')") > -1, 'بنيوي: الشاشة بتنده قايمة المناقصات', 'api(portal/tenders)');
  ok(APP.indexOf("api('portal/tenders/' + encodeURIComponent") > -1, 'بنيوي: الشاشة بتنده كارت المناقصة', 'card call');
  ok(/items\.push\(\['tenders', 'المناقصات'/.test(APP), 'بنيوي: تاب المناقصات في تنقل العميل', 'nav');
  ok(/k === 'tenders' && hm\.kind === 'client'/.test(APP), 'بنيوي: الراوت #/tenders موصول', 'route');

  console.log('\n' + (fails ? 'FAILED ' + fails + '/' + checks : 'OK ' + checks + '/' + checks));
  H.done(null, { pass: checks - fails, fail: fails });
})();
