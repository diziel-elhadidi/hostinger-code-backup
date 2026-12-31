'use strict';
// test_DEF_DEPT353_V_UNDEFINED — compute.js: alerts() كانت بترمي ReferenceError: v is not defined
// بعد ما جداول dept_plans تتبني، لأن سطر const v كان ملزوق في تعليق على نفس سطر الـfor.
const path = require('node:path'); const fs = require('node:fs');
const DIR = require('./_drill').mk('dept353-');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } else { pass++; console.log('ok ' + l); } };
const D = require('../db'); const K = require('../compute');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'compute.js'), 'utf8');
D.db.exec('CREATE TABLE IF NOT EXISTS alert_seen(key TEXT, user_id INTEGER)');
const ADM = { id: 1, username: 'adm', role: 'admin', name: 'adm' };

// الكود: تعريف v مش جوه تعليق
const loopLine = SRC.split('\n').find((l) => l.includes('DP.pending(_plans')) || '';
ok(!/\/\/[^\n]*const v\s*=/.test(loopLine), 'تعريف v مش ملزوق في تعليق', loopLine.slice(0, 100));
ok(/const v = DP\.variance\(/.test(SRC), 'v متعرّف من DP.variance');

// السلوك: جدول خطط فيه فرق غير مفسّر ⇒ تنبيه، ومفيش كراش
D.db.exec('DROP TABLE IF EXISTS dept_plans');
D.db.exec('CREATE TABLE dept_plans(month TEXT, department TEXT, metric TEXT, target REAL, actual REAL, explained_at TEXT, explained_by TEXT, explain_note TEXT)');
D.db.prepare("INSERT INTO dept_plans(month,department,metric,target,actual) VALUES('2027-01','النقلات','نقلات مسلّمة',40,47)").run();
let threw = null, items = null;
try { items = K.alerts(ADM).items; } catch (e) { threw = e; }
ok(!threw, 'alerts() مابترميش ReferenceError', threw && threw.message);
const a = (items || []).find((x) => String(x.key).startsWith('dept:2027-01'));
ok(!!a, 'تنبيه خطة القسم ظهر', (items || []).map((x) => x.key).slice(0, 5));
ok(a && /فرق 7/.test(String(a.detail || '')), 'النص فيه الفرق', a && a.detail);

console.log('\n' + pass + ' pass · ' + fail + ' fail');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
