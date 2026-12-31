'use strict';
// needs: empty-db
// test/ledger-test-party-label-1231.test.js — LEDGER-PARTY-CODE-MISSING (٢٠٠ من ٢٠٢ على برود)
// السبب المقيس: فلتر التيست بيشيل الأطراف التجريبية من خريطة parties وبيسيب حركاتها (is_test = 0)
//   ⇒ الشاشة كانت تكتب «كود غير موجود» وهي كذبة.
// القرار (main، ٣١ ديسمبر، «ب»): الحركة تفضل ظاهرة بلِيبل «طرف تجريبي (مستبعد)» — عرض بس، مش استبعاد.
//   node test/ledger-test-party-label-1231.test.js
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = process.env.DATA_DIR || path.join(os.homedir(), '.dz-test-ledgerlabel');
if (!process.env.DATA_DIR) { fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(path.join(DIR, '.drill'), ''); }
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
delete process.env.FORCE_TEST_FILTER;

function __stub(rel, ex) { try { const r = require.resolve(rel); require.cache[r] = { id: r, filename: r, loaded: true, exports: ex }; } catch (e) { } }
__stub('../envguard', { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true });
const D = require('../db');
const K = require('../compute');
const cols = (t) => new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map((r) => r.name));
const ins = (t, o) => { const have = cols(t); const k = Object.keys(o).filter((x) => have.has(x)); return D.db.prepare(`INSERT INTO "${t}" (${k.map((x) => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map((x) => o[x])); };

ok(D.testFilterOn() === true, 'فلتر التيست شغال في الاختبار (وإلا القياس مش بيقيس)', D.testFilterOn());
ins('parties', { code: 'CD-R1', name: 'عميل حقيقي', type: 'عميل مباشر', is_test: 0 });
ins('parties', { code: 'CD-T1', name: 'عميل تجريبي (عرض)', type: 'عميل مباشر', is_test: 1 });
ins('ledger', { code: 'TX-R1', type: 'تحصيل من عميل', party: 'CD-R1', net: 1000, currency: 'EGP', date: '2026-12-21', is_test: 0 });
ins('ledger', { code: 'TX-T1', type: 'تحصيل من عميل', party: 'CD-T1', net: 2000, currency: 'EGP', date: '2026-12-21', is_test: 0 });
ins('ledger', { code: 'TX-X1', type: 'تحصيل من عميل', party: 'CD-404', net: 3000, currency: 'EGP', date: '2026-12-21', is_test: 0 });

let c = null, err = null;
try { c = K.computeAll(); } catch (e) { err = e; }
ok(!err, 'computeAll عدّى', err && err.message);
const L = (c && c.R && c.R.ledger) || [];
const get = (code) => L.find((r) => r.code === code) || null;
ok(L.length === 3, 'التلات حركات ظاهرة كلها (التجريبية مش مستبعدة)', L.length);
const r1 = get('TX-R1'), t1 = get('TX-T1'), x1 = get('TX-X1');
ok(r1 && r1.party_name === 'عميل حقيقي', 'الطرف الحقيقي اسمه زي ما هو', r1 && r1.party_name);
ok(t1 && t1.party_name === 'طرف تجريبي (مستبعد)', 'الطرف التجريبي بيتكتب «طرف تجريبي (مستبعد)» مش «كود غير موجود»', t1 && t1.party_name);
ok(t1 && t1.party_test === 1, 'الحركة معلّمة party_test = 1 (الشاشة تقدر تعمل بانر)', t1 && t1.party_test);
ok(t1 && t1.party_type === 'عميل مباشر', 'نوع الطرف التجريبي بيوصل للشاشة', t1 && t1.party_type);
ok(x1 && x1.party_name === 'كود غير موجود', 'الكود اللي مش موجود فعلاً بيفضل «كود غير موجود»', x1 && x1.party_name);
ok(r1 && r1.party_test === 0, 'الطرف الحقيقي مش معلّم تيست', r1 && r1.party_test);

fs.rmSync(DIR, { recursive: true, force: true });
console.log(fail ? `\nFAILED — ✓${pass} ✗${fail}` : `\nOK — ✓${pass} ✗0`);
process.exit(fail ? 1 : 0);
