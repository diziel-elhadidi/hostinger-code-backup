'use strict';
// uj-vr-06-sharp.test.js — UJ-VR-06 «الرقم القومي وربطه بالحساب»
// الرقم القومي حقل هوية على الطرف/السائق: بيتوحّد شكله قبل الحفظ، وتكراره على حساب تاني بيترفض.
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const DIR = path.join(os.homedir(), '.dz-test-vr06-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
const I = require(path.join(ROOT, 'identity'));
const bad = (m) => { const e = new Error(m); e.status = 400; throw e; };

// ١) الرقم القومي قاعدة هوية على الطرف وعلى السائق
const rules = (e) => (I.RULES[e] || []).map((r) => r.fields.join(','));
ok(rules('parties').includes('national_id'), 'الرقم القومي حقل هوية على الطرف', rules('parties'));
ok(rules('drivers').includes('national_id'), 'والرقم القومي حقل هوية على السائق', rules('drivers'));

// ٢) توحيد الشكل قبل الحفظ
const out = { national_id: ' 290 0101 2345 678 ' };
I.canonize('drivers', out);
ok(out.national_id === '29001012345678', 'الرقم القومي بيتشال منه المسافات قبل الحفظ', out.national_id);
ok(I.canonPhone('+20 100 000 0000') === '01000000000', 'والتليفون بيتوحّد لصيغة ٠١…', I.canonPhone('+20 100 000 0000'));

// ٣) نفس الرقم القومي على حساب تاني = مرفوض
let dup = null;
try { I.check('parties', { national_id: '29001012345678' }, null, { R: { parties: [{ code: 'P-9', name: 'طرف موجود', national_id: '290 0101 2345 678' }] } }, bad); } catch (e) { dup = e; }
ok(dup && /الرقم القومي/.test(dup.message) && /P-9/.test(dup.message), 'رقم قومي مسجّل على P-9 بيرفض حساب جديد', dup && dup.message);

// ٤) نفس التليفون بصيغة مختلفة = نفس الرقم
let dupPhone = null;
try { I.check('drivers', { phone: '01000000000' }, null, { R: { drivers: [{ code: 'D-1', phone: '+201000000000' }] } }, bad); } catch (e) { dupPhone = e; }
ok(dupPhone && /D-1/.test(dupPhone.message), 'تليفون مكتوب بصيغة تانية بيتقارن صح ويكشف التكرار', dupPhone && dupPhone.message);

// ٥) تعديل السجل نفسه مش تكرار
let self = null;
try { I.check('parties', { national_id: '29001012345678' }, { code: 'P-9', national_id: '29001012345678' }, { R: { parties: [{ code: 'P-9', national_id: '29001012345678' }] } }, bad); } catch (e) { self = e; }
ok(self === null, 'تعديل نفس السجل بنفس الرقم مش تكرار', self && self.message);

// ٦) رقم فاضي/غريب مالوش حكم تكرار
let emptyOk = null;
try { I.check('parties', { national_id: '' }, null, { R: { parties: [{ code: 'P-9', national_id: '29001012345678' }] } }, bad); } catch (e) { emptyOk = e; }
ok(emptyOk === null, 'حقل فاضي مش بيكسر الحفظ', emptyOk && emptyOk.message);

console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);

