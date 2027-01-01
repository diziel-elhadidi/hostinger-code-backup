'use strict';
// ============================================================================
// BUNDLE-PARSES — الباندل لازم يتفسّر ويتنفّذ. عيب «Invalid left-hand side in assignment»
//   (إسناد على نتيجة دالة: domV(...) = x) وقّف التطبيق كله بصمت: المتصفح بيرمي SyntaxError
//   على السطر، الملف كله مابيتنفّذش، فمفيش boot ولا راوتر ولا أي خطأ في الكونسول.
//   الفحص: (١) تفسير الباندل بـvm.Script — أي خطأ تفسير = فشل بناء.
//          (٢) مسح لإسناد على نتيجة دالة — النمط اللي ضيّع اليوم كله.
//   التشغيل: node test/BUNDLE-PARSES.test.js
// ============================================================================
const fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.join(__dirname, '..', 'public');
const files = fs.readdirSync(root).filter((f) => f.endsWith('.js'));
let pass = 0, fail = 0;
const t = (n, ok, d) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (d === undefined ? '' : ' — ' + String(d).slice(0, 220)))); };

// إسناد على نتيجة دالة: name(...) = value — مش مقارنة (==) ولا سهم (=>)
const CALL_ASSIGN = /\b(?!if|for|while|switch|catch|return|typeof|function|new)([A-Za-z_$][\w$]*)\s*\([^()]*\)\s*=(?![=>])/;
let syntax = 0, assign = [];
for (const f of files) {
  const src = fs.readFileSync(path.join(root, f), 'utf8');
  try { new vm.Script(src, { filename: f }); } catch (e) { syntax++; console.log('   ↳ ' + f + ': ' + e.message); }
  // strict mode: الإسناد على نتيجة دالة early error هنا (node --check العادي بيعدّيه)
  try { new vm.Script('"use strict";\n' + src, { filename: f + ' (strict)' }); } catch (e2) { syntax++; console.log('   ↳ strict ' + f + ': ' + e2.message); }
  const lines = src.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*(\/\/|\*)/.test(line)) continue;
    // إسناد على نتيجة دالة: name(...) = value   (مش == ولا => ولا <=)
    if (CALL_ASSIGN.test(line)) assign.push(f + ':' + (i + 1) + ' :: ' + line.trim().slice(0, 90));
  }
}
t('١) كل ملفات public/*.js بتتفسّر (' + files.length + ' ملف)', syntax === 0, syntax + ' ملف فيه خطأ تفسير');
t('٢) مفيش إسناد على نتيجة دالة', assign.length === 0, assign.slice(0, 4).join(' | '));

// إثبات الحقن: نحقن سطر معطوب في نسخة ونشوف المسح بيمسكه
const probe = 'function f(){return 1}\nf() = 2;\n';
const probeLines = probe.split('\n');
const caught = probeLines.some((l) => CALL_ASSIGN.test(l));
t('٣) إثبات الحقن: المسح بيمسك إسناد على نتيجة دالة', caught);

console.log('\nBUNDLE-PARSES: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
