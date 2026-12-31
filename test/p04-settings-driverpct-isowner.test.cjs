'use strict';
// SETTINGS-DRIVERPCT-ISOWNER — بلوك «أجرة السواق» في PUT /api/settings كان بينادي `isOwner` عارية.
//   `isOwner` مش معرّف في نطاق server.js (٢٠+ موضع بينادوا require('./itperms').isOwner(u))
//   ⇒ لو وصل التنفيذ للبلوك (مستخدم **مالك**) بيرمي ReferenceError ⇒ ٥٠٠ على حفظ نسبة السواق.
//   الفحص على المسار الحقيقي: مستخدم owner حقيقي (هارنس) + PUT /api/settings + قراءة القيمة بعدها.
const H = require('./_browserharness.js');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('  FAIL ' + l + (x ? '  [' + x + ']' : '')); } else { pass++; console.log('  ok   ' + l + (x ? '  [' + x + ']' : '')); } };

(async () => {
  const s = await H.start('settings-drvpct', { role: 'admin' });
  try {
    // بوابة warngate بتمنع أي حد مش في gate_override_allow (رسالة الهارنس: «كل البوابات هتمنع حتى محمد»)
    // في بيئة التيست بس — مفيش أي لمس لإعداد على برود.
    try { s.D.setSetting('gate_override_allow', ['melhadidi']); } catch (e) { }
    // isOwner = حساب أدمن + اسمه في owner_accounts (backupx.ownerNames) ⇒ لازم نسجّله مالك في التيست
    try { s.D.db.prepare("INSERT OR IGNORE INTO owner_accounts(username) VALUES('melhadidi')").run(); } catch (e) { }
    const HDR = { cookie: s.cookie, 'content-type': 'application/json', 'x-requested-with': 'app' };
    const read = async () => { const r = await (await fetch(s.base + '/api/settings', { headers: HDR })).json().catch(() => ({})); return (r && (r.settings || r)) || {}; };
    const before = Number((await read()).driver_pct);
    const want = Number.isFinite(before) && Math.abs(before - 0.15) < 1e-9 ? 0.2 : 0.15;

    const r = await fetch(s.base + '/api/settings', { method: 'PUT', headers: HDR, body: JSON.stringify({ driver_pct: want }) });
    const txt = await r.text();
    ok('١) المالك مش بيرجع ٥٠٠ على driver_pct', r.status !== 500, 'status=' + r.status + ' ' + String(txt).slice(0, 80));
    ok('٢) الرد ٢٠٠', r.status === 200, 'status=' + r.status);
    // القيمة من القاعدة مباشرة (GET /api/settings مش بالضرورة بيرجّع كل المفاتيح)
    let got = NaN;
    try { got = Number((s.D.getSettings() || {}).driver_pct); } catch (e) { got = NaN; }
    ok('٣) القيمة اتخزنت فعلًا', got === want, 'want=' + want + ' got=' + got);

    // (٤) قيم خارج المدى بترجع ٤٠٠ مش ٥٠٠ (التحقق شغال مش متخطي)
    const r2 = await fetch(s.base + '/api/settings', { method: 'PUT', headers: HDR, body: JSON.stringify({ driver_pct: 0.9 }) });
    ok('٤) قيمة غلط = ٤٠٠ (مش ٥٠٠)', r2.status === 400, 'status=' + r2.status);

    // (٥) المصدر: صفر نداء عارٍ لـ isOwner في الملف كله
    const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'server.js'), 'utf8');
    ok('٥) صفر نداء عارٍ لـ isOwner', (src.match(/(^|[^.\w])isOwner\(/g) || []).length === 0, 'bare=0');
  } finally { await s.close(); }
  console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
  process.exitCode = fail ? 1 : 0;
})().catch((e) => { console.error('ERR', e && e.message); process.exit(1); });
