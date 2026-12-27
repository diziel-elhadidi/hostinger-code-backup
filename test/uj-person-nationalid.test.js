'use strict';
// TEST-FIXTURE-FILTER-OFF-1227 (قرار محمد ٢٧ ديسمبر، عبر main): التيست بيعمل صفوف is_test كفيكستشر،
// والفلتر شغال افتراضيًا زي برود — فلازم يتقفل جوه الملف ده بس عشان يقدر يقرا اللي عمله.
// الران كله بيفضل بفلتر شغال (run-all.js زي الأصل) — الإطفاء محلي على مستوى الملف.
process.env.FORCE_TEST_FILTER = '0';
// ============================================================================
// test/uj-person-nationalid.test.js — ٢٢ ديسمبر ٢٠٢٦
//   UJ-VR-06  الرقم القومي إجباري لكل شخص (سواق · طرف · وكيل) + تحقق 14 رقم + منع التكرار
//   UJ-VR-11  كيان واحد بأدوار متعددة: نفس الشخص (نفس الرقم القومي) سواق ومالك في نفس الوقت
//             من غير ما يتعمل مرتين — سجل واحد في persons وروابط أدوار في person_links
// التشغيل: node test/uj-person-nationalid.test.js
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-uj-nid-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require(path.join(ROOT, 'db'));
D.db.exec(`
CREATE TABLE IF NOT EXISTS persons ( code TEXT PRIMARY KEY, kind TEXT NOT NULL DEFAULT 'فرد', name TEXT NOT NULL, national_id TEXT, phone TEXT, email TEXT, address TEXT, commercial_reg TEXT, tax_no TEXT, responsible TEXT, notes TEXT, created_at TEXT, created_by TEXT );
CREATE TABLE IF NOT EXISTS person_links ( id INTEGER PRIMARY KEY AUTOINCREMENT, person_code TEXT NOT NULL, entity_type TEXT NOT NULL, entity_code TEXT NOT NULL, role TEXT, created_at TEXT NOT NULL, UNIQUE(entity_type, entity_code) );
`);
try { D.db.exec('ALTER TABLE agents ADD COLUMN national_id TEXT'); } catch (e) { }
const P = require(path.join(ROOT, 'persons'));

const NID_A = '29001011234567';
const NID_B = '28805239876543';

// ---------- UJ-VR-06: البوابة الصارمة ----------
let e1 = null;
try { P.enforceEntity('drivers', { name: 'سواق بدون رقم', phone: '0100' }, { strict: true }); } catch (e) { e1 = e; }
// أمر-180: الناقص بيرجع برسالة واضحة (422) مش 400 مبهم
ok(e1 && e1.code === 'NID_REQUIRED' && e1.status === 422, 'UJ-VR-06 · سواق بدون رقم قومي مرفوض برسالة واضحة (422)', e1 && e1.code + '/' + e1.status);
ok(e1 && /بطاقة الرقم القومي/.test(e1.message), 'أمر-180 · الرسالة بتسمّي الناقص: بطاقة الرقم القومي', e1 && e1.message);

let e2 = null;
try { P.enforceEntity('parties', { name: 'عميل برقم غلط', type: 'عميل مباشر', national_id: '12345' }, { strict: true }); } catch (e) { e2 = e; }
ok(e2 && e2.code === 'NID_INVALID' && e2.status === 422, 'UJ-VR-06 · رقم قومي مش 14 رقم مرفوض (422)', e2 && e2.code + '/' + e2.status);

let e3 = null;
try { P.enforceEntity('agents', { name: 'وكيل شركة', kind: 'شركة' }, { strict: true }); } catch (e) { e3 = e; }
ok(!e3, 'UJ-VR-06 · الشركة مستثناة من الرقم القومي', e3 && e3.code);

// ---------- أمر-180: الشركة مش شخص طبيعي ----------
// (أ) نوع فيه «شركة» مش مطابق حرفي لـ«شركة» — كان بيتعامل كفرد ويترفض
const okCo = P.enforceEntity('parties', { name: 'شركة النيل للنقل', type: 'شركة نقل', commercial_reg: 'CR-556677' }, { strict: true });
ok(!!okCo, 'أمر-180 · «شركة نقل» شركة (كانت بتترفض كفرد)');

