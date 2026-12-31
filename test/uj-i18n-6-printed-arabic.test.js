'use strict';
// ============================================================================
// UJ-I18N-6 — المستندات المطبوعة عربي (مبني)
//   node test/uj-i18n-6-printed-arabic.test.js
//
// البند: المستندات اللي بتتطبع (البوليصة) عربي وباتجاه RTL. التيست بيطبع بوليصة
// حقيقية بـbol.printHtml الحقيقية ويتأكد إن المستند عربي وباتجاه من اليمين، ومفيش
// نص إنجليزي مسرّب في العناوين.
// ============================================================================
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const DIR = path.join(os.homedir(), '.dz-test-i18n6');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const BOL = require('../bol');
const AR = /[\u0600-\u06FF]/;

const TR = D.insert('trucks', { head_plate: 'س ع ر 7001', type: 'تريلا', tons: 30, status: 'متاحة', approval: 'معتمد', is_test: 0 }, 'test');
const CL = D.insert('parties', { name: 'شركة الشاحن', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000701', is_test: 0 }, 'test');
const OP = D.insert('operations', { truck: TR, start_date: '2026-12-20', status: 'جاري التنفيذ', approval: 'معتمد', is_test: 0 }, 'test');
const SNAP = BOL.buildSnapshot(D.db.prepare('SELECT * FROM operations WHERE code=?').get(OP));
const BOLROW = { id: 1, no: 'BOL-2026-0701', op_code: OP, snapshot: SNAP, issued_at: new Date().toISOString(), version: 1 };

t('البوليصة المطبوعة عربي', () => {
  const html = BOL.printHtml(BOLROW, 'client', {});
  const arCount = (html.match(/[\u0600-\u06FF]+/g) || []).length;
  ok(arCount > 30, 'عدد الكلمات العربية قليل: ' + arCount);
});

t('اتجاه المستند من اليمين لليسار', () => {
  const html = BOL.printHtml(BOLROW, 'client', {});
  ok(/dir="rtl"/.test(html) || /direction:\s*rtl/.test(html), 'مفيش اتجاه RTL');
  ok(/lang="ar"/.test(html) || /lang='ar'/.test(html), 'مفيش lang="ar"');
});

t('عناوين البوليصة الأساسية عربي', () => {
  const html = BOL.printHtml(BOLROW, 'client', {});
  for (const w of ['بوليصة', 'الشاحن', 'المستلم']) ok(html.includes(w), 'عنوان ناقص: ' + w);
});

t('شروط الاتفاق المطبوعة عربي', () => {
  const html = BOL.printHtml(BOLROW, 'client', {});
  ok(/الشروط|اتفاق/.test(html), 'مفيش قسم شروط');
  const terms = Object.values(BOL.BOL_TERMS || {})[0];
  ok(Array.isArray(terms) && terms.length > 3, 'شروط الاتفاق مش معرّفة');
  ok(terms.every((r) => Array.isArray(r) && AR.test(String(r[0]))), 'فيه بند عنوانه مش عربي');
});

t('مفيش لافتة إنجليزية مسرّبة في مستند العميل', () => {
  const html = BOL.printHtml(BOLROW, 'client', {});
  const body = html.replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<[^>]+>/g, ' ');
  const en = (body.match(/\b(Bill of Lading|Shipper|Consignee|Terms and Conditions)\b/gi) || []);
  ok(en.length === 0, 'لافتات إنجليزية: ' + en.join(' · '));
});

t('كل نسخة من نسخ البوليصة بتتطبع عربي', () => {
  for (const key of Object.keys(BOL.BOL_COPIES)) {
    const html = BOL.printHtml(BOLROW, key, {});
    ok((html.match(/[\u0600-\u06FF]+/g) || []).length > 20, 'النسخة ' + key + ' مش عربي');
  }
});

console.log('\n' + (fail ? fail + ' فشل · ' + pass + ' نجح' : 'كله تمام — ' + pass + ' نجح'));
process.exit(fail ? 1 : 0);
