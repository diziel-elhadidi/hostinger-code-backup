#!/usr/bin/env node
'use strict';
/* بوابة النشر — التيستات الإلزامية (أمر محمد ٢٥٢٠٥٩٢٣٣، ٢٥ ديسمبر ٢٠٢٦)
   بتشغّل كل تيست في test/gate-mandatory.txt على الكوميت المطلوب نفسه، مش على الشجرة الحية.
   الملفات اللي التيست محتاجها بتتاخد من سطر // NEEDS: جوه التيست، من نفس الكوميت.
   exit 1 = النشر مرفوض، والرسالة فيها الملف والسطر والعبارة.
   الاستخدام: node tools/gate-tests.js <sha> [repo] */
const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const argv = process.argv.slice(2);
const flag = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
const sha = argv.find((a) => !a.startsWith('--') && a !== flag('--list') && a !== flag('--tests'));
const repo = argv.filter((a) => !a.startsWith('--') && a !== sha && a !== flag('--list') && a !== flag('--tests'))[0] || process.cwd();
// --list <file>: قايمة من الشجرة العاملة (لتمرين البوابة على كوميت قديم مش فيه القايمة)
// --tests <dir>: ملفات التيست من الشجرة العاملة بدل الكوميت (نفس التيست، محتوى الكوميت) — لإثبات الاتجاه
const LIST_OVERRIDE = flag('--list');
const TESTS_OVERRIDE = flag('--tests');
if (!sha) { console.error('usage: gate-tests.js <sha> [repo] [--list <file>] [--tests <dir>]'); process.exit(2); }
const g = (...a) => execFileSync('git', ['-C', repo, ...a], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
let listRaw;
if (LIST_OVERRIDE) listRaw = fs.readFileSync(path.resolve(LIST_OVERRIDE), 'utf8');
else {
  try { listRaw = g('show', sha + ':test/gate-mandatory.txt'); }
  catch (e) {
    console.error('GATE_LIST_MISSING ' + sha + ':test/gate-mandatory.txt');
    console.error('  الناقص: قايمة التيستات الإلزامية test/gate-mandatory.txt في الكوميت ' + sha.slice(0, 8) + '.');
    console.error('  الحل: اعمل دمج من الفرع اللي فيه القايمة (release-merge-1225) أو كوميت على الفرع ده بيضيف test/gate-mandatory.txt، وبعدين أعد المحاولة.');
    console.error('  مفيش نشر قبل كده — البوابة بتوقف قبل أي لمس للشجرة الحية.');
    process.exit(1);
  }
}
const lines = listRaw.split('\n').map((s) => s.trim()).filter((s) => s && !s.startsWith('#'));
if (!lines.length) { console.error('GATE_LIST_EMPTY — مفيش تيستات إلزامية، النشر مرفوض'); process.exit(1); }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dzgate-'));
let bad = 0;
try {
  for (const line of lines) {
    const parts = line.split(/\s+/);
    const tfile = parts[0], flags = parts.slice(1);
    let src;
    if (TESTS_OVERRIDE) {
      const a = path.resolve(TESTS_OVERRIDE, tfile), b = path.resolve(TESTS_OVERRIDE, path.basename(tfile));
      src = fs.readFileSync(fs.existsSync(a) ? a : b, 'utf8');
    }
    else {
      try { src = g('show', sha + ':' + tfile); }
      catch (e) {
        console.error('GATE_TEST_MISSING ' + tfile + ' في ' + sha.slice(0, 8));
        console.error('  الناقص: ملف التيست ' + tfile + ' في الكوميت. الحل: ضيفه في كوميت على الفرع أو اعمل دمج من الفرع اللي فيه القايمة.');
        bad++; continue;
      }
    }
    const m = src.match(/NEEDS:\s*([^\n]+)/);
    const needs = m ? m[1].replace(/\*\/.*$/, '').replace(/\/\/.*$/, '').split(',').map((s) => s.trim()).filter(Boolean) : [];
    fs.mkdirSync(path.join(tmp, path.dirname(tfile)), { recursive: true });
    fs.writeFileSync(path.join(tmp, tfile), src);
    for (const n of needs) {
      const dest = path.join(tmp, n);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      try { fs.writeFileSync(dest, g('show', sha + ':' + n)); }
      catch (e) { console.error('GATE_NEED_MISSING ' + n + ' في ' + sha.slice(0, 8) + ' — الملف اللي التيست بيقراه مش في الكوميت (التيست هيحكم بنفسه)'); }
    }
    const r = spawnSync(process.execPath, [path.join(tmp, tfile), tmp, ...flags], { encoding: 'utf8' });
    process.stdout.write(r.stdout || '');
    if (r.stderr) process.stderr.write(r.stderr);
    if (r.status !== 0) { bad++; console.error('GATE_BLOCKED ' + tfile + ' على ' + sha.slice(0, 8) + ' — exit ' + r.status); }
  }
} finally { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) {} }
if (bad) { console.error('GATE_FAIL ' + bad + '/' + lines.length + ' — النشر مرفوض على ' + sha.slice(0, 8)); process.exit(1); }
console.log('GATE_OK ' + lines.length + '/' + lines.length + ' على ' + sha.slice(0, 8));
