'use strict';
// p12-jobs-disabled-env.test.js — بند الشيت TEST-JOBS-DISABLED-NEEDS-ENV-CHECK (P12)
// البند: hostinger-test.js بيقفل الجوبات لو DZ_STAGING_NO_JOBS=1 — محتاج تأكيد إن المتغير متظبط على التيست.
// التيست بيقيس الطرفين: الحارس موجود في السيرفر (٤ مواضع)، والران بيظبطه للعمليات اللي بيشغّلها ولا لأ.
// لو الران مابيظبطهوش، أي تيست بيقوم السيرفر بيشغّل بوتات تيليجرام وباك أب حقيقي أثناء القياس.
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 220) : '')); } };

const HT = fs.readFileSync(path.join(ROOT, 'hostinger-test.js'), 'utf8');
const guards = (HT.match(/process\.env\.DZ_STAGING_NO_JOBS !== '1'/g) || []).length;
ok(guards >= 4, '١) السيرفر بيقفل كل الجوبات على DZ_STAGING_NO_JOBS=1 — ' + guards + ' حارس', guards);
ok(/telegrambot/.test(HT) && /backup\(\)/.test(HT), '٢) الحارس بيغطي البوتات والباك أب (أخطر حاجتين)');

const RUNALL = fs.readFileSync(path.join(__dirname, 'run-all.js'), 'utf8');
const spawnLine = (RUNALL.match(/spawnSync\([^\n]*\)/) || [''])[0];
ok(/DATA_DIR/.test(spawnLine), '٣) الران بيظبط DATA_DIR للعملية اللي بيشغّلها');
ok(/DZ_STAGING_NO_JOBS/.test(spawnLine), '٤) الران بيظبط DZ_STAGING_NO_JOBS=1 كمان — دلوقتي مابيظبطهوش، فأي تيست بيقوم السيرفر ممكن يشغّل جوبات حقيقية', spawnLine.slice(0, 200));

const files = fs.readdirSync(__dirname).filter((f) => /\.(test|check)\.(js|cjs)$/.test(f));
const selfSet = files.filter((f) => { try { return /DZ_STAGING_NO_JOBS/.test(fs.readFileSync(path.join(__dirname, f), 'utf8')); } catch (e) { return false; } });
console.log('   تيستات بتظبط المتغير بنفسها: ' + selfSet.length + ' من ' + files.length + ' — ' + selfSet.slice(0, 5).join(', '));

console.log('\np12-jobs-disabled-env: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
