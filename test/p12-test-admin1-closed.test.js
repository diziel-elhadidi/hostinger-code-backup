'use strict';
// p12-test-admin1-closed.test.js — بند الشيت TEST-ADMIN1-CLOSED-EVIDENCE (P12)
// البند: «test.admin1 — مقفول: صفر من ٢٦٢ حساب ومفيش أثر في الكود ولا السيدز».
// التيست ده بيقفل الباب: مفيش حساب اسمه test.admin1 ولا admin1 في أي مسار إنشاء/سيد،
// ولا في قاعدة الدريل نفسها — يعني الحساب الوهمي مايرجعش يظهر في تقرير ولا في فحص.
const fs = require('node:fs'), path = require('node:path');
const H = require('./_ujops');
const { D } = H.boot('admin1closed');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } };

const ROOT = path.join(__dirname, '..');
const SELF = path.basename(__filename);
const PAT = /test\.admin1|admin1/i;
const files = fs.readdirSync(ROOT).filter((f) => /\.(js|cjs|sql)$/.test(f));
const hits = [];
for (const f of files) {
  let src = ''; try { src = fs.readFileSync(path.join(ROOT, f), 'utf8'); } catch (e) { continue; }
  src.split('\n').forEach((ln, i) => {
    if (!PAT.test(ln)) return;
    if (/password\.js|pwpolicy|common.*password|blocklist/i.test(f)) return;   // قوايم كلمات السر المشتركة مش حسابات
    hits.push(f + ':' + (i + 1) + '  ' + ln.trim().slice(0, 90));
  });
}
ok(hits.length === 0, '١) مفيش أي إشارة لحساب test.admin1 في كود المنتج أو السيدز', hits.slice(0, 5));

const users = D.db.prepare("SELECT username FROM users WHERE LOWER(username) LIKE '%admin1%'").all();
ok(users.length === 0, '٢) قاعدة الدريل مفيهاش مستخدم باسم فيه admin1', users);

const seedUsers = (() => { try { return D.db.prepare('SELECT COUNT(*) AS n FROM users').get().n; } catch (e) { return -1; } })();
ok(seedUsers === 0, '٣) القاعدة بتبدأ بصفر مستخدمين — أي حساب موجود لازم يكون ليه أثر في الكود', seedUsers);

const pw = (() => { try { return fs.readFileSync(path.join(ROOT, 'password.js'), 'utf8'); } catch (e) { return ''; } })();
ok(/admin123/.test(pw), '٤) «admin123» موجودة في قايمة كلمات السر الممنوعة بس — مش كحساب (تحقق إن الاستثناء مقصود)', pw.length);

console.log('\np12-test-admin1-closed: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
