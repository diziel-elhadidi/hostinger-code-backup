'use strict';
// P10-PARTY-CREATE-500 — إنشاء طرف أو سائق من الـAPI ما يرميش ٥٠٠ «Assignment to constant variable».
// (كان server.js بيخصّص لـ const out في مسار enforceEntity.)
// التيست مستقل: بيشغّل سيرفر حقيقي بالهارنس الموجود في الريبو (_evharness) — مفيش هارنس خارجي.
const DIR = require('./_drill').mk('p10party-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const H = require('./_evharness').boot('p10party');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('  FAIL ' + l + (x ? '  [' + x + ']' : '')); } else { pass++; console.log('  ok   ' + l + (x ? '  [' + x + ']' : '')); } };

(async () => {
  try {
    const uid = H.user('p10-admin', 'admin');
    const ck = H.sess(uid);
    const post = (p, b) => {
      const raw = JSON.stringify(b);
      return H.call('POST', p, { cookie: ck, headers: { 'content-length': String(Buffer.byteLength(raw)) }, body: b });
    };

    const pt = ((H.M && H.M.lists && H.M.lists.party_types) || []).slice();
    const clientType = pt.find((x) => /عميل/.test(String(x))) || pt[0] || 'عميل مباشر';
    console.log('  (أنواع الأطراف: ' + JSON.stringify(pt.slice(0, 6)) + ' · استخدمت: ' + clientType + ')');

    const cl = await post('/api/parties', { name: 'عميل إنشاء فحص', type: clientType, client_class: 'شركة', national_id: '29001011234566', phone: '01000000999' });
    const clTxt = String((cl.json && (cl.json.error || cl.json.message)) || cl.body || '');
    console.log('  (إنشاء طرف: ' + cl.status + ' ' + clTxt.slice(0, 120) + ')');
    ok(cl.status !== 500, 'إنشاء طرف مش بيرمي ٥٠٠', 'status=' + cl.status + ' ' + clTxt.slice(0, 120));
    ok(!/Assignment to constant|TypeError|ReferenceError/i.test(clTxt), 'مفيش خطأ برمجي في الرد', clTxt.slice(0, 120));

    const dr = await post('/api/drivers', { name: 'سواق إنشاء فحص', status: 'نشط', license_no: 'L-1', license_exp: '2029-01-01', national_id: '29001011234566' });
    const drTxt = String((dr.json && (dr.json.error || dr.json.message)) || dr.body || '');
    console.log('  (إنشاء سائق: ' + dr.status + ' ' + drTxt.slice(0, 120) + ')');
    ok(dr.status === 200 || dr.status === 201, 'إنشاء سائق من الـAPI بينجح', 'status=' + dr.status + ' ' + drTxt.slice(0, 120));
    ok(/DR-\d+/.test(JSON.stringify(dr.json || {})), 'الرد رجّع كود السواق', JSON.stringify(dr.json || {}).slice(0, 80));
  } catch (e) { fail++; console.log('  FAIL استثناء: ' + (e && e.message)); }
  try { H.done(null, { pass, fail }); } catch (x) { }
  console.log('\n' + (fail ? 'FAIL' : 'OK') + ' p10-party500 — ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : (pass ? 0 : 2));
})();
