'use strict';
// test/uj-it-1.test.cjs — بند UJ-IT-1 «السيرفرات والاستضافة».
//
// الإثبات: تخطيط الاستضافة مصدر واحد (envguard للمسارات + hosting.json للباقي)،
// الكود بيعرف بيئته من مكانه مش من متغير، مفيش افتراض لبرود، والفحص بيمسك كل انحراف
// (إصدار Node · مجلد بيانات · مفاتيح مفتوحة · مساحة · نسخ · منطقة زمنية · بورت).
//   node test/uj-it-1.test.cjs
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const H = require('../hosting');
const EG = require('../envguard');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const chk = (r, name) => (r.checks.find((c) => c.name === name) || { ok: null });

// ١) الملف موجود وصالح، والسيرفر معلن
const spec = H.spec();
ok(!!(spec && spec.host && spec.environments), 'UJ-IT-1: hosting.json موجود وصالح');
ok(!!(spec.host.node_min && spec.host.timezone && spec.host.http_port_default), 'UJ-IT-1: السيرفر معلن (إصدار Node · المنطقة الزمنية · البورت)', JSON.stringify(spec.host).slice(0, 140));
ok(Array.isArray(spec.host.services) && spec.host.services.length > 0, 'UJ-IT-1: الخدمات اللي بتشتغل على السيرفر معلنة', (spec.host.services || []).join(','));

// ٢) تغطية كاملة في الاتجاهين: كل بيئة في الحارس موصوفة، وكل بيئة موصوفة لها جذر
const inv = H.inventory();
ok(inv.problems.length === 0, 'UJ-IT-1: مفيش بيئة ناقصة الوصف في أي اتجاه', inv.problems.join(' · '));
ok(Object.keys(inv.environments).length === Object.keys(EG.ROOTS).length, 'UJ-IT-1: عدد البيئات الموصوفة = عدد بيئات الحارس', Object.keys(inv.environments).length + ' / ' + Object.keys(EG.ROOTS).length);

// ٣) المسارات مصدرها الحارس نفسه — مش نسخة تانية
for (const name of Object.keys(EG.ROOTS)) {
  const e = inv.environments[name] || {};
  ok(e.dataDir === EG.ROOTS[name], 'UJ-IT-1: مجلد بيانات «' + name + '» جاي من الحارس حرفيًا', e.dataDir);
}

// ٤) hosting.json مفيهوش مسارات تشغيل مكررة ومفيهوش أسرار
const specTxt = fs.readFileSync(path.join(ROOT, 'hosting.json'), 'utf8');
ok(!/ops-data/.test(specTxt), 'UJ-IT-1: مفيش مجلد بيانات مكتوب في hosting.json (الحارس هو المرجع)');
ok(!/\/domains\//.test(specTxt), 'UJ-IT-1: مفيش مسار تطبيق مكتوب في hosting.json');
ok(!/ghp_|sk_live_|PRIVATE KEY|password/i.test(specTxt), 'UJ-IT-1: hosting.json مفيهوش أسرار');

// ٥) البيئة بتتحدد من مكان الكود — ومفيش افتراض لبيئة
ok(H.envOfCodePath('/home/u203575446/domains/test.diziel.app/hbuilds/x/nodejs') === 'test', 'UJ-IT-1: كود التيست بيتعرف عليه test');
ok(H.envOfCodePath('/home/u203575446/domains/dashboard.diziel.app/hbuilds/x/nodejs') === 'dashboard', 'UJ-IT-1: كود اللوحة بيتعرف عليه dashboard');
ok(H.envOfCodePath('/home/u203575446/domains/ops.diziel.app/hbuilds/x/nodejs') === 'prod', 'UJ-IT-1: كود ops بيتعرف عليه prod');
ok(H.envOfCodePath('/tmp/somewhere/else') === null, 'UJ-IT-1: مسار مجهول = مفيش بيئة (مش برود افتراضي)');

// ٦) قاعدة مجلد البيانات في الكود = المسار المعلن للحارس
ok(H.dataDirForCodePath('/home/u203575446/domains/test.diziel.app/hbuilds/1/nodejs') === EG.ROOTS.test, 'UJ-IT-1: قاعدة hostinger.js بتحسب نفس مجلد بيانات التيست', H.dataDirForCodePath('/home/u203575446/domains/test.diziel.app/hbuilds/1/nodejs'));
ok(H.dataDirForCodePath('/tmp/x') === null, 'UJ-IT-1: بره domains = مفيش قاعدة (مش تخمين)');
const rule = H.verify({ env: 'test', codeDir: '/home/u203575446/domains/test.diziel.app/hbuilds/1/nodejs', target: { dataDir: EG.ROOTS.test } });
ok(chk(rule, 'قاعدة مجلد البيانات').ok === true, 'UJ-IT-1: الفحص بيثبت تطابق قاعدة الكود مع التخطيط', JSON.stringify(chk(rule, 'قاعدة مجلد البيانات')));

// ٧) سيرفر سليم → الفحص ينجح
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'uj-it-1-'));
const dataDir = path.join(tmp, 'ops-data'); fs.mkdirSync(dataDir);
const keysDir = path.join(dataDir, 'keys'); fs.mkdirSync(keysDir, { mode: 0o700 }); fs.chmodSync(keysDir, 0o700);
fs.writeFileSync(path.join(keysDir, 'diziel_secret.env'), 'DIZIEL_SECRET_KEY=x\n', { mode: 0o600 });
fs.chmodSync(path.join(keysDir, 'diziel_secret.env'), 0o600);
const good = () => ({ env: 'test', codeDir: tmp, target: { dataDir }, keysDir, nodeVersion: '22.13.0', freeMb: 5000, tz: 'Africa/Cairo', port: 3000 });
const rGood = H.verify(good());
ok(rGood.ok === true, 'UJ-IT-1: الفحص بينجح على سيرفر مطابق للتخطيط', rGood.problems.join(' · '));
ok(rGood.onHost === true && rGood.env === 'test', 'UJ-IT-1: الفحص بيعرف البيئة اللي هو فيها', rGood.env);

