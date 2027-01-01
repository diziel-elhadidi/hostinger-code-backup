'use strict';
// الأتمتة: رسائل تُرسَل وحدها في موعدها أو أول ما يحدث شيء، دون أن يفتح أحد النظام.
// القواعد ثابتة في الكود (RULES) والإدارة بتشغّلها أو توقفها وتغيّر الميعاد والمستلمين والقناة (إشعار الموبايل / الإيميل).
// كل دقيقة: القواعد المجدولة التي جاء ميعادها تعمل مرة واحدة (ولو كان السيرفر نائمًا وقت الميعاد تُلحَق خلال 6 ساعات)،
// وقواعد الأحداث تبحث عن الجديد وتسجّل ما أُرسل في auto_sent حتى لا يتكرر.
//   GET  /api/automation               القواعد + السجل + إعدادات الإيميل (من غير الباسورد)
//   PUT  /api/automation/<key>         { on, time, day, roles, channels }
//   POST /api/automation/<key>/test    تشغيل تجربة: الرسالة توصل للي داس بس
//   PUT  /api/automation-mail          إعدادات الإيميل (مدير النظام)    DELETE: مسحها    POST /api/automation-mail/test: إيميل تجربة
const D = require('./db'); const M = require('./meta'); const K = require('./compute'); const SC = require('./scope'); const NT = require('./notify'); const ML = require('./mail');

const STAFF = Object.keys(M.ROLES);
const MANAGE = ['admin', 'executive'];
const DAYS = ['الأحد', 'الاتنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة', 'السبت'];
// kind: daily | weekly | event | watch
const RULES = {
  daily_report: { title: 'التقرير اليومي 9:00', kind: 'daily', time: '09:00', roles: ['reports'], channels: ['push'], on: 1, desc: 'نقلات اليوم والمهام المفتوحة — من teamroles.runReport("reports")' },
  security_report: { title: 'تقرير الأمن 8:00', kind: 'daily', time: '08:00', roles: ['infosec'], channels: ['push'], on: 1, desc: 'جلسات مفتوحة وأجهزة معلّقة — أعداد ومعرّفات بس — من teamroles.runReport("infosec")' },
  followup_report: { title: 'تقرير المتابعة 9:30', kind: 'daily', time: '09:30', roles: ['followup'], channels: ['push'], on: 1, desc: 'متابعات مستحقة وعملاء واقفين — أسماء بس بلا مبالغ' },
  morning: { title: 'ملخص الصبح للإدارة', kind: 'daily', time: '08:00', roles: ['admin', 'executive', 'ops_mgr'], channels: ['push', 'email'], on: 1, desc: 'أرقام امبارح والنهارده والتنبيهات المفتوحة في رسالة واحدة' },
  followups: { title: 'متابعات النهارده للسيلز', kind: 'daily', time: '09:00', roles: ['sales', 'sales_mgr'], channels: ['push'], on: 1, desc: 'كل مندوب يوصله متابعاته المتأخرة واللي ميعادها النهارده' },
  assigned: { title: 'رحلة اتسندت ← السواق', kind: 'event', to: 'السواق المسند (تطبيق السواق)', channels: ['push'], on: 1, desc: 'أول ما الرحلة تتعتمد وتتسند لسواق' },
  delivered: { title: 'الرحلة اتسلمت ← العميل', kind: 'event', to: 'حسابات العميل على البوابة', channels: ['push', 'email'], on: 1, desc: 'لما الرحلة تتسلم ويترفع إثبات التسليم' },
  licenses: { title: 'تراخيص قربت تخلص', kind: 'weekly', day: 0, time: '10:00', roles: ['operations', 'ops_mgr', 'data', 'fleet_mgr'], channels: ['push', 'email'], on: 1, desc: 'تراخيص الشاحنات ورخص السائقين المنتهية أو التي قاربت على الانتهاء' },
  overdue: { title: 'مستحقات متأخرة', kind: 'weekly', day: 0, time: '10:00', roles: ['acc_mgr', 'accountant'], channels: ['email'], on: 0, desc: 'العملاء الذين عليهم مبالغ متأخرة أو تجاوزوا حد الائتمان' },
  backup: { title: 'الباك أب ما اتعملش', kind: 'watch', roles: ['admin'], channels: ['push', 'email'], on: 1, desc: 'إن لم تُحفظ نسخة احتياطية على جوجل درايف من 26 ساعة' },
  tasks: { title: 'مهام متأخرة ← صاحبها', kind: 'daily', time: '16:00', roles: STAFF, channels: ['push'], on: 0, desc: 'كل موظف يوصله المهام المتأخرة المكلّف بيها' },
};
const CATCHUP = 6 * 3600e3, BACKUP_HOURS = 26;

