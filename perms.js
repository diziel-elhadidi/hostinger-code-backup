'use strict';
// مصفوفة الصلاحيات: مين يقرا ويضيف ويعدّل ويحذف في كل شاشة. القيم الافتراضية في meta.js، والتعديل بيتخزّن كإعداد
// (perm_matrix) وبيتطبّق على نفس القوائم اللي السيرفر بيفحصها، فمفيش كود تاني بيتغيّر.
// القواعد (قرار 28 نوفمبر): التعديل لحساب السوبر أدمن بس، ومحدش يدّي صلاحية هو نفسه ما عندوش، والأدمن ما يتشالش من أي قايمة،
// والقيود المالية ما بتتفتحش (ledger وtax_payments ثابتين)، والحذف ما بيتوسّعش عن الافتراضي أبداً.
const M = require('./meta'); const D = require('./db');

const ACTIONS = ['read', 'create', 'update', 'del'];
const ACTION_AR = { read: 'عرض', create: 'إضافة', update: 'تعديل', del: 'حذف' };
const LOCKED = new Set(['ledger', 'tax_payments']);            // دفتر مالي ما بيتعدلش: صلاحياته ثابتة
const BASE = Object.keys(M.BASE_ROLES);                        // الأدوار الأساسية بس (مدير القسم بيتحوّل لدور قسمه وقت الدخول)

const DEFAULTS = {};
for (const [k, def] of Object.entries(M.entities)) { const d = {}; let ok = false; for (const a of ACTIONS) if (Array.isArray(def[a])) { d[a] = [...def[a]]; ok = true; } if (ok) DEFAULTS[k] = d; }

const stored = () => { try { const v = D.getSettings().perm_matrix; return v && typeof v === 'object' ? v : {}; } catch { return {}; } };
// تطبيق الافتراضي + التعديلات على قوائم الكيانات نفسها (بتتعدّل في مكانها)
function apply() {   // بنبدّل القايمة بنسخة جديدة (القوايم الأصلية في meta.js بتتشارك بين شاشات كتير، فمنعدّلش فيها)
  const ov = stored();
  for (const [k, d] of Object.entries(DEFAULTS)) for (const a of Object.keys(d)) {
    let want = !LOCKED.has(k) && ov[k] && Array.isArray(ov[k][a]) ? ov[k][a].filter(r => BASE.includes(r)) : [...d[a]];
    if (a === 'del') want = want.filter(r => d.del.includes(r)); if (d[a].includes('admin') && !want.includes('admin')) want.push('admin');
    M.entities[k][a] = want;
  }
}
const current = () => { const out = {}; for (const k of Object.keys(DEFAULTS)) { out[k] = {}; for (const a of Object.keys(DEFAULTS[k])) out[k][a] = [...M.entities[k][a]]; } return out; };
function matrix() {
  const cur = current(); const ov = stored();
  return { roles: BASE.map(r => ({ key: r, label: M.BASE_ROLES[r] })), actions: ACTIONS.map(a => ({ key: a, label: ACTION_AR[a] })),
    entities: Object.keys(DEFAULTS).map(k => ({ key: k, title: M.entities[k].title || k, locked: LOCKED.has(k), changed: !!ov[k], actions: Object.fromEntries(Object.keys(DEFAULTS[k]).map(a => [a, { roles: cur[k][a], default: DEFAULTS[k][a] }])) })) };
}
// تعديل صلاحية واحدة. by = المستخدم (لازم يكون سوبر، وده بيتفحص في السيرفر). يرجّع { before, after }.
function set({ by, entity, action, roles, bad }) {
  if (!DEFAULTS[entity]) throw bad('الشاشة غير موجودة'); if (LOCKED.has(entity)) throw bad('صلاحيات الدفتر المالي ثابتة ولا تتعدّل.');
  if (!DEFAULTS[entity][action]) throw bad('الإجراء غير صحيح'); if (!Array.isArray(roles)) throw bad('اختر الأدوار');
  const want = [...new Set(roles.map(String))]; if (want.some(r => !BASE.includes(r))) throw bad('فيه دور غير معروف');
  if (!want.includes('admin')) throw bad('مدير النظام لا يُشال من أي صلاحية.');
  if (action === 'del' && want.some(r => !DEFAULTS[entity].del.includes(r))) throw bad('الحذف ما بيتوسّعش عن الأصل.');
  // محدش يدّي صلاحية هو نفسه ما عندوش: اللي يوسّع قايمة لازم يكون هو نفسه فيها
  { const widen = want.filter(r => !M.entities[entity][action].includes(r)); if (widen.length && !M.entities[entity][action].includes(by.role)) throw bad('مينفعش تدّي صلاحية انت ما عندكش.'); }
  // الإضافة والتعديل يحتاجوا العرض
  const next = Object.fromEntries(Object.keys(DEFAULTS[entity]).map(a => [a, a === action ? want : M.entities[entity][a]]));
  for (const a of ['create', 'update', 'del']) if (next[a]) for (const r of next[a]) if (next.read && !next.read.includes(r)) throw bad('الدور لازم يقدر يعرض الشاشة الأول عشان يضيف أو يعدّل أو يحذف فيها.');
  const before = [...M.entities[entity][action]]; const ov = stored(); ov[entity] = Object.assign({}, ov[entity] || {}, { [action]: want });
  D.setSetting('perm_matrix', ov); apply(); D.audit(by.username, 'perm_set', 'security', entity, { action, before, after: want });
  return { before, after: [...M.entities[entity][action]] };
}
function reset({ by, entity, bad }) {
  if (!DEFAULTS[entity]) throw bad('الشاشة غير موجودة'); const ov = stored(); delete ov[entity]; D.setSetting('perm_matrix', ov); apply(); D.audit(by.username, 'perm_reset', 'security', entity, {}); return { ok: true };
}
module.exports = { apply, matrix, set, reset, current, DEFAULTS, LOCKED, BASE };
