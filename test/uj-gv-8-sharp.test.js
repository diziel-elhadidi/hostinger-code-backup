'use strict';
// test/uj-gv-8-sharp.test.js — UJ-GV-8: تعارض المصالح والإفصاح
// سياسة تعارض المصالح موجودة كوثيقة رسمية، بتتزرع في gov_docs، وبتتنشر بإصدار وبصمة
const fs = require('node:fs'), path = require('node:path'), Module = require('node:module');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' — ' + x : '')); } };
const DIR = '/home/sandbox/dz-test-gv8-' + process.pid;
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
function stub(f, ex) { try { const p = require.resolve(path.join(ROOT, f)); const m = new Module(p); m.filename = p; m.loaded = true; m.exports = ex; require.cache[p] = m; } catch (e) { } }
stub('envguard', { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => true, testAllowOn: () => true, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) });
stub('procsafe', { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } });

const D = require(path.join(ROOT, 'db'));
const G = require(path.join(ROOT, 'governance'));
const DOCS = require(path.join(ROOT, 'governance-docs'));

const LIST = Array.isArray(DOCS) ? DOCS : (DOCS.DOCS || []);
const conflict = LIST.find((d) => d.key === 'conflict');
ok('سياسة تعارض المصالح موجودة في الوثائق', !!conflict);
ok('عنوانها «سياسة تعارض المصالح والإفصاح»', !!conflict && /تعارض المصالح والإفصاح/.test(conflict.title), conflict && conflict.title);
ok('جسمها فيه إقرار المصالح', !!conflict && /إقرار/.test(conflict.body));
ok('جسمها فيه الإفصاح', !!conflict && /فصح/.test(conflict.body));
ok('الوثيقة ليها قسم', !!conflict && !!conflict.section, conflict && conflict.section);

G.ensure();
const row = G.get('conflict');
ok('الوثيقة بتتزرع في gov_docs', !!row && row.key === 'conflict');
ok('الوثيقة ليها بصمة sha256', !!row && /^[0-9a-f]{64}$/.test(String(row.sha256)));
ok('الوثيقة بتبدأ مسودة', !!row && String(row.status) === 'مسودة', row && row.status);
const html = G.render('conflict', null);
const size = typeof html === 'string' ? html.length : (html && JSON.stringify(html).length) || 0;
ok('الوثيقة بتترندر', size > 200, size);

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
process.exit(fail ? 1 : 0);
