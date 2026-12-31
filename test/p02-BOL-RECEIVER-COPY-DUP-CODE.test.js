'use strict';
// test/p02-BOL-RECEIVER-COPY-DUP-CODE.test.js — BOL-RECEIVER-COPY-DUP-CODE
//   العيب المزعوم: نسخة المستلم بتاخد كود BOL-C بتاع نسخة العميل، فمفيش كود مميز للمستلم.
//   التيست بينادي printHtml الحقيقي (bol.js) لكل نسخة ويقرا كود المستند المطبوع عليها.
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x).slice(0, 220) : '')); } };
const DIR = path.join(os.homedir(), '.dz-p02-bol-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const B = require(path.join(ROOT, 'bol'));

const rec = { id: 1, bol_no: 'BOL-1', op_code: 'OP-1', client: 'CD-1', client_name: 'عميل فحص', carrier_name: 'ناقل', truck: 'TR-1', driver_name: 'سواق', from_place: 'القاهرة', to_place: 'الإسكندرية', cargo: 'بضاعة', tons: 10, price: 10000, issued_at: '2026-12-31T00:00:00Z', snapshot: JSON.stringify({}) };

const docs = (key) => {
  const h = String(B.printHtml(rec, key, {}) || '');
  const m = h.match(/BOL-[A-Z]+-v\d+/g) || [];
  return { html: h, codes: [...new Set(m)] };
};

const client = docs('client');
ok(client.codes.includes('BOL-C-v1'), '١) نسخة العميل بكود BOL-C-v1', client.codes);

const recv = docs('receiver');
ok(recv.codes.includes('BOL-R-v1'), '٢) نسخة المستلم بكود مميز BOL-R-v1', recv.codes);
ok(!recv.codes.includes('BOL-C-v1'), '٣) نسخة المستلم مابتاخدش كود نسخة العميل (BOL-C-v1)', recv.codes);

const cons = docs('consignee');
ok(cons.codes.includes('BOL-R-v1') && !cons.codes.includes('BOL-C-v1'), '٤) نسخة المستلم (consignee) بكود BOL-R-v1 مش BOL-C-v1', cons.codes);

console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
process.exit(fail ? 1 : 0);
