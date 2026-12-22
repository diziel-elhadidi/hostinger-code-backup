'use strict';
// WB-05 — أرقام تليفونات العملاء بتتمسح دايمًا من ردود الشريك، ومفيش صلاحية تفتحها.
// الدليل السلوكي: بنمرّر منحة فيها client_phones:true لـredact() ونتأكد إن الرقم لسه null.
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const DIR = path.join(os.homedir(), '.dz-wb05-proof');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
function stub(rel, ex) { try { const r = require.resolve(rel); require.cache[r] = { id: r, filename: r, loaded: true, exports: ex }; } catch (e) { } }
stub('../envguard', { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) });

const PG = require('../partnergrants');

const rows = [];
const ok = (name, cond, extra) => { rows.push(!!cond); console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond ? '' : '  ' + (extra === undefined ? '' : String(extra).slice(0, 140)))); };

console.log('== الصلاحية نفسها ==');
ok('«تليفونات العملاء» مش موجودة في قايمة الصلاحيات الحساسة', !('client_phones' in PG.SENSITIVE), Object.keys(PG.SENSITIVE).join(','));
ok('الصلاحيات التانية لسه موجودة', ['profits', 'salaries', 'custody', 'bank_accounts', 'export'].every((k) => k in PG.SENSITIVE), Object.keys(PG.SENSITIVE).join(','));

console.log('== محاولة فتح الأرقام بمنحة ==');
const grant = { sections: { clients: 'view', suppliers: 'view' }, sensitive: { client_phones: true }, fin_manage: 0, suspended: 0 };
const data = [{ type: 'عميل مباشر', code: 'CD-1', name: 'شركة أ', phone: '01000000001', phone2: '01000000002' }];
const out = PG.redact(['parties'], grant, data);
const r0 = Array.isArray(out) ? out[0] : out;
ok('الصف لسه راجع (المنحة بتسمح بشاشة العملاء)', !!r0 && r0.code === 'CD-1', JSON.stringify(out));
ok('phone اتمسح حتى مع client_phones:true', r0 && r0.phone === null, r0 && r0.phone);
ok('phone2 اتمسح حتى مع client_phones:true', r0 && r0.phone2 === null, r0 && r0.phone2);

console.log('== عميل باطن كمان ==');
const out2 = PG.redact(['parties'], grant, [{ type: 'عميل باطن', code: 'CD-2', phone: '01000000003' }]);
const r1 = Array.isArray(out2) ? out2[0] : out2;
ok('عميل باطن: الرقم اتمسح', r1 && r1.phone === null, r1 && r1.phone);

console.log('== مورد مش عميل: الرقم مش بيتلمس ==');
const out3 = PG.redact(['parties'], grant, [{ type: 'مورد', code: 'SP-1', phone: '01000000004' }]);
const r2 = Array.isArray(out3) ? out3[0] : out3;
ok('صف المورد بيرجع', !!r2 && r2.code === 'SP-1', JSON.stringify(out3));
ok('رقم المورد مش بيتمسح', r2 && r2.phone === '01000000004', r2 && r2.phone);

const fail = rows.filter((x) => !x).length;
console.log('\nالنتيجة: ' + (rows.length - fail) + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
