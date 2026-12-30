'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), { execFileSync } = require('child_process');
const ROOT = path.join(__dirname, '..');
const D = require('./_drill').mk('mcpkey');   // 2026-12-19: نفس قاعدة الدريل — يشتغل في الـCI كمان
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' :: ' + x : '')); } };
fs.rmSync(D, { recursive: true, force: true });
fs.mkdirSync(D, { recursive: true });
fs.writeFileSync(path.join(D, '.drill'), '');
// 2026-12-18 (أمر main): لو مفيش قاعدة مصدر (زي الـCI) — skip واضح بدل ENOENT.
const SRC_DB = process.env.DZ_SRC_DB || path.join(ROOT, '..', 'ops-data', 'app.db');   // 2026-12-19: مسار الـCI
if (!fs.existsSync(SRC_DB)) { console.log('FAIL(بيئة): no source db — ' + SRC_DB); process.exit(1); }
fs.copyFileSync(SRC_DB, path.join(D, 'app.db'));
process.env.DATA_DIR = D;
const M = require(path.join(ROOT, 'mcp'));
const fp1 = M.ensureKey();
ok('المفتاح بيتكتب على القرص', fs.existsSync(path.join(D, 'mcp.key')));
ok('البصمة 16 hex', /^[0-9a-f]{16}$/.test(fp1), fp1);
const fp2 = M.ensureKey();
ok('نداء تاني = نفس البصمة', fp1 === fp2);
const script = 'process.env.DATA_DIR=' + JSON.stringify(D) + ';const M=require(' + JSON.stringify(path.join(ROOT, 'mcp')) + ');console.log(M.ensureKey());';
const grab = (out) => (out.split('\n').map((l) => l.trim()).filter((l) => /^[0-9a-f]{16}$/.test(l))[0] || '');
const fp3 = grab(execFileSync(process.execPath, ['-e', script], { encoding: 'utf8' }));
ok('عمليتان منفصلتان = نفس البصمة', fp1 === fp3, fp1 + ' vs ' + fp3);
fs.unlinkSync(path.join(D, 'mcp.key'));
const fp4 = grab(execFileSync(process.execPath, ['-e', script], { encoding: 'utf8' }));
ok('بعد الحذف = بصمة مختلفة', fp4 !== fp1);
fs.rmSync(D, { recursive: true, force: true });
console.log('mcp key: ' + pass + ' pass, ' + fail + ' fail');
process.exit(fail ? 1 : 0);
