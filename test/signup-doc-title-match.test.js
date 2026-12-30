// SIGNUP-DOC-TITLE-MATCH + SIGNUP-DOCS-SEED (٢٩ ديسمبر ٢٠٢٦)
const fs = require('fs'), path = require('path'), assert = require('assert');
const CR = require('../candrules');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
ok(typeof CR.docKey === 'function', 'docKey مصدّر');
const same = [['رخصة العربية','رخصة عربية'],['رخصة العربية (مالك)','رخصة عربية'],['تأمين العربية','التأمين'],['تأمين العربية (مالك)','التأمين'],['بطاقة الرقم القومي','بطاقة الرقم القومي (مالك)'],['السجل التجاري','سجل تجارى']];
for (const [a,b] of same) ok(CR.docKey(a) === CR.docKey(b), 'لازم يتطابقوا: ' + a + ' ≈ ' + b);
const diff = [['رخصة عربية','التأمين'],['بطاقة الرقم القومي','رخصة القيادة'],['السجل التجاري','البطاقة الضريبية']];
for (const [a,b] of diff) ok(CR.docKey(a) !== CR.docKey(b), 'ممنوع يتطابقوا: ' + a + ' ≠ ' + b);
const src = fs.readFileSync(path.join(__dirname,'..','candrules.js'),'utf8');
ok(src.indexOf("case 'doc_ok': return docs.some((d) => docKey(d.title) === docKey(value)") >= 0, 'doc_ok بيستخدم docKey');
ok(src.indexOf("case 'doc_uploaded': return docs.some((d) => docKey(d.title) === docKey(value)") >= 0, 'doc_uploaded بيستخدم docKey');
const ob = fs.readFileSync(path.join(__dirname,'..','onboard.js'),'utf8');
ok(ob.indexOf('SIGNUP-DOCS-SEED') >= 0, 'بلوك الزرع موجود');
ok(ob.indexOf('swallowed_write:signup_docs_seed') >= 0, 'الزرع جوه try');
console.log('PASS signup-doc-title-match (' + n + ' checks)');