// ---------- الحالة ----------
const rowOf = (k) => D.db.prepare('SELECT * FROM auto_rules WHERE key=?').get(k);
function cfgOf(k) {
  const def = RULES[k], r = rowOf(k); let c = {}; try { c = r ? JSON.parse(r.cfg || '{}') : {}; } catch {}
  return { key: k, title: def.title, kind: def.kind, desc: def.desc, to: def.to || null, on: c.on ?? def.on, time: c.time || def.time || null, day: c.day ?? def.day ?? null, roles: c.roles || def.roles || null, channels: c.channels || def.channels, last_slot: r ? r.last_slot : null, last_run: r ? r.last_run : null, last_ok: r ? r.last_ok : null, last_msg: r ? r.last_msg : null, base: !!c.base };
}
function saveCfg(k, patch) { const cur = cfgOf(k); const c = { on: cur.on, time: cur.time, day: cur.day, roles: cur.roles, channels: cur.channels, base: cur.base }; Object.assign(c, patch);
  D.db.prepare('INSERT INTO auto_rules(key,cfg) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET cfg=excluded.cfg').run(k, JSON.stringify(c)); }
function mark(k, ok, msg, slot) { D.db.prepare('INSERT INTO auto_rules(key,cfg) VALUES(?,?) ON CONFLICT(key) DO NOTHING').run(k, '{}');
  D.db.prepare('UPDATE auto_rules SET last_run=?, last_ok=?, last_msg=?' + (slot ? ', last_slot=?' : '') + ' WHERE key=?').run(...[D.now(), ok ? 1 : 0, String(msg || '').slice(0, 300)], ...(slot ? [slot] : []), k); }
const skip = (k, slot) => { mark(k, true, '', slot); D.db.prepare('UPDATE auto_rules SET last_run=NULL, last_ok=NULL, last_msg=NULL WHERE key=? AND last_slot=?').run(k, slot); };   // ميعاد اتعدّى من غير تشغيل
function log(k, ok, sent, detail, test) {
  D.db.prepare('INSERT INTO auto_log(at,rule,ok,sent,detail,test) VALUES(?,?,?,?,?,?)').run(D.now(), k, ok ? 1 : 0, sent || 0, String(detail || '').slice(0, 300), test ? 1 : 0);
  if (Math.random() < 0.05) try { D.db.prepare('DELETE FROM auto_log WHERE at < ?').run(new Date(Date.now() - 90 * 864e5).toISOString()); } catch (e) {
    console.error('[swallow-fixed] automation.js:44 — الكتابة فشلت:', e && e.message);
}
}

// ---------- المستلمين والإرسال ----------
const USER_COLS = 'id,username,name,role,employee,active,party,perms,hr_officer,email';
function usersOfRoles(roles) { const rs = (roles || []).filter(r => STAFF.includes(r)); if (!rs.length) return [];
  return D.db.prepare(`SELECT ${USER_COLS} FROM users WHERE active=1 AND role IN (${rs.map(() => '?').join(',')})`).all(...rs).map(r => SC.norm(r)); }
const userById = (id) => { const r = D.db.prepare(`SELECT ${USER_COLS} FROM users WHERE id=?`).get(id); return r ? SC.norm(r) : null; };
const siteUrl = () => ((ML.config() || {}).site_url || process.env.PUBLIC_URL || 'https://dashboard.diziel.app').replace(/\/+$/, '');
// msgs: [{ user, title, lines, url }] → إشعار + إيميل حسب قنوات القاعدة
async function deliver(k, channels, msgs) {
  // EX-117d: عنوان واحد = إيميل واحد (حسابين بنفس البريد ميبعتوش مرتين)
  let push = 0, mails = [], blocked = 0; const seenTo = new Set(), seenBad = new Set();
  for (const m of msgs) {
    if (channels.includes('push')) push += NT.safe(() => NT.notify([m.user.id], { title: m.title, body: m.lines.join(' · '), url: m.url, tag: 'auto-' + k , type: 'it'}));
    if (channels.includes('email') && m.user.email && ML.EMAIL_RE.test(m.user.email)) {
      const _to = String(m.user.email).trim().toLowerCase();
      // 2026-12-15: العنوان الذي لا يستلم لا يُحسب «أُرسل»، ولا يُعدّ نجاحًا
      if (!ML.deliverable(m.user.email)) { if (!seenBad.has(_to)) { seenBad.add(_to); blocked++; } }
      else if (!seenTo.has(_to)) { seenTo.add(_to); const r = ML.render(m.title, m.lines, m.url ? siteUrl() + m.url : null, null, { lang: ML.langOf(m.user) }); mails.push({ to: m.user.email, subject: m.title, text: r.text, html: r.html }); }   // بند 444: كل عميل بلغته (prefs.lang)
    }
  }
  let sent = 0, err = null, skipped = 0;
  if (mails.length) { if (!ML.config()) err = 'البريد غير مهيأ'; else try { ({ sent, err, skipped } = await ML.send(mails)); } catch (e) { err = e.message; } }
  return { push, mail: sent, mailWanted: mails.length + blocked + skipped, mailBlocked: blocked + skipped, err };
}

// ---------- محتوى الرسايل ----------
const ymd = (d) => require('./cairoday').ymd(d);   // PL-575: تاريخ القاهرة مش UTC
const fmt = (n) => Math.round(+n || 0).toLocaleString('en-US');
const alertsOf = (u) => K.alerts(u, SC.scopedR(u)).items;
const top3 = (items) => items.slice(0, 3).map(a => `${a.title}${a.detail ? ' — ' + a.detail : ''}`);
function fromAlerts(u, kind, filter, head, url) {
  const items = alertsOf(u).filter(a => a.kind === kind && (!filter || filter(a))); if (!items.length) return null;
  return { user: u, title: head(items), lines: [...top3(items), ...(items.length > 3 ? [`و${items.length - 3} كمان`] : [])], url };
}
const BUILD = {
  morning(u) {
    const c = K.computeAll(); const R = SC.top(u) ? c.R : SC.scopedR(u, c); const now = new Date(), t = ymd(now), y = ymd(new Date(now.getTime() - 864e5));
    const AP = require('./approve'); const ops = (R.operations || []).filter(o => o.status !== 'ملغاة' && AP.isApproved(o));
    const lines = [`رحلات امبارح: ${ops.filter(o => o.start_date === y).length} بدأت · ${ops.filter(o => o.delivery_date === y).length} اتسلمت`, `رحلات اليوم: ${ops.filter(o => o.start_date === t).length} · عاملة الآن: ${ops.filter(o => K.ACTIVE.has(o.status)).length}`];
    if (M.FINANCE.includes(u.role)) { const col = (R.ledger || []).filter(l => l.type === 'تحصيل من عميل' && l.date === y && (l.cur || K.BASE) === K.BASE).reduce((s, l) => s + (+l.payment || 0), 0); lines.push(`تحصيل امبارح: ${fmt(col)} ج`); }
    const by = {}; for (const a of alertsOf(u)) if (a.level !== 'info') by[a.kind] = (by[a.kind] || 0) + 1;
    const al = Object.entries(by).map(([kd, n]) => `${kd} ${n}`); lines.push(al.length ? `تنبيهات مفتوحة: ${al.join(' · ')}` : 'لا تنبيهات مفتوحة');
    return [{ user: u, title: `صباح الخير — ملخص ${DAYS[now.getDay()]} ${t}`, lines, url: '/staff/#/dashboard' }];
  },
  followups: (u) => [fromAlerts(u, 'متابعات العملاء', a => a.level !== 'info', (it) => { const late = it.filter(a => a.level === 'bad').length; return `عندك ${it.length} متابعة النهارده${late ? ` (${late} متأخرة)` : ''}`; }, '/staff/#/leads')],
  licenses: (u) => [fromAlerts(u, 'التراخيص', null, (it) => `${it.length} ترخيص منتهي أو قرّب يخلص`, '/staff/#/trucks')],
  overdue: (u) => [fromAlerts(u, 'المستحقات', null, (it) => `${it.length} تنبيه مستحقات متأخرة`, '/staff/#/ledger')],
  tasks: (u) => [fromAlerts(u, 'المهام', a => a.level === 'bad', (it) => `عندك ${it.length} مهمة متأخرة`, '/staff/#/tasks')],
  backup(u) { const s = require('./backup').status(); if (!s.configured) return [];
    // 2026-12-20 (DEF-12): الحكم على أطزج نسخة متاحة (سحب السكريبت أو النسخة الليلية)، مش على last_ack لوحده
    const h = s.fresh_hours != null ? s.fresh_hours : (s.last_ack ? Math.round((Date.now() - Date.parse(s.last_ack)) / 3600e3) : null); if (h != null && h < BACKUP_HOURS) return [];
    const src = s.fresh_src === 'nightly' ? 'النسخة الليلية' : 'سحب سكريبت جوجل درايف';
    return [{ user: u, title: 'تنبيه: الباك أب متوقف', lines: [h == null ? 'مفيش أي نسخة ناجحة متسجلة' : `آخر ${src} من ${h} ساعة (أكتر من ${BACKUP_HOURS})`, 'اتأكد إن النسخة الليلية شغالة وإن سكريبت جوجل درايف شغال'], url: '/staff/#/settings' }]; },
};
// الأحداث: كل حدث له مرجع (ref) يُسجَّل أول ما يُرسَل
const AP_ = () => require('./approve');
const EVENTS = {
  assigned: { items: () => K.computeAll().R.operations.filter(o => o.driver && K.ACTIVE.has(o.status) && AP_().isApproved(o)), ref: (o) => `${o.code}:${o.driver}`,
    msgs: (o) => D.db.prepare(`SELECT ${USER_COLS} FROM users WHERE active=1 AND role='driver' AND party=?`).all(o.driver).map(u => ({ user: u, title: `رحلة جديدة ليك${require('./notifytext').tripLabel(o).has_route ? ': ' + require('./notifytext').tripLabel(o).ar : ''}`, lines: [`تحميل: ${o.from_place || '—'}${o.start_date ? ' — ' + o.start_date : ''}`, `تفريغ: ${o.to_place || '—'}`], url: '/staff/' })) },
  delivered: { items: () => K.computeAll().R.operations.filter(o => ['تم التسليم', 'مقفلة مالياً'].includes(o.status) && o._pod > 0), ref: (o) => o.code,
    msgs: (o) => {
      const _L = require('./notifytext').tripLabel(o);
      return NT.party(o.client).map(userById).filter(Boolean).map((u) => ({ user: u, title: (_L.has_route ? 'شحنتك ' + _L.ar + ' اتسلمت' : 'شحنتك اتسلمت'), lines: [_L.ar, 'تاريخ التسليم: ' + (o.delivery_date || '—'), 'إثبات التسليم موجود في البوابة'], url: '/client/#/shipment/' + encodeURIComponent(o.code) }));
    } },
};
function baseline(k) { const E = EVENTS[k]; if (!E) return; const ins = D.db.prepare('INSERT OR IGNORE INTO auto_sent(rule,ref,at) VALUES(?,?,?)'); const now = D.now(); D.tx(() => { for (const it of E.items()) ins.run(k, E.ref(it), now); }); saveCfg(k, { base: true }); }

// تشغيل قاعدة: لكل مستخدم من الأدوار المختارة (أو للي بيجرب بس)
async function runScheduled(k, onlyUser) {
  const c = cfgOf(k); const users = onlyUser ? [onlyUser] : usersOfRoles(c.roles); const msgs = [];
  for (const u of users) { try { for (const m of BUILD[k](u) || []) if (m) msgs.push(m); } catch (e) { console.error('automation', k, e && e.message); } }
  if (!msgs.length) return { ok: true, sent: 0, msg: onlyUser ? 'لا يوجد ما يُرسل إليك الآن (لا توجد بيانات تخصك في هذه القاعدة)' : 'لا شيء يُرسل' };
  const r = await deliver(k, c.channels, msgs); return summary(r, msgs.length);
}
function summary(r, n) { const parts = []; if (r.push) parts.push(`${r.push} إشعار`); if (r.mailWanted) parts.push(`${r.mail} من ${r.mailWanted} إيميل`); if (r.mailBlocked) parts.push(`${r.mailBlocked} عنوان لا يستلم`); const sent = r.push + r.mail;
  // لا شيء وصل = ليس نجاحًا، حتى لو لا خطأ
  const ok = !r.err && !(r.mailWanted > 0 && sent === 0);
  return { ok, sent, msg: (parts.join(' · ') || `${n} رسالة`) + (r.err ? ` — خطأ الإيميل: ${r.err}` : '') }; }
async function runEvent(k) {
  const E = EVENTS[k], c = cfgOf(k); if (!c.base) return baseline(k);
  const has = D.db.prepare('SELECT 1 FROM auto_sent WHERE rule=? AND ref=?'); const ins = D.db.prepare('INSERT OR IGNORE INTO auto_sent(rule,ref,at) VALUES(?,?,?)');
  // 2026-12-15 18:05 (main): منع التكرار — نفس المرجع مرة واحدة في التشغيل الواحد،
  // والحجز في auto_sent هو الذي يسمح بالإرسال (إن كان الصف موجودًا، يرجع الحجز changes=0 ونمر).
  const _seen = new Set();
  const fresh = E.items().filter((it) => { const r = E.ref(it); if (_seen.has(r)) return false; _seen.add(r); return !has.get(k, r); }).slice(0, 50); if (!fresh.length) return;
  for (const it of fresh) { const _r = E.ref(it); const _claim = ins.run(k, _r, D.now()); if (!_claim || _claim.changes === 0) continue; const msgs = E.msgs(it); if (!msgs.length) { log(k, true, 0, `${it.code}: لا حساب يستلم`); continue; }
    const s = summary(await deliver(k, c.channels, msgs), msgs.length); log(k, s.ok, s.sent, `${it.code} — ${s.msg}`); mark(k, s.ok, `${it.code} — ${s.msg}`); }
}
// ميعاد القاعدة المجدولة الأخير (لو عدّى) كـ { key, at }
function slotOf(c, now) {
  const [hh, mm] = String(c.time || '08:00').split(':').map(Number); const d = new Date(now); d.setHours(hh || 0, mm || 0, 0, 0);
  if (c.kind === 'weekly') { const back = (d.getDay() - (+c.day || 0) + 7) % 7; d.setDate(d.getDate() - back); if (d > now) d.setDate(d.getDate() - 7); }
  else if (d > now) d.setDate(d.getDate() - 1);
  return { key: ymd(d) + ' ' + (c.time || ''), at: d };
}
let busy = false;
async function tick() {
  if (busy) return; busy = true; const now = new Date();
  try {
    for (const k of Object.keys(RULES)) {
      let c; try { c = cfgOf(k); } catch { continue; } if (!c.on) continue;
      try {
        if (c.kind === 'event') await runEvent(k);
        else if (c.kind === 'watch') { const slot = ymd(now) + ' ' + String(now.getHours()).padStart(2, '0'); if (c.last_slot === slot) continue;   // كل ساعة مرة
          const last = D.db.prepare('SELECT at FROM auto_log WHERE rule=? AND sent>0 AND test=0 ORDER BY id DESC LIMIT 1').get(k); mark(k, true, 'اتشيك', slot);
          if (last && Date.now() - Date.parse(last.at) < 24 * 3600e3) continue;   // التنبيه مرة في اليوم بالكتير
          const r = await runScheduled(k); if (r.sent) { log(k, r.ok, r.sent, r.msg); mark(k, r.ok, r.msg, slot); } }
        else { const s = slotOf(c, now); if (c.last_slot === s.key || now - s.at > CATCHUP) continue;
          if (!c.last_slot && now - s.at > 10 * 60e3) { skip(k, s.key); continue; }   // قاعدة لم تُفعَّل بعد: لا تُرسل ميعادًا فات
          mark(k, true, 'شغالة…', s.key); const r = await runScheduled(k); log(k, r.ok, r.sent, r.msg); mark(k, r.ok, r.msg, s.key); }
      } catch (e) { console.error('automation', k, e); log(k, false, 0, e.message); mark(k, false, e.message); }
    }
  } finally { busy = false; }
}
// 2026-12-20: تنبيه يومي — فحص فعلي إن إنشاء المهمة بيعدّي بوابة verified_at.
// العطل اللي حصل 2026-12-19 (شاشة المهام واقعة) كان بيبان من الشيت مش من النظام، فبقى فيه فحص آلي بيسأل النظام نفسه.
function tasksGateProbe() {
  try {
    const D = require('./db'); const t = new Date().toISOString();
    D.db.exec('BEGIN');
    try {
      D.db.prepare('INSERT INTO tasks(code,title,status,created_at,dept,verified_at,verified_by) VALUES(?,?,?,?,?,?,?)')
        .run('TSK-PROBE-' + Date.now(), 'فحص آلي لبوابة المهام', 'جديدة', t, 'غير مصنّف', t, 'فحص آلي');
    } finally { try { D.db.exec('ROLLBACK'); } catch (e) {
    console.error('[swallow-fixed] automation.js:169 — الكتابة فشلت:', e && e.message);
} }
    return { ok: true };
  } catch (e) { return { ok: false, why: String((e && e.message) || e).slice(0, 200) }; }
}
function tasksGateAlert() {
  const r = tasksGateProbe();
  try { require('fs').appendFileSync(require('path').join(require('./db').DATA_DIR, 'tasksgate-probe.log'), new Date().toISOString() + ' ' + JSON.stringify(r) + '\n'); } catch (e) {}
  if (r.ok) return;
  try {
    const D = require('./db'); const NT = require('./notify');
    const ids = D.db.prepare("SELECT id FROM users WHERE active=1 AND role IN ('admin','executive')").all().map((x) => x.id);
    if (ids.length) NT.safe(() => NT.notify(ids, { title: 'تنبيه: إنشاء المهام واقع', title_en: 'Alert: task creation is broken', body: 'فحص آلي فشل: ' + r.why, url: '/staff/#/tasks', tag: 'tasksgate' , type: 'tasks'}));
  } catch (e) {}
}
// 2026-12-20: تنبيه تأكيد درايف — النسخ بتوصل، اللي بيقف هو سكريبت الـack.
// الفرق مهم: لو النسخة الليلية طازة والـack قديم، المشكلة في التأكيد مش في الرفع.
function backupAckAlert() {
  try {
    const s = require('./backup').status();
    const ackH = s.hours, freshH = s.fresh_hours;
    if (ackH == null || ackH < 48) return;
    const D = require('./db'), NT = require('./notify');
    const ids = D.db.prepare("SELECT id FROM users WHERE active=1 AND role IN ('admin','executive')").all().map((x) => x.id);
    const body = 'آخر تأكيد وصول من درايف عمره ' + ackH + ' ساعة' + (freshH != null && freshH < 26 ? ' — والنسخة الليلية طازة (' + freshH + ' ساعة)، يعني الرفع شغال والتأكيد هو المتعطل' : '');
    if (ids.length) NT.safe(() => NT.notify(ids, { title: 'تنبيه: تأكيد نسخ درايف قديم', title_en: 'Alert: Drive backup ack is stale', body, url: '/staff/#/settings', tag: 'backupack', silent: true , type: 'settings'}));
    try { require('fs').appendFileSync(require('path').join(D.DATA_DIR, 'tasksgate-probe.log'), new Date().toISOString() + ' ACK_STALE ' + ackH + 'h fresh=' + freshH + '\n'); } catch (e) {}
  } catch (e) {}
}
let timer = null; function start() { if (timer) return; timer = setInterval(() => tick().catch(() => {}), 60 * 1000); timer.unref && timer.unref(); setTimeout(() => tick().catch(() => {}), 8000).unref();   /* C-TEST-HANGS-AFTER-PASS: كانت .unref من غير () فالتايمر بيمسك العملية */ setTimeout(() => { try { tasksGateAlert(); } catch (e) {} }, 120000).unref(); setTimeout(() => { try { backupAckAlert(); } catch (e) {} }, 180000).unref(); setInterval(() => { try { backupAckAlert(); } catch (e) {} }, 24 * 3600 * 1000).unref(); setInterval(() => { try { tasksGateAlert(); } catch (e) {} }, 24 * 3600 * 1000).unref?.(); }

// ---------- API ----------
// 2026-12-20 (أمر main): الشاشة كانت بتعرض رقم واحد اسمه «فشل» وهو خلطة:
// (١) فشل SMTP حقيقي، (٢) «مفيش حاجة وصلت»، (٣) «عنوان مش بيستلم»، (٤) أرشيف ٧ أيام فيه انقطاع اتصلح،
// (٥) صفوف تجربة (test=1). وكانت بتجمّع على النص الكامل، وكل صف فيه كود العملية — فالتجميع ما بيلاقيش سبب واحد.
// دلوقتي: عدّادات منفصلة، وسبب مجمّع بعد شيل كود العملية، و«حالي» = بعد آخر إرسال ناجح (يعني ٠ لو النظام سليم).
// ltrim بمجموعة الفواصل بدل حساب إزاحة: الأرقام والحروف العربية مش بايت واحد، والإزاحة اليدوية بتاكل حرف
const _REASON = "CASE WHEN instr(detail,' — ')>0 THEN ltrim(substr(detail, instr(detail,' — ')), ' —:') " +
  "WHEN instr(detail,': ')>0 THEN ltrim(substr(detail, instr(detail,': ')), ' :') ELSE detail END";
function _autoStats() {
  const since7 = new Date(Date.now() - 7 * 864e5).toISOString();
  const day0 = new Date(); day0.setHours(0, 0, 0, 0);
  const one = (sql, ...a) => { try { const r = D.db.prepare(sql).get(...a); return r ? (r.n == null ? null : r.n) : null; } catch (e) { return null; } };
  const lastOk = one("SELECT at FROM auto_log WHERE ok=1 AND sent>0 AND test=0 ORDER BY id DESC LIMIT 1");
  const lastOkAt = (() => { try { const r = D.db.prepare('SELECT at FROM auto_log WHERE ok=1 AND sent>0 AND test=0 ORDER BY id DESC LIMIT 1').get(); return r ? r.at : null; } catch (e) { return null; } })();
  const lastFailAt = (() => { try { const r = D.db.prepare('SELECT at FROM auto_log WHERE ok=0 AND test=0 ORDER BY id DESC LIMIT 1').get(); return r ? r.at : null; } catch (e) { return null; } })();
  const top = (() => { try { return D.db.prepare("SELECT " + _REASON + " AS reason, COUNT(*) n FROM auto_log WHERE ok=0 AND test=0 AND at>=? GROUP BY reason ORDER BY n DESC LIMIT 3").all(since7); } catch (e) { return []; } })();
  // سبب الفشل الحالي لازم يتجمّع على نفس نافذة «حالي» — مش على الـ٧ أيام، وإلا البطاقة تخلط سبب قديم برقم حالي
  const topNow = (() => { try { return D.db.prepare("SELECT " + _REASON + " AS reason, COUNT(*) n FROM auto_log WHERE ok=0 AND test=0 AND at > COALESCE(?, '') GROUP BY reason ORDER BY n DESC LIMIT 3").all(lastOkAt || ''); } catch (e) { return []; } })();
  return {
    // حالي: فشل بعد آخر إرسال ناجح — الرقم اللي يهم محمد
    fails_now: one("SELECT COUNT(*) n FROM auto_log WHERE ok=0 AND test=0 AND at > COALESCE(?, '')", lastOkAt || ''),
    // أرشيف: فشل قبل آخر إرسال ناجح (اتصلح أو اتعدّى)
    fails_archive: one("SELECT COUNT(*) n FROM auto_log WHERE ok=0 AND test=0 AND at <= COALESCE(?, '')", lastOkAt || ''),
    // تفصيل الـ٧ أيام: تلات أنواع مختلفة متتحسبش رقم واحد
    fails_7d: one("SELECT COUNT(*) n FROM auto_log WHERE ok=0 AND test=0 AND at>=?", since7),
    fails_smtp_7d: one("SELECT COUNT(*) n FROM auto_log WHERE ok=0 AND test=0 AND at>=? AND detail LIKE '%خطأ الإيميل%'", since7),
    fails_blocked_7d: one("SELECT COUNT(*) n FROM auto_log WHERE ok=0 AND test=0 AND at>=? AND detail LIKE '%مش بيستلم%'", since7),
    fails_nothing_7d: one("SELECT COUNT(*) n FROM auto_log WHERE ok=0 AND test=0 AND at>=? AND detail NOT LIKE '%خطأ الإيميل%' AND detail NOT LIKE '%مش بيستلم%'", since7),
    fails_last: lastFailAt,
    last_ok: lastOkAt,
    fails_top: top.length ? { reason: String(top[0].reason || '').slice(0, 120), n: top[0].n, list: top.map((x) => ({ reason: String(x.reason || '').slice(0, 120), n: x.n })) } : null,
    fails_top_now: topNow.length ? { reason: String(topNow[0].reason || '').slice(0, 120), n: topNow[0].n, list: topNow.map((x) => ({ reason: String(x.reason || '').slice(0, 120), n: x.n })) } : null,
    today: one('SELECT COALESCE(SUM(sent),0) n FROM auto_log WHERE at>=? AND test=0', day0.toISOString()),
    today_runs: one('SELECT COUNT(*) n FROM auto_log WHERE at>=? AND test=0', day0.toISOString()),
    empty: one("SELECT COUNT(*) n FROM auto_log WHERE ok=1 AND sent=0 AND at>=? AND test=0 AND detail NOT LIKE '%مش بيستلم%'", since7),
    skipped: one("SELECT COUNT(*) n FROM auto_log WHERE ok=1 AND sent=0 AND at>=? AND test=0 AND detail LIKE '%مش بيستلم%'", since7),
    _lastOk: lastOk
  };
}
function view() {
  const rules = Object.keys(RULES).map(cfgOf).map(c => { delete c.base; return c; });
  const st = _autoStats();
  return { rules, days: DAYS, roles: Object.fromEntries(STAFF.map(r => [r, M.ROLES[r]])), mail: Object.assign(ML.publicCfg(), { suppressed_count: ML.suppressedList ? ML.suppressedList().length : 0 }), backup: (() => { try { return require('./backup').status(); } catch { return null; } })(),
    log: D.db.prepare('SELECT * FROM auto_log ORDER BY id DESC LIMIT 60').all(),
    today: st.today, today_runs: st.today_runs,
    fails: st.fails_7d,                 // متوافق مع الشكل القديم — بس بقى مفلتر من صفوف التجربة
    fails_now: st.fails_now, fails_archive: st.fails_archive,
    fails_7d: st.fails_7d, fails_smtp_7d: st.fails_smtp_7d, fails_blocked_7d: st.fails_blocked_7d, fails_nothing_7d: st.fails_nothing_7d,
    fails_last: st.fails_last, last_ok: st.last_ok,
    fails_top: st.fails_top, fails_top_now: st.fails_top_now, empty: st.empty, skipped: st.skipped };
}
async function route({ req, res, p, method, u, send, readBody, bad, forbid, nf }) {
  if (p[0] !== 'automation' && p[0] !== 'automation-mail') return false;
  if (!MANAGE.includes(u.role)) throw forbid('الأتمتة للإدارة بس');
  if (p[0] === 'automation-mail') {
    if (!require('./itperms').isOwner(u)) throw forbid('إعدادات الإيميل للمالك فقط');
    if (method === 'GET' && p[1] === 'suppressed') return send(res, 200, { suppressed: ML.suppressedList ? ML.suppressedList() : [], blocked: ML.blockedDomains ? ML.blockedDomains() : null }), true;
    if (method === 'DELETE') { ML.clear(); D.audit(u.username, 'mail_clear', 'settings', 'smtp'); return send(res, 200, { ok: true, mail: ML.publicCfg() }), true; }
    const b = await readBody(req);
    if (method === 'PUT') { let c; try { c = ML.validate(b, ML.config()); } catch (e) { throw bad(e.message); } ML.save(c); D.audit(u.username, 'mail_set', 'settings', 'smtp', { host: c.host, user: c.user }); return send(res, 200, { ok: true, mail: ML.publicCfg() }), true; }
    if (method === 'POST' && p[1] === 'test') { const to = String(b.to || u.email || '').trim(); if (!ML.EMAIL_RE.test(to)) throw bad('اكتب إيميل تبعتله التجربة');
      const r = ML.render('إيميل تجربة من نظام ديزل', ['إن وصلتك هذه الرسالة فإعدادات البريد في الأتمتة عاملة.'], siteUrl() + '/staff/#/automation');
      try { const x = await ML.send([{ to, subject: 'إيميل تجربة من نظام ديزل', text: r.text, html: r.html }]); if (!x.sent) throw new Error(x.skipped ? 'هذا العنوان محظور (دومين اختبار أو سُجّل أنه ارتد) فلم تُرسل رسالة. وارفع الحظر من قائمة العناوين الموقوفة أولًا.' : (x.err || 'ما اتبعتش')); } catch (e) { throw bad(e.message); }
      return send(res, 200, { ok: true }), true; }
    if (method === 'POST' && p[1] === 'suppress') { const to = String(b.to || '').trim(); if (!ML.EMAIL_RE.test(to)) throw bad('اكتب الإيميل الذي سيُوقف');
      const days = Math.min(Math.max(+b.days || 30, 1), 365); ML.suppress(to, 'admin: ' + String(b.why || '').slice(0, 80), days); D.audit(u.username, 'mail_suppress', 'settings', 'mail', { to, days });
      return send(res, 200, { ok: true, suppressed: ML.suppressedList() }), true; }
    if (method === 'POST' && p[1] === 'unsuppress') { const to = String(b.to || '').trim(); if (!ML.EMAIL_RE.test(to)) throw bad('اكتب الإيميل');
      const done = ML.unsuppress(to); D.audit(u.username, 'mail_unsuppress', 'settings', 'mail', { to, done });
      return send(res, 200, { ok: true, done, suppressed: ML.suppressedList() }), true; }
    throw nf();
  }
  if (method === 'GET' && !p[1]) return send(res, 200, view()), true;
  const k = p[1]; if (!RULES[k]) throw nf(); const def = RULES[k];
  if (method === 'PUT' && !p[2]) {
    const b = await readBody(req); const patch = {};
    if ('on' in b) patch.on = b.on ? 1 : 0;
    if ('time' in b && def.time) { if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(b.time))) throw bad('الساعة غير صحيحة'); patch.time = String(b.time); }
    if ('day' in b && def.kind === 'weekly') { const d = +b.day; if (!(d >= 0 && d <= 6)) throw bad('اليوم غير صحيح'); patch.day = d; }
    if ('roles' in b && def.roles) { const rs = (Array.isArray(b.roles) ? b.roles : []).filter(r => STAFF.includes(r)); if (!rs.length) throw bad('اختار دور واحد على الأقل يستلم'); patch.roles = [...new Set(rs)]; }
    if ('channels' in b) { const ch = (Array.isArray(b.channels) ? b.channels : []).filter(x => ['push', 'email'].includes(x)); if (!ch.length) throw bad('اختار قناة واحدة على الأقل'); patch.channels = [...new Set(ch)]; }
    const was = cfgOf(k).on; saveCfg(k, patch); if (def.kind === 'event' && patch.on && !was) baseline(k);   // حدث شُغِّل: ما حدث قبل ذلك لا يُرسَل
    if (patch.time || 'day' in patch) D.db.prepare('UPDATE auto_rules SET last_slot=NULL WHERE key=?').run(k);
    D.audit(u.username, 'automation_set', 'settings', k, patch); return send(res, 200, { ok: true, rule: cfgOf(k) }), true;
  }
  if (method === 'POST' && p[2] === 'test') {
    const me = userById(u.id); let r;
    if (def.kind === 'event') { const E = EVENTS[k]; const it = E.items().slice(-1)[0]; if (!it) return send(res, 200, { ok: true, sent: 0, msg: 'لا رحلة مناسبة نجرّب عليها الآن' }), true;
      const msgs = E.msgs(it).slice(0, 1).map(m => Object.assign(m, { user: me, title: '[تجربة] ' + m.title })); if (!msgs.length) msgs.push(Object.assign({ user: me, title: '[تجربة] ' + def.title, lines: [`${it.code}: لا حساب مربوط يستلم هذه الرسالة`], url: '/staff/' }));
      r = summary(await deliver(k, cfgOf(k).channels, msgs), 1); }
    else if (k === 'backup') { const s = require('./backup').status(); const msgs = [{ user: me, title: '[تجربة] تنبيه الباك أب', lines: [s.configured ? (s.last_ack ? `آخر نسخة على درايف: ${s.last_ack.slice(0, 16).replace('T', ' ')}` : 'لا نسخة على درايف بعد') : 'النسخ الاحتياطي على درايف غير مهيأ بعد'], url: '/staff/#/settings' }]; r = summary(await deliver(k, cfgOf(k).channels, msgs), 1); }
    else { const msgs = []; for (const m of BUILD[k](me) || []) if (m) msgs.push(Object.assign(m, { title: '[تجربة] ' + m.title }));
      r = msgs.length ? summary(await deliver(k, cfgOf(k).channels, msgs), msgs.length) : { ok: true, sent: 0, msg: 'لا توجد بيانات تخصك في هذه القاعدة الآن، فلم تُرسل رسالة' }; }
    log(k, r.ok, r.sent, '[تجربة] ' + r.msg, true); return send(res, 200, r), true;
  }
  throw nf();
}
module.exports = { route, start, tick, RULES, slotOf, baseline, tasksGateProbe, tasksGateAlert, backupAckAlert, view };
