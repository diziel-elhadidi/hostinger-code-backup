'use strict';
// DEF-PERMS-ONE-TABLE (٣١ ديسمبر ٢٠٢٦): نظامين صلاحيات — caps (٢١ منحة it:*) وperm_grant (٢٢ شاشة).
// قرار main: perm_grant هو المرجع، والهجرة بنسخ كل منحة الأول ثم caps قراءة فقط.
// الشرط: مصفوفة ٧ أقسام × ٣ مستخدمين قبل/بعد لازم تكون متطابقة بالحرف — أي فرق = توقف.
const H = require('./_evharness').boot('perms-one-table');
const D = H.D;
const { execFileSync } = require('node:child_process');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x ? ' — ' + JSON.stringify(x) : '')); } };

const SECTIONS = ['backup', 'actlog', 'import', 'demo', 'settings', 'defects', 'health'];
const USERS = ['admin', 'claude', 'instinct'];
for (const u of USERS) H.user(u, 'admin', {});
const nowIso = new Date().toISOString(), exp = new Date(Date.now() + 20 * 864e5).toISOString();
const ins = D.db.prepare("INSERT INTO caps(subject,cap,granted_by,granted_at,expires_at,note) VALUES(?,?,?,?,?,?)");
for (const u of USERS) for (const s of SECTIONS) ins.run(u, 'it:' + s, 'elhadidi', nowIso, exp, 'itperms.grant');

const IP = require('../itperms');
const matrix = () => USERS.map((u) => SECTIONS.map((s) => IP.has({ username: u, role: 'admin' }, s) ? 1 : 0).join(''));
const before = matrix();
ok(before.every((r) => r === '1111111'), 'قبل الهجرة: التلاتة عندهم السبع أقسام من caps', before);

const out = execFileSync(process.execPath, [path.join(__dirname, '..', 'scripts', 'migrate-caps-to-perm-grant.js'), '--write'], { env: process.env, encoding: 'utf8' });
const copied = Number((out.match(/copied=(\d+)/) || [])[1] || 0);
ok(copied === 21, 'الهجرة نسخت ٢١ منحة', copied);
const pg = D.db.prepare("SELECT COUNT(*) c FROM perm_grant WHERE screen LIKE 'it:%'").get().c;
ok(pg === 21, 'perm_grant فيه ٢١ صف it:*', pg);

// نمنع caps من الإجابة عشان نتأكد إن perm_grant لوحده شايل الشغل
const capsMod = require('../caps');
const orig = capsMod.can;
capsMod.can = () => false;
const after = matrix();
capsMod.can = orig;

ok(JSON.stringify(after) === JSON.stringify(before), 'المصفوفة قبل/بعد متطابقة بالحرف (perm_grant لوحده شايل الشغل)', { before, after });
const diff = USERS.map((u, i) => before[i] === after[i] ? null : u).filter(Boolean);
ok(diff.length === 0, 'صفر فرق في ٢١ صلاحية × ٣ مستخدمين', diff);

// ومفيش تكرار لو الهجرة اشتغلت تاني
const out2 = execFileSync(process.execPath, [path.join(__dirname, '..', 'scripts', 'migrate-caps-to-perm-grant.js'), '--write'], { env: process.env, encoding: 'utf8' });
ok(/copied=0/.test(out2), 'إعادة تشغيل الهجرة مش بتضاعف', out2.trim().split('\n').pop());

console.log('المصفوفة (٧ أقسام × ٣ مستخدمين):');
USERS.forEach((u, i) => console.log('  ' + u.padEnd(10) + ' قبل=' + before[i] + '  بعد=' + after[i]));
console.log('النتيجة: نجح ' + pass + ' · فشل ' + fail);
process.exit(fail ? 1 : 0);
