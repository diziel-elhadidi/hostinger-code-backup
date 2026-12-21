'use strict';
// test/stages-sequence.test.js — الحكم على خريطة الحالة ← المرحلة (STATUS_STAGE) بالتسلسل مش بالرقم.
// قرار main 2026-12-20: الرقم في الملف مش دليل؛ التسلسل اللي المستخدم بيشوفه هو الدليل.
const path = require('node:path'); const fs = require('node:fs');
const DIR = process.env.STAGES_DIR || path.join(require('node:os').homedir(), '.dz-test-stages');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}
const SG = require('../stages');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const ORDER = ['جاري التنفيذ', 'تم التحميل', 'في الطريق', 'تم التسليم', 'مقفلة مالياً'];
const seq = ORDER.map((s) => SG.STATUS_STAGE[s]);
console.log('التسلسل: ' + ORDER.map((s, i) => s + '=' + seq[i]).join(' → '));
ok(seq.every((n) => Number.isFinite(n) && n >= SG.NUM.CREATE && n <= SG.NUM.END), 'كل المراحل أرقام صالحة في NUM', seq);
let mono = true; for (let i = 1; i < seq.length; i++) if (!(seq[i] > seq[i - 1])) mono = false;
ok(mono, 'التسلسل متزايد بصرامة — كل حالة مرحلة أبعد من اللي قبلها', seq);
ok(seq[seq.length - 1] === SG.NUM.END, '«مقفلة مالياً» = مرحلة الانتهاء ' + SG.NUM.END, seq[seq.length - 1]);
ok(SG.STATUS_STAGE['تم التسليم'] === SG.NUM.UNLOAD, '«تم التسليم» = مرحلة التسليم ' + SG.NUM.UNLOAD, SG.STATUS_STAGE['تم التسليم']);
let chainOk = true; for (const n of seq) { let c = n, guard = 0; while (c > 1 && guard++ < 30) c = SG.PREV[c] || 1; if (guard >= 30) chainOk = false; }
ok(chainOk, 'كل مرحلة في التسلسل ليها سلسلة PREV متصلة للبداية');
console.log('\n' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
