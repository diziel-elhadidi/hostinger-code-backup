'use strict';
// ============================================================================
// AGENTS-NATIONAL-ID-BOOTCOL — أعمدة الإقلاع: agents.national_id وtask.agreed
//   agent.js بيكتب national_id في INSERT اعتماد الوكيل من غير try/catch —
//   غياب العمود = اعتماد أي وكيل جديد يفشل. التيست بيتأكد إن العمود موجود
//   بعد الإقلاع على قاعدة جديدة، وإن الرقم بيتخزن ويرجع زي ما هو.
//   الإصلاح: 875cbe60 (أعمدة الإقلاع) · الأب: 875cbe60^
// ============================================================================
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('nidboot-');
const D = require('../db');
let pass = 0, fail = 0;
const CODE = 'AGENTS-NATIONAL-ID-BOOTCOL';
const ok = (l, c, x) => { if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); } else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 220) : '')); } };
try {
  const cols = (t) => D.db.prepare('PRAGMA table_info(' + t + ')').all().map((c) => c.name);
  ok('عمود agents.national_id موجود بعد الإقلاع', cols('agents').includes('national_id'), cols('agents').filter((n) => /nation/.test(n)));
  ok('عمود task.agreed موجود بعد الإقلاع', cols('task').includes('agreed'), cols('task'));
  // اعتماد وكيل جديد: الكتابة بالرقم القومي وقراءته زي ما هو
  D.db.prepare("INSERT INTO agents (code, name, status, national_id) VALUES (?,?,?,?)").run('AG-NID1', 'وكيل الرقم القومي', 'نشط', '29001011234567');
  const r = D.db.prepare("SELECT national_id FROM agents WHERE code='AG-NID1'").get() || {};
  ok('الرقم القومي اتخزن ورجع زي ما هو', r.national_id === '29001011234567', r.national_id);
} catch (e) { ok('اعتماد وكيل بالرقم القومي بينجح', false, (e && e.message) || String(e)); }
console.log((fail ? 'FAILED ' : 'PASSED ') + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