// (ب) السجل التجاري مش ١٤ رقم — مايترفضش
let eCo = null;
try { P.enforceEntity('parties', { name: 'شركة النيل', type: 'شركة نقل', national_id: 'CR-556677' }, { strict: true }); } catch (e) { eCo = e; }
ok(!eCo, 'أمر-180 · السجل التجاري (CR-556677) مايترفضش عشان مش ١٤ رقم', eCo && (eCo.code + ': ' + eCo.message));

// (ج) شخص طبيعي من غير رقم قومي — 422 برسالة واضحة، مش 400
let eInd = null;
try { P.create({ name: 'شخص بدون بطاقة', kind: 'فرد' }, 'qa'); } catch (e) { eInd = e; }
ok(eInd && eInd.status === 422 && eInd.code === 'NID_REQUIRED' && /بطاقة الرقم القومي/.test(eInd.message), 'أمر-180 · الشخص الطبيعي من غير بطاقة: 422 + الرسالة بتسمّي الناقص', eInd && (eInd.code + '/' + eInd.status));

// (د) شركة بتتفتح بالسجل التجاري وبيتخزن
let coRow = null;
try { coRow = P.create({ name: 'شركة الدلتا', kind: 'شركة مقاولات', commercial_reg: 'CR-998877' }, 'qa'); } catch (e) { coRow = { err: e.message }; }
ok(coRow && coRow.code && coRow.commercial_reg === 'CR-998877', 'أمر-180 · شركة بسجل تجاري بتتفتح والسجل بيتخزن', coRow && (coRow.err || coRow.commercial_reg));

const okDriver = P.enforceEntity('drivers', { name: 'محمود علي', phone: '01000000000', national_id: NID_A }, { strict: true });
ok(okDriver && okDriver.national_id === NID_A, 'UJ-VR-06 · الرقم القومي بيتخزن منضّف (أرقام بس)', okDriver && okDriver.national_id);

// ---------- UJ-VR-11: نفس الشخص سواق ومالك ----------
const dCode = D.insert('drivers', { name: 'محمود علي', phone: '01000000000', national_id: NID_A, status: 'نشط' }, 'qa');
const pCode = D.insert('parties', { name: 'محمود علي', type: 'مالك فرد', phone: '01000000000', national_id: NID_A }, 'qa');
ok(!!dCode && !!pCode && dCode !== pCode, 'UJ-VR-11 · السواق والمالك كيانين منفصلين بالكود', JSON.stringify({ dCode, pCode }));

const persons = D.db.prepare('SELECT * FROM persons WHERE national_id=?').all(NID_A);
ok(persons.length === 1, 'UJ-VR-11 · شخص واحد بس في السجل لنفس الرقم القومي (مفيش تكرار)', persons.length);

const links = D.db.prepare("SELECT entity_type,role FROM person_links WHERE person_code=? ORDER BY entity_type").all(persons[0].code);
const roles = links.map((l) => l.entity_type + ':' + l.role).join(' | ');
ok(links.length === 2 && links.some((l) => l.entity_type === 'drivers') && links.some((l) => l.entity_type === 'parties'), 'UJ-VR-11 · الشخص مربوط بدورين (سواق + مالك) من نفس السجل', roles);

let e4 = null;
try { P.enforceEntity('drivers', { name: 'سواق تاني بنفس الرقم', national_id: NID_A }, { strict: true }); } catch (e) { e4 = e; }
ok(e4 && e4.code === 'NID_DUPLICATE', 'UJ-VR-11 · نفس الرقم القومي على سواق تاني مرفوض', e4 && e4.code);

// وكيل بنفس الشخص = دور تالت (الوكلاء بيتعملوا بـSQL مباشر في agent.js مش من الكاتب العام)
const aCode = 'AG-T1';
D.db.prepare('INSERT INTO agents(code,name,phone,status,national_id,created_at) VALUES(?,?,?,?,?,?)').run(aCode, 'محمود علي', '01000000000', 'نشط', NID_A, D.now());
P.linkAfterInsert('agents', aCode, { name: 'محمود علي', national_id: NID_A, kind: 'فرد' });
const links3 = D.db.prepare("SELECT entity_type FROM person_links WHERE person_code=?").all(persons[0].code).map((l) => l.entity_type);
ok(aCode && links3.includes('agents') && links3.length === 3, 'UJ-VR-11 · نفس الشخص وكيل كمان — سجل واحد وتلات أدوار', links3.join(','));

