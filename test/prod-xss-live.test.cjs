'use strict';
// ============================================================================
// test/prod-xss-live.test.cjs — PROD-XSS-LIVE
//   العيب: bundle برود بيخدم innerHTML خام وdzSafeHtml = ٠ — الثغرة حية للمستخدمين.
//   الإصلاح: 928480e6 (كل innerHTML إما تفريغ أو جوّه dzSafeHtml/esc أو عليه SAFE مبرّر).
//   الدليل: على ddfbaf6e بيفشل، على 928480e6 بيعدي.
// ============================================================================
const { execFileSync } = require('node:child_process');
const fs = require('node:fs'); const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } else { pass++; console.log('✓ ' + l); } };
const ROOT = path.join(__dirname, '..');

// قاعدة الـlint نفسها موجودة
ok(fs.existsSync(path.join(ROOT, 'scripts', 'lint-innerhtml.js')), 'PROD-XSS-LIVE: قاعدة lint لـinnerHTML موجودة', null);

// dzSafeHtml معرّفة ومستخدمة في الواجهة (مش صفر)
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const safeDefs = (APP.match(/function\s+dzSafeHtml\s*\(/g) || []).length;
const safeUses = (APP.match(/dzSafeHtml\s*\(/g) || []).length;
ok(safeDefs >= 1, 'PROD-XSS-LIVE: dzSafeHtml معرّفة في app.js', safeDefs);
ok(safeUses > 0, 'PROD-XSS-LIVE: dzSafeHtml مستخدمة فعلًا (مش صفر استخدام)', safeUses);

// تشغيل الـlint على الواجهة — لازم يعدي
let out = '', code = 0;
try { out = execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'lint-innerhtml.js'), 'public/app.js'], { cwd: ROOT, encoding: 'utf8' }); }
catch (e) { code = e.status || 1; out = String((e.stdout || '') + (e.stderr || '')); }
ok(code === 0, 'PROD-XSS-LIVE: كل innerHTML في app.js إما تفريغ أو منظّف أو عليه SAFE مبرّر', out.split('\n').filter(Boolean).slice(0, 6));

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
