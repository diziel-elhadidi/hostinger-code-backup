'use strict';
// ============================================================================
// test/reftariff-spread.test.js — بند REFTARIFF-SPREAD-SETTING
//
// العيب القديم: هامش ±١٥٪ حوالين تعريفة مرادكو كان const SPREAD = 0.15 في reftariff.js —
// رقم مدفون في الكود، مفيش إعداد ولا شاشة ولا تدقيق.
// الإصلاح: settings.reftariff_spread هو الرقم الساري (افتراضي ٠٫١٥)، والتعديل من شاشة الإعدادات + تدقيق.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const H = require('./_evharness').boot('refspread');
const { db } = H;
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 300) : '')); } };

const uid = H.user('adm-rs', 'admin');
const ck = H.sess(uid);
try { require('../itperms').grant('owner-lp', 'adm-rs', 'settings', 30); } catch (e) { console.log('grant: ' + e.message); }   // قسم الإعدادات محمي بمنحة IT
const RT = require('../reftariff');

(async () => {
  ok(RT.spread() === 0.15, 'REFTARIFF-SPREAD-SETTING: الافتراضي ١٥٪ من غير إعداد محفوظ', RT.spread());
  const i0 = RT.indicative(10000);
  ok(i0.indicative_min === 8500 && i0.indicative_max === 11500, 'REFTARIFF-SPREAD-SETTING: الاسترشادي الافتراضي ±١٥٪', i0);

  const r = await H.call('PUT', '/api/settings', { cookie: ck, body: { reftariff_spread: 0.2 } });
  ok(r.status === 200, 'REFTARIFF-SPREAD-SETTING: حفظ الهامش من الإعدادات ٢٠٠', r.status + ' ' + String(r.body || '').slice(0, 160));
  ok(RT.spread() === 0.2, 'REFTARIFF-SPREAD-SETTING: الهامش الساري بقى ٢٠٪', RT.spread());
  const i1 = RT.indicative(10000);
  ok(i1.indicative_min === 8000 && i1.indicative_max === 12000, 'REFTARIFF-SPREAD-SETTING: الاسترشادي اتحسب بالهامش الجديد', i1);
  const hit = RT.lookup({ from_place: 'الصالحية الجديدة', to_place: 'المنصورة', truck_type: 'تريلا فرش (سطحة)', tons: 30 });
  ok(hit && hit.spread === 0.2, 'REFTARIFF-SPREAD-SETTING: نتيجة التعريفة نفسها بتشيل الهامش الساري', hit && hit.spread);

  const row = db.prepare("SELECT * FROM audit WHERE action='settings_reftariff_spread' ORDER BY id DESC LIMIT 1").get();
  ok(!!row, 'REFTARIFF-SPREAD-SETTING: التعديل اتسجل في التدقيق');
  let det = {}; try { det = JSON.parse((row && row.detail) || '{}'); } catch (e) { det = {}; }
  ok(det && det.before === 0.15 && det.after === 0.2, 'REFTARIFF-SPREAD-SETTING: التدقيق فيه قبل/بعد', det);

  const bad = await H.call('PUT', '/api/settings', { cookie: ck, body: { reftariff_spread: 1.5 } });
  ok(bad.status === 400, 'REFTARIFF-SPREAD-SETTING: قيمة برّه ٠..١ مرفوضة ٤٠٠', bad.status);
  ok(RT.spread() === 0.2, 'REFTARIFF-SPREAD-SETTING: القيمة المرفوضة ما غيّرتش حاجة');

  process.env.DIZIEL_TEST_STEPUP = '1';
  const noPw = await H.call('PUT', '/api/settings', { cookie: ck, body: { reftariff_spread: 0.25 } });
  ok(noPw.status === 400, 'REFTARIFF-SPREAD-SETTING: تعديل الهامش من غير كلمة سر مرفوض (stepup)', noPw.status);
  const withPw = await H.call('PUT', '/api/settings', { cookie: ck, body: { reftariff_spread: 0.25, account_password: 'pw-adm-rs' } });
  ok(withPw.status === 200, 'REFTARIFF-SPREAD-SETTING: وبكلمة سر حسابك بيعدي', withPw.status + ' ' + String(withPw.body || '').slice(0, 120));
  ok(RT.spread() === 0.25, 'REFTARIFF-SPREAD-SETTING: القيمة اتحفظت بعد التأكيد');
  process.env.DIZIEL_TEST_STEPUP = '';

  const SRC = fs.readFileSync(path.join(__dirname, '..', 'reftariff.js'), 'utf8');
  ok(/reftariff_spread/.test(SRC), 'REFTARIFF-SPREAD-SETTING: reftariff.js بيقرا الإعداد');
  const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  ok(/هامش التعريفة المرجعية/.test(APP), 'REFTARIFF-SPREAD-SETTING: الهامش في شاشة الإعدادات');

  console.log('\n' + (fail ? '✗' : '✓') + ' REFTARIFF-SPREAD-SETTING: ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})();
