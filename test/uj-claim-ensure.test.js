'use strict';
// test/uj-claim-ensure.test.js — 2026-12-22 · UJ-CLAIM-01 (مراجعة main)
// ensure() بيتنادى من الراوت نفسه (مش من الجوبات)، وبيعمل الجدول، وidempotent، ومبيمسحش بيانات.
const fs = require('node:fs');
const path = require('node:path');
const DIR = require('./_drill').mk('claimensure-');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };

const D = require('../db');
// 2026-12-23 (أمر-٢٤٩): القالب بقى مخطط كامل (٥٤٩ جدول) وفيه claims، فالافتراض
// «الجدول مش موجود قبل ensure» لازم يتحقق بجدول مش موجود فعلًا — بنمسحه من قاعدة الدريل
// (دريل معزول، مش برود) بدل ما نخلي ensure يبان كأنه بيشتغل على موجود.
try { D.db.exec('DROP TABLE IF EXISTS claims'); } catch (e) { }
const CS = require('../claimstore');
const has = () => { try { return !!D.db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='claims'").get(); } catch (e) { return false; } };

ok(!has(), 'الجدول مش موجود قبل ensure');
let threw = false; try { CS.ensure(); } catch (e) { threw = true; console.log('  ensure threw: ' + e.message); }
ok(!threw, 'ensure() اتنفذت من غير رمي');
ok(has(), "sqlite_master فيه صف claims");
threw = false; try { CS.ensure(); } catch (e) { threw = true; }
ok(!threw && has(), 'ensure() تاني مرة idempotent');

// بيانات تفضل موجودة بعد ensure تاني
const cols = (t) => new Set(D.db.prepare('PRAGMA table_info("' + t + '")').all().map((r) => r.name));
ok(cols('claims').has('party') && cols('claims').has('history'), 'أعمدة الجدول الأساسية موجودة', [...cols('claims')].slice(0, 6));
D.db.prepare("INSERT INTO claims(code,incident,date,party,amount,status,docs,history,created_at) VALUES('CLM-T1','IC-T1','2026-12-22','C-X',1000,'مفتوحة','[]','[]','2026-12-22')").run();
CS.ensure();
const n = Number(D.db.prepare("SELECT COUNT(*) c FROM claims WHERE code='CLM-T1'").get().c);
ok(n === 1, 'ensure() تاني مرة ممسحتش البيانات', n);

// الراوت بيضمن الجدول بنفسه (مش معتمد على جوب)
const P = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');
const i = P.indexOf("if (p[1] === 'claims' && _kindR === 'client'");
const blk = P.slice(i, i + 900);
ok(/require\('\.\/claimstore'\)\.ensure\(\)/.test(blk), 'الراوت بينادي ensure قبل الاستعلام');
ok(/sqlite_master WHERE type='table' AND name='claims'/.test(blk), 'الراوت بيتأكد إن الجدول موجود قبل ما يستعلم');

console.log('\n' + pass + ' ناجح، ' + fail + ' فاشل');
console.log('COUNTER ok=' + pass + ' bad=' + fail);
process.exit(fail ? 1 : 0);
