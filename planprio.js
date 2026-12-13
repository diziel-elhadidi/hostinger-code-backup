'use strict';
/* planprio.js — أوزان الأولوية وإعادة الحساب (مرحلة أ: الأولوية محسوبة من ٥ معايير موزونة)
   الأوزان محفوظة في plan_weights وقابلة للتعديل من الشاشة. أي تعديل بيعيد حساب كل البنود. */
const D = require('./db');
const DEFAULT = [
  ['revenue', 3, 'أثر على الإيراد'],
  ['legal', 3, 'خطر أو التزام قانوني'],
  ['deps', 2, 'بيعطّل بنود تانية'],
  ['effort', 1, 'جهد التنفيذ (الأقل أعلى)'],
  ['speed', 1, 'سرعة ظهور النتيجة']
];
const LABEL = Object.fromEntries(DEFAULT.map(([k, w, l]) => [k, l]));
const KEYS = DEFAULT.map(x => x[0]);
const REV_HI = ['تسعير', 'سعر', 'عرض سعر', 'عروض', 'عميل', 'بيع', 'مبيعات', 'تسويق', 'إيراد', 'تحصيل', 'دفع', 'فاتورة', 'بوليصة', 'الهبوط', 'لاندنج', 'قناة', 'محتوى', 'حملة', 'شراكة', 'اشتراك', 'فوترة', 'موقع', 'صفحة'];
const REV_MID = ['عملية', 'نقلة', 'شحنة', 'سائق', 'عربية', 'أسطول', 'عهدة', 'عجز', 'نزاع', 'مستند', 'مخزن', 'ترخيص'];
const LEG = ['قانون', 'ترخيص', 'تأمين', 'عقد', 'شروط', 'ضريب', 'خصوصية', 'إحالة', 'تحفظ', 'التزام', 'بوليصة', 'سجل تجاري'];
const SEC = ['أمان', 'صلاحيات', 'نسخ احتياطي', 'تشفير', 'كلمة سر', '2FA', 'OTP', 'دخول', 'جهاز', 'تدقيق', 'سر'];
const DEP = ['أساس', 'بنية', 'قبل النشر', 'إلزامي', 'قبل الإقفال', 'مصدر واحد', 'توحيد', 'ربط'];
const BIG = ['تطبيق الموبايل', 'سيرفر خاص', 'عزل', 'لوحة الشركاء', 'موديول', 'الترحيل', 'المرحلة 3'];
const SPD = ['شاشة', 'صفحة', 'زر', 'نص', 'رسالة', 'محتوى', 'بوست', 'إشعار', 'تصميم', 'هوية'];
const has = (t, arr) => arr.some(k => t.includes(k));

function ensure() {
  D.db.exec(`CREATE TABLE IF NOT EXISTS plan_weights(k TEXT PRIMARY KEY, w REAL NOT NULL, label TEXT, updated_at TEXT, updated_by TEXT)`);
  for (const [k, w, l] of DEFAULT) D.db.prepare('INSERT INTO plan_weights(k,w,label) VALUES(?,?,?) ON CONFLICT(k) DO NOTHING').run(k, w, l);
}
ensure();

function weights() {
  const rows = D.db.prepare('SELECT k,w,label,updated_at,updated_by FROM plan_weights').all();
  const map = Object.fromEntries(rows.map(r => [r.k, +r.w]));
  for (const [k, w] of DEFAULT) if (!(k in map)) map[k] = w;
  return { rows: KEYS.map(k => ({ k, label: (rows.find(r => r.k === k) || {}).label || LABEL[k], w: map[k], updated_at: (rows.find(r => r.k === k) || {}).updated_at || null, updated_by: (rows.find(r => r.k === k) || {}).updated_by || null })), map };
}

function rescore() {
  const Wt = weights().map;
  const up = D.db.prepare('UPDATE dev_plan SET pr_rev=?,pr_legal=?,pr_dep=?,pr_eff=?,pr_spd=?,pr_total=?,pr_why=?,pr_at=? WHERE id=?');
  const now = new Date().toISOString();
  let n = 0;
  for (const it of D.db.prepare('SELECT id,title,note,ref,gate,depends_on FROM dev_plan').all()) {
    const t = [it.title, it.note || '', it.ref || ''].join(' ');
    const rev = has(t, REV_HI) ? 1 : (has(t, REV_MID) ? 0.5 : 0);
    const legal = (it.gate === 'legal' || has(t, LEG)) ? 1 : ((it.gate === 'ops' || has(t, SEC)) ? 0.5 : 0);
    const dep = it.depends_on ? 1 : (has(t, DEP) ? 0.5 : 0);
    let eff = t.includes('باتش') || it.title.length < 45 ? 1 : (it.title.length < 90 ? 0.5 : 0); if (has(t, BIG)) eff = 0;
    let spd = has(t, SPD) ? 1 : (t.includes('باتش') ? 0.5 : 0); if (has(t, BIG)) spd = 0;
    const total = Math.round((Wt.revenue * rev + Wt.legal * legal + Wt.deps * dep + Wt.effort * eff + Wt.speed * spd) * 10) / 10;
    const why = [];
    if (rev === 1) why.push('أثر إيراد مباشر');
    if (legal === 1) why.push('التزام/خطر قانوني');
    if (dep === 1) why.push('بيعطّل بنود تانية');
    if (eff === 1) why.push('جهد صغير');
    if (spd === 1) why.push('نتيجته تظهر بسرعة');
    up.run(rev, legal, dep, eff, spd, total, why.length ? why.join('، ') : 'أثر غير مباشر / جهد كبير', now, it.id);
    n++;
  }
  return n;
}

function state() {
  const w = weights();
  const last = D.db.prepare("SELECT MAX(updated_at) t FROM plan_weights").get().t;
  const stats = D.db.prepare("SELECT COUNT(*) n, ROUND(AVG(pr_total),1) avg, MAX(pr_total) mx, MIN(pr_total) mn FROM dev_plan WHERE pr_total IS NOT NULL").get();
  return { rows: w.rows, updated_at: last, items: stats.n, avg: stats.avg, max: stats.mx, min: stats.mn };
}

function saveWeights(body, actor, bad) {
  const src = (body && body.weights) || body || {};
  const next = {};
  for (const k of KEYS) {
    if (!(k in src)) continue;
    const v = +src[k];
    if (!Number.isFinite(v) || v < 0 || v > 5) throw bad('الوزن لازم يكون رقم من 0 لـ 5');
    next[k] = Math.round(v * 10) / 10;
  }
  if (!Object.keys(next).length) throw bad('مفيش أوزان في الطلب');
  const now = new Date().toISOString();
  for (const [k, v] of Object.entries(next))
    D.db.prepare('UPDATE plan_weights SET w=?, updated_at=?, updated_by=? WHERE k=?').run(v, now, actor || 'unknown', k);
  D.bump();
  const scored = rescore();
  return { ok: true, weights: weights().map, scored, updated_at: now };
}

module.exports = { weights, saveWeights, rescore, state, KEYS, DEFAULT, ensure };
