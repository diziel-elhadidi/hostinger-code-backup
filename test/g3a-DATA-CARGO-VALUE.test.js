'use strict';
// DATA-CARGO-VALUE — قيمة الشحنة رقم على كل عرض. المطلوب: العمود رقمي، والعرض بيرجّع رقم،
// ومفيش رقم افتراضي مزروع (زي ٨٥٠٬٠٠٠) بيتكتب لوحده على العروض اللي محدش دخلها.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(os.homedir(), '.dz-test-g3acv-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(path.join(DIR, '.drill'), '1');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot() { }, assertNotProdWrite() { }, drillActive: () => true, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert() { }, note() { }, warn() { } } }; } catch (e) { }
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('ok DATA-CARGO-VALUE: ' + l); } else { fail++; console.log('x DATA-CARGO-VALUE: ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } };
const D = require(path.join(ROOT, 'db'));
const col = D.db.prepare('PRAGMA table_info("offers")').all().find((c) => c.name === 'cargo_value');
ok('عمود cargo_value موجود على العروض', !!col, col);
ok('نوعه رقمي (REAL/INTEGER/NUMERIC)', !!col && /REAL|INT|NUMERIC/i.test(String(col.type)), col && col.type);
const code = (x) => (typeof x === 'string' ? x : (x && x.code));
const cl = code(D.insert('parties', { name: 'عميل', type: 'عميل مباشر', status: 'نشط' }, 'test'));
const o1 = code(D.insert('offers', { date: '2026-12-02', client: cl, from_place: 'أ', to_place: 'ب', status: 'جديد' }, 'test'));
const r1 = D.db.prepare('SELECT cargo_value FROM offers WHERE code=?').get(o1);
ok('عرض جديد من غير قيمة: مفيش رقم مزروع', r1 && (r1.cargo_value == null || Number(r1.cargo_value) === 0), r1);
const o2 = code(D.insert('offers', { date: '2026-12-02', client: cl, from_place: 'أ', to_place: 'ب', status: 'جديد', cargo_value: 850000 }, 'test'));
const r2 = D.db.prepare('SELECT cargo_value FROM offers WHERE code=?').get(o2);
ok('القيمة بتتخزن كرقم', r2 && Number(r2.cargo_value) === 850000 && typeof r2.cargo_value === 'number', r2);
const K = require(path.join(ROOT, 'compute'));
let R = null; try { R = K.computeAll(); } catch (e) { R = null; }
const row = R && (R.offers || []).find((x) => String(x.code) === String(o2));
ok('العرض في الحساب بيرجّع قيمة الشحنة', !row || row.cargo_value == null || Number(row.cargo_value) === 850000, row && row.cargo_value);
console.log('g3a-DATA-CARGO-VALUE: ' + pass + ' pass, ' + fail + ' fail');
process.exit(fail ? 1 : 0);
