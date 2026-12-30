'use strict';
// ============================================================================
// test/gate-truth.test.js — ٢٣ ديسمبر ٢٠٢٦ (أمر main)
// بوابة النشر كانت بتفتح بمتغيّر بيئة: ops/deploy-guarded.sh بيسأل GATE_PASSED=1.
// الفحص ده يثبت إن الإثبات بقى ملف مكتوب من البوابة نفسها، وإن أي محاولة فتح بالإيد
// أو إثبات لـsha مختلف أو إثبات قديم = رفض.
//   node test/gate-truth.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { spawnSync } = require('node:child_process');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const ROOT = path.join(__dirname, '..');
const GP = path.join(ROOT, 'ops', 'gate-proof.sh');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-proof-'));
const PF = path.join(tmp, 'proof.json');
const run = (...a) => spawnSync('bash', [GP, ...a], { encoding: 'utf8', env: Object.assign({}, process.env, { GATE_PROOF_FILE: PF }) });

// ١) مفيش إثبات = رفض
const r1 = run('verify', 'aaa');
ok(r1.status !== 0, 'مفيش إثبات ⇒ رفض', r1.status);
ok(/GATE_PROOF_MISSING/.test(r1.stdout + r1.stderr), 'السبب مكتوب: GATE_PROOF_MISSING');

// ٢) إثبات pass لنفس الـsha = قبول
const w = run('write', 'aaa', 'pass', '{"run":"t"}');
ok(w.status === 0, 'كتابة الإثبات نجحت', w.stdout);
ok(fs.existsSync(PF), 'ملف الإثبات موجود');
const r2 = run('verify', 'aaa');
ok(r2.status === 0, 'إثبات مطابق ⇒ قبول', r2.stdout);

// ٣) sha مختلف = رفض
const r3 = run('verify', 'bbb');
ok(r3.status !== 0, 'sha مختلف ⇒ رفض', r3.status);
ok(/GATE_PROOF_SHA_MISMATCH/.test(r3.stdout + r3.stderr), 'السبب مكتوب: SHA_MISMATCH');

// ٤) نتيجة fail = رفض حتى لو الـsha مطابق
run('write', 'aaa', 'fail');
const r4 = run('verify', 'aaa');
ok(r4.status !== 0, 'نتيجة fail ⇒ رفض', r4.status);
ok(/GATE_PROOF_NOT_PASS/.test(r4.stdout + r4.stderr), 'السبب مكتوب: NOT_PASS');

// ٥) إثبات قديم = رفض
run('write', 'aaa', 'pass');
const old = JSON.parse(fs.readFileSync(PF, 'utf8'));
old.at = '2026-12-01T00:00:00Z';
fs.writeFileSync(PF, JSON.stringify(old));
const r5 = run('verify', 'aaa', '6');
ok(r5.status !== 0, 'إثبات أقدم من ٦ ساعات ⇒ رفض', r5.status);
ok(/GATE_PROOF_STALE/.test(r5.stdout + r5.stderr), 'السبب مكتوب: STALE');

// ٦) الربط في الغلاف: GATE_PASSED لوحده مابيفتحش — لازم verify
const DG = fs.readFileSync(path.join(ROOT, 'ops', 'deploy-guarded.sh'), 'utf8');
ok(/gate-proof\.sh" verify|PROOF_SCRIPT" verify/.test(DG), 'الغلاف بينادي verify');
ok(/DEPLOY_REFUSED_NO_PROOF/.test(DG), 'الغلاف بيرفض لما الإثبات ناقص');
ok(!/if \[ "\$\{GATE_PASSED:-0\}" != "1" \]; then\s*\n\s*GATE_SCRIPT[\s\S]{0,900}?\nfi\nTARGET=/.test(DG), 'مفيش مسار بيعدي للـTARGET من غير verify');
ok(DG.indexOf('DEPLOY_REFUSED_NO_PROOF') > DG.indexOf('GATE_PASSED'), 'التحقق من الإثبات بعد فرع GATE_PASSED (بيغطي الحالتين)');

// ٧) البوابة بتكتب الإثبات
const PG = fs.readFileSync(path.join(ROOT, 'scripts', 'predeploy-gate.sh'), 'utf8');
ok(/gate-proof\.sh" write .* pass/.test(PG), 'البوابة بتكتب إثبات pass');
ok(/gate-proof\.sh" write .* fail/.test(PG), 'البوابة بتكتب إثبات fail عند الفشل');

fs.rmSync(tmp, { recursive: true, force: true });
console.log('\nGATE-TRUTH: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
