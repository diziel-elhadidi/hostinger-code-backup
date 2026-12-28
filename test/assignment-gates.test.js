'use strict';
// test/assignment-gates.test.js — ترتيب بوابات الإسناد: عميل ← مالك ← تسوية.
// البند: إثبات رقم ٣ (٢٨ ديسمبر ٢٠٢٦). التيست بيشتغل على قاعدة مؤقتة، مش على أي بيانات حقيقية.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-gates-'));
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';
fs.writeFileSync(path.join(DIR, '.drill'), '');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const code = (e) => (e && (e.code || e.status)) || null;

const D = require('../db');
const AG = require('../assignmentgates');

// عملية بسيطة على عربية طرف تالت (الحالة اللي البوابات بتتحقق فيها)
const OP = 'OP-GATES-1';
D.db.prepare("INSERT OR REPLACE INTO operations(code, status, truck, driver, price_mode) VALUES(?,?,?,?,?)").run(OP, 'جاري التنفيذ', 'TR-1', 'DR-1', 'بانتظار');
const row = () => D.db.prepare('SELECT * FROM operations WHERE code=?').get(OP);

// ١) القفز فوق بوابة العميل: المالك الأول = ٤٠٩ وباسم البوابة الناقصة
let e1 = null; try { AG.need(row(), 'owner'); } catch (e) { e1 = e; }
ok(!!e1 && e1.status === 409, 'موافقة المالك قبل العميل بترد ٤٠٩', code(e1));
ok(!!e1 && e1.missing === 'client', 'الرسالة بتسمّي البوابة الناقصة: العميل', e1 && e1.missing);

// ٢) التسوية قبل الاتنين = ٤٠٩ برضه
let e2 = null; try { AG.need(row(), 'settle'); } catch (e) { e2 = e; }
ok(!!e2 && e2.status === 409 && e2.missing === 'client', 'التسوية قبل أي بوابة بترد ٤٠٩ على العميل', e2 && e2.missing);

// ٣) الترتيب الصح: عميل ثم مالك ثم تسوية
AG.pass(row(), 'client', 'qa.client');
ok(!!row().gates_passed && JSON.parse(row().gates_passed).client, 'بوابة العميل اتسجلت بالوقت والفاعل');
ok(row().gates_seq === 'client', 'تسلسل البوابات = client', row().gates_seq);

let e3 = null; try { AG.need(row(), 'settle'); } catch (e) { e3 = e; }
ok(!!e3 && e3.missing === 'owner', 'بعد العميل، التسوية لسه بترد ٤٠٩ على المالك', e3 && e3.missing);

AG.pass(row(), 'owner', 'qa.owner');
ok(row().gates_seq === 'client>owner', 'تسلسل البوابات = client>owner', row().gates_seq);

AG.pass(row(), 'settle', 'qa.settle');
ok(row().gates_seq === 'client>owner>settle', 'تسلسل البوابات = client>owner>settle', row().gates_seq);
ok(!!row().gates_passed && JSON.parse(row().gates_passed).settle, 'بوابة التسوية اتسجلت');

// ٤) العرض: كل بوابة وحالتها
const v = AG.view(row());
ok(v.length === 3 && v.every((x) => x.passed), 'view بيرجّع التلاتة متسجلين', v.map((x) => x.gate).join(','));

// ٥) بوابة غير معروفة = ٤٠٠
let e4 = null; try { AG.need(row(), 'unknown'); } catch (e) { e4 = e; }
ok(!!e4 && e4.status === 400, 'بوابة غير معروفة بترد ٤٠٠', code(e4));

console.log('\n' + pass + ' ناجح · ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
