'use strict';
// M28: دور «مسؤول بيانات» (data) قراءة وتصدير بس على trucks وdrivers وparties، ومفيش إدخال تراخيص. بيشتغل في أي مكان (بيحمّل meta.js بس).
const M = require('../meta'); const fs = require('fs'), path = require('path');
const E = M.entities; const fail = [];
for (const n of ['trucks', 'drivers', 'parties']) {
  const e = E[n]; if (!e) { fail.push(n + ' مش موجودة'); continue; }
  if ((e.create || []).includes('data')) fail.push(n + '.create فيه data');
  if ((e.update || []).includes('data')) fail.push(n + '.update فيه data');
  if (!(e.read || []).includes('data')) fail.push(n + '.read مفيهوش data (لازم يقرا)');
  for (const f of (e.fields || [])) if (Array.isArray(f.edit) && f.edit.includes('data')) fail.push(n + '.' + f.k + ' edit فيه data');
}
const li = fs.readFileSync(path.join(__dirname, '..', 'licinput.js'), 'utf8');
const m = li.match(/const ENTER_ROLES = \[([^\]]*)\]/); if (!m || /'data'/.test(m[1])) fail.push('ENTER_ROLES لسه فيه data');
if (fail.length) { console.error('FAIL\n' + fail.join('\n')); process.exit(1); } console.log('OK m28 trucks/drivers/parties + licinput');
