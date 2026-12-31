'use strict';
// test/_def056-child.js — DEF-056: طفل واحد لكل بيئة، عشان env_name يتزرع في settings **قبل** require('../db')
// (testFilterOn بتتحسب مرة واحدة وتُخزن، فقلب البيئة بعد الإقلاع مش بيعيد حسابها — زي ما بيحصل على السيرفر الحقيقي).
// التشغيل: node test/_def056-child.js <test|prod> <DATA_DIR>
const path = require('path');
const mode = String(process.argv[2] || 'prod');
process.env.DATA_DIR = String(process.argv[3] || '');
const { DatabaseSync } = require('node:sqlite');
const DBF = path.join(process.env.DATA_DIR, 'app.db');
{
  const d0 = new DatabaseSync(DBF);
  require('../schemaboot').applyOn(d0);
  d0.exec('CREATE TABLE IF NOT EXISTS settings(k TEXT PRIMARY KEY, v TEXT)');
  d0.prepare("INSERT INTO settings(k,v) VALUES('env_name',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").run(JSON.stringify(mode));
  d0.close();
}
const D = require('../db');
const out = { mode, isTestEnv: D.isTestEnv(), filterOn: D.testFilterOn() };
const party = (tag) => ({ name: 'Probe ' + tag, name_ar: 'عميل فحص ' + tag, type: 'عميل مباشر' });
const code = D.insert('parties', party(mode), 'def056');
out.code = code;
out.getRow = !!D.getRow('parties', code);
out.listHas = D.allRows('parties').some(r => r.code === code);
{ const c2 = new DatabaseSync(DBF, { readOnly: true });
  const raw = c2.prepare('SELECT code, is_test FROM parties WHERE code=?').get(code); c2.close();
  out.inDb = !!raw; out.is_test = raw ? raw.is_test : null; }
if (mode === 'prod') {
  const ch = D.insert('parties', Object.assign(party('hidden'), { is_test: 1 }), 'def056');
  out.hiddenCode = ch; out.hiddenVisible = !!D.getRow('parties', ch);
}
console.log('__RESULT__' + JSON.stringify(out));
