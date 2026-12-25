'use strict';
// uj-i18n-5-sharp.test.js — UJ-I18N-5 «القوايم والمنسدلات»: كل قيمة في كل قايمة ليها كود إنجليزي ثابت وترجمة،
// والقوايم بترجع بنفس الترتيب، وأي قيمة مش معروفة بترجع كما هي بدل ما تضيع.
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
const D = require(path.join(ROOT, 'db'));




const I = require(path.join(ROOT, 'i18n'));
const done = () => { console.log('\n' + pass + ' ✓ / ' + fail + ' ✗'); fs.rmSync(DIR, { recursive: true, force: true }); process.exit(fail ? 1 : 0); };
const keys = Object.keys(I.T);
ok(keys.length >= 8, 'فيه ٨ قوايم على الأقل', keys.length);
let badShape = [], badCode = [], dupCode = [], noEn = [];
for (const k of keys) {
  const map = I.T[k] || {}, seen = new Map();
  for (const [ar, v] of Object.entries(map)) {
    if (!Array.isArray(v) || v.length !== 2) { badShape.push(k + ':' + ar); continue; }
    const [code, en] = v;
    if (!/^[A-Z][A-Z0-9_]*$/.test(String(code))) badCode.push(k + ':' + code);
    if (!en || String(en).trim() === '' || String(en) === ar) noEn.push(k + ':' + ar);
    if (seen.has(code) && seen.get(code) !== en) dupCode.push(k + ':' + code); seen.set(code, en);
  }
}
ok(badShape.length === 0, 'كل قيمة [كود، ترجمة]', badShape.slice(0, 5));
ok(badCode.length === 0, 'الكود إنجليزي ثابت (UPPER_SNAKE) مش عربي', badCode.slice(0, 5));
ok(dupCode.length === 0, 'الكود الواحد ما بيتكررش بترجمة مختلفة داخل نفس القايمة', dupCode.slice(0, 5));
ok(noEn.length === 0, 'وكل قيمة ليها ترجمة إنجليزي فعلية', noEn.slice(0, 5));
const sample = Object.keys(I.T.trip_types).slice(0, 2);
const ps = I.pairs('trip_types', sample);
ok(ps.length === 2 && ps[0].ar === sample[0] && ps[1].ar === sample[1], 'الترتيب زي المصدر', ps);
ok(ps.every((p) => p.code && p.en), 'وكل عنصر فيه كود وترجمة', ps);
const unk = I.pair(I.T.trip_types, 'قيمة مش موجودة');
ok(unk.code === 'قيمة مش موجودة' && unk.en === 'قيمة مش موجودة', 'القيمة المجهولة بترجع كما هي (مش بتضيع)', unk);
const out = I.i18nFor({ trip_types: sample });
ok(out.trip_types_i18n && out.trip_types_i18n.length === 2, 'i18nFor بيرجّع <name>_i18n بنفس الطول', out.trip_types_i18n);
ok(out.trip_types_i18n[0].code === I.T.trip_types[sample[0]][0], 'وبنفس الكود من القايمة');
const pm = I.permsI18n();
ok(Object.keys(pm).length === Object.keys(I.PERMS).length && Object.values(pm).every((x) => x.en), 'كل صلاحية ليها ترجمة إنجليزي', Object.keys(pm).length);
done();
