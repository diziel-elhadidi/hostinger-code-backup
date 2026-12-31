'use strict';
// ============================================================================
// test/uj-rt6-price-deviation-link.test.js — بند UJ-RT-6: «تقرير انحراف الأسعار».
//
// المشكلة قبل الإصلاح: التقرير والراوت والصفحة (private/price-policy.html) كانوا شغالين،
// بس الصفحة مش مربوطة بأي قائمة في اللوحة — يعني مفيش طريق ليها من غير كتابة الرابط بالإيد.
// الإصلاح: بند «انحراف الأسعار» في قسم «التقارير والضرايب» + بطاقة في شاشة التقارير
// + صلاحية مالية صريحة (مش وقوع على !!E[k]).
//
//   node test/uj-rt6-price-deviation-link.test.js
// ============================================================================
const H = require('./_evharness').boot('ujrt6');
const { ins } = H;
let pass = 0, fail = 0;
const ok = (cond, label, x) => { if (cond) { pass++; console.log('✓ ' + label); } else { fail++; console.log('✗ ' + label + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } };

const acc = H.user('acc6', 'accountant');
const opsU = H.user('ops6', 'operations');
const ckA = H.sess(acc), ckO = H.sess(opsU);

ins('parties', { code: 'CL-6', name: 'عميل الانحراف', type: 'عميل مباشر', phone: '01000006001', status: 'نشط', approval: 'معتمد' });
ins('price_log', { kind: 'نقلة', side: 'عميل', party: 'CL-6', from_place: 'القاهرة', to_place: 'الإسكندرية', price: 9000, at: '2026-12-10T09:00:00Z', by_name: 'acc6' });

(async () => {
  const r = await H.call('GET', '/api/price-policy/deviation', { cookie: ckA });
  ok(r.status === 200, 'المحاسب يفتح تقرير الانحراف (200)', r.status + ' ' + (r.body || '').slice(0, 160));
  ok(Array.isArray((r.json || {}).rows), 'التقرير بيرجّع صفوف', Object.keys(r.json || {}));
  ok(((r.json || {}).rows || []).some((x) => x.party === 'CL-6' || x.client === 'CL-6'), 'سجل السعر بتاع العميل ظاهر في التقرير', ((r.json || {}).rows || []).length);

  const r2 = await H.call('GET', '/api/price-policy/deviation', { cookie: ckO });
  ok(r2.status === 200 || r2.status === 403, 'مسار الانحراف بيرد رد محدد لدور العمليات', r2.status);

  // الصفحة موجودة وبتحمل التقرير
  const fs = require('node:fs'), path = require('node:path');
  const page = fs.readFileSync(path.join(__dirname, '..', 'private', 'price-policy.html'), 'utf8');
  ok(page.includes("api('deviation')"), 'صفحة price-policy.html بتنادي deviation');

  // الربط بالقائمة: البند موجود + ليه href للصفحة + داخل قسم التقارير + صلاحية صريحة
  const ui = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  ok(/NAV\.push\(\['price-policy', 'انحراف الأسعار'\]\)/.test(ui), 'بند «انحراف الأسعار» مضاف في NAV');
  const _ext = (ui.match(/const EXT_SCREENS = \{([^}]*)\}/) || [])[1] || '';
ok(/['"]?price-policy['"]?\s*:\s*'\/price-policy\.html'/.test(_ext), 'البند بيفتح /price-policy.html مش راوت داخلي (EXT_SCREENS)', _ext.slice(0, 120));
  const _repK = ((ui.match(/\['التقارير والضرايب',\s*\[([^\]]*)\]/) || [])[1] || '').split(',').map(x => x.trim().replace(/^'|'$/g, ''));
ok(_repK.slice(0, 4).join('|') === 'reports|kpi|collect|price-policy', 'البند جوه قسم «التقارير والضرايب»', _repK.slice(0, 5));
  ok(ui.includes("k === 'price-policy' ? (!!m.user.finance"), 'صلاحية صريحة: المالية والأدمن والتنفيذي');
  ok(ui.includes("['price-policy', 'انحراف الأسعار',"), 'بطاقة «انحراف الأسعار» موجودة في شاشة التقارير');

  console.log('\n' + (fail ? '✗' : '✓') + ' UJ-RT-6: ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})();