// ---------- الإصلاح: تقرير بدون كتابة ----------
const d2 = D.insert('drivers', { name: 'سواق قديم', national_id: NID_B, status: 'نشط' }, 'qa');
D.db.prepare("DELETE FROM person_links WHERE entity_type='drivers' AND entity_code=?").run(d2);
D.db.prepare("DELETE FROM persons WHERE national_id=?").run(NID_B);
const rep1 = P.repair({});
ok(rep1.apply === false && rep1.links_needed.some((x) => x === 'drivers:' + d2), 'UJ-VR-06 · الإصلاح في وضع التقرير بيلاقي الكيان اللي محتاج ربط', rep1.links_needed.join(','));
const still = D.db.prepare('SELECT COUNT(*) n FROM person_links WHERE entity_type=? AND entity_code=?').get('drivers', d2).n;
ok(still === 0, 'UJ-VR-06 · التقرير مابيكتبش حاجة');
const rep2 = P.repair({ apply: true });
const after = D.db.prepare('SELECT COUNT(*) n FROM person_links WHERE entity_type=? AND entity_code=?').get('drivers', d2).n;
ok(after === 1 && rep2.links_done.some((x) => x === 'drivers:' + d2), 'UJ-VR-06 · الإصلاح بـapply بيربط الكيان القائم', after);

// ---------- person_code على الحسابات ----------
D.db.prepare("INSERT INTO users(username,name,role,salt,hash,active,party,created_at) VALUES(?,?,?,?,?,1,?,?)").run('drv-acct', 'سواق بحساب', 'driver', 's', 'h', dCode, D.now());
const lk1 = P.onAccountCreated({ username: 'drv-acct', entity: 'drivers', entity_code: dCode, role: 'سائق' });
const pc1 = D.db.prepare('SELECT person_code FROM users WHERE username=?').get('drv-acct').person_code;
ok(lk1 && lk1.linked === true && pc1 === persons[0].code, 'UJ-VR-11 · حساب السواق بياخد person_code بتاع الشخص', JSON.stringify({ pc1, want: persons[0].code }));

D.db.prepare("INSERT INTO users(username,name,role,salt,hash,active,party,created_at) VALUES(?,?,?,?,?,1,?,?)").run('owner-acct', 'مالك بحساب', 'portal', 's', 'h', pCode, D.now());
const rep3 = P.repair({ apply: true });
const pc2 = D.db.prepare('SELECT person_code FROM users WHERE username=?').get('owner-acct').person_code;
ok(pc2 === persons[0].code && (rep3.person_code_set || 0) >= 1, 'UJ-VR-11 · الإصلاح بيعبّي person_code للحسابات القائمة', JSON.stringify({ pc2, set: rep3.person_code_set }));

const after2 = D.db.prepare("SELECT COUNT(*) n FROM users WHERE active=1 AND COALESCE(TRIM(person_code),'')=''").get().n;
ok(after2 === 0, 'UJ-VR-11 · مفيش حساب نشط فاضل من غير person_code', after2);

// ---------- الربط في المسارات الحقيقية ----------
const srv = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
ok(/require\('\.\/persons'\)\.enforceEntity\(e, out, \{ strict: true \}\)/.test(srv), 'UJ-VR-06 · بوابة الـAPI على إنشاء الكيانات صارمة');
const sfx = fs.readFileSync(path.join(ROOT, 'schemafix.js'), 'utf8');
ok(/add\("agents", "national_id", "TEXT"\)/.test(sfx), 'UJ-VR-06 · عمود national_id اتضاف للوكلاء');

try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
console.log('\n' + (fail ? 'FAILED' : 'OK') + ' — ✓' + pass + ' ✗' + fail);
process.exit(fail ? 1 : 0);
