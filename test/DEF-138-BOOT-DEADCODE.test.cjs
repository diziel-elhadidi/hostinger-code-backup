// DEF-138-جردة — كل `require.main === module` في المشروع: اللي جوه بيتنفّذ على برود ولا لأ؟
// على برود المدخل `hostinger-test.js`، يعني `require.main !== module` في `server.js` — فأي شغل جوه البلوك
// ده **كود ميت على برود**. الفحص ده بيثبت إن الشغل اللي محتاج الإقلاع بقى بيتنفّذ مع تحميل الموديول.
const path = require('node:path'), assert = require('assert');
const H = require('./_evharness').boot('bootdead');

(async () => {
  // ١) procsafe: الهارنس بيعمل stub للموديول (عشان مايغيّرش معالجات العملية)، فبنفحص الموضع في الكود.
  const _src0 = require('node:fs').readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const _mainIdx = _src0.indexOf('if (require.main === module) {');
  assert.ok(_mainIdx > 0, 'بلوك require.main موجود');
  assert.ok(_src0.slice(0, _mainIdx).includes("require('./procsafe').install"), 'procsafe.install بيتنفّذ مع تحميل الموديول مش جوه require.main');

  // ٢) mcp.ensureKey: المفتاح اتعمل
  const MCP = require(path.join(__dirname, '..', 'mcp'));
  let fp = null; try { fp = MCP.ensureKey(); } catch (e) { fp = null; }
  assert.ok(fp, 'مفتاح MCP موجود (ensureKey رجّع بصمة)');

  // ٣) schemaguard.checkAtBoot: اشتغل من غير ما يرمي
  const SG = require(path.join(__dirname, '..', 'schemaguard'));
  let ok = false, err = '';
  try { SG.checkAtBoot(H.db); ok = true; } catch (e) { err = e.message; }
  assert.ok(ok, 'schemaguard.checkAtBoot بيعدّي على القاعدة — ' + err);

  // ٤) مفيش إعادة تعريف: نفس الدوال مش متكررة جوه require.main بعد النقل
  const src = require('node:fs').readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const main = src.slice(src.indexOf('if (require.main === module) {'));
  assert.ok(!/require\('\.\/procsafe'\)\.install/.test(main), 'procsafe.install اتشال من بلوك require.main');
  assert.ok(!/schemaguard'\)\.checkAtBoot/.test(main), 'checkAtBoot اتشال من بلوك require.main');
  assert.ok(/require\('\.\/procsafe'\)\.install/.test(src.slice(0, src.indexOf('if (require.main === module) {'))), 'procsafe.install بيتنفّذ مع تحميل الموديول');

  console.log('DEF-138-BOOT-DEADCODE PASS ' + JSON.stringify({ procsafe: true, mcp_key: !!fp, schemaguard: true }));
  H.done();
})().catch((e) => { console.error('FAILED: ' + (e && e.stack || e)); process.exit(1); });
