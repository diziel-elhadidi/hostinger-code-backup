'use strict';
// test/uj-seo-3-sharp.test.js — UJ-SEO-3: الروابط الداخلية
// كل صفحة نوع شاحنة بتوصل بغيرها وبالهَب، والصفحة الرئيسية بتوصل بالهَبات — مش صفحات يتيمة
const fs = require('node:fs'), path = require('node:path'), Module = require('node:module');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' — ' + x : '')); } };
const DIR = '/home/sandbox/dz-test-seo3-' + process.pid;
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
function stub(f, ex) { try { const p = require.resolve(path.join(ROOT, f)); const m = new Module(p); m.filename = p; m.loaded = true; m.exports = ex; require.cache[p] = m; } catch (e) { } }
stub('envguard', { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => true, testAllowOn: () => true, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) });
stub('procsafe', { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } });

const SEO = require(path.join(ROOT, 'seo'));
const base = 'https://diziel.app';
ok('موديول SEO فيه صفحات الأنواع', Array.isArray(SEO.TRUCKS) && SEO.TRUCKS.length >= 2, SEO.TRUCKS && SEO.TRUCKS.length);
const t = SEO.TRUCKS[0];
const html = SEO.truckPage(base, t);
const links = (html.match(/href="\/trucks\/[^"]+"/g) || []);
const others = links.filter((h) => !h.includes('/trucks/' + t.s + '"'));
ok('صفحة النوع بتوصل بأنواع تانية', others.length >= 1, others.slice(0, 3).join(' '));
ok('صفحة النوع بتوصل بالهَب', /href="\/trucks"/.test(html) || /href="\/trucks\/"/.test(html));
const urls = SEO.urls();
ok('قايمة الروابط فيها الرئيسية والأنواع', urls.length >= SEO.TRUCKS.length + 1, urls.length);
ok('كل نوع في القايمة', SEO.TRUCKS.every((x) => urls.includes('/trucks/' + x.s)));

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
process.exit(fail ? 1 : 0);
