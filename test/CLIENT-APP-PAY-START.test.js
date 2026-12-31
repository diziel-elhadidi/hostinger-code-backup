// CLIENT-APP-PAY-START — بدء الدفع من العميل: المسار موجود على السيرفر، والويب بيناديه
// node test/CLIENT-APP-PAY-START.test.js
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 160) : '')); } };
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const PORTAL = fs.readFileSync(path.join(ROOT, 'portal.js'), 'utf8');
const files = fs.readdirSync(ROOT).filter(f => f.endsWith('.js'));
// ٣١ ديسمبر ٢٠٢٦ (CLIENT-APP-PAY-START): الكود مكتوب بالترتيب p[1]==='pay' && p[2]==='start' (portal.js:2252)
// والريجيكس كان بيدوّر على العكس — التيست كان قديم مش الكود.
const serverHas = files.filter(f => {
  try { return /pay\/start|'start'\)\s*&&\s*p\[1\]\s*===\s*'pay'|p\[1\]\s*===\s*'pay'\s*&&\s*p\[2\]\s*===\s*'start'|payStart/.test(fs.readFileSync(path.join(ROOT, f), 'utf8')); } catch (e) { return false; }
});
ok(/portal\/pay\/start/.test(APP), '١) واجهة العميل بتنادي POST portal/pay/start', '');
ok(/portal\/pay\/start[\s\S]{0,200}bol_no/.test(APP) || /bol_no[\s\S]{0,200}milestone/.test(APP), '٢) النداء بيبعت bol_no + milestone + amount', '');
ok(serverHas.length > 0, '٣) السيرفر فيه معالج لـ pay/start', 'ملفات: ' + serverHas.join(',') || 'مفيش');
ok(/portal\/pay\/start/.test(PORTAL) || serverHas.some(f => f === 'portal.js'), '٤) المعالج جوه بوابة العميل (portal.js)', '');
console.log('\nCLIENT-APP-PAY-START: ' + pass + ' ok / ' + fail + ' fail');
process.exit(fail ? 1 : 0);
