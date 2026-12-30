'use strict';
// test/uj-ci-02.test.cjs — بند UJ-CI-02: test/evidence-gate.test.sh كان موجود في الشجرة وبس، مش بيتشغل
// في أي مكان — يعني تغطية وهمية: بوابة الدليل «مغطاة» بتيست عمره ما اشتغل.
// التيست ده بيشغّل السكربت نفسه ويثبت إنه (أ) بيتشغل، (ب) بيعدي، (ج) الـCI بيناديه بمسار البوابة صريح.
const fs = require('node:fs'); const path = require('node:path'); const { spawnSync } = require('node:child_process');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const root = path.join(__dirname, '..');
const gate = path.join(root, 'ops-tools', 'evidence-gate.sh');
const test = path.join(root, 'test', 'evidence-gate.test.sh');
ok(fs.existsSync(gate), 'بوابة الدليل ops-tools/evidence-gate.sh موجودة');
ok(fs.existsSync(test), 'تيست البوابة test/evidence-gate.test.sh موجود');

// (أ) + (ب): السكربت بيتشغل فعلًا وبيعدي
const r = spawnSync('bash', [test, gate], { cwd: root, encoding: 'utf8', timeout: 120000 });
const out = (r.stdout || '') + (r.stderr || '');
ok(r.status === 0, 'السكربت بيشتغل وبيخرج ٠', 'rc=' + r.status + ' ' + out.split('\n').filter((l) => /FAIL|Error/.test(l)).slice(0, 2).join(' | '));
const m = /بوابة الدليل: (\d+) نجح، (\d+) فشل/.exec(out);
ok(!!m, 'السكربت بيطبع نتيجة عددية', m ? m[0] : out.slice(-120));
ok(m && Number(m[1]) >= 7 && Number(m[2]) === 0, 'النتيجة: ٧ نجح على الأقل و٠ فشل', m ? m[0] : '');
ok(/FAIL /.test(out) === false, 'مفيش سطر FAIL في المخرَج', '');

// (ج) الـCI بينادي السكربت بالمسار الصريح (الخطأ القديم: من غير وسيط → بيفشل قبل أي تيست)
const wf = fs.readFileSync(path.join(root, '.github', 'workflows', 'regression.yml'), 'utf8');
ok(/bash test\/evidence-gate\.test\.sh ops-tools\/evidence-gate\.sh/.test(wf), 'الـCI بينادي تيست البوابة وبيمرّر مسار البوابة صريح', '');
// والبوابة نفسها بتفشل على دليل ناقص — مش بتوافق على أي حاجة
const T = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'eg-'));
fs.writeFileSync(path.join(T, 'bad.txt'), 'SHA=abc1234\nFILES=3\nBY=agent\nAT=2026-12-18T09:00:00Z\n');
const bad = spawnSync('bash', [gate, 'abc1234', path.join(T, 'bad.txt')], { cwd: root, encoding: 'utf8' });
ok(bad.status === 1, 'دليل من غير TESTS بيفشل البوابة (rc=1)', 'rc=' + bad.status);
fs.rmSync(T, { recursive: true, force: true });

console.log('\n' + pass + ' pass · ' + fail + ' fail');
process.exit(fail ? 1 : 0);
