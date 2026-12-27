'use strict';
// TRACK-PUBLIC-LINK-DECISION — قرار محمد ٢٦ ديسمبر: لينك التتبع العام **يفضل شغال**.
// التيست بيقفل السلوك: رقم تتبع مستقل، لينك عام بيرد ٢٠٠ من غير تسجيل دخول،
// ومفيش أي حقل مالي أو شخصي في الرد. مفيش كوميت إصلاح (قرار).
//   node test/track-public-link.behavior.test.cjs
const H = require('./_evharness').boot('trackpublic');
const PT = require('../pubtrack');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : '')); } else { pass++; console.log('✓ ' + l); } };

(async () => {
  try { H.ins('offers', { code: 'OF-TRK1', client: 'CD-TRK', status: 'تم التحميل', date: '2026-12-18', from_place: 'أ', to_place: 'ب', price: 12345, currency: 'جنيه' }); } catch (e) { }
  H.ins('operations', { code: 'OP-TRK1', offer: 'OF-TRK1', status: 'في الطريق', delivery_date: '2026-12-19', start_date: '2026-12-18' });

  const no = PT.ensureTrackNo('OP-TRK1');
  ok(!!no && /^DZ[A-Z0-9]{8,}$/.test(String(no)), 'TRACK-PUBLIC: رقم التتبع بيتولّد ومستقل عن كود النقلة', no);
  ok(String(no) !== 'OP-TRK1', 'TRACK-PUBLIC: الرقم مش كود النقلة المتسلسل', no);

  const r = await H.call('GET', '/api/public/track/' + encodeURIComponent(String(no)), {});
  const b = r.json || {};
  ok(r.status === 200, 'TRACK-PUBLIC: اللينك العام بيرد ٢٠٠ من غير تسجيل دخول', { status: r.status, body: String(r.body || '').slice(0, 160) });
  const flat = JSON.stringify(b);
  ok(/OP-TRK1/.test(flat), 'TRACK-PUBLIC: الرد فيه كود النقلة', flat.slice(0, 160));
  const leaks = ['client_price', 'supplier_price', 'price', 'amount', 'margin', 'vat', 'invoice', 'supplier'].filter((k) => new RegExp('"' + k + '"').test(flat));
  ok(leaks.length === 0, 'TRACK-PUBLIC: مفيش حقول مالية أو شخصية في الرد العام', leaks);

  try { H.server.close(); } catch (e) { }
  console.log('\n' + (fail ? '✗' : '✓') + ' TRACK-PUBLIC: ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})();
