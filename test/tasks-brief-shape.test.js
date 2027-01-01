'use strict';
// 2026-12-19: الرد المختصر (brief=1) لازم يرجّع نفس أسماء الحقول ونفس أنواعها — يقلّل الأعمدة بس.
const path = require('path');
const ROOT = path.join(__dirname, '..');
const src = require('fs').readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const m = src.match(/const BK = \[([^\]]+)\]/);
let n = 0, bad = 0;
const t = (ok, msg) => { n++; if (!ok) { bad++; console.log('✗ ' + msg); } else console.log('  ✓ ' + msg); };
t(!!m, 'قايمة أعمدة الـbrief موجودة في server.js');
const BK = m ? m[1].split(',').map((x) => x.trim().replace(/^'|'$/g, '')).filter(Boolean) : [];
// الحقول اللي كارت البورد بيقراها — لازم تكون في الـbrief، وإلا الكارت بيعرض فراغ
const CARD = ['title', 'code', 'status', 'dept', 'assignee', 'created_by', 'priority', 'due', 'updated_at', 'proof_kind', 'review_state', 'proof_url', 'reject_reason', 'reviewer_name', 'proof_location', 'plan_steps', 'expected_proof'];
for (const k of CARD) t(BK.includes(k), 'الـbrief فيه «' + k + '» (كارت البورد بيقراه)');
// مفيش تحويل قيم في مسار الـbrief — نسخ مباشر o[k]=r[k]
t(/for \(const k of BK\) o\[k\] = r\[k\]/.test(src), 'الـbrief بينسخ القيمة زي ما هي (مفيش تحويل نوع)');
t(!/o\[k\] = String\(/.test(src), 'الـbrief مش بيحوّل القيم لنص — الأنواع زي الكامل');
console.log((bad ? '✗ ' : '✓ ') + (n - bad) + '/' + n);
process.exit(bad ? 1 : 0);
