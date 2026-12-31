'use strict';
// ============================================================================
// UJ-AUTH-07 — عمود dev_plans.owner (جزء من إصلاح عيوب البوابة)
//   node test/uj-auth-07.test.js
//
// البند: مالك الخطة لازم يكون مخزّن على dev_plans. التيست بيحمّل موديول devplan
// الحقيقي على قاعدة دريل ويتأكد إن العمود موجود فعلًا في الجدول (مش في نص الكود).
// ============================================================================
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const DIR = path.join(os.homedir(), '.dz-test-auth07');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
require('../devplan');   // الموديول الحقيقي — بيعمل الجدول والترحيل

t('UJ-AUTH-07: جدول dev_plans موجود وفيه عمود owner', () => {
  const cols = D.db.prepare('PRAGMA table_info(dev_plans)').all().map((r) => r.name);
  ok(cols.length > 0, 'جدول dev_plans مش موجود');
  ok(cols.indexOf('owner') >= 0, 'عمود owner مش موجود — الأعمدة: ' + cols.join(','));
});

t('UJ-AUTH-07: الخطة الافتراضية اتزرعت', () => {
  const row = D.db.prepare('SELECT * FROM dev_plans WHERE id=1').get();
  ok(!!row, 'مفيش خطة افتراضية');
  ok('owner' in row, 'الصف مالوش owner');
});

t('UJ-AUTH-07: owner بيتحفظ ويتقرا', () => {
  D.db.prepare("UPDATE dev_plans SET owner=? WHERE id=1").run('melhadidi');
  const row = D.db.prepare('SELECT owner FROM dev_plans WHERE id=1').get();
  ok(String(row.owner) === 'melhadidi', 'القيمة: ' + (row && row.owner));
});

console.log('\nuj-auth-07: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
