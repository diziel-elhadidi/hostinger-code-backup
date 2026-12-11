'use strict';
// ============================================================================
// نطاقات المصادر الرسمية المعتمدة — قرار محمد 2026-12-11
//   (١) *.gov.eg مسموح تلقائيًا (الجهات الحكومية المصرية).
//   (٢) أي نطاق تاني بيتضاف من الإعدادات بإيد المالك — مش من الكود.
//   (٣) كل إضافة/إزالة بتتسجل في التدقيق (مين/امتى/أنهي نطاق).
//   (٤) نوع الإثبات «بحث» بيتقبل بس لو اللينك على نطاق من القايمة.
// ============================================================================
const D = require('./db');
const KEY = 'evidence_domains';
const AUTO = ['gov.eg'];
const MSG = 'المصدر مش جهة رسمية معتمدة — ضيف النطاق في الإعدادات أو غيّر نوع الإثبات';

const norm = (d) => String(d == null ? '' : d).trim().toLowerCase().replace(/^\*?\./, '').replace(/\/.*$/, '');
const valid = (d) => /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(d);

function list() {
  let raw = '';
  try { const s = (D.getSettings && D.getSettings()) || {}; raw = String(s[KEY] || ''); } catch (e) { raw = ''; }
  return raw.split(/[\s,;]+/).map(norm).filter((d) => d && valid(d));
}
function hostOf(u) { try { return new URL(String(u)).hostname.toLowerCase(); } catch (e) { return ''; } }
function okHost(h) {
  if (!h) return false;
  if (AUTO.some((a) => h === a || h.endsWith('.' + a))) return true;
  return list().some((d) => h === d || h.endsWith('.' + d));
}
function ok(u) { return okHost(hostOf(u)); }

function save(rows) { D.setSetting(KEY, rows.join(',')); }

function add(u, domain) {
  const d = norm(domain);
  if (!valid(d)) throw new Error('النطاق غير صالح — اكتبه زي example.gov.eg من غير https ولا مسار.');
  if (AUTO.some((a) => d === a || d.endsWith('.' + a))) throw new Error('النطاق ده داخل في ' + AUTO.join(' / ') + ' تلقائيًا — مش محتاج تضيفه.');
  const rows = list();
  if (rows.includes(d)) return { ok: true, domains: rows, added: false };
  rows.push(d);
  save(rows);
  try { D.audit(u && u.username, 'evidence_domain_add', 'settings', KEY, { domain: d }); } catch (e) {}
  return { ok: true, domains: rows, added: true };
}
function remove(u, domain) {
  const d = norm(domain);
  const rows = list();
  if (!rows.includes(d)) return { ok: true, domains: rows, removed: false };
  const next = rows.filter((x) => x !== d);
  save(next);
  try { D.audit(u && u.username, 'evidence_domain_remove', 'settings', KEY, { domain: d }); } catch (e) {}
  return { ok: true, domains: next, removed: true };
}
function view() { return { auto: AUTO.map((a) => '*.' + a), extra: list(), message: MSG }; }

module.exports = { list, hostOf, okHost, ok, add, remove, view, KEY, AUTO, MSG, valid, norm };
