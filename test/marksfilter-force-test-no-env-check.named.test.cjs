'use strict';
// MARKSFILTER-FORCE-TEST-NO-ENV-CHECK — FORCE_TEST_FILTER=1 لوحده (كود مش على بيئة تيست) ما يشغّلش الفلتر. إصلاح 5e1873cb.
const N = require('./_named')('MARKSFILTER-FORCE-TEST-NO-ENV-CHECK');
const { DatabaseSync } = require('node:sqlite');
// شجرة كود من غير علامة بيئة التيست (زي برود): نسخة من الملفين في مجلد مؤقت
const code = N.fs.mkdtempSync(N.path.join(require('node:os').homedir(), '.dz-code-'));
process.on('exit', () => N.fs.rmSync(code, { recursive: true, force: true }));
for (const f of ['marksfilter.js', 'envguard.js']) N.fs.copyFileSync(N.path.join(N.ROOT, f), N.path.join(code, f));
process.env.FORCE_TEST_FILTER = '1';
const G = require(N.path.join(code, 'envguard.js'));
N.ok(G.envOfCode(code) !== 'test', 'تمهيد: مسار الكود مش بيئة تيست', String(G.envOfCode(code)));
const raw = new DatabaseSync(':memory:');
const D = { db: raw, isTestEnv: () => false, noTest: () => '' };
const f = require(N.path.join(code, 'marksfilter.js'))(D) || raw.__marksFilter;
const st = (D.marksFilterStats || f.stats)();
N.ok(st.on === false, 'الفلتر مقفول رغم المتغير', 'on=' + st.on);
N.done();
