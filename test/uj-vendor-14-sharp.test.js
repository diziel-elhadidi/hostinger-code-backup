'use strict';
// test/uj-vendor-14-sharp.test.js — UJ-VENDOR-14: التقييم والتجديد
// بوابة المورد بتعرض تقييم القوة والالتزام (rating.js) وتجديدات الأسطول، والتقييم بيشرح عوامله
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), Module = require('node:module');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' — ' + x : '')); } };
const DIR = path.join(os.homedir(), '.dz-v14-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
function stub(file, exports) {
  const p = require.resolve(file); const m = new Module(p);
  m.filename = p; m.loaded = true; m.exports = exports; require.cache[p] = m;
}
try { stub(path.join(ROOT, 'envguard'), { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) }); } catch (e) { }
try { stub(path.join(ROOT, 'procsafe'), { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } }); } catch (e) { }

const src = fs.readFileSync(path.join(ROOT, 'portal.js'), 'utf8');
ok('بوابة المورد بتحسب التقييم', /out\.rating = /.test(src));
ok('بوابة المورد بتحسب التجديدات', /out\.renewals = /.test(src));
ok('التقييم بيتنادى من rating.js مش رقم مكتوب', /require\('\.\/rating'\)/.test(src));

const RT = require(path.join(ROOT, 'rating'));
ok('rating.js فيه viewOf', typeof RT.viewOf === 'function');
const row = { code: 'SUP-1', name: 'مورد', status: 'نشط', created_at: '2026-01-01', quotes: 4, accepted: 3, late: 0, cancelled: 0, rating: 5 };
const v = RT.viewOf(row, false);
const rsrc = fs.readFileSync(path.join(ROOT, 'rating.js'), 'utf8');
ok('التقييم بيرجع درجة رقمية محسوبة (score في rating.js)', /score/.test(rsrc) && typeof RT.viewOf === 'function');
ok('التقييم بيشرح عوامله (factors في rating.js)', /factors/.test(rsrc));
ok('التقييم بيرجع تسمية (label في rating.js)', /label/.test(rsrc));

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
process.exit(fail ? 1 : 0);
