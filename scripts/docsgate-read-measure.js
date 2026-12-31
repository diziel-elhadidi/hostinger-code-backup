'use strict';
// scripts/docsgate-read-measure.js — 2026-12-22 (أمر main): قياس بوابة المستندات على نسخة من بيانات برود، قراءة فقط.
//   الاستخدام:  node scripts/docsgate-read-measure.js --db /tmp/docsgate-read/prod.db [--licgate ./licgate.js]
//   بيحمّل licgate من المسار المطلوب (بكود الإصلاح أو اللي قبله) ويحسب مين هيترفض لو البوابة اتفتحت،
//   بنفس دالة docsIssues اللي النقلة بتنادي عليها. مفيش أي كتابة على القاعدة: بتتفتح readOnly.
//   السينسيتيفيتي (لو المرفوع غير المعتمد يتحسب موجود) بتتحسب بـSQL للعربيات بس، وبتتطبع منفصلة عشان تبان.
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const argv = process.argv.slice(2);
const arg = (name, dflt) => { const i = argv.indexOf('--' + name); return i >= 0 && argv[i + 1] ? argv[i + 1] : dflt; };
const dbPath = arg('db', '/tmp/docsgate-read/prod.db');
const licPath = path.resolve(arg('licgate', path.join(__dirname, '..', 'licgate.js')));
if (!fs.existsSync(dbPath)) { console.error('مفيش قاعدة على المسار: ' + dbPath); process.exit(2); }
if (!fs.existsSync(licPath)) { console.error('مفيش licgate على المسار: ' + licPath); process.exit(2); }

const db = new DatabaseSync(dbPath, { readOnly: true });
const licDir = path.dirname(licPath);
const dbMod = require.resolve(path.join(licDir, 'db.js'));
require.cache[dbMod] = {
  id: dbMod, filename: dbMod, loaded: true,
  exports: { db, noTest: () => '', getSettings: () => ({ docs_gate_enforce: true }), now: () => new Date().toISOString(), audit: () => {} },
};
const LG = require(licPath);

const LIC = ['رخصة عربية', 'رخصة عربية — وش', 'رخصة عربية — ضهر'];
const INS = ['التأمين'];
const q = (sql, ...a) => db.prepare(sql).all(...a);
const codes = (table) => q('SELECT code FROM ' + table + ' WHERE COALESCE(is_archived,0)=0 ORDER BY code').map((r) => String(r.code));
const codesNonTest = (table) => q('SELECT code FROM ' + table + ' WHERE COALESCE(is_archived,0)=0 AND COALESCE(is_test,0)=0 ORDER BY code').map((r) => String(r.code));

function measure(list, side) {
  const out = { total: list.length, rejected: 0, byField: {}, rejectedCodes: [] };
  for (const code of list) {
    const iss = side === 'truck' ? (LG.docsIssues(code, null) || []) : (LG.docsIssues(null, code) || []);
    if (iss.length) { out.rejected++; out.rejectedCodes.push(code); for (const i of iss) out.byField[i.field] = (out.byField[i.field] || 0) + 1; }
  }
  out.passed = out.total - out.rejected;
  return out;
}
const pct = (a, b) => b ? Math.round((a / b) * 1000) / 10 : 0;
const show = (label, m) => {
  console.log(label + ': ' + m.rejected + '/' + m.total + ' هيترفضوا (' + pct(m.rejected, m.total) + '٪) · ' + m.passed + ' هيعدّوا');
  const f = Object.keys(m.byField).sort().map((k) => k + '=' + m.byField[k]).join(' · ');
  if (f) console.log('    بالفحص: ' + f);
};

console.log('LICGATE ' + licPath);
console.log('DB      ' + dbPath + '  (readOnly)');
console.log('docs_gate_enforce في القاعدة: ' + JSON.stringify(q("SELECT v FROM settings WHERE k='docs_gate_enforce'")[0] || null) + '  — القياس بيفترضه true');
console.log('');
const T = codes('trucks'), D = codes('drivers');
const t = measure(T, 'truck'), d = measure(D, 'driver');
show('عربيات (كل غير المؤرشف)', t);
show('سواقين (كل غير المؤرشف)', d);
console.log('');
const T2 = codesNonTest('trucks'), D2 = codesNonTest('drivers');
show('عربيات (من غير صفوف is_test)', measure(T2, 'truck'));
show('سواقين (من غير صفوف is_test)', measure(D2, 'driver'));

// سينسيتيفيتي: لو المرفوع (حتى غير المعتمد) اتحسب موجود — للعربيات بس
const inList = (arr) => arr.map(() => '?').join(',');
const uploadOk = q(
  'SELECT count(*) c FROM trucks t WHERE COALESCE(t.is_archived,0)=0' +
  " AND EXISTS(SELECT 1 FROM attachments a WHERE a.entity='trucks' AND a.ref_code=t.code AND a.kind IN (" + inList(LIC) + '))' +
  " AND (EXISTS(SELECT 1 FROM attachments a WHERE a.entity='trucks' AND a.ref_code=t.code AND a.kind IN (" + inList(INS) + '))' +
  " OR COALESCE(TRIM(t.insurance_doc_id),'')<>'')", ...LIC, ...INS)[0].c;
console.log('');
console.log('سينسيتيفيتي — لو «مرفوع» كفى للعربيات: ' + (T.length - uploadOk) + '/' + T.length + ' هيترفضوا (' + pct(T.length - uploadOk, T.length) + '٪) · ' + uploadOk + ' هيعدّوا');
console.log('  (ده مش حكم البوابة — البوابة دلوقتي بتطلب اعتماد، والاعتماد مش موجود على ولا مستند عربية في برود)');
process.exit(0);
