'use strict';
// لوحة الـ IT وبلاغات الأعطال: صحة النظام في مكان واحد (نسخ احتياطي، أمان، إيميل، اشتراكات تقنية، مهام IT، بلاغات).
// الوصول: مدير النظام والتنفيذي ومسؤول IT (علامة it_officer على المستخدم). أي موظف يفتح بلاغ ويتابع بلاغاته هو بس.
// ما فيش هنا أسرار: لا باسوردات ولا مفاتيح ولا بيانات عملاء. الأرقام والحالات بس.
const fs = require('node:fs'); const path = require('node:path');
const D = require('./db'); const M = require('./meta'); const K = require('./compute'); const S = require('./states');

const CATS = ['تطبيق الموبايل', 'الموقع', 'نظام الموظفين', 'الدخول والحساب', 'الإيميل', 'الأجهزة والشبكة', 'أخرى'];
const PRIOS = ['عاجل', 'عالي', 'متوسط', 'منخفض'];
const ST = { new: 'جديد', in_progress: 'قيد المعالجة', waiting: 'بانتظار رد', resolved: 'تم الحل', closed: 'مغلق' };
const clip = (v, n) => String(v ?? '').trim().slice(0, n);
const isIT = (u) => M.MANAGERS.includes(u.role) || !!(u.it_officer || D.db.prepare('SELECT it_officer FROM users WHERE id=?').get(u.id)?.it_officer);
const ASSET_KINDS = ['سيرفر', 'لابتوب', 'كمبيوتر مكتبي', 'موبايل', 'تابلت', 'طابعة', 'شبكة (راوتر / سويتش)', 'حساب سحابي', 'أخرى'];
const ASSET_ST = ['يعمل', 'في الصيانة', 'خارج الخدمة', 'مباع / مستغنى عنه'];
const assetCode = () => { const r = D.db.prepare('SELECT code FROM it_assets ORDER BY id DESC LIMIT 1').get(); return 'AS-' + String(r ? parseInt(r.code.slice(3), 10) + 1 : 1).padStart(3, '0'); };
const daysTo = (iso) => iso ? Math.round((Date.parse(String(iso).slice(0, 10)) - Date.parse(require('./dzday').today())) / 86400000) : null;
const assetView = (a) => ({ code: a.code, name: a.name, kind: a.kind || '', serial: a.serial || '', assigned_to: a.assigned_to || '', location: a.location || '', purchase_date: a.purchase_date || null, cost: a.cost ?? null, warranty_end: a.warranty_end || null, warranty_days: daysTo(a.warranty_end), status: a.status, contract: a.contract || '', notes: a.notes || '' });
const nextCode = () => { const r = D.db.prepare('SELECT code FROM it_tickets ORDER BY id DESC LIMIT 1').get(); return 'IT-' + String(r ? parseInt(r.code.slice(3), 10) + 1 : 1).padStart(4, '0'); };
const view = (t, withComments) => Object.assign({ code: t.code, title: t.title, body: t.body || '', category: t.category, priority: t.priority, status: t.status, status_label: ST[t.status], reporter: t.reporter, reporter_name: t.reporter_name || t.reporter, assignee: t.assignee || '', assignee_name: t.assignee_name || '', resolution: t.resolution || '', created_at: t.created_at, updated_at: t.updated_at, resolved_at: t.resolved_at || null },
  withComments ? { comments: D.db.prepare('SELECT by_user, text, at FROM it_comments WHERE ticket=? ORDER BY id').all(t.code) } : {});

function dashboard() {
  const c = K.computeAll(); const today = c.today; const now = Date.now(); const day = new Date(now - 86400000).toISOString();
  let backup = null; try { backup = require('./backup').status(); } catch { /* غير متظبط */ }
  const staffRoles = "role NOT IN ('portal','driver','applicant','agent')"; const staff = D.db.prepare(`SELECT id, username, name, role, active, totp_enabled, must_change, is_super FROM users WHERE ${staffRoles}`).all(); const act = staff.filter(x => x.active);
  let dbMb = null; try { dbMb = Math.round(fs.statSync(path.join(D.DATA_DIR, 'app.db')).size / 1048576 * 10) / 10; } catch { /* */ }
  const ML = require('./mail'); const EX = require('./extras');
  const tasks = (c.R.tasks || []).filter(t => t.category === 'IT' && !['مكتملة', 'ملغاة'].includes(t.status)); const late = tasks.filter(t => t.due_status === 'متأخرة');
  const tk = D.db.prepare("SELECT * FROM it_tickets WHERE status NOT IN ('resolved','closed') ORDER BY CASE priority WHEN 'عاجل' THEN 0 WHEN 'عالي' THEN 1 WHEN 'متوسط' THEN 2 ELSE 3 END, id").all();
  const subs = (c.R.subscriptions || []).filter(s => s.sub_status !== 'ساري' || s.kind === 'دومين واستضافة').slice(0, 20);
  return {
    generated_at: new Date().toISOString(),
    system: { schema_ver: D.getSettings().schema_ver || null, node: process.version, uptime_hours: Math.round(process.uptime() / 360) / 10, db_mb: dbMb, two_factor_feature: !!(EX.FEATURES && EX.FEATURES.twofa), smtp_configured: !!ML.config(), sessions: D.db.prepare('SELECT COUNT(*) n FROM sessions WHERE expires>?').get(now).n },
    backup: backup ? { configured: !!backup.configured, last_ack: backup.last_ack || null, hours_since: backup.hours ?? null, late: !!backup.late, local_files: backup.local_files ?? 0 } : { configured: false },
    security: { staff_total: staff.length, staff_active: act.length, with_2fa: act.filter(x => x.totp_enabled).length, without_2fa: act.filter(x => !x.totp_enabled).map(x => ({ username: x.username, name: x.name, role: x.role })), must_change_password: act.filter(x => x.must_change).length, supers: staff.filter(x => x.is_super && x.active).length,
      failed_logins_24h: D.db.prepare("SELECT COUNT(*) n FROM audit WHERE action='login_fail' AND at>?").get(day).n, recent_alerts: D.db.prepare("SELECT at, user, action, detail FROM audit WHERE entity='security' ORDER BY id DESC LIMIT 8").all().map(r => ({ at: r.at, by: r.user, action: r.action, title: (() => { try { return JSON.parse(r.detail || '{}').title || ''; } catch { return ''; } })() })) },
    email: { failed_24h: D.db.prepare("SELECT COUNT(*) n FROM email_log WHERE status='failed' AND at>?").get(day).n, sent_24h: D.db.prepare("SELECT COUNT(*) n FROM email_log WHERE status='sent' AND at>?").get(day).n },
    subscriptions: subs.map(s => ({ code: s.code, name: s.name, kind: s.kind, importance: s.importance, next_renewal: s.next_renewal, days_left: s.days_left, status: s.sub_status, blocks_ops: s.blocks_ops === 'نعم' })),
    tasks: { open: tasks.length, overdue: late.length, items: tasks.sort((a, b) => String(a.due || '9999').localeCompare(String(b.due || '9999'))).slice(0, 8).map(t => ({ code: t.code, title: t.title, assignee: t.assignee_name || '', due: t.due || null, status: t.due_status || t.status })) },
    tickets: { open: tk.length, urgent: tk.filter(t => t.priority === 'عاجل').length, unassigned: tk.filter(t => !t.assignee).length, oldest: tk.slice(0, 6).map(t => view(t, false)) },
    assets: (() => { const all = D.db.prepare('SELECT * FROM it_assets').all(); const live = all.filter(a => a.status !== 'مباع / مستغنى عنه'); return { total: live.length, out_of_service: live.filter(a => a.status === 'خارج الخدمة').length, in_repair: live.filter(a => a.status === 'في الصيانة').length, warranty_soon: live.filter(a => a.warranty_end && daysTo(a.warranty_end) !== null && daysTo(a.warranty_end) <= 60).map(a => ({ code: a.code, name: a.name, warranty_end: a.warranty_end, days: daysTo(a.warranty_end) })) }; })(),
    contracts: (c.R.subscriptions || []).filter(s => s.kind === 'عقد صيانة').map(s => ({ code: s.code, name: s.name, next_renewal: s.next_renewal, days_left: s.days_left, status: s.sub_status })),
    today };
}

