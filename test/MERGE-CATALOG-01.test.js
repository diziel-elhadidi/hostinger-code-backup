'use strict';
// ============================================================================
// P40 · MERGE-CATALOG-01 — قاعدة دمج القاموس
// i18n/catalog.json و public/i18n-en.js مايتاخدوش من فرع جانبي أبدًا.
// العلامة اللي بتمسك: القاموس نزل من ١٨٤٥٠ لـ٥٨٦ مفتاح في كوميت واحد.
//   node test/MERGE-CATALOG-01.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync, spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (a, b, x) => { const c = typeof a === 'boolean' ? a : b; const n = typeof a === 'boolean' ? b : a; if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };

const guard = require(path.join(ROOT, 'scripts', 'i18n-merge-guard.js'));
const GA = fs.readFileSync(path.join(ROOT, '.gitattributes'), 'utf8');

// ١-٢) القاعدة مكتوبة في .gitattributes
ok(/^i18n\/catalog\.json\s+merge=binary$/m.test(GA), '١) .gitattributes: i18n/catalog.json merge=binary');
ok(/^public\/i18n-en\.js\s+merge=binary/m.test(GA), '٢) .gitattributes: public/i18n-en.js merge=binary (متولّد)');

// ٣-٤) git نفسه بيطبّقها (مش نص في ملف بس)
let attr = '';
try { attr = execFileSync('git', ['check-attr', 'merge', 'linguist-generated', '--', 'i18n/catalog.json', 'public/i18n-en.js'], { cwd: ROOT }).toString(); } catch (e) { attr = 'ERR ' + e.message; }
ok(/i18n\/catalog\.json: merge: binary/.test(attr), '٣) git شايف catalog.json merge=binary', attr.slice(0, 120));
ok(/public\/i18n-en\.js: merge: binary/.test(attr) && /linguist-generated: set/.test(attr), '٤) git شايف i18n-en.js merge=binary + متولّد', attr.slice(0, 160));

// ٥-٧) منطق المقارنة
const cat = (ks) => ({ entries: Object.fromEntries(ks.map((k) => [k, { ar: 'x', en: 'y' }])) });
const r1 = guard.compare(cat(['a', 'b', 'c']), cat(['a', 'c']));
ok(r1.lost.length === 1 && r1.lost[0] === 'b' && r1.oldCount === 3 && r1.newCount === 2, '٥) مفتاح ضاع ⇒ الحارس بيقول عليه', JSON.stringify(r1));
const r2 = guard.compare(cat(['a', 'b']), cat(['a', 'b', 'z']));
ok(r2.lost.length === 0 && r2.added.length === 1, '٦) الزيادة مسموحة — مش ضياع', JSON.stringify(r2));
const r3 = guard.compare(cat(['a', 'b']), cat(['a', 'b']));
ok(r3.lost.length === 0 && r3.added.length === 0, '٧) نفس القاموس ⇒ ولا حاجة', JSON.stringify(r3));

// ٨) الحارس end-to-end على ريبو مؤقت: بيخرج ١ لما مفتاح يضيع، و٠ لما مفيش ضياع
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'i18nguard-'));
let e2e = '';
try {
  execFileSync('git', ['init', '-q'], { cwd: tmp });
  execFileSync('git', ['config', 'user.email', 't@t'], { cwd: tmp });
  execFileSync('git', ['config', 'user.name', 't'], { cwd: tmp });
  fs.mkdirSync(path.join(tmp, 'i18n'), { recursive: true });
  const writeCat = (ks) => fs.writeFileSync(path.join(tmp, 'i18n', 'catalog.json'), JSON.stringify(cat(ks), null, 1));
  writeCat(['k1', 'k2', 'k3']);
  execFileSync('git', ['add', '-A'], { cwd: tmp });
  execFileSync('git', ['commit', '-qm', 'base'], { cwd: tmp });
  const runG = () => spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'i18n-merge-guard.js'), '--base', 'HEAD'], { cwd: tmp, env: { ...process.env, I18N_GUARD_ROOT: tmp }, encoding: 'utf8' });
  writeCat(['k1']);   // نسخة العمل نزلت لـk1 بس ⇒ ضاع ٢
  const shrunk = runG();
  writeCat(['k1', 'k2', 'k3', 'k4']);   // رجّع التلاتة وزوّد واحد
  const grown = runG();
  e2e = 'shrunk=' + shrunk.status + ' grown=' + grown.status + ' out=' + String(shrunk.stdout).slice(0, 80);
  ok(shrunk.status === 1, '٨) الحارس بيرفض (exit ١) لما القاموس ينزل من ٣ لـ١ مفتاح', e2e);
  ok(grown.status === 0, '٩) وبيمر (exit ٠) لما المفاتيح كلها موجودة وزيادة', String(grown.stdout).slice(0, 90));
} catch (e) { fail += 2; console.log('✗ ٨-٩) استثناء في الريبو المؤقت: ' + e.message); }
finally { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) { } }

// ١٠) القاموس الحالي مش أصغر من العتبة اللي بتمنع الكارثة (١٨٤٥٠ → ٥٨٦)
const cur = JSON.parse(fs.readFileSync(path.join(ROOT, 'i18n', 'catalog.json'), 'utf8'));
const curKeys = Object.keys(cur.entries || {});
ok(curKeys.length >= 18000, '١٠) القاموس الحالي ≥ ١٨٠٠٠ مفتاح', curKeys.length);

// ١١) مقابل الأساس: ولا مفتاح ضاع
let baseR = null; try { baseR = guard.run('origin/release'); } catch (e) { baseR = { err: e.message }; }
ok(baseR && baseR.lost && baseR.lost.length === 0, '١١) مقابل origin/release: ولا مفتاح ضاع', baseR && baseR.err ? baseR.err : JSON.stringify({ o: baseR.oldCount, n: baseR.newCount }));

// ١٢) الفرع ده ماغيّرش أي قيمة مخزّنة — التوليد مسموح يزوّد، ممنوع يغيّر أو يشيل
let valDiff = 'ERR';
try {
  const baseCat = JSON.parse(execFileSync('git', ['show', 'origin/release:i18n/catalog.json'], { cwd: ROOT, maxBuffer: 64 * 1024 * 1024 }).toString('utf8')).entries || {};
  const curCat = JSON.parse(fs.readFileSync(path.join(ROOT, 'i18n', 'catalog.json'), 'utf8')).entries || {};
  const lost = Object.keys(baseCat).filter((k) => !(k in curCat));
  const changedVals = Object.keys(baseCat).filter((k) => (k in curCat) && JSON.stringify(baseCat[k]) !== JSON.stringify(curCat[k]));
  valDiff = JSON.stringify({ lost: lost.length, changed: changedVals.length, sample: changedVals.slice(0, 3) });
  ok(lost.length === 0 && changedVals.length === 0, '١٢) مقابل origin/release: صفر مفتاح ضايع وصفر قيمة مخزّنة اتغيرت', valDiff);
} catch (e) { fail++; console.log('✗ ١٢) تعذرت المقارنة: ' + e.message); }

// ١٣) الملف المتولّد بيتجدد بالسكربت (فيه --check) — مش بيتحلّ باليد
const buildSrc = fs.readFileSync(path.join(ROOT, 'scripts', 'i18n-build.js'), 'utf8');
ok(buildSrc.includes('--check') && /i18n-en\.js/.test(buildSrc), '١٣) scripts/i18n-build.js بيعيد التوليد وفيه وضع --check');

console.log('RESULT MERGE-CATALOG-01 pass=' + pass + ' fail=' + fail);
process.exit(fail ? 1 : 0);
