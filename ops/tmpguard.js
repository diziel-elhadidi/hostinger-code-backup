'use strict';
// ops/tmpguard.js — حارس قاعدة البيانات تحت /tmp.
//
// القاعدة (2026-12-12، أمر main): قاعدة بيانات تحت /tmp = رفض صريح، عشان مفيش قاعدة ظل صامتة.
// الاستثناء (2026-12-18، أمر main): الـCI بس، وبنفس شرطي envguard.js — لازم الاتنين مع بعض:
//   (١) مكان الكود نفسه تحت /home/runner/work/
//   (٢) مجلد البيانات جوه $RUNNER_TEMP أو $GITHUB_WORKSPACE
// مكان الكود بيتاخد من __dirname عند المستدعي، مش من أي متغيّر بيئة — يعني مستحيل يتزوّر من برّه.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

function under(p, root) {
  const a = path.resolve(p);
  const b = path.resolve(root);
  return a === b || a.startsWith(b + '/');
}

function isTmp(dir) {
  const d = path.resolve(dir);
  return d === '/tmp' || d.startsWith('/tmp/');
}

// بترجّع true لو الحارس لازم يرفض
function tmpRefusedByGuard(dir, codeDir, env) {
  env = env || process.env;
  if (!isTmp(dir)) return false;
  const code = String(codeDir || '');
  if (!/^\/home\/runner\/work\//.test(code)) return true;
  const roots = [env.RUNNER_TEMP, env.GITHUB_WORKSPACE].filter(Boolean);
  const inside = roots.some((r) => under(dir, r));
  const line = 'DATA_DIR /tmp CI: code=' + code + ' data=' + path.resolve(dir) + ' allowed=' + inside;
  try { fs.appendFileSync(path.join(os.tmpdir(), 'dz-data-tmp-ci.log'), new Date().toISOString() + ' ' + line + '\n'); } catch (e) {}
  try { console.log(line); } catch (e) {}
  return !inside;
}

module.exports = { tmpRefusedByGuard, isTmp, under };
