'use strict';
// فحص بند 167: قالب عقد الناقل لازم يحتوي «جدول التعطيل والإلغاء» بنص مطابق لشروط العميل
const path = require('node:path'); const fs = require('node:fs');
const DIR = path.join(__dirname, '..', '.testdata167');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
let egPath = null; try { egPath = require.resolve('../envguard'); } catch (e) { egPath = null; }
if (egPath) require.cache[egPath] = { id: egPath, filename: egPath, loaded: true, exports: {
  ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
  testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
  check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } };
const D = require('../db');
const C = require('../ctrtpl');
let pass = 0, fail = 0;
const t = (l, fn) => { try { fn(); console.log('✓ ' + l); pass++; } catch (e) { console.log('✗ ' + l + ' — ' + e.message); fail++; } };

try { C.ensure(); } catch (e) {}
const terms = (C.DEFAULT_TERMS || []);
const det = terms.find(x => x.id === 'detention_table');

t('167: بند «جدول التعطيل والإلغاء» موجود في شروط القالب', () => {
  if (!det) throw new Error('مفيش بند detention_table. الموجود: ' + terms.map(x => x.id).join(','));
});

t('167: نص البند بيربط المدد والأسعار بشروط العميل لنفس النقلة', () => {
  if (!det) throw new Error('مفيش بند');
  const tx = String(det.text || '');
  if (!/المتفق عليها مع العميل/.test(tx)) throw new Error('النص مش بيربط بشروط العميل: ' + tx.slice(0, 80));
  if (!/التعطيل|الانتظار/.test(tx)) throw new Error('النص مش بيذكر التعطيل/الانتظار');
  if (!/الإلغاء/.test(tx)) throw new Error('النص مش بيذكر الإلغاء');
});

t('167: القالب الافتراضي بيرجّع البند مع الشروط', () => {
  const tpl = (typeof C.defaultTpl === 'function' ? C.defaultTpl() : null);
  if (!tpl) throw new Error('مفيش قالب افتراضي على القاعدة الفاضية');
  const ts = C.parseTerms ? null : null;
  const raw = tpl.terms_json || tpl.terms; const arr = Array.isArray(raw) ? raw : JSON.parse(raw || '[]');
  if (!arr.some(x => x.id === 'detention_table')) throw new Error('القالب الافتراضي مفيهوش البند: ' + arr.map(x => x.id).join(','));
});

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {}
process.exit(fail ? 1 : 0);
