'use strict';
// test_CUSTODY_OPEN_ON_DELIVERED_OP — نقلة «تم التسليم» وعهدتها لسه سارية ⇒ تنبيه للمالية والتشغيل.
// قبل الإصلاح التنبيه كان بيبص على «اتسوت في آخر ٧ أيام» بس، فالنقلة المتسلّمة كانت تعدّي بعهدة مفتوحة.
const path = require('node:path'); const fs = require('node:fs');
const DIR = require('./_drill').mk('custod-');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } else { pass++; console.log('ok ' + l); } };
const D = require('../db'); const K = require('../compute');
D.db.exec('CREATE TABLE IF NOT EXISTS alert_seen(key TEXT, user_id INTEGER)');
const FIN = { id: 1, username: 'acc1', role: 'accountant', name: 'acc1' };

const mkOp = (code, status, settled) => D.db.prepare("INSERT INTO operations(code,status,start_date,settled_at) VALUES(?,?,?,?)").run(code, status, '2026-12-20', settled || null);
const mkCust = (code, op, amount) => D.db.prepare("INSERT INTO custody(code,date,operation,side,amount,review,void) VALUES(?,?,?,?,?,?,?)").run(code, '2026-12-20', op, 'على السواق', amount, 'معتمد', 'لا');

// ١) نقلة متسلّمة من ٤٠ يوم (بره نافذة الـ٧) وعهدتها سارية ⇒ لازم تنبيه
mkOp('OP-CD-1', 'تم التسليم', null);
mkCust('CU-CD-1', 'OP-CD-1', 5000);
// ٢) نقلة متسلّمة وعهدتها ملغاة ⇒ مفيش تنبيه
mkOp('OP-CD-2', 'تم التسليم', null);
D.db.prepare("INSERT INTO custody(code,date,operation,side,amount,review,void) VALUES(?,?,?,?,?,?,?)").run('CU-CD-2', '2026-12-20', 'OP-CD-2', 'على السواق', 3000, 'معتمد', 'نعم');
// ٣) نقلة جارية وعهدتها سارية ⇒ مفيش تنبيه (الشغل لسه مفتوح)
mkOp('OP-CD-3', 'في الطريق', null);
mkCust('CU-CD-3', 'OP-CD-3', 4000);

const keys = K.alerts(FIN).items.map((a) => a.key);
ok(keys.some((k) => k === 'custopen:OP-CD-1'), 'نقلة متسلّمة بعهدة سارية ⇒ تنبيه', keys.filter((k) => k.startsWith('cust')).join(','));
ok(!keys.some((k) => k === 'custopen:OP-CD-2'), 'عهدة ملغاة ⇒ مفيش تنبيه');
ok(!keys.some((k) => k === 'custopen:OP-CD-3'), 'نقلة جارية ⇒ مفيش تنبيه');
const a = K.alerts(FIN).items.find((x) => x.key === 'custopen:OP-CD-1');
ok(a && /تم التسليم/.test(String(a.detail || '')) && /5,000/.test(String(a.detail || '')), 'النص بيقول الحالة والمبلغ', a && a.detail);

console.log('\n' + pass + ' pass · ' + fail + ' fail');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
