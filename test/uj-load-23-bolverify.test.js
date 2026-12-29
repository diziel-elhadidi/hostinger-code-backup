'use strict';
// ============================================================================
// UJ-LOAD-23 — التحقق من البوليصة بكود: صفحة عامة + رد بثلاث حقول بس
//   node test/uj-load-23-bolverify.test.js
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');

const DIR = path.join(__dirname, '..', '.testdata-ujbolv');
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';

try {
  const ep = require.resolve('../envguard');
  require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: {
    ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {},
    drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test',
    envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }),
  } };
} catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}

const D = require('../db');
D.db.exec(fs.readFileSync(path.join(__dirname, '..', 'schema.sql'), 'utf8'));
const BOL = require('../bol');

let pass = 0, fail = 0;
const t = async (label, fn) => { try { await fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const mkBol = (code, version, status) => D.db.prepare(
  "INSERT INTO bols(bol_no,seal_no,verify_code,op_code,version,status,snapshot,issued_by,issued_at) VALUES(?,?,?,?,?,?,?,?,?)"
).run('DZL-2026-' + code, 'S-' + code, code, 'OP-2026-0001', version, status, JSON.stringify({ client_price: 25000, supplier_price: 18000, client_name: 'عميل سري', driver_phone: '01000000000' }), 'qa', new Date().toISOString());
mkBol('AB12CD34', 2, 'valid');
mkBol('OLD99999', 1, 'superseded');

const ROOT = path.join(__dirname, '..');
const page = fs.readFileSync(path.join(ROOT, 'public', 'verify.html'), 'utf8');
const srv = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');

(async () => {
  await t('UJ-LOAD-23 الصفحة العامة موجودة وفيها نموذج كود وزرار تحقق', () => {
    ok(page.length > 800, 'الملف فاضي أو صغير');
    ok(/<form id="f"/.test(page) && /id="code"/.test(page) && /id="go"/.test(page), 'مفيش نموذج/خانة كود/زرار');
    ok(/dir="rtl"/.test(page) && /noindex/.test(page), 'مش عربي RTL أو مش noindex');
  });

  await t('UJ-LOAD-23 الصفحة بتنادي مسار التحقق العام', () => {
    ok(page.indexOf("/api/bol-verify/") > 0, 'مفيش نداء للـAPI');
    ok(/encodeURIComponent/.test(page), 'الكود مش متهرب في الرابط');
  });

  await t('UJ-LOAD-23 الصفحة بتعرض التلات حالات: أحدث نسخة · نسخة قديمة · مش موجود', () => {
    ok(/أحدث نسخة/.test(page), 'مفيش حالة «أحدث نسخة»');
    ok(/نسخة أحدث/.test(page), 'مفيش حالة «نسخة قديمة»');
    ok(/مفيش بوليصة/.test(page), 'مفيش حالة «مش موجود»');
    ok(/429/.test(page), 'مفيش تعامل مع حد المحاولات');
  });

  await t('UJ-LOAD-23 السيرفر بيربط /verify على الصفحة وبيسيبها عامة', () => {
    ok(srv.indexOf("pth === '/verify' || pth === '/verify/' ? '/verify.html'") > 0, 'المسار مش مربوط');
    // ٢٩ ديسمبر ٢٠٢٦: الفحص كان بيدوّر على «'/verify.html']» كآخر عنصر في القايمة — أي صفحة عامة
    // جديدة بتتضاف بعدها بتكسره من غير ما يكون فيه عيب. بقى بيفحص العضوية في الـSet نفسه.
    const _pub = srv.match(/const PUB_HTML = new Set\(\[([\s\S]*?)\]\)/);
    ok(!!_pub && /'\/verify\.html'/.test(_pub[1]), 'الصفحة مش في قائمة الصفحات العامة');
  });

  await t('UJ-LOAD-23 المسار العام محدود المحاولات ومابينادي التحقق الداخلي', () => {
    ok(/TR\.tooMany\('bolv\|'/.test(srv), 'مفيش حد محاولات على المسار العام');
    const _pub = srv.slice(srv.indexOf("p[0] === 'bol-verify'"), srv.indexOf("p[0] === 'bol-verify'") + 1200);
    ok(_pub.length > 100, 'مش لاقي بلوك المسار');
    ok(_pub.indexOf('verifyPublicSafe') > -1, 'المسار مش بيستخدم النسخة الآمنة');
    ok(!/EXT_BOL\.verify\(/.test(_pub) && !/BOL\.verify\(/.test(_pub), 'المسار العام بينادي التحقق الداخلي (بيانات زيادة)');
    ok(!/bol_no|issued_at|client|receiver/.test(_pub.split('send(res, 200')[0].split('verifyPublicSafe')[1] || ''), 'فيه حقول زيادة في الرد العام');
  });

  await t('UJ-LOAD-23 الرد العام ٣ حقول بس — مفيش فلوس ولا أسماء ولا أرقام', () => {
    const v = BOL.verifyPublicSafe('AB12CD34');
    ok(!!v, 'البوليصة مش موجودة');
    const keys = Object.keys(v).sort().join(',');
    ok(keys === 'latest,verify_code,version', 'الحقول: ' + keys);
    const j = JSON.stringify(v);
    ok(!/25000|18000|عميل سري|01000000000/.test(j), 'فيه بيانات مالية أو شخصية في الرد: ' + j);
  });

  await t('UJ-LOAD-23 النسخة القديمة latest=false والحديثة true', () => {
    ok(BOL.verifyPublicSafe('AB12CD34').latest === true, 'الحديثة مش latest');
    const old = BOL.verifyPublicSafe('OLD99999');
    ok(old && old.latest === false && old.version === 1, 'القديمة غلط: ' + JSON.stringify(old));
  });

  await t('UJ-LOAD-23 كود مش موجود = null (الصفحة بتحوّله ٤٠٤)', () => {
    ok(BOL.verifyPublicSafe('ZZZZ0000') === null, 'كود غلط رجّع بيانات');
    ok(BOL.verifyPublicSafe('') === null, 'كود فاضي رجّع بيانات');
  });

  await t('UJ-LOAD-23 الكود بيتقري بحروف كبيرة وبمسافات', () => {
    const v = BOL.verifyPublicSafe('  ab12cd34 ');
    ok(v && v.verify_code === 'AB12CD34', 'التطبيع مش شغال: ' + JSON.stringify(v));
  });

  console.log(fail ? `\n${fail} فشل · ${pass} نجح` : `\n${pass} نجح · 0 فشل`);
  process.exit(fail ? 1 : 0);
})();
