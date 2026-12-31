'use strict';
// scripts/migrate-caps-to-perm-grant.js — DEF-PERMS-ONE-TABLE (٣١ ديسمبر ٢٠٢٦)
// perm_grant هو مرجع الصلاحيات (قرار main). caps بيحمل ٢١ منحة `it:<section>` لثلاثة مستخدمين،
// وperm_grant بيحمل ٢٢ شاشة — صفر تداخل. الهجرة بتنقل الـit:* بنفس الاسم (screen='it:backup' …).
// الترتيب الإجباري: نسخ كل منحة الأول، وبعدها caps قراءة فقط. مفيش حذف من caps.
//   node scripts/migrate-caps-to-perm-grant.js            (معاينة)
//   node scripts/migrate-caps-to-perm-grant.js --write    (تنفيذ)
const D = require('../db');
const WRITE = process.argv.includes('--write');
const now = new Date().toISOString();

const rows = D.db.prepare('SELECT * FROM caps WHERE revoked_at IS NULL').all();
const have = new Set(D.db.prepare('SELECT lower(username) u, screen s FROM perm_grant WHERE revoked_at IS NULL').all().map((r) => r.u + '|' + r.s));
const plan = rows.map((c) => ({
  id: c.id, username: String(c.subject || '').toLowerCase(), screen: String(c.cap || ''),
  from_at: c.granted_at || now, to_at: c.expires_at || null, granted_by: c.granted_by || 'migration',
  exists: have.has(String(c.subject || '').toLowerCase() + '|' + String(c.cap || '')),
  expired: !!(c.expires_at && String(c.expires_at) <= now)
}));
console.log('caps open=' + rows.length + ' · already in perm_grant=' + plan.filter((x) => x.exists).length + ' · to copy=' + plan.filter((x) => !x.exists).length + ' · expired=' + plan.filter((x) => x.expired).length);
for (const x of plan.filter((p) => !p.exists)) console.log('  COPY ' + x.username + ' · ' + x.screen + ' · to=' + (x.to_at || 'open') + (x.expired ? ' (منتهية)' : ''));
if (!WRITE) { console.log('معاينة بس. للتنفيذ: --write'); process.exit(0); }
const ins = D.db.prepare("INSERT INTO perm_grant(kind,username,screen,action,from_at,to_at,granted_by,granted_at,reason) VALUES('delegate',?,?,'*',?,?,?,?,?)");
let n = 0;
D.tx(() => { for (const x of plan.filter((p) => !p.exists)) n += ins.run(x.username, x.screen, x.from_at, x.to_at, x.granted_by, now, 'migrated from caps#' + x.id).changes; });
console.log('copied=' + n);
