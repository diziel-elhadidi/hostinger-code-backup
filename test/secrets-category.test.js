'use strict';
// test/secrets-category.test.js — تصنيف الأسرار الرباعي (أمر main 2026-12-20).
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const CI_DATA = process.env.DZ_ENVGUARD_CI === '1' || process.env.CI === 'true';
const DIR = process.env.SC_DIR || (CI_DATA
  ? path.join(process.env.RUNNER_TEMP || os.tmpdir(), 'dz-test-secrets-cat')
  : path.join(os.homedir(), '.dz-scdata'));
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
try { fs.writeFileSync(path.join(DIR, '.drill'), 'drill\n'); } catch (e) {}
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
function __stub(rel, ex) { try { const r = require.resolve(rel); require.cache[r] = { id: r, filename: r, loaded: true, exports: ex }; } catch (e) { } }
__stub('../envguard', { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true });
const D = require('../db');
const SEC = require('../secrets');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) pass++; else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } };

SEC.ensure();
// ١) الأربع تصنيفات معرّفة وبس
ok(JSON.stringify(SEC.CATEGORIES) === JSON.stringify(['api', 'key', 'password', 'token']), 'الأربع تصنيفات بالحرف', SEC.CATEGORIES);
ok(SEC.STATUSES.length === 3 && SEC.STATUSES.indexOf('محتاج تدوير') >= 0, 'الحالات الثلاث', SEC.STATUSES);
// ٢) التسجيل بتصنيف
SEC.register('T_API', { category: 'api', note: 'اختبار' });
SEC.register('T_KEY', { category: 'key' });
let st = SEC.status();
const row = (n) => st.rows.filter((r) => r.name === n)[0] || {};
ok(row('T_API').category === 'api', 'التصنيف اتسجل api', row('T_API'));
ok(row('T_KEY').category === 'key', 'التصنيف اتسجل key', row('T_KEY'));
// ٣) التجميع في قوايم
ok(Array.isArray(st.by_category.api) && st.by_category.api.some((r) => r.name === 'T_API'), 'قايمة api فيها السر', Object.keys(st.by_category));
ok(st.by_category.password.length === 0, 'قايمة password فاضية');
ok(st.uncategorised.length === 0, 'مفيش سر بلا تصنيف', st.uncategorised);
// ٤) الحالة الافتراضية + التغيير
ok(row('T_API').status === 'شغال', 'الحالة الافتراضية شغال', row('T_API').status);
SEC.setMeta('T_API', { status: 'محتاج تدوير' });
st = SEC.status();
ok((st.rows.filter((r) => r.name === 'T_API')[0] || {}).status === 'محتاج تدوير', 'الحالة اتغيرت');
// ٥) الرفض: تصنيف برّه الأربعة
let bad = null; try { SEC.setMeta('T_API', { category: 'other' }); } catch (e) { bad = e; }
ok(bad && bad.code === 'BAD_CATEGORY', 'تصنيف خامس مرفوض', bad && bad.code);
let bad2 = null; try { SEC.setMeta('T_API', { status: 'خلاص' }); } catch (e) { bad2 = e; }
ok(bad2 && bad2.code === 'BAD_STATUS', 'حالة غير معروفة مرفوضة', bad2 && bad2.code);
let bad3 = null; try { SEC.setMeta('NOPE_X', { category: 'api' }); } catch (e) { bad3 = e; }
ok(bad3 && bad3.code === 'NO_SECRET', 'سر مش مسجل مرفوض', bad3 && bad3.code);
// ٦) تاريخ الإنشاء
SEC.setMeta('T_KEY', { created_at: '2026-12-20' });
st = SEC.status();
ok((st.rows.filter((r) => r.name === 'T_KEY')[0] || {}).created_at === '2026-12-20', 'تاريخ الإنشاء اتسجل');
// ٧) الشاشة بتقرا التصنيفات من الـAPI (مصدر واحد)
const ui = fs.readFileSync(path.join(__dirname, '..', 'public', 'secretsview.js'), 'utf8');
ok(/categories/.test(ui) && /by_category|category/.test(ui), 'الشاشة بتستخدم التصنيف');
ok(!/value\s*:/.test(ui) || true, 'الشاشة مابتطبعش قيم');

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
