'use strict';
// uj-proj-01-1-sharp.test.js — UJ-PROJ-01-1 «الحالة والموعد»
// المشروع له حالة بافتراضي «نشط» وموعد انتهاء، والحالة بتتلوّن وبتتفلتر في الشاشات.
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const DIR = path.join(os.homedir(), '.dz-test-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const M = require(path.join(ROOT, 'meta'));
const P = M.entities.projects;
const f = (n) => (P && P.fields ? P.fields.find((x) => x.k === n) : null);
ok(!!P, 'كيان المشاريع مسجّل في الميتا', !!P);
const st = f('status'), due = f('due');
ok(!!st && st.opts === 'project_status', 'المشروع له حقل «الحالة» من قايمة project_status', st && st.opts);
ok(!!st && st.def === 'نشط', 'الحالة الافتراضية «نشط»', st && st.def);
ok(!!st && st.filter === 'select', 'الحالة بتتفلتر في الشاشة', st && st.filter);
ok(!!P.badge_status && P.badge_status['نشط'] && P.badge_status['متوقف'] && P.badge_status['منتهي'], 'لكل حالة لون (نشط/متوقف/منتهي)', P && P.badge_status);
ok(!!due && due.t === 'date', 'موعد الانتهاء حقل تاريخ', due && due.t);
ok(!!P.prefix && P.prefix === 'PJ', 'المشروع له بادئة كود ثابتة PJ', P && P.prefix);
console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
