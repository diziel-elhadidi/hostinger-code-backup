'use strict';
// test/_realdeps.js — قراءة التصديرات الحقيقية لموديول من كائن الموديول نفسه
// (REQUIRE-EXPORTS-FALSE-POSITIVE، 2026-12-25)
//
// السبب: هارنس التيستات (test/_evharness.js) بيستبدل بعض الموديولات (stub) قبل أي require —
// envguard و procsafe مثلًا. فلو الحارس قاس تصديرات الموديول **في نفس العملية**، بيشوف
// نسخة الـstub الناقصة ويقول «الدالة مش متصدّرة» وهي متصدّرة فعلًا في الملف.
// الحل: نسأل عملية Node منفصلة (مفيش stubs فيها) وتقولنا التصديرات الحقيقية.
const cp = require('node:child_process');
const path = require('node:path');

const CACHE = new Map();

// بيرجّع { prop: typeof } من الموديول الحقيقي، أو null لو الملف مش موجود/بيرمي
function realExports(absPath) {
  const key = path.resolve(absPath);
  if (CACHE.has(key)) return CACHE.get(key);
  let out = null;
  try {
    const code = "const m=require(process.argv[1]);const o={};for(const k of Object.keys(m||{}))o[k]=typeof m[k];process.stdout.write(JSON.stringify(o));";
    const res = cp.execFileSync(process.execPath, ['--no-warnings', '-e', code, key], {
      encoding: 'utf8', timeout: 30000, stdio: ['ignore', 'pipe', 'ignore'],
    });
    out = JSON.parse(String(res || '{}'));
  } catch (e) { out = null; }
  CACHE.set(key, out);
  return out;
}

// تصدير دالة؟ الأول من الكائن اللي في الإيد (سريع)، ولو مش لاقيها بيسأل الملف الحقيقي
// (عشان الـstub ميبقاش إيجابي كاذب). بيرجّع { ok, via }
function hasFunction(mod, prop, absPath) {
  if (mod && typeof mod[prop] === 'function') return { ok: true, via: 'in-process' };
  if (!absPath) return { ok: false, via: 'in-process' };
  const real = realExports(absPath);
  if (real && real[prop] === 'function') return { ok: true, via: 'real-module' };
  return { ok: false, via: 'real-module' };
}

module.exports = { realExports, hasFunction };
