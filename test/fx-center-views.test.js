'use strict';
// ============================================================================
// test/fx-center-views.test.js
// FX-CENTER-VIEWS-MISSING — شاشة مركز العملات بتقع لأن الـview مش موجود.
// السبب الجذري: db.js بينادي schemaboot.applyOn(db, { schema: false }) ⇒ schema.sql ما بتتنفّذش،
//   وكل الـviews اللي فيها (v_fin_by_currency · v_ledger_unified · driver_stage_times · deletes_unlogged)
//   عمرها ما اتعملت على أي قاعدة بتقوم بالإقلاع العادي.
//   node test/fx-center-views.test.js
// ============================================================================
const fs = require('node:fs'); const path = require('node:path'); const os = require('node:os');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-fxviews');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');   // الإقلاع العادي: applyOn(db, { schema: false })
try { require('../schemafix').ensure(D.db); } catch (e) { try { require('../schemafix')(D.db); } catch (e2) { console.log('schemafix: ' + e2.message); } }
const names = () => new Set(D.db.prepare("SELECT name FROM sqlite_master WHERE type='view'").all().map((r) => r.name));
const views = names();
const REQUIRED = ['v_fin_by_currency', 'v_ledger_unified', 'driver_stage_times', 'deletes_unlogged'];
for (const v of REQUIRED) ok(views.has(v), 'الـview موجود بعد الإقلاع: ' + v, [...views].join(','));

// الشاشة نفسها: fxcenter.bi
const FX = require('../fxcenter');
let err = null, out = null;
try { const _req = { url: '/api/fx-center', headers: {}, user: { role: 'admin', username: 'qa' } }; out = FX.build(_req, 0); } catch (e) { err = e; }
ok(!err, 'مركز العملات بيبني من غير ما يقع', err && err.message);
ok(out && typeof out === 'object', 'مركز العملات رجّع نتيجة', out && Object.keys(out).slice(0, 6).join(','));

// وفحص الاستعلام اللي بيقرا الـview مباشرة
let qerr = null, rows = null;
try { rows = D.db.prepare('SELECT currency_code, n_rows FROM v_fin_by_currency').all(); } catch (e) { qerr = e; }
ok(!qerr, 'الاستعلام على v_fin_by_currency شغال', qerr && qerr.message);
ok(Array.isArray(rows), 'v_fin_by_currency بيرجّع صفوف', rows && rows.length);

console.log(fail ? '\nFAILED ' + fail + ' — ' + pass + ' ناجح' : '\nOK — ' + pass + ' فحص: views مركز العملات موجودة والشاشة بتشتغل');
process.exit(fail ? 1 : 0);
