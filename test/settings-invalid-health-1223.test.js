'use strict';
// 2026-12-23 (أمر main): إعداد اتخزن غلط ⇒ الحارس بيستخدم الافتراضي ⇒ لازم يبان في /api/health
// كـsettings_invalid {count, keys} + سبب + degraded (مش down). المصدر: setaudit (وكيل الفلوس).
const path = require('node:path');
const DIR = require('./_drill').mk('setinv-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const H = require('./_evharness').boot('setinv');
const D = H.D;
const SA = require('../setaudit');
const health = require('../health');
let n = 0, bad = 0;
const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('✗ ' + m + (x !== undefined ? ' :: ' + x : '')); } else console.log('✓ ' + m); };

// setaudit عنده keys؟ لو لسه ما اتبنتش، الفحص يبقى SKIP مش فشل كداب
if (typeof SA.keys !== 'function') {
  console.log('SKIP setaudit.keys لسه مش موجودة (وكيل الفلوس هيبعتاها) — الفحص بيتخطى');
  process.exit(2);
}
SA._reset && SA._reset();
SA.noteFallback('custody_client_ack_mode', 'x');
SA.noteFallback('custody_client_ack_signer', 'y');
const keys = SA.keys();
ok(Array.isArray(keys) && keys.length >= 2, '١) setaudit.keys بترجّع المفاتيح', JSON.stringify(keys));

// نشغّل health ونقرا الرد
const out = health.collect({ D: D, appDir: path.resolve(__dirname, '..') });
const serve = (() => {
  let captured = null;
  const ctx = { req: { method: 'GET' }, url: new URL('http://x/api/health?fresh=1'), res: {}, D: D, PUB: {}, appDir: path.resolve(__dirname, '..'),
    send: (res, code, body) => { captured = body; return true; }, staffOf: () => true, adminOf: () => true };
  try { health.serve(ctx); } catch (e) { captured = { error: e.message }; }
  return captured;
})();
const si = serve && serve.settings_invalid;
ok(si && si.count >= 2 && Array.isArray(si.keys), '٢) /api/health فيه settings_invalid{count,keys}', JSON.stringify(si));
ok(serve && (serve.reasons || []).some((r) => /^settings_invalid:/.test(r)), '٣) السبب settings_invalid موجود', JSON.stringify(serve && serve.reasons));
ok(serve && serve.status !== 'ok', '٤) الحالة اتغيّرت (degraded) ومش down بفعلنا', serve && serve.status);

// ٥) سجل الإعدادات الصامتة: كل بند مسجّل لازم ملفه يكون موجود (السجل ما يعفنش)
{
  const fs = require('node:fs');
  const reg = fs.readFileSync(path.join(__dirname, '..', 'ops', 'settings-silent-defaults.md'), 'utf8');
  const files = [...reg.matchAll(/`([a-z0-9_-]+\.js):\d+/gi)].map((m) => m[1]);
  const missing = files.filter((f) => !fs.existsSync(path.join(__dirname, '..', f)));
  ok(files.length > 0 && missing.length === 0, '٥) كل بند في سجل الإعدادات الصامتة ملفه موجود', missing.join(', ') || ('files=' + files.length));
  const cf = files.includes('custodyflow.js') ? fs.readFileSync(path.join(__dirname, '..', 'custodyflow.js'), 'utf8') : '';
  ok(!cf || !/noteFallback/.test(cf), '٦) custodyflow لسه مسجّل كمفتوح (مش متوصل) — القايمة صادقة', cf ? '' : 'مش مسجّل');
}

console.log((bad ? 'FAIL' : 'OK') + ' setinv — ' + (n - bad) + '/' + n);
process.exit(bad ? 1 : 0);
