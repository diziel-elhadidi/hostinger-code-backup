'use strict';
// سجل النشاط الموحد (قرار المالك 50242112/50271174 عبر Main، تنفيذ p54h17 بأمر 51368999):
// كل أحداث النظام في مصدر واحد (التدقيق + النسخ الاحتياطي + البريد). الاحتفاظ 365 يوم (قرار المالك 2026-12-11: مطابقة سياسة الخصوصية المنشورة — سجلات الدخول والأعطال ١٢ شهرًا) (حذف تلقائي عند التشغيل وكل 6 ساعات).
// الـIP يُسجَّل مع كل حدث (عمود audit.ip من p54h17): الكامل للمالك فقط وكل اطلاع منه يُسجَّل، ومقنّع لباقي الأدمنز.
const D = require('./db');
const RET_DAYS = 365;
function prune() {
  const cut = new Date(Date.now() - RET_DAYS * 86400000).toISOString();
  const n = 0;   // 2026-12-13: سجل التدقيق append-only على مستوى قاعدة البيانات — لا حذف. والأرشفة بنسخة يومية في private-backups-diziel.
  if (n) D.db.prepare('INSERT INTO audit(at,user,action,entity,code,detail) VALUES(?,?,?,?,?,?)').run(new Date().toISOString(), 'النظام', 'actlog_prune', 'security', '', JSON.stringify({ deleted: n, retention_days: RET_DAYS }));
  return n;
}
let timer = null;
function start() { try { prune(); } catch {} if (timer) return; timer = setInterval(() => { try { prune(); } catch {} }, 6 * 3600 * 1000); if (timer.unref) timer.unref(); }
const maskIp = (ip) => { ip = String(ip || ''); if (!ip) return ''; const m = ip.match(/^(\d{1,3}\.\d{1,3})\.\d{1,3}\.\d{1,3}$/); if (m) return m[1] + '.•.•'; if (ip.includes(':')) return ip.split(':').slice(0, 4).join(':') + ':…'; return ip.slice(0, 4) + '…'; };
function list(u, q) {
  const owner = require('./backupx').ownerNames().includes(String(u.username).toLowerCase());
  const rows = [];
  for (const r of D.db.prepare('SELECT * FROM audit ORDER BY id DESC LIMIT 1500').all()) rows.push({ at: r.at, src: 'تدقيق', user: r.user, action: r.action, entity: r.entity || '', code: r.code || '', detail: r.detail || '', ip: r.ip || '' });
  try { for (const r of D.db.prepare('SELECT * FROM backup_log ORDER BY id DESC LIMIT 300').all()) rows.push({ at: r.ts, src: 'نسخ', user: r.user || '-', action: r.ok ? 'backup_ok' : 'backup_fail', entity: 'settings', code: r.name || r.dest || '', detail: [r.note || '', r.place || ''].filter(Boolean).join(' · '), ip: '' }); } catch {}
  try { for (const r of D.db.prepare('SELECT * FROM email_log ORDER BY id DESC LIMIT 300').all()) rows.push({ at: r.at, src: 'بريد', user: r.by_user || '-', action: r.status === 'sent' ? 'mail_sent' : 'mail_failed', entity: r.entity || '', code: r.ref || '', detail: `إلى: ${r.to_addr || ''} · ${r.subject || ''}${r.error ? ' · خطأ: ' + r.error : ''}`, ip: '' }); } catch {}
  // DEF-156 (٣١ ديسمبر ٢٠٢٦): السجل الموحد كان بيجمع تدقيق + نسخ + بريد، وسجل النشاط الميداني
  // (action_log — كل فعل على الحقول) مكانش مدموج، فالبند «سجل تدقيق وسجل نشاط موحد لكل فعل» ماكانش متحقق.
  try { for (const r of D.db.prepare('SELECT at,username,action,entity,entity_id,item_code,ip,ok FROM action_log ORDER BY id DESC LIMIT 1000').all())
    rows.push({ at: r.at, src: 'نشاط', user: r.username || '-', action: r.action || '', entity: r.entity || '', code: r.entity_id || r.item_code || '', ip: r.ip || '', ok: r.ok == null ? null : !!r.ok }); } catch (e) { }
  rows.sort((a, b) => String(b.at).localeCompare(String(a.at)));
  const f = { user: String(q.get('user') || '').trim(), src: String(q.get('src') || '').trim(), act: String(q.get('act') || '').trim(), text: String(q.get('q') || '').trim().toLowerCase(), from: String(q.get('from') || '').trim(), to: String(q.get('to') || '').trim() };
  let out = rows.filter(r => (!f.user || r.user === f.user) && (!f.src || r.src === f.src) && (!f.act || r.action === f.act) && (!f.from || r.at >= f.from) && (!f.to || r.at <= f.to + 'T23:59:59') && (!f.text || [r.user, r.action, r.code, r.entity, r.detail].join(' ').toLowerCase().includes(f.text)));
  const total = out.length; out = out.slice(0, 500);
  if (!owner) for (const r of out) r.ip = maskIp(r.ip);
  if (owner) D.db.prepare('INSERT INTO audit(at,user,action,entity,code,detail) VALUES(?,?,?,?,?,?)').run(new Date().toISOString(), u.username, 'actlog_view', 'security', '', JSON.stringify({ full_ip: true, filters: Object.fromEntries(Object.entries(f).filter(([, v]) => v)) }));   // كل اطلاع بالـIP الكامل يُسجل (القرار)
  return { rows: out, total, full_ip: owner, retention_days: RET_DAYS };
}
module.exports = { start, list, prune, maskIp, RET_DAYS };
