'use strict';
// ============================================================================
// test/STAFF-LOGIN-NO-ROUTE.test.js — ٢ يناير ٢٠٢٧
//   STAFF-LOGIN-NO-ROUTE: الموظف بيدخل بحسابه من الموقع العام، السيرفر بيقول
//   «هذا الحساب ليس على هذا التطبيق» مع `app:'staff'`، والمفروض يتحوّل على تطبيقه.
//   العيب: التحويل كان بيتبني `'/' + app + '/'` ⇒ `/staff/` — ومفيش تطبيق على المسار ده
//   (التطبيقات تحت `/app/staff/` و`/app/client/` و`/app/partner/`). فالموظف يرجع لنفس
//   الشاشة ومايشوفش أي طريق لتطبيقه.
//   التيست بيشغّل `public/app/wrong-app.js` الحقيقي على دوم مستعار ويسجّل مسار التحويل.
//   التشغيل: node test/STAFF-LOGIN-NO-ROUTE.test.js
// ============================================================================
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : ''))); };
const fs = require('fs'), path = require('path'), vm = require('vm');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app', 'wrong-app.js'), 'utf8');

function boot(startPath) {
  const replaced = [];
  const nodes = [];
  const mkEl = (tag) => { const el = { tagName: String(tag).toUpperCase(), style: { cssText: '' }, children: [], setAttribute() { }, appendChild(c) { this.children.push(c); nodes.push(c); return c; }, removeChild() { }, getAttribute() { return ''; } }; return el; };
  const body = mkEl('body');
  const document = {
    documentElement: { getAttribute: () => 'ar' }, body,
    getElementById: () => null, createElement: mkEl,
    currentScript: { getAttribute: () => '' }
  };
  const location = { pathname: startPath || '/', replace: (u) => { replaced.push(u); } };
  const win = { toast: null, location, localStorage: null };
  const sandbox = {
    window: win, document, location, navigator: { language: 'ar' }, console,
    setTimeout: (fn) => { /* الحارس الزمني مش موضوع الفحص */ return 0; },
    String, Object, JSON, Math, Date, Number, Array, Error, isNaN, parseInt
  };
  vm.createContext(sandbox);
  vm.runInContext(SRC, sandbox, { filename: 'wrong-app.js' });
  return { go: win.dzWrongAppGo, replaced, nodes, win };
}

// ---- ١) الموظف: لازم /app/staff/ ----
{
  const b = boot('/#/login');
  const ok = b.go({ app: 'staff' });
  t('١) ★ حساب موظف ⇒ تحويل على `/app/staff/` (مش `/staff/`)', b.replaced[0] === '/app/staff/', b.replaced);
  t('٢) والتحويل رجع true (اتعمل)', ok === true, ok);
}
// ---- ٢) العميل ----
{
  const b = boot('/#/login');
  b.go({ app: 'client' });
  t('٣) حساب عميل ⇒ `/app/client/`', b.replaced[0] === '/app/client/', b.replaced);
}
// ---- ٣) السواق والمورد والمالك: نفس تطبيق الشريك ----
for (const [key, want] of [['driver', '/app/partner/'], ['supplier', '/app/partner/'], ['partner', '/app/partner/'], ['agent', '/app/partner/']]) {
  const b = boot('/#/login');
  b.go({ app: key });
  t('٤) ' + key + ' ⇒ ' + want, b.replaced[0] === want, b.replaced);
}
// ---- ٤) مفتاح مش معروف: مفيش تحويل غلط، وفيه رسالة + لينك ----
{
  const b = boot('/#/login');
  const ok = b.go({ app: 'nonsense' });
  t('٥) مفتاح مش معروف: مفيش تحويل على مسار مخترع', b.replaced.length === 0, b.replaced);
  t('٦) وبيرجّع false', ok === false, ok);
}
// ---- ٥) التحويل فشل (المتصفح رفض): لينك مباشر للتطبيق الصح ----
{
  const b = boot('/#/login');
  b.win.location.replace = () => { throw new Error('blocked'); };
  b.go({ app: 'staff' });
  const link = b.nodes.find((n) => n.tagName === 'A' && n.href);
  t('٧) ★ لو التحويل اتمنع: لينك `/app/staff/` ظاهر بدل ما المستخدم يتوه', !!link && link.href === '/app/staff/', link && link.href);
  t('٨) واللينك مكتوب عليه اسم التطبيق', !!link && /تطبيق الموظفين/.test(String(link.textContent)), link && link.textContent);
}

console.log('\nSTAFF-LOGIN-NO-ROUTE: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
