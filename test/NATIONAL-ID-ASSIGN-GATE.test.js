'use strict';
// test/NATIONAL-ID-ASSIGN-GATE.test.js — NATIONAL-ID-EXPOSURE (٣٠/١٢/٢٠٢٦)
// العيب: GET /api/assign-gate/check و/api/assign-gate/report كانوا بيرجّعوا الرقم القومي الخام
// (nid.nid + birth) لأي حد عنده drivers.view — يعني موظف التشغيل، مش الأدمن بس.
// الحل: نفس nidguard اللي /api/drivers بيستخدمه (كامل للأدمن/HR · مقنّع لغيره) على الراوتين.
// التشغيل: node test/NATIONAL-ID-ASSIGN-GATE.test.js
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'nidgate-'));
const NG = require('../nidguard');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS NID-GATE · ' + l); } else { fail++; console.log('FAIL NID-GATE · ' + l + (x !== undefined ? ' :: ' + String(x).slice(0, 120) : '')); } };

const RAW = '29012345678901';
const row = { code: 'DR-1', national_id: RAW };
const ops = { role: 'operations', username: 'qa.ops' };
const admin = { role: 'admin', username: 'boss' };

const mOps = NG.forDisplay(RAW, ops), mAdmin = NG.forDisplay(RAW, admin);
ok(mOps !== RAW, '١) موظف التشغيل مايشوفش الرقم القومي كامل', mOps);
ok(mOps.endsWith(RAW.slice(-4)), '٢) اللي بيتعرض آخر ٤ أرقام بس', mOps);
ok(mAdmin === RAW, '٣) الأدمن لسه بيشوف الرقم كامل (السياسة الحالية)', mAdmin);
ok(NG.shown(row, ops) !== RAW, '٤) shown() على صف السواق بيقنّع للتشغيل');

const SRC = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
ok(/_maskGateNid\(_agr2\.nid\)/.test(SRC), '٥) /api/assign-gate/check بيرجّع nid مقنّع', 'مفيش _maskGateNid(_agr2.nid)');
ok(/rows: \(Array\.isArray\(_agr && _agr\.rows\)/.test(SRC), '٦) /api/assign-gate/report بيقنّع كل صف', 'مفيش map على _agr.rows');
ok(!/nid: _agr2\.nid[,}]/.test(SRC), '٧) الرقم الخام مش راجع في راوت check', 'لسه فيه nid: _agr2.nid');
ok(!/return send\(res, 200, _agr\);/.test(SRC), '٨) راوت report مش بيرجّع report() زي ما هو', 'لسه بيرجّع _agr خام');
ok(/birth: full \? o\.birth : null/.test(SRC), '٩) تاريخ الميلاد بيتشال مع الرقم المقنّع');

console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
