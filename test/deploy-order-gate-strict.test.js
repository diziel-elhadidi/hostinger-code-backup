'use strict';
// test/deploy-order-gate-strict.test.js — بوابة النشر: رقم + sha + باك أب + نطاق (٣٠ ديسمبر ٢٠٢٦)
//   node test/deploy-order-gate-strict.test.js
const { execFileSync } = require('node:child_process');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');

let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

const GATE = path.join(__dirname, '..', 'ops', 'order-gate.sh');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-'));
const ORDERS = path.join(dir, 'orders.txt'), SCOPES = path.join(dir, 'scopes.txt'), DLOG = path.join(dir, 'deploy-log.jsonl');
const SHA = 'a'.repeat(40), OTHER = 'b'.repeat(40), SCOPE = 'sh-1111';
fs.writeFileSync(ORDERS, `600|${'c'.repeat(40)}|2026-12-29T00:00:00Z|قديم\n601|${SHA}|2026-12-30T00:00:00Z|دفعة\n`);
fs.writeFileSync(SCOPES, `601|${SCOPE}\n`);

function run(env) {
  try {
    const out = execFileSync('bash', [GATE], { env: Object.assign({}, process.env, { ORDER_FILE: ORDERS, SCOPE_FILE: SCOPES, DEPLOY_LOG: DLOG }, env), encoding: 'utf8', stdio: 'pipe' });
    return { code: 0, out };
  } catch (e) { return { code: e.status, out: String(e.stdout || '') + String(e.stderr || '') }; }
}
const base = { DEPLOY_ORDER: '601', DEPLOY_SHA: SHA, SCOPE_HASH: SCOPE, BACKUP_VERIFIED: '1', BACKUP_VERIFIED_AT: '2026-12-30T01:00:00Z', WORK_STARTED_AT: '2026-12-30T02:00:00Z' };
const REF = 'DEPLOY_REFUSED_NO_MATCHING_APPROVAL';

let r = run(Object.assign({}, base));
ok(r.code === 0 && r.out.includes('ORDER_GATE_OK'), 'نشر مقبول: كل الفحوص عدّت', r);

r = run(Object.assign({}, base, { DEPLOY_ORDER: '' }));
ok(r.code === 1 && r.out.includes(REF), 'مرفوض: مفيش order_id', r.out.slice(0, 80));

r = run(Object.assign({}, base, { DEPLOY_SHA: OTHER }));
ok(r.code === 1 && r.out.includes(REF) && r.out.includes('≠'), 'مرفوض: sha المنشور ≠ sha الأمر', r.out.slice(0, 80));

r = run(Object.assign({}, base, { BACKUP_VERIFIED: '0' }));
ok(r.code === 1 && r.out.includes(REF), 'مرفوض: الباك أب مش متحقق', r.out.slice(0, 80));

r = run(Object.assign({}, base, { BACKUP_VERIFIED_AT: '2026-12-30T03:00:00Z' }));
ok(r.code === 1 && r.out.includes(REF) && r.out.includes('بعد بداية الشغل'), 'مرفوض: الباك أب بعد بداية الشغل الخطر', r.out.slice(0, 80));

r = run(Object.assign({}, base, { SCOPE_HASH: 'sh-9999' }));
ok(r.code === 1 && r.out.includes(REF) && r.out.includes('نطاق'), 'مرفوض: نطاق الدفعة مختلف', r.out.slice(0, 80));

r = run(Object.assign({}, base, { SCOPE_HASH: '' }));
ok(r.code === 1 && r.out.includes(REF), 'مرفوض: مفيش نطاق خالص', r.out.slice(0, 80));

// السجل: سطر لكل محاولة، وفيه deploy_id وverdict
const log = fs.readFileSync(DLOG, 'utf8').trim().split('\n').map(l => JSON.parse(l));
ok(log.length === 7, 'السجل فيه ٧ سطور (محاولة لكل حالة)', log.length);
ok(log[0].verdict === 'OK' && log[0].deploy_id && log[0].order_id === '601' && log[0].sha === SHA && log[0].scope_hash === SCOPE, 'سطر القبول فيه deploy_id/order/sha/scope', log[0]);
ok(log[0].backup_verified === true && log[0].backup_verified_at === '2026-12-30T01:00:00Z', 'سطر القبول فيه نتيجة تحقق الباك أب ووقته', log[0]);
ok(log.filter(x => x.verdict === 'REFUSED').length === 6, '٦ محاولات مرفوضة مسجلة', log.filter(x => x.verdict === 'REFUSED').length);
ok(log.every(x => x.deployed_at && x.reason), 'كل سطر فيه وقت وسبب', null);

console.log('\n' + (fail ? 'FAILED' : 'OK') + ' — ' + pass + ' ✓ / ' + fail + ' ✗ — DEPLOY-GATE-STRICT-1230');
process.exit(fail ? 1 : 0);
