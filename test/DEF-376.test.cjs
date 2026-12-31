'use strict';
// DEF-376: كارت العربية بيعرض مبلغ التأمين والتغطية ورقم الوثيقة وشركة التأمين (كانوا متخزنين ومش ظاهرين).
const DIR = require('./_drill').mk('def376-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const H = require('./_evharness').boot('def376');
const fs = require('fs'), path = require('path');
let n = 0, bad = 0;
const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('✗ ' + m + (x !== undefined ? ' :: ' + String(x).slice(0, 200) : '')); } else console.log('✓ ' + m); };

(async () => {
  try {
    // ١) الواجهة بتعرض الحقول
    const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
    ok(src.includes('insurance_amount_egp'), '١) كارت العربية بيقرا مبلغ التأمين');
    ok(src.includes('insurance_cover_egp'), '٢) وبيقرا التغطية');
    ok(/row\('مبلغ التأمين'/.test(src), '٣) وفي سطر ظاهر اسمه «مبلغ التأمين»');
    ok(/row\('تغطية التأمين'/.test(src), '٤) وسطر «تغطية التأمين»');

    // ٢) السيرفر بيرجّع القيم على العربية
    const u = H.user('t376', 'admin'); const ck = H.sess(u);
    H.ins('trucks', { code: 'TRK-376', head_plate: 'س ص ع 4376', type: 'جامبو', status: 'متاحة', tons: 25, insurance_exp: '2027-06-30' });
    H.D.db.prepare("UPDATE trucks SET insurance_amount_egp=?, insurance_cover_egp=?, insurance_policy_no=?, insurance_company=? WHERE code=?").run(45000, 2000000, 'POL-376', 'شركة تأمين', 'TRK-376');
    const r = await H.call('GET', '/api/trucks', { cookie: ck });
    const list = Array.isArray(r.json) ? r.json : (r.json && (r.json.rows || r.json.trucks)) || [];
    const t = list.find((x) => x && x.code === 'TRK-376');
    ok(!!t, '٥) العربية راجعة من /api/trucks', r.status);
    ok(t && Number(t.insurance_amount_egp) === 45000, '٦) مبلغ التأمين راجع في الرد', t && t.insurance_amount_egp);
    ok(t && Number(t.insurance_cover_egp) === 2000000, '٧) التغطية راجعة في الرد', t && t.insurance_cover_egp);
  } catch (e) { bad++; n++; console.log('✗ استثناء: ' + (e && e.message)); }
  try { H.done(null, { pass: n - bad, fail: bad }); } catch (x) { }
  if (bad) process.exitCode = 1;
})();
