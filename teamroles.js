'use strict';
/* teamroles.js — أدوار الفريق (بنود ٢٥٣ · ٢٥٤ · ٢٥٥ · ٢٥٦) + نطاق الصلاحيات وسجل التدقيق (٢٥٨).
   الصلاحيات مأخوذة من وصف كل دور في صفحة الفريق (public/team/index.html) بالحرف — مش مخترعة.
   كل دور: شاشات مسموحة + تقرير في ميعاده (لو له ميعاد) + تسجيل في سجل التدقيق عند كل تشغيل.
   الوحدة مستقلة: بتاخد db و audit و now من برّه، فبتتختبر من غير قاعدة.
   القرارات الخمسة (افتراضي قابل للتغيير بقرار محمد، ١٨ ديسمبر):
     ١) مسؤول المتابعة ٩:٣٠ يوميًا · ٢) مساعدة المكتب حسب الطلب بلا تقرير مجدول
     ٣) أمن المعلومات أعداد ومعرّفات بس — مش إيميلات ولا موبايلات (pii=false)
     ٤) مسؤول المتابعة أسماء ومتابعات بس — مش مبالغ (money=false)
     ٥) الصلاحيات مأخوذة من وصف الدور، مفيش مصفوفة معتمدة */
const DEFS = {
  followup: {
    item: 253, title: 'مسؤول المتابعة',
    job: 'العملاء الواقفين والمتابعات المستحقة',
    schedule: 'يوميًا 9:30', at: '09:30',
    screens: ['followups', 'clients', 'leads'],
    money: false, pii: false,
    auditEvents: ['followup_report', 'followup_nudge']
  },
  reports: {
    item: 254, title: 'مسؤول التقارير',
    job: 'التقرير اليومي 9:00',
    schedule: 'يوميًا 9:00', at: '09:00',
    screens: ['reports', 'tasks', 'operations'],
    money: false,
    auditEvents: ['daily_report']
  },
  office: {
    item: 255, title: 'مساعدة المكتب',
    job: 'ترتيب الملفات والمواعيد والتذكير',
    schedule: 'طول اليوم', at: null,
    screens: ['tasks', 'docs', 'notes'],
    money: false,
    auditEvents: ['office_reminder']
  },
  infosec: {
    item: 256, title: 'مديرة أمن المعلومات',
    job: 'تقرير الأمن 8:00',
    schedule: 'يوميًا 8:00', at: '08:00',
    screens: ['audit', 'sessions', 'devices', 'security'],
    money: false, pii: false,
    auditEvents: ['security_report']
  }
};

function create(deps) {
  const db = deps.db, audit = deps.audit, now = deps.now || (() => new Date());
  const ROLES = Object.keys(DEFS);

  // PERM-SINGLE-SOURCE (١ يناير ٢٠٢٧): الحكم من الجدول الواحد (team:<role>:<screen>).
  const can = (role, screen) => require('./permissions').can({ role: String(role || '') }, 'team:' + String(role || '') + ':' + String(screen || ''), { path: 'team' });

  /* تقرير مسؤول التقارير 9:00 — أرقام اليوم من الداتابيز، ومفيش رقم من غير مصدر */
  function dailyReport(day) {
    const q = (sql, ...a) => { try { return db.prepare(sql).get(...a) || {}; } catch (e) { return { _err: String(e.message || e) }; } };
    const r = q("SELECT (SELECT count(*) FROM operations op JOIN offers f ON f.code=op.offer WHERE f.date=?" + db.noTest('operations','op') + " ) AS trips, (SELECT count(*) FROM tasks WHERE status NOT IN ('منفذ','منفذة','مكتملة')) AS open_tasks", day);
    return { kind: 'daily_report', day, trips: r.trips ?? null, open_tasks: r.open_tasks ?? null, source: 'db', at: now().toISOString() };
  }

  /* تقرير الأمن 8:00 — جلسات مفتوحة وأجهزة معلّقة ومديرين بلا تحقق */
  function securityReport(day) {
    // 2026-12-23 (بند SESSIONS-ACTIVE-COLUMN-MISSING): جدول sessions ملهاش عمود active (token,user_id,expires,did,ua,ip,created,last_seen,...)
    // فالجلسة شغالة لو expires (ms epoch) في المستقبل. وشيلنا الـtry اللي كان بياكل الخطأ ويرجّع null بدل الرقم.
    const _hasRD = !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='registered_devices'").get();
    const r = db.prepare('SELECT (SELECT count(*) FROM sessions WHERE COALESCE(expires,0) > ?) AS sessions' + (_hasRD ? ', (SELECT count(*) FROM registered_devices WHERE COALESCE(confirmed,0)=0) AS pending_devices' : ', NULL AS pending_devices')).get(Date.now());
    return { kind: 'security_report', day, sessions: r.sessions ?? null, pending_devices: r.pending_devices ?? null, source: 'db', at: now().toISOString() };
  }

  /* تقرير مسؤول المتابعة 9:30 — أسماء ومتابعات بس، بدون مبالغ */
  function followupReport(day) {
    const q = (sql) => { try { return db.prepare(sql).get() || {}; } catch (e) { return { _err: String(e.message || e) }; } };
    const r = q("SELECT (SELECT count(*) FROM followups WHERE due<=date('now')) AS due, (SELECT count(*) FROM parties WHERE type LIKE '%عميل%' AND COALESCE(status,'')='نشط'" + db.noTest('parties') + ") AS standing");
    return { kind: 'followup_report', day, due: r.due ?? null, standing: r.standing ?? null, amounts: null, source: 'db', at: now().toISOString() };
  }

  /* تشغيل تقرير في ميعاده — بيسجّل في سجل التدقيق قبل ما يرجّع */
  function runReport(role, day) {
    const d = DEFS[role];
    if (!d || !d.at) return { ok: false, reason: 'الدور ده ملوش تقرير مجدول' };
    const payload = role === 'reports' ? dailyReport(day) : role === 'followup' ? followupReport(day) : securityReport(day);
    const ev = role === 'reports' ? 'daily_report' : role === 'followup' ? 'followup_report' : 'security_report';
    audit('system', ev, 'team_report', role, { day, at: d.at, ...payload });
    return { ok: true, role, at: d.at, payload };
  }

  /* بند ٢٥٨: نطاق كل موظف — الشاشات المسموحة لدوره، وسجل التدقيق بيقرا منه */
  function scopeOf(role) { const d = DEFS[role]; return d ? { role, screens: d.screens.slice(), money: !!d.money, pii: !!d.pii } : null; }

  return { ROLES, DEFS, can, scopeOf, dailyReport, securityReport, runReport };
}
module.exports = { DEFS, create };