// ٨) وكل انحراف بيفشل صريح
const rNode = H.verify(Object.assign(good(), { nodeVersion: '18.19.0' }));
ok(rNode.ok === false && chk(rNode, 'إصدار Node').ok === false, 'UJ-IT-1: إصدار Node أقدم من المعلن = فشل', rNode.problems[0]);
const rDir = H.verify(Object.assign(good(), { target: { dataDir: path.join(tmp, 'nope') } }));
ok(rDir.ok === false && chk(rDir, 'مجلد البيانات').ok === false, 'UJ-IT-1: مجلد بيانات مش موجود = فشل');
fs.chmodSync(keysDir, 0o777);
const rKeys = H.verify(good());
ok(rKeys.ok === false && chk(rKeys, 'مجلد المفاتيح').ok === false, 'UJ-IT-1: مجلد مفاتيح مفتوح للتانيين = فشل', JSON.stringify(chk(rKeys, 'مجلد المفاتيح')));
fs.chmodSync(keysDir, 0o700);
fs.chmodSync(path.join(keysDir, 'diziel_secret.env'), 0o644);
const rKeyFile = H.verify(good());
ok(rKeyFile.ok === false && chk(rKeyFile, 'ملفات المفاتيح').ok === false, 'UJ-IT-1: ملف مفتاح مقروء للتانيين = فشل');
fs.chmodSync(path.join(keysDir, 'diziel_secret.env'), 0o600);
const rDisk = H.verify(Object.assign(good(), { freeMb: 10 }));
ok(rDisk.ok === false && chk(rDisk, 'مساحة القرص').ok === false, 'UJ-IT-1: مساحة أقل من الحد = فشل');
const rTz = H.verify(Object.assign(good(), { tz: 'UTC' }));
ok(rTz.ok === false && chk(rTz, 'المنطقة الزمنية').ok === false, 'UJ-IT-1: منطقة زمنية غلط على السيرفر = فشل');
const rBk = H.verify(Object.assign(good(), { backupsDir: path.join(tmp, 'no-backups') }));
ok(rBk.ok === false && chk(rBk, 'مجلد النسخ الاحتياطية').ok === false, 'UJ-IT-1: مجلد نسخ احتياطية مش موجود = فشل');
const rNoHost = H.verify({ requireHost: true, codeDir: path.join(tmp, 'code') });
ok(rNoHost.ok === false && rNoHost.onHost === false, 'UJ-IT-1: مفيش بيئة معروفة + requireHost = فشل، مش افتراض برود', rNoHost.problems[0]);

// ٩) تخطيط غلط = رفض صريح (مسارات مكتوبة في hosting.json)
const badSpec = JSON.parse(specTxt);
badSpec.environments.test.data_dir = '/home/u203575446/domains/test.diziel.app/ops-data';
let refused = null;
try { H.validate(badSpec).length && (refused = H.validate(badSpec)); } catch (e) { refused = [String(e.message)]; }
ok(!!refused && refused.join(' ').includes('envguard'), 'UJ-IT-1: مسار مكتوب في hosting.json بيترفض صريح', (refused || []).join(' · ').slice(0, 120));

// ١٠) الأداة اللي بيلعبها الـops بترجع كود خروج مفهوم
const cli = path.join(ROOT, 'ops', 'hosting-check.js');
ok(fs.existsSync(cli), 'UJ-IT-1: أداة الفحص ops/hosting-check.js موجودة');
const r1 = spawnSync(process.execPath, [cli, '--json'], { encoding: 'utf8', timeout: 30000 });
ok(r1.status === 0 || r1.status === 1, 'UJ-IT-1: الأداة بترجع 0/1 (نجاح/فشل) مش انهيار', 'rc=' + r1.status + ' ' + String(r1.stderr || '').slice(0, 140));
const r2 = spawnSync(process.execPath, [cli, '--require-host'], { encoding: 'utf8', timeout: 30000 });
ok(r2.status !== 0, 'UJ-IT-1: الأداة بترفض الشغل من غير بيئة معروفة (--require-host)', 'rc=' + r2.status);

fs.rmSync(tmp, { recursive: true, force: true });
console.log('\nuj-it-1: ' + pass + ' pass · ' + fail + ' fail');
process.exit(fail ? 1 : 0);
