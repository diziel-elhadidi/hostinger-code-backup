'use strict';
// OPS-CUR-RAW-FIELD — «16400 s_cur» بدل «16400 جنيه»: الكتابة بترفض اسم الحقل كعملة، والعرض بيحوله لعملة الأساس.
const fs = require('node:fs');
const path = require('node:path');
const DIR = require('./_drill').mk('curraw-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const H = require('./_evharness').boot('curraw');
let n = 0, bad = 0;
const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('✗ ' + m + (x !== undefined ? ' :: ' + x : '')); } else console.log('✓ ' + m); };

(async () => {
  try {
    // ===== ١) الحاجز على السيرفر: أي كتابة بعملة = اسم الحقل بتترفض وما بتتخزنش =====
    const u = H.user('owner-cur', 'admin');
    const ck = H.sess(u);
    H.ins('operations', { code: 'OP-CUR-1', status: 'جاري التنفيذ', start_date: '2026-12-30', s_cur: 'EGP', c_cur: 'EGP' });
    const badW = await H.call('PUT', '/api/operations/OP-CUR-1', { cookie: ck, body: { s_cur: 's_cur' } });
    ok(badW.status === 400, '١) تعديل s_cur = «s_cur» بترد ٤٠٠', badW.status);
    ok(/عملة|القائمة/.test(String(badW.json && badW.json.error)), '٢) الرفض بسبب العملة نفسها (اسم حقل مش عملة)', badW.json && badW.json.error);
    const badW2 = await H.call('PUT', '/api/operations/OP-CUR-1', { cookie: ck, body: { c_cur: 'currency' } });
    ok(badW2.status === 400, '٣) ونفس الحاجة على c_cur = «currency»', badW2.status);
    const after = H.db.prepare('SELECT s_cur, c_cur FROM operations WHERE code=?').get('OP-CUR-1');
    ok(after && after.s_cur === 'EGP' && after.c_cur === 'EGP', '٤) الداتا ما اتلوثتش — المخزّن فضل EGP', JSON.stringify(after));
    const goodW = await H.call('PUT', '/api/operations/OP-CUR-1', { cookie: ck, body: { s_cur: 'USD' } });
    ok(goodW.status === 200, '٥) عملة حقيقية (USD) بتتقبل عادي', goodW.status);
    const after2 = H.db.prepare('SELECT s_cur FROM operations WHERE code=?').get('OP-CUR-1');
    ok(after2 && after2.s_cur === 'USD', '٦) والتغيير الحقيقي بيتخزن', after2 && after2.s_cur);

    // ===== ٢) الحاجز في العرض: الكود الشغّال نفسه بيحوّل اسم الحقل لعملة الأساس =====
    const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
    const a = src.indexOf("const BASE_CUR = 'جنيه'; const CUR_FIELD_KEYS");
    const b = src.indexOf('const CUR_LABEL');
    ok(a > -1 && b > a, '٧) دالة العرض موجودة في public/app.js', a + '/' + b);
    const F = new Function(src.slice(a, b) + '; return { curOf, _isCurKey, BASE_CUR };')();
    ok(F.curOf('s_cur') === 'جنيه', '٨) العرض: s_cur بتتعرض «جنيه» مش «s_cur»', F.curOf('s_cur'));
    ok(F.curOf('c_cur') === 'جنيه' && F.curOf('currency') === 'جنيه', '٩) نفس الحماية على كل أسماء الحقول', F.curOf('c_cur'));
    ok(F.curOf(null) === 'جنيه' && F.curOf('') === 'جنيه', '١٠) الفاضي = عملة الأساس', F.curOf(''));
    ok(F.curOf('دولار') === 'دولار', '١١) عملة حقيقية بتفضل زي ما هي (مش بتتحول للجنيه)', F.curOf('دولار'));
    ok(F._isCurKey(' s_cur ') === true && F._isCurKey('جنيه') === false, '١٢) التمييز بيشيل المسافات', String(F._isCurKey(' s_cur ')));
    // ١٣) حاجز صريح على كل الكيانات في مسار الكتابة (مش على الحقول اللي نوعها قايمة بس)
    const srv = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
    ok(/OPS-CUR-RAW-FIELD/.test(srv) && /_CK = \['c_cur', 's_cur', 'k_cur', 'currency', 's_currency', 'comm_currency'\]/.test(srv), '١٣) حاجز الكتابة الصريح موجود لكل أسماء حقول العملة');
    ok(/عملة غير صالحة في/.test(srv), '١٤) ورسالته بتقول «عملة غير صالحة»');
  } catch (e) { bad++; console.log('✗ استثناء: ' + (e && e.message)); }
  try { H.done(null, { pass: n - bad, fail: bad }); } catch (x) { }
  if (bad) process.exitCode = 1;
})();
