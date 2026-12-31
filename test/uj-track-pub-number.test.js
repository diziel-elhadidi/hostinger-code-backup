'use strict';
// ============================================================================
// test/uj-track-pub-number.test.js — UJ-TRACK-PUB
//   الباج: رقم التتبع اللي بيتسلّم للعميل كان بيرد ٤٠٤ على اللينك العام.
//   السبب: ensureTrackNo كان بيرجّع رقم العرض المقروء (YYMM-0001) على إنه رقم التتبع
//   العام، والـAPI بيقبل DZ + ١٠ بس.
//   الإصلاح: الرقم العام هو الـDZ بس، وبيتخزن على النقلة، ورقم العرض المقروء ما بيتلمسش.
// التشغيل: node test/uj-track-pub-number.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-ujtrackpub');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assert: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const PB = require('../pubtrack');

const t = D.now();
D.db.prepare('INSERT INTO parties(code,name,type,status,created_at) VALUES(?,?,?,?,?)').run('PT-1', 'عميل', 'عميل مباشر', 'نشط', t);
// عرض برقم تتبع مقروء زي اللي db.insert بيولّده (YYMM-0001) — ده اللي كان بياخد ٤٠٤
try { D.db.prepare('INSERT INTO offers(code,date,client,status,track_no,created_at) VALUES(?,?,?,?,?,?)').run('OF-1', t.slice(0, 10), 'PT-1', 'جديد', '2612-0001', t); } catch (e) { console.log('setup offers: ' + e.message); }
const cols = { code: 'OP-1', status: 'في الطريق', offer: 'OF-1', start_date: t.slice(0, 10), created_at: t };
const keys = Object.keys(cols);
D.db.prepare('INSERT INTO operations(' + keys.join(',') + ') VALUES(' + keys.map(() => '?').join(',') + ')').run(...keys.map((k) => cols[k]));
D.bump();

console.log('== UJ-TRACK-PUB: الرقم اللي بيتسلّم للعميل هو اللي اللينك بيقبله ==');
const no = PB.trackNoOf('OP-1');
ok('في رقم تتبع عام للنقلة', !!no, String(no));
ok('الرقم العام بصيغة DZ (اللي الـAPI بيقبلها)', PB.isPublicNo(no) === true, String(no));
ok('الرقم العام مش رقم العرض المقروء', String(no) !== '2612-0001', String(no));
ok('اللينك العام بيرد ببيانات مش ٤٠٤', !!PB.payload(no), 'payload=null');

console.log('== UJ-TRACK-PUB: رقم العرض المقروء ما بيتحوّلش لرقم عام بالغلط ==');
ok('رقم العرض المقروء مش لينك عام صالح', PB.byTrackNo('2612-0001') === null);
ok('رقم العرض المقروء لسه محفوظ زي ما هو (ما اتكتبش عليه)', String(D.db.prepare("SELECT track_no FROM offers WHERE code='OF-1'").get().track_no) === '2612-0001', String(D.db.prepare("SELECT track_no FROM offers WHERE code='OF-1'").get().track_no));
ok('الرقم العام متخزن على النقلة', String(D.db.prepare("SELECT track_no FROM operations WHERE code='OP-1'").get().track_no) === String(no));

console.log('== UJ-TRACK-PUB: الثبات ==');
ok('نفس النقلة بترجّع نفس الرقم في كل نداء', PB.trackNoOf('OP-1') === no && PB.ensureTrackNo('OP-1') === no);
ok('نقلة مش موجودة = مفيش رقم مخترع', PB.trackNoOf('OP-NONE') === '' || PB.trackNoOf('OP-NONE') === null, String(PB.trackNoOf('OP-NONE')));

console.log('== UJ-TRACK-PUB: الرقم الملغي يفضل ٤٠٤ ==');
const rv = PB.revoke(no, 'ops1');
ok('الإلغاء اشتغل على الرقم العام', rv.ok === true, JSON.stringify(rv));
ok('بعد الإلغاء اللينك بيرد ٤٠٤', PB.payload(no) === null);

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
