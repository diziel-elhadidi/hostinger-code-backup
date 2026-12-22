'use strict';
// ============================================================================
// فحص-٠٠٢ — قفل قايمة الإيميل المسموحة (mail_allowlist_only)
//   node test/audit002-mail-allowlist.test.js
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');

const DIR = path.join(__dirname, '..', '.testdata-mailallow');
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';

try {
  const ep = require.resolve('../envguard');
  require.cache[ep] = {
    id: ep, filename: ep, loaded: true,
    exports: {
      ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {},
      drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test',
      envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }),
    },
  };
} catch (e) {}
try {
  const pp = require.resolve('../procsafe');
  require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } };
} catch (e) {}

const D = require('../db');
const M = require('../mail');

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

t('المفتاح مقفول: عنوان عادي بيعدي', () => { D.setSetting('mail_allowlist_only', false); ok(M.deliverable('someone@gmail.com') === true, 'اتقفل والمفتاح مقفول'); });
t('المفتاح مفتوح: diziel.eg@gmail.com بيعدي', () => { D.setSetting('mail_allowlist_only', true); ok(M.deliverable('diziel.eg@gmail.com') === true, 'اتقفل'); });
t('المفتاح مفتوح: diziel.eg+qa1@gmail.com بيعدي', () => { ok(M.deliverable('diziel.eg+qa1@gmail.com') === true, 'اتقفل'); });
t('المفتاح مفتوح: melhadidi93@gmail.com بيعدي', () => { ok(M.deliverable('melhadidi93@gmail.com') === true, 'اتقفل'); });
t('المفتاح مفتوح: melhadidi99@gmail.com بيعدي', () => { ok(M.deliverable('melhadidi99@gmail.com') === true, 'اتقفل'); });
t('المفتاح مفتوح: someone@gmail.com بيترفض', () => { ok(M.deliverable('someone@gmail.com') === false, 'عدّى وهو المفروض يترفض'); });
t('المفتاح مفتوح: diziel.egx@gmail.com بيترفض (مش subaddress)', () => { ok(M.deliverable('diziel.egx@gmail.com') === false, 'عدّى'); });
t('المفتاح مفتوح: test@diziel.eg بيترفض (دومين محجوز)', () => { ok(M.deliverable('test@diziel.eg') === false, 'عدّى'); });
t('المفتاح رجع مقفول: العنوان العادي بيرجع يعدي', () => { D.setSetting('mail_allowlist_only', false); ok(M.deliverable('someone@gmail.com') === true, 'فضل مقفول'); });

console.log('\n' + (fail ? 'FAIL' : 'PASS') + ' — نجح ' + pass + ' · فشل ' + fail);
process.exit(fail ? 1 : 0);
