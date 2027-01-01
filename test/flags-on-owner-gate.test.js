'use strict';
// 2026-01-01 (أمر main، بند OWNER-GATE-NEVER-ENFORCES):
// ١) فلاجات الإعدادات بتتقري صح — النص "true"/"1" كان بيقفل البوابة بصمت.
// ٢) حراسة أنماط: ownergate مبيرجعش لـ`=== true`، والمنع في server.js مش مربوط بالإنشاء بس.
const fs = require('node:fs');
const path = require('node:path');
const { flagOn } = require('../flags');
let pass = 0, fail = 0;
const t = (n, got, want) => { if (got === want) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + ' — got=' + JSON.stringify(got) + ' want=' + JSON.stringify(want)); } };

// --- موجب: كل أشكال التفعيل ---
t('true بوليان ⇒ مفعّل', flagOn(true), true);
t('1 رقم ⇒ مفعّل', flagOn(1), true);
t('"1" نص ⇒ مفعّل', flagOn('1'), true);
t('"true" نص ⇒ مفعّل', flagOn('true'), true);
t('"TRUE" بحروف كبيرة ⇒ مفعّل', flagOn('TRUE'), true);
t('" true " بمسافات ⇒ مفعّل', flagOn(' true '), true);
// --- ضابط سالب: كل أشكال الإقفال ---
t('ضابط سالب: false ⇒ مقفول', flagOn(false), false);
t('ضابط سالب: 0 ⇒ مقفول', flagOn(0), false);
t('ضابط سالب: "false" ⇒ مقفول', flagOn('false'), false);
t('ضابط سالب: "0" ⇒ مقفول', flagOn('0'), false);
t('ضابط سالب: نص فاضي ⇒ مقفول', flagOn(''), false);
t('ضابط سالب: null ⇒ مقفول', flagOn(null), false);
t('ضابط سالب: undefined ⇒ مقفول', flagOn(undefined), false);
t('ضابط سالب: "yes" ⇒ مقفول (مش تفعيل ضمني)', flagOn('yes'), false);
t('ضابط سالب: 2 ⇒ مقفول', flagOn(2), false);

// --- حراسة أنماط المصدر ---
const ROOT = path.join(__dirname, '..');
const og = fs.readFileSync(path.join(ROOT, 'ownergate.js'), 'utf8');
t('ضابط سالب: ownergate مبيرجعش لـ owner_gate_enforce === true', /owner_gate_enforce\s*===\s*true/.test(og), false);
t('ownergate بيستخدم flagOn', /flagOn\(/.test(og), true);
const sv = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
t('ضابط سالب: server.js مفيش منع مربوط بـ !existing', /_g\.enforce\s*&&\s*!existing\s*&&\s*!_g\.ok/.test(sv), false);
t('server.js بيمنع على التعديل كمان (_g.enforce && !_g.ok)', /_g\.enforce\s*&&\s*!_g\.ok/.test(sv), true);

// --- حراسة شاملة: مفيش فلاج إعدادات لسه بيقارن === true في ملفات البوابات ---
const GATE_FILES = ['ownergate.js', 'idverify.js', 'truckphotos.js', 'vendorvisits.js', 'roles.js', 'weighmatch.js', 'guards.js', 'onboard.js', 'emailauth.js', 'extras.js'];
const leftovers = GATE_FILES.filter((f) => {
  const s = fs.readFileSync(path.join(ROOT, f), 'utf8');
  return /(getSettings\(\)[^;\n]*===\s*true)|(_required\s*===\s*true)|(_enforce\s*===\s*true)|(device_single_account\s*===\s*true)/.test(s);
});
t('ضابط سالب: مفيش فلاج إعدادات باقي على === true', JSON.stringify(leftovers), '[]');

console.log('flags-on-owner-gate: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
