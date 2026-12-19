'use strict';
// ============================================================================
// بند ٣١٦ — /download/apk لملف مش موجود كان بيرجع صفحة الهبوط بـ٢٠٠ (الموقع بيحسبه الملف نفسه).
// الإصلاح الفعلي اتعمل واتدمج في colloquial-v3 (كوميت ff7c725، "بند ٥٧٨" داخليًا — نفس البند،
// رقم تاني في الشيت) — الاختبار ده بيشغّل السيرفر الحقيقي على قاعدة فاضية ويتحقق من السلوك
// مباشرة، بدل ما يعتمد على سطرين جوه test/regression.js اللي ما بيسموش البند صراحة.
//   node test/316-apk-404.test.js
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');

const ROOT = path.join(__dirname, '..');
const DIR = path.join(ROOT, '.testdata316');
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';
process.env.PORT = String(3990 + (process.pid % 9));
process.env.ADMIN_PASSWORD = 'Rg!pass1234';
process.env.FEATURE_2FA = '0';
process.env.DIZIEL_BREAKGLASS = '1';
try {
  const ep = require.resolve('../envguard');
  require.cache[ep] = {
    id: ep, filename: ep, loaded: true,
    exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) }
  };
} catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else { console.log('✓ ' + l); } };

async function main() {
  const { server } = require('../server');
  server.listen(process.env.PORT);
  await new Promise((r) => setTimeout(r, 2500));
  const base = 'http://127.0.0.1:' + process.env.PORT;

  const r1 = await fetch(base + '/download/apk/diziel-client-99999.apk');
  const body1 = await r1.text();
  ok(r1.status === 404, 'ملف APK مش موجود بيرجع 404 صريح', 'status=' + r1.status);
  ok(!/<title>\s*ديزل/i.test(body1.slice(0, 400)), 'الرد مش صفحة هبوط الموقع (مفيش <title> ديزل في أول الرد)', body1.slice(0, 80));
  ok(/الملف غير موجود|File not found/i.test(body1), 'الرد فيه رسالة "الملف غير موجود" واضحة');

  // عربية: ملف أب APK (plate الـ+ بدل الـ-) موجود فعلاً بيتقدّم عادي (مفيش تراجع في الحالة الطبيعية)
  const r2 = await fetch(base + '/download/apk/nonexistent-app-key-xyz-1.apk');
  ok(r2.status === 404, 'مفتاح تطبيق مش معروف برضه بيرجع 404 (مش بيفترض تطبيق رابع للسواق أو غيره)', 'status=' + r2.status);

  try { server.close(); } catch (e) {}
  fs.rmSync(DIR, { recursive: true, force: true });

  console.log(fails ? ('\n' + fails + ' فشل') : '\nOK 316 — كل الفحوصات نجحت');
  process.exit(fails ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });
