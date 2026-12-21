'use strict';
// ============================================================================
// WP-06 (2026-12-20): تجميع شغل مشروع العميل — مصدر واحد للأرقام.
//   النقلات (كلها / شغالة / اتسلمت) + الفلوس (اللي اتحسب على العميل / اللي اتحصّل / الباقي)
//   + تقدم المهام اللي على المشروع. بوابة العميل (portal.js) والمكتب (projtasks.js)
//   بيقروا من هنا، عشان رقم المشروع يبقى واحد في كل شاشة.
// العزل: النقلة بتنتمي لمشروعها عن طريق العرض (operations.offer → offers.project)،
//   ومفيش نقلة بتتحسب على مشروع مش بتاعها.
// ============================================================================
const D = require('./db');
const K = require('./compute');

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const DELIVERED = ['تم التسليم', 'مقفلة مالياً'];
const ACTIVE = ['جاري التنفيذ', 'تم التحميل', 'في الطريق'];

// مشروع النقلة: من العرض المرتبط بيها
function projectOfOp(c, o) {
  if (!o || !o.offer) return null;
  const f = c.maps && c.maps.off ? c.maps.off.get(o.offer) : null;
  return f ? (f.project || null) : null;
}

// نقلات مشروع: مش ملغاة، والاختبار بيتفلتر بنفس قاعدة البوابة (الطرف يشوف تيست بتاعه بس في بيئة التيست)
function opsOf(c, code, opts) {
  const o2 = opts || {};
  return (c.R.operations || []).filter((o) => {
    if (o.status === 'ملغاة') return false;
    if (!o2.includeTest && K.TEST_FLAG(o) && !o2.testOk) return false;
    return String(projectOfOp(c, o) || '') === String(code || '');
  });
}

// الفلوس: المحسوب على العميل من النقلات (cinv) + المتحصّل من دفتر الحسابات على نفس النقلات
function moneyOf(c, project, ops) {
  const codes = new Set((ops || []).map((o) => String(o.code)));
  let invoiced = 0;
  for (const o of (ops || [])) invoiced += Number(o.cinv) || 0;
  let paid = 0;
  const party = String((project && project.client) || '');
  if (party && codes.size) {
    try {
      // TEST-FILTER: فلوس المشروع على برود ماتحسبش صفوف تيست — نفس قاعدة البوابة
      const rows = D.db.prepare('SELECT operation, type, net, merged FROM ledger WHERE party=?' + D.noTest('ledger')).all(party);
      for (const r of rows) {
        if (r.merged) continue;
        if (!codes.has(String(r.operation || ''))) continue;
        if (String(r.type || '').includes('تحصيل')) paid += Number(r.net) || 0;
      }
    } catch (e) { paid = 0; }
  }
  return { invoiced: round2(invoiced), paid: round2(paid), balance: round2(invoiced - paid) };
}

// تقدم المهام اللي على المشروع (جدول tasks الداخلي مربوط بالمشروع)
function tasksOf(c, code) {
  const rows = (c.R.tasks || []).filter((t) => String(t.project || '') === String(code || ''));
  const done = rows.filter((t) => t.status === 'مكتملة' || t.status === 'منفذ').length;
  const cancelled = rows.filter((t) => t.status === 'ملغاة').length;
  return { total: rows.length, done, cancelled, open: rows.length - done - cancelled, pct: rows.length ? Math.round((done / rows.length) * 100) : 0 };
}

// ملخص مشروع واحد — الشكل اللي بيتبعت للعميل وللمكتب
function summary(c, project, opts) {
  const o2 = opts || {};
  const ops = opsOf(c, project.code, o2);
  const delivered = ops.filter((o) => DELIVERED.includes(o.status)).length;
  const active = ops.filter((o) => ACTIVE.includes(o.status)).length;
  const money = o2.money === false ? null : moneyOf(c, project, ops);
  const tasks = o2.tasks === false ? null : tasksOf(c, project.code);
  const done = delivered;
  return {
    code: project.code, name: project.name || '', status: project.status || 'نشط', due: project.due || null,
    place: project.place || '', place_id: project.place_id || null,
    roles_required: String(project.roles_required || '').split(',').map((s) => s.trim()).filter(Boolean),
    details: project.details || '', client: project.client || null, client_name: project.client_name || '', manager_name: project.manager_name || '',
    trips: { total: ops.length, active, delivered, open: ops.length - delivered - active, pct: ops.length ? Math.round((delivered / ops.length) * 100) : 0 },
    money, tasks, progress_pct: ops.length ? Math.round((delivered / ops.length) * 100) : 0,
  };
}

// كل مشاريع العميل (أو كل المشاريع للمكتب) بملخصها — مع نطاق المشاريع لو الموظف متقفل على مشاريع
function all(c, opts) {
  const o2 = opts || {};
  const only = o2.only ? new Set([...o2.only].map(String)) : null;
  const rows = (c.R.projects || []).filter((p) => (o2.internal === true || String(p.internal || 'لا') !== 'نعم') && (!o2.client || String(p.client || '') === String(o2.client)) && (!only || only.has(String(p.code))));
  return rows.map((p) => summary(c, p, o2));
}

module.exports = { projectOfOp, opsOf, moneyOf, tasksOf, summary, all, DELIVERED, ACTIVE };
