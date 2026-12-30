'use strict';
// test/452-pod-gate.test.js — بند 452: تحصيل من عميل على نقلة من غير إثبات تسليم (POD) ممنوع.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-452');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}

const D = require('../db'); const PP = require('../payproof'); const K = require('../compute');
const db = D.db;
for (const c of ['entity', 'ref_code', 'kind']) { try { db.exec('ALTER TABLE attachments ADD COLUMN ' + c + ' TEXT'); } catch (e) {} }
db.exec("CREATE TABLE IF NOT EXISTS attachments (id INTEGER PRIMARY KEY AUTOINCREMENT, entity TEXT NOT NULL, ref_code TEXT NOT NULL, kind TEXT, name TEXT NOT NULL, mime TEXT, size INTEGER, stored TEXT NOT NULL DEFAULT '', note TEXT, created_at TEXT, created_by TEXT, is_test INTEGER DEFAULT 0)");

const row = { type: 'تحصيل من عميل', operation: 'OP-2026-0500', party: 'C-1', ref_no: '', code: 'L-1', method: 'تحويل بنكي' };

// ١) بدون POD → ممنوع
let r = PP.proofOf('ledger', row, false, { username: 'acc1', name: 'محاسب' });
ok(r && r.missing === true && r.need_pod === true, 'تحصيل على نقلة بدون POD → ممنوع', JSON.stringify(r));
ok(String(r.msg || '').includes('إثبات تسليم'), 'الرسالة بتشرح السبب (إثبات تسليم)', r.msg);

// ٢) مع POD مرفوع → يعدي
db.prepare("INSERT INTO attachments(entity,ref_code,kind,name,stored) VALUES('operations','OP-2026-0500',?,'pod.pdf','x')").run(K.POD_KIND);
ok(PP.hasPod('OP-2026-0500') === true, 'الـPOD اتسجل على النقلة');
r = PP.proofOf('ledger', Object.assign({}, row, { ref_no: 'TRX-900' }), false, { username: 'acc1' });
ok(!r.missing, 'مع POD + رقم مرجع → بيعدي', JSON.stringify(r));
ok(r.patch && r.patch.pay_proof === 'مرجع', 'الإثبات المسجل = مرجع', JSON.stringify(r.patch));

// ٣) تحصيل من غير نقلة (دفعة عامة) → مش محتاج POD
r = PP.proofOf('ledger', Object.assign({}, row, { operation: '', ref_no: 'TRX-901' }), false, { username: 'acc1' });
ok(!r.missing && r.patch.pay_proof === 'مرجع', 'تحصيل من غير نقلة مش محتاج POD', JSON.stringify(r));

// ٤) تحصيل على نقلة تانية من غير POD → ممنوع برضه
r = PP.proofOf('ledger', Object.assign({}, row, { operation: 'OP-2026-0999', ref_no: 'TRX-902' }), false, { username: 'acc1' });
ok(r.missing === true && r.need_pod === true, 'POD على نقلة تانية مش بيفتح غيرها', JSON.stringify(r));

console.log('\n452: ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
