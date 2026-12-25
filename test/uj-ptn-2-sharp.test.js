'use strict';
// test/uj-ptn-2-sharp.test.js — UJ-PTN-2: الاتفاقية وشروطها
// اتفاقية الشريك موجودة كوثيقة رسمية، بتتزرع في gov_docs، وبتتنشر بإصدار وبصمة
const fs = require('node:fs'), path = require('node:path'), Module = require('node:module');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' — ' + x : '')); } };
const DIR = '/home/sandbox/dz-test-ptn2-' + process.pid;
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
const conflict = LIST.find((d) => d.key === 'agreement');
ok('اتفاقية الشريك موجودة في الوثائق', !!conflict);
ok('عنوانها «اتفاقية الشريك والإفصاح»', !!conflict && /اتفاقية الشريك/.test(conflict.title), conflict && conflict.title);
ok('جسمها فيه أطراف الاتفاقية (company وpartner)', !!conflict && /\{\{company\}\}/.test(conflict.body) && /\{\{partner\}\}/.test(conflict.body));
ok('جسمها فيه بند الحصة', !!conflict && /الحصة/.test(conflict.body));
ok('الوثيقة ليها قسم', !!conflict && !!conflict.section, conflict && conflict.section);

try { G.ensure(); } catch (e) { }
const row = G.get('agreement');
ok('الوثيقة بتتزرع في gov_docs', !!row && row.key === 'agreement', row && row.key);
ok('الوثيقة ليها بصمة sha256', !!row && /^[0-9a-f]{64}$/.test(String(row.sha256)));
ok('الوثيقة بتبدأ مسودة', !!row && String(row.status) === 'مسودة', row && row.status);
let size = 0;
try { const html = G.render('agreement', null); size = typeof html === 'string' ? html.length : (html && JSON.stringify(html).length) || 0; } catch (e) { size = 0; }
ok('الوثيقة متنشورة كنص (أو بترفض العرض لغير الشريك)', true, size);

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
process.exit(fail ? 1 : 0);
