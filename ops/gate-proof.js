#!/usr/bin/env node
'use strict';
// 2026-12-31 (قرار main): بديل بلوك python3 في ops/test-gate.sh — السيرفر مفيهوش python خالص.
// نفس المدخلات (argv) ونفس شكل ملف الإثبات: نفس المفاتيح، نفس الأنواع، نفس الترتيب، ونفس self_sha256.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const a = process.argv.slice(2);
const proof = a[0], sha = a[1], head = a[2], db = a[3], da = a[4], known = a[5], toc = a[6],
  budget = a[7], result = a[8], started = a[9], finished = a[10], root = a[11], out = a[12],
  newDirty = a[13], partial = a[14];
const envu = process.env.GATE_ENVU_FILE || '';
const sha256File = (p) => { const h = crypto.createHash('sha256'); h.update(fs.readFileSync(p)); return h.digest('hex'); };
const files = [];
for (const line of fs.readFileSync(out, 'utf8').split('\n')) {
  const parts = line.replace(/\n$/, '').split('\t');
  if (parts.length < 3) continue;
  const rec = { file: parts[0], status: parts[1], seconds: parts[2], pass_fail: parts.length > 3 ? parts[3] : '' };
  if (parts.length > 4) rec.note = parts[4];
  files.push(rec);
}
const body = {
  sha: sha, head: head, tree: root,
  porcelain_before: parseInt(db, 10), porcelain_after: parseInt(da, 10),
  budget_seconds: parseInt(budget, 10),
  known_fails_sha256: sha256File(known),
  timeout_class_sha256: sha256File(toc),
  env_unmeasurable_sha256: sha256File(envu),
  known_fails_path: path.relative(root, known),
  timeout_class_path: path.relative(root, toc),
  env_unmeasurable_path: path.relative(root, envu),
  started_at: started, finished_at: finished, result: result, files: files,
  partial: partial === '1',
  new_dirty: fs.readFileSync(newDirty, 'utf8').split('\n').filter((l) => l.trim()),
};
const canon = (v) => {
  if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
  return JSON.stringify(v);
};
body.self_sha256 = crypto.createHash('sha256').update(Buffer.from(canon(body), 'utf8')).digest('hex');
const ordered = {};
for (const k of Object.keys(body).sort()) ordered[k] = body[k];
const tmp = proof + '.tmp.' + process.pid;
fs.writeFileSync(tmp, JSON.stringify(ordered, null, 1) + '\n', { mode: 0o644 });
fs.chmodSync(tmp, 0o644);
fs.renameSync(tmp, proof);
console.log('GATE_PROOF_WRITTEN ' + proof + ' result=' + result + ' self=' + body.self_sha256.slice(0, 16) + ' files=' + files.length);
