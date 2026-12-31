'use strict';
// uj-nt-02-sharp.test.js — UJ-NT-02 «أنواع الإشعارات»: سجل واحد لكل مُرسِل إشعار — نوعه وتصنيفه ومين بيستقبله ومكانه في الكود،
// وكل نوع في السجل لازم يكون دالة إرسال حقيقية في notify.js (مفيش نوع مخترع).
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




const Module = require('node:module');
const _ntPath = path.join(ROOT, 'notiftypes.js');
const _nt = new Module(_ntPath, null); _nt.filename = _ntPath; _nt.paths = Module._nodeModulePaths(ROOT); _nt._compile(fs.readFileSync(_ntPath, 'utf8'), _ntPath);
const NT = _nt.exports;
const N = require(path.join(ROOT, 'notify'));
const done = () => { console.log('\n' + pass + ' ✓ / ' + fail + ' ✗'); fs.rmSync(DIR, { recursive: true, force: true }); process.exit(fail ? 1 : 0); };
ok(Array.isArray(NT.SENDERS) && NT.SENDERS.length >= 15, 'السجل فيه ١٥ مُرسِل على الأقل', NT.SENDERS.length);
const badShape = NT.SENDERS.filter((x) => !x.s || !x.ar || !x.en || !x.cat || !x.who || !x.src);
ok(badShape.length === 0, 'كل مُرسِل فيه النوع والاسم والتصنيف والمستقبِل ومكانه', badShape.slice(0, 3));
const cats = new Set((NT.CATS || []).map((c) => c.key));
ok(NT.SENDERS.every((x) => cats.has(x.cat)), 'كل تصنيف من تصنيفات التفضيلات المعروفة', NT.SENDERS.filter((x) => !cats.has(x.cat)).map((x) => x.cat).slice(0, 3));
ok(NT.SENDERS.every((x) => /^[a-z0-9_.-]+\.js:\d+$/.test(x.src)), 'وكل مُرسِل مكتوب مكانه في الكود (ملف:سطر)', NT.SENDERS.filter((x) => !/^[a-z0-9_.-]+\.js:\d+$/.test(x.src)).map((x) => x.s).slice(0, 3));
const dup = NT.SENDERS.map((x) => x.s).filter((s, i, a) => a.indexOf(s) !== i);
ok(dup.length === 0, 'مفيش نوع مكرر في السجل', dup);
const inNotify = NT.SENDERS.filter((x) => x.src.startsWith('notify.js:'));
const notFn = inNotify.filter((x) => typeof N[x.s] !== 'function');
ok(inNotify.length >= 10 && notFn.length === 0, 'كل نوع مكتوب إنه في notify.js موجود فعلًا كدالة إرسال', notFn.map((x) => x.s).slice(0, 5));
const L = NT.list();
ok(L && typeof L === 'object' && Object.keys(L).length > 0, 'القايمة بترجّع كائن فيه السجل', L && Object.keys(L).slice(0, 4));
const A = NT.audit();
ok(A && A.total === NT.SENDERS.length, 'الفحص بيعدّ كل المُرسِلين', A && A.total);
ok(A && typeof A.typed === 'number' && Array.isArray(A.untyped), 'وبيفصل اللي بيبعت بنوع عن اللي من غير نوع', A && [A.typed, A.untyped.length]);
ok(A && A.typed + A.untyped.length === A.total, 'والمجموع مطابق (typed + untyped = total)', A && [A.typed, A.untyped.length, A.total]);
done();
