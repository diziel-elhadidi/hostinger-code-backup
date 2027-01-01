'use strict';
// CREDIT-IMPACT-SCRIPT-SILENT-CATCH (المرحلة ٥): سكربت قياس الأثر مايرجّعش صفر بصمت
//   لما عمود ناقص — لازم يطبع السبب ويخرج بكود غير صفري.
const N = require('./_named')('CREDIT-IMPACT-SCRIPT-SILENT-CATCH');
const { DatabaseSync } = require('node:sqlite');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
(async () => {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'j5-ci-'));
  const dbFile = path.join(dir, 'j5.db');
  const db = new DatabaseSync(dbFile);
  // مخطط ناقص: parties من غير credit_days (العمود اللي السكربت بيقراه)
  db.exec("CREATE TABLE parties (code TEXT, name TEXT, credit_limit REAL, type TEXT, kind TEXT, is_archived TEXT); CREATE TABLE offers (code TEXT, client TEXT, status TEXT, pay_terms TEXT); CREATE TABLE operations (code TEXT, client TEXT, status TEXT, pay_terms TEXT);");
  db.close();
  const r = spawnSync(process.execPath, [path.join(__dirname, '..', 'scripts', 'credit-impact.js'), '--db', dbFile], { encoding: 'utf8' });
  const err = String(r.stderr || '');
  N.ok(r.status !== 0, 'العمود الناقص بيطلع كود خروج غير صفري (مش ٠ صامت)', 'exit=' + r.status);
  N.ok(Number(r.status) === 3, 'كود الخروج ٣ (فشل قراءة)', 'exit=' + r.status);
  N.ok(/CREDIT-IMPACT/.test(err) && /فشل/.test(err), 'الرسالة بتقول إن الاستعلام فشل', err.slice(0, 160));
  N.ok(/no such column|credit_days/i.test(err), 'الرسالة فيها اسم العمود/السبب', err.slice(0, 200));
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {}
  N.done();
})();