async function route({ req, res, url, p, method, u, send, readBody, bad, forbid, nf }) {
  if (p[0] !== 'it') return false; const ok = (x) => (send(res, 200, x), true); const it = isIT(u);
  if (method === 'GET' && p[1] === 'meta') return ok({ categories: CATS, priorities: PRIOS, states: ST, is_it: it });
  if (method === 'GET' && p[1] === 'dashboard') { if (!it) throw forbid('لوحة الـ IT لمسؤول الـ IT والإدارة'); return ok(dashboard()); }
  if (p[1] === 'assets') {   // سجل أصول الـ IT (أجهزة وسيرفرات وحسابات سحابية)
    if (!it) throw forbid('سجل الأصول لمسؤول الـ IT'); const ASSET_META = { kinds: ASSET_KINDS, statuses: ASSET_ST };
    if (method === 'GET' && !p[2]) return ok(Object.assign({ assets: D.db.prepare('SELECT * FROM it_assets ORDER BY id DESC LIMIT 1000').all().map(assetView) }, ASSET_META));
    const b = await readBody(req); const clean = (cur) => { const o = {}; const has = (k) => k in b; if (!cur || has('name')) { o.name = clip(b.name, 100); if (o.name.length < 2) throw bad('اكتب اسم الأصل'); } if (!cur || has('kind')) o.kind = ASSET_KINDS.includes(b.kind) ? b.kind : 'أخرى'; if (has('serial')) o.serial = clip(b.serial, 60) || null; if (has('assigned_to')) o.assigned_to = clip(b.assigned_to, 80) || null; if (has('location')) o.location = clip(b.location, 80) || null; if (has('notes')) o.notes = clip(b.notes, 400) || null;
      for (const k of ['purchase_date', 'warranty_end']) if (has(k)) { if (b[k] && !/^\d{4}-\d{2}-\d{2}$/.test(String(b[k]))) throw bad('التاريخ بصيغة 2026-12-31'); o[k] = b[k] || null; } if (has('cost')) { const n = b.cost === '' || b.cost === null ? null : +b.cost; if (n !== null && !(n >= 0 && n < 1e9)) throw bad('التكلفة: رقم صحيح'); o.cost = n; }
      if (has('status')) { if (!ASSET_ST.includes(b.status)) throw bad('حالة غير صحيحة'); o.status = b.status; } else if (!cur) o.status = 'يعمل';
      if (has('contract')) { const c = clip(b.contract, 20).toUpperCase(); if (c && !K.computeAll().R.subscriptions.some(s => s.code === c && s.kind === 'عقد صيانة')) throw bad('كود عقد الصيانة غير موجود (سجّله في الاشتراكات والتراخيص بنوع عقد صيانة)'); o.contract = c || null; } return o; };
    if (method === 'POST' && !p[2]) { const o = clean(null); const code = assetCode(); const now = new Date().toISOString(); D.db.prepare('INSERT INTO it_assets(code,name,kind,serial,assigned_to,location,purchase_date,cost,warranty_end,status,contract,notes,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(code, o.name, o.kind, o.serial || null, o.assigned_to || null, o.location || null, o.purchase_date || null, o.cost ?? null, o.warranty_end || null, o.status, o.contract || null, o.notes || null, u.username, now, now); D.audit(u.username, 'it_asset_add', 'it', code, { name: o.name }); return ok({ code }); }
    const a = D.db.prepare('SELECT * FROM it_assets WHERE code=?').get(String(p[2] || '').toUpperCase()); if (!a) throw nf('الأصل غير موجود');
    if (method === 'PUT') { const o = clean(a); const ks = Object.keys(o); if (ks.length) D.db.prepare('UPDATE it_assets SET ' + ks.map(k => k + '=?').join(',') + ', updated_at=? WHERE code=?').run(...ks.map(k => o[k]), new Date().toISOString(), a.code); D.audit(u.username, 'it_asset_edit', 'it', a.code, { keys: ks }); return ok({ ok: true }); }
    if (method === 'GET') return ok(assetView(a)); throw nf(); }
  if (p[1] !== 'tickets') throw nf();
  if (method === 'GET' && !p[2]) { const q = url.searchParams; let rows = D.db.prepare('SELECT * FROM it_tickets ORDER BY id DESC LIMIT 500').all(); if (!it) rows = rows.filter(t => t.reporter === u.username); if (q.get('status')) rows = rows.filter(t => t.status === q.get('status')); if (q.get('assignee') === 'me') rows = rows.filter(t => t.assignee === u.username); return ok({ tickets: rows.map(t => view(t, false)), is_it: it }); }
  if (method === 'POST' && !p[2]) { const b = await readBody(req); const title = clip(b.title, 140), body = clip(b.body, 3000); if (title.length < 5) throw bad('اكتب عنوان المشكلة (5 حروف على الأقل)'); if (body.length < 10) throw bad('اوصف المشكلة (10 حروف على الأقل)');
    const open = D.db.prepare("SELECT COUNT(*) n FROM it_tickets WHERE reporter=? AND status NOT IN ('resolved','closed')").get(u.username).n; if (open >= 15) throw bad('عندك بلاغات كتير مفتوحة. استنى حلها الأول.');
    const code = nextCode(); const now = new Date().toISOString(); const prio = PRIOS.includes(b.priority) ? b.priority : 'متوسط'; const cat = CATS.includes(b.category) ? b.category : 'أخرى';
    D.db.prepare('INSERT INTO it_tickets(code,title,body,category,priority,status,reporter,reporter_name,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)').run(code, title, body, cat, prio, 'new', u.username, u.name || u.username, now, now);
    D.audit(u.username, 'it_ticket', 'it', code, { priority: prio });
    const NT = require('./notify'); NT.safe(() => { const ids = D.db.prepare("SELECT id FROM users WHERE active=1 AND (it_officer=1 OR role IN ('admin'))").all().map(r => r.id); if (ids.length) NT.notify(ids, { title: (prio === 'عاجل' ? 'بلاغ IT عاجل: ' : 'بلاغ IT جديد: ') + title, body: `${u.name || u.username} • ${cat}`, url: '/staff/#/it', tag: 'it-' + code + '-new' , type: 'it'}); });
    return ok({ code }); }
  const t = D.db.prepare('SELECT * FROM it_tickets WHERE code=?').get(String(p[2] || '').toUpperCase()); if (!t || (!it && t.reporter !== u.username)) throw nf('البلاغ غير موجود');
  if (method === 'GET' && !p[3]) return ok(view(t, true));
  const b = await readBody(req); const now = new Date().toISOString();
  if (method === 'POST' && p[3] === 'comment') { const text = clip(b.text, 1000); if (text.length < 2) throw bad('اكتب التعليق'); D.db.prepare('INSERT INTO it_comments(ticket,by_user,text,at) VALUES(?,?,?,?)').run(t.code, u.username, text, now); D.db.prepare('UPDATE it_tickets SET updated_at=? WHERE code=?').run(now, t.code);
    if (!it && t.status === 'waiting') { S.assertMove('it_tickets', 'waiting', 'in_progress', undefined, bad); D.db.prepare("UPDATE it_tickets SET status='in_progress' WHERE code=?").run(t.code); }   // رد صاحب البلاغ يرجّعه للمعالجة
    return ok({ ok: true }); }
  if (!it) throw forbid('إدارة البلاغات لمسؤول الـ IT');
  if (method === 'POST' && p[3] === 'assign') { const who = b.to === 'me' || !b.to ? u : D.db.prepare("SELECT id, username, name FROM users WHERE username=? AND active=1 AND (it_officer=1 OR role IN ('admin','executive'))").get(clip(b.to, 40)); if (!who) throw bad('اختر مسؤول IT نشط'); D.db.prepare('UPDATE it_tickets SET assignee=?, assignee_name=?, updated_at=? WHERE code=?').run(who.username, who.name || who.username, now, t.code); D.audit(u.username, 'it_assign', 'it', t.code, { to: who.username }); return ok({ ok: true }); }
  if (method === 'POST' && p[3] === 'status') { const to = Object.keys(ST).includes(b.to) ? b.to : null; if (!to) throw bad('حالة غير صحيحة'); S.assertMove('it_tickets', t.status, to, undefined, bad); const res_ = clip(b.resolution, 500); if (to === 'resolved' && res_.length < 5) throw bad('اكتب ما تم لحل المشكلة');
    D.db.prepare("UPDATE it_tickets SET status=?, resolution=COALESCE(?, resolution), resolved_at=CASE WHEN ? IN ('resolved','closed') THEN COALESCE(resolved_at, ?) ELSE NULL END, assignee=COALESCE(assignee, ?), assignee_name=COALESCE(assignee_name, ?), updated_at=? WHERE code=?").run(to, res_ || null, to, now, t.assignee ? null : u.username, t.assignee ? null : (u.name || u.username), now, t.code); D.audit(u.username, 'it_' + to, 'it', t.code, {});
    const NT = require('./notify'); NT.safe(() => { const r = D.db.prepare('SELECT id FROM users WHERE username=?').get(t.reporter); if (r && r.id !== u.id) NT.notify([r.id], { title: `بلاغك ${t.code}: ${ST[to]}`, body: t.title, url: '/staff/#/it', tag: 'it-' + t.code + '-' + to , type: 'it'}); }); return ok({ ok: true }); }
  throw nf();
}
// تنبيه الـ IT (قاعدة الأتمتة itwatch): أمور تحتاج تدخلًا. وترجع أسطرًا فقط إن وُجد شيء.
function watchLines() {
  const d = dashboard(); const L = []; const h2 = new Date(Date.now() - 2 * 3600e3).toISOString();
  const stale = D.db.prepare("SELECT COUNT(*) n FROM it_tickets WHERE status='new' AND priority IN ('عاجل','عالي') AND created_at<?").get(h2).n; if (stale) L.push(`${stale} بلاغ عاجل أو عالي من غير استلام من أكتر من ساعتين`);
  if (d.backup.configured && d.backup.late) L.push(`النسخ الاحتياطي واقف: آخر نسخة من ${d.backup.hours_since ?? '؟'} ساعة`); else if (!d.backup.configured) L.push('نسخ جوجل درايف غير مضبوط');
  if (d.security.failed_logins_24h >= 10) L.push(`${d.security.failed_logins_24h} محاولة دخول فاشلة آخر 24 ساعة`); if (d.security.without_2fa.length) L.push(`${d.security.without_2fa.length} موظف من غير تحقق بخطوتين`);
  const subs = d.subscriptions.filter(s => s.status !== 'ساري'); if (subs.length) L.push(`${subs.length} اشتراك أو ترخيص تقني منتهي أو قرّب: ${subs.slice(0, 3).map(s => s.name).join('، ')}`);
  const ct = d.contracts.filter(s => s.status !== 'ساري'); if (ct.length) L.push(`${ct.length} عقد صيانة منتهي أو قرّب`); if (d.assets.warranty_soon.length) L.push(`${d.assets.warranty_soon.length} أصل ضمانه قرّب ينتهي`); if (d.assets.out_of_service) L.push(`${d.assets.out_of_service} أصل خارج الخدمة`);
  if (d.tasks.overdue) L.push(`${d.tasks.overdue} مهمة IT متأخرة`); if (d.email.failed_24h >= 3) L.push(`${d.email.failed_24h} إيميل فشل آخر 24 ساعة`);
  return L;
}
module.exports = { route, dashboard, isIT, watchLines, CATS, PRIOS, ST };
