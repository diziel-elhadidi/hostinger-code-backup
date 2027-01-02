'use strict';
// UJ-CLOSE-05 — 2026-12-22 · موافقة العميل على الإقفال — راوت متنادي من واجهة
// الراوت موجود، والصرف للمورد مقفول قبل موافقة العميل، والناقص كان الواجهة اللي بتناديه.
// التيست بيقرا المصدر نفسه: بيفشل على الكود القديم وبينجح على الجديد.
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };

const portal = read('portal.js'), srv = read('server.js'), app = read('public/app.js');

// ١) الراوت موجود وللعميل بس
// ٢ يناير ٢٠٢٧: الراوت كبر (فحوص صاحب العربية + التدقيق)، فالنافذة ٣٠٠٠ حرف بقت بتقطع قبل الرد
//   وكانت بتفشل على نص مش موجود أصلًا. بنقطع عند أول راوت تاني بدل رقم ثابت.
const r = (() => { const i = portal.indexOf("p[3] === 'settle-ok' && kind === 'client'"); if (i < 0) return '';
  const rest = portal.slice(i + 10); const j = rest.search(/\n\s{4,8}if \(p\[\d\]/); return rest.slice(0, j > 0 ? j : 12000); })();
ok(r.length > 200, 'portal: راوت settle-ok للعميل موجود');

// ٢) الرد بيقول الحالة اللي البند بيقيسها
ok(r.indexOf("status: ok ? 'مقفولة بموافقة العميل'") > 0, 'settle-ok: 200 ورد فيه «مقفولة بموافقة العميل»');
ok(r.indexOf('settle_client_by: u.name || u.username') > 0, 'settle-ok: بيسجل مين وافق');
ok(r.indexOf('const _at = D.now();') > 0, 'settle-ok: طابع زمني واحد للقرار والرد');

// ٣) الصرف للمورد قبل الموافقة = 400
ok(srv.indexOf("const scOK = (String(o.settle_client_ok || '') === 'موافق'") > 0, 'server: بواب�� الصرف بتقرا موافقة العميل');
const gate = (() => { const i = srv.indexOf('const scOK = (String(o.settle_client_ok'); return i < 0 ? '' : srv.slice(i, i + 900); })();
ok(/if \(!scOK\) throw bad\(/.test(gate), 'server: الصرف للمورد قبل موافقة العميل = 400 (bad)');

// ٤) الواجهة بتنادي الراوت (ده كان الناقص)
ok(app.indexOf('/settle-ok') > 0, 'الواجهة: بتنادي settle-ok');
ok(app.indexOf("'موافق على الإقفال'") > 0, 'الواجهة: زر موافقة');
ok(app.indexOf("'اعتراض'") > 0, 'الواجهة: زر اعتراض بسبب');

console.log(fail ? ('FAILED ' + fail) : 'PASS');
process.exit(fail ? 1 : 0);
