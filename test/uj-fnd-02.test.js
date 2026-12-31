'use strict';
// TEST-FIXTURE-FILTER-OFF-1227 (قرار محمد ٢٧ ديسمبر، عبر main): التيست بيعمل صفوف is_test كفيكستشر،
// والفلتر شغال افتراضيًا زي برود — فلازم يتقفل جوه الملف ده بس عشان يقدر يقرا اللي عمله.
// الران كله بيفضل بفلتر شغال (run-all.js زي الأصل) — الإطفاء محلي على مستوى الملف.
process.env.FORCE_TEST_FILTER = '0';
// ============================================================================
// FND-02 — وسم «تجريبي» (is_test) على المشاريع
//   node test/uj-fnd-02.test.js
//
// العيب اللي بيتقفل: TEST_ENTITIES في db.js مكانتش فيها projects، فمكانش فيه عمود is_test
// على جدول المشاريع، ومفيش طريقة تضمن وسم أي مشروع جديد تجريبي.
// ملاحظة: «الأقساط» مالهاش جدول باسم installments في الكود خالص (المراجعة: صفر CREATE/INSERT
// على الجدول ده) — فالبند ده بيغطي المشاريع، والأقساط محتاجة بند منفصل يحدد جدولها الحقيقي.
// ============================================================================
const path = require('node:path');
const os = require('node:os');

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const DIR = path.join(os.homedir(), '.dz-test-fnd02');
require('node:fs').rmSync(DIR, { recursive: true, force: true }); require('node:fs').mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const cols = (tb) => new Set(D.db.prepare(`PRAGMA table_info("${tb}")`).all().map(r => r.name));

t('عمود is_test موجود على المشاريع', () => {
  ok(cols('projects').has('is_test'), 'projects مش فيه is_test');
});
t('projects داخل قايمة الكيانات المُوسَّمة', () => {
  ok(D.TEST_ENTITIES.includes('projects'), 'projects بره القايمة');
});
t('isTestRow بتقرا وسم المشروع صح', () => {
  D.db.prepare("INSERT INTO projects(code,name,is_test) VALUES('FND-P1','مشروع تجريبي',1)").run();
  D.db.prepare("INSERT INTO projects(code,name,is_test) VALUES('FND-P2','مشروع حقيقي',0)").run();
  ok(D.isTestRow('projects', 'FND-P1') === true, 'المشروع التجريبي مش متوسم');
  ok(D.isTestRow('projects', 'FND-P2') === false, 'المشروع الحقيقي اتوسم غلط');
});
console.log('\nuj-fnd-02: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
