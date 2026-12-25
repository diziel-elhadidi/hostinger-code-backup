'use strict';
// uj-load-21-exists.test.js — UJ-LOAD-21 «إصدار البوليصة»: قايمة التحقق + القفل + BOL_EXISTS.
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const DIR = path.join(os.homedir(), '.dz-test-load21-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const B = require(path.join(ROOT, 'bol'));
const SNAP = { parties: { shipper: { name: 'شاحن', address: 'القاهرة', tax: '1', contact: 'م', phone: '0100' }, receiver: { name: 'مرسل إليه', due: '2026-12-26' }, broker: { name: 'ديزل', license: 'TR-1' }, operator: { name: 'ناقل', tax_no: '2', transport_license: 'OP-1' } }, route: { from_place: 'القاهرة', to_place: 'أسيوط', distance_km: 300, load_times: {}, unload_times: {} }, cargo: { type: 'حديد', count: '1', weight: '20 طن', declared_value: 500000 }, truck: { plate: 'أ ب ج 1234', ins_policy_no: 'POL-2026-9', driver: { name: 'س', license_no: 'L1' } }, money: { client_total: 25000, client_prevat: 21929.82, vat: 3070.18, vat_rate: 0.14 }, delivery: {} };

const conds = B.gateConditions(SNAP, { lawyer_draft: true, broker_reg_ready: false, vat_base_ready: false, vat_base: { ok: false } });
const keys = (conds || []).map((c) => c && c.key);
ok(keys.includes('lawyer_review') && keys.includes('broker_reg') && keys.includes('vat_base'), 'قايمة التحقق فيها شروط الإصدار الأساسية', keys);
ok((conds || []).every((c) => c && c.label && c.owner), 'كل شرط ليه عنوان ومسؤول', (conds || []).map((c) => c && c.owner));
ok((conds || []).some((c) => c.key === 'lawyer_review' && c.ok === false), 'شرط المحامي ظاهر «مش مقفول» والنموذج مسودة');

const blocked = B.gateReasons(SNAP, { lawyer_draft: true, broker_reg_ready: false, vat_base_ready: false, vat_base: { ok: false } });
ok(blocked.length > 0, 'شرط ناقص = الإصدار مقفول (أسباب قفل موجودة)', blocked.length);
const open = B.gateReasons(SNAP, { lawyer_draft: false, broker_reg_ready: true, vat_base_ready: true, vat_base: { ok: true } });
ok(open.length === 0, 'الشروط كلها مقفولة = مفيش سبب قفل', open.map((x) => x && (x.key || x)));

const b1 = B.issue({ opCode: 'OP-L21-1', woCode: 'WO-L21-1', snapshot: SNAP, isTest: true }, 'qa21');
ok(!!b1 && b1.version === 1, 'البوليصة اتصدرت v1', b1 && b1.version);
ok(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(String(b1.verify_code)), 'معاها كود تحقق بالشكل الصحيح', b1 && b1.verify_code);
ok(b1.status === 'valid', 'حالتها valid', b1 && b1.status);
let dup = null; try { B.issue({ opCode: 'OP-L21-1', woCode: 'WO-L21-1', snapshot: SNAP, isTest: true }, 'qa21'); } catch (e) { dup = e.message; }
ok(dup === 'BOL_EXISTS', 'إصدار تاني على نفس النقلة = BOL_EXISTS', dup);

console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
