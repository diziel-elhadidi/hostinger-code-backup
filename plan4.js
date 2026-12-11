// plan4.js — المراحل الأربعة (خطة محمد): توزيع البنود + نسبة الإنجاز من البنود فقط.
// المرجع: رسالة محمد ٣ ديسمبر (66395815) عبر Main — أربع مراحل، البند في أول مرحلة محتاجاه، مفيش تكرار،
// والمش واضح ← «غير مصنّف». النسبة من البنود بس، والمهام تتحط كدليل تحت البند.
// شرط الخروج لكل مرحلة (طلب 2026-12-08): بكلام محمد نفسه + قابل للقياس من بيانات النظام (بنود/أدلة/عيوب/رحلات اليوم).
const D = require('./db');

const PHASES = [
  { n: 1, key: 'app', name: 'التطبيق ونقفل عليه النظام بثغرة-بثغرة بدليل',
    exit: 'التطبيق ونقفل عليه النظام بند-بند بدليل: كل بنود المرحلة ({total}) مقفولة (فاضل {open})، وكل بند مقفول له دليل — طلب فعلي على التيست — ومفيش عيب عالي مفتوح (دلوقتي {high}).' },
  { n: 2, key: 'landing', name: 'صفحة الهبوط والفيديوهات',
    exit: 'صفحة الهبوط والفيديوهات: اللاندنج منشورة على diziel.app والفيديوهات مرفوعة، وكل بنود المرحلة ({total}) مقفولة (فاضل {open}).' },
  { n: 3, key: 'reach', name: 'منصات التواصل والعملاء والتشغيل',
    exit: 'منصات التواصل والعملاء والتشغيل: القنوات مفعّلة والتشغيل شغال يوميًا، وكل بنود المرحلة ({total}) مقفولة (فاضل {open}).' },
  { n: 4, key: 'market', name: 'الجاهزية للسوق',
    exit: 'مانطلعش للسوق غير لما نتأكد مفيش ثغرة توقف أو توقّع التشغيل: صفر ثغرات توقف مفتوحة، وكل بنود المرحلة ({total}) مقفولة (فاضل {open})، والوصول لـ500 رحلة/يوم بعد 3 شهور من الإطلاق (آخر ٣٠ يوم: {rides} رحلة/يوم).' }
];

// قواعد التوزيع — كل قاعدة ليها مرجع حقيقي (plan_id / عمود في القاعدة / كلمة في نص البند).
// الترتيب مهم: أول قاعدة تتحقق هي المرحلة.
const RULES = [
  { phase: 1, why: 'خطة تطوير النظام (plan_id=1)', test: (r) => Number(r.plan_id) === 1 },
  { phase: 1, why: 'خطة IT (plan_id=9)', test: (r) => Number(r.plan_id) === 9 },
  { phase: 1, why: 'قسم الأمن/التطوير/الاختبار', test: (r) => ['الأمن', 'التطوير', 'الاختبار'].includes(String(r.dept || '')) },
  { phase: 2, why: 'بند صفحة الهبوط (landing=1)', test: (r) => Number(r.landing) === 1 },
  { phase: 2, why: 'نص البند فيه «الهبوط» أو «فيديو»', test: (r) => /هبوط|فيديو|لاندنج/i.test(String(r.title || '')) },
  { phase: 3, why: 'قناة تواصل مستقلة (channel مسجّل)', test: (r) => !!(r.channel && String(r.channel).trim()) },
  { phase: 3, why: 'خطة تنفيذية/تشغيلية (plan_id 2-7)', test: (r) => [2, 3, 4, 5, 6, 7].includes(Number(r.plan_id)) },
  { phase: 4, why: 'جاهزية السوق: تموضع وأسعار', test: (r) => Number(r.plan_id) === 8 && /تموضع|أسعار|السوق|منافس/.test(String(r.title || '')) },
  { phase: 3, why: 'خطة التسويق = التواصل والعملاء (plan_id=8)', test: (r) => Number(r.plan_id) === 8 }
];

function ensureSchema() {
  const cols = D.db.prepare('PRAGMA table_info(dev_plan)').all().map((c) => c.name);
  if (!cols.includes('p4')) D.db.exec('ALTER TABLE dev_plan ADD COLUMN p4 INTEGER');
  if (!cols.includes('p4_why')) D.db.exec('ALTER TABLE dev_plan ADD COLUMN p4_why TEXT');
}

function classifyRow(r) {
  for (const rule of RULES) if (rule.test(r)) return { p4: rule.phase, why: rule.why };
  return { p4: null, why: 'غير مصنّف — محتاج قرار' };
}

// يعيد توزيع كل البنود. dryRun يرجع النتيجة من غير كتابة.
function reassign(opts) {
  ensureSchema();
  const dry = !!(opts && opts.dryRun);
  const rows = D.db.prepare('SELECT id, title, plan_id, dept, channel, landing, p4 FROM dev_plan').all();
  const out = rows.map((r) => Object.assign({ id: r.id, title: r.title }, classifyRow(r)));
  if (!dry) {
    const up = D.db.prepare('UPDATE dev_plan SET p4=?, p4_why=? WHERE id=?');
    D.db.exec('BEGIN');
    try { for (const o of out) up.run(o.p4, o.why, o.id); D.db.exec('COMMIT'); }
    catch (e) { try { D.db.exec('ROLLBACK'); } catch (e2) {} throw e; }
    return out;
  }
  return out;
}

const DONE = (r) => String(r.status || '') === 'تم' || Number(r.pct || 0) >= 100;

// أدلة البنود: صف في dev_plan_proof مربوط بالبند (مرفق أو رابط).
function proofIds() {
  try {
    const rows = D.db.prepare('SELECT DISTINCT plan_id FROM dev_plan_proof WHERE plan_id IS NOT NULL').all();
    return new Set(rows.map((r) => Number(r.plan_id)));
  } catch (e) { return new Set(); }
}

// العيوب العالية المفتوحة: dev_defects بشدة «عالي/عالٍ» وحالة «مفتوح».
function highDefectsOpen() {
  try {
    return D.db.prepare("SELECT COUNT(*) n FROM dev_defects WHERE TRIM(severity) IN ('عالي','عالٍ') AND TRIM(status) = 'مفتوح'").get().n;
  } catch (e) { return null; }
}

// رحلات/يوم فعليًا: متوسط عدد النقلات غير الملغاة اللي بدأت في آخر ٣٠ يوم.
function ridesPerDay() {
  try {
    const n = D.db.prepare("SELECT COUNT(*) n FROM operations WHERE status <> 'ملغاة' AND start_date >= date('now','-30 day') AND CAST(ifnull(is_test,'0') AS INTEGER)=0").get().n;
    return Math.round((Number(n) || 0) / 30 * 10) / 10;
  } catch (e) { return null; }
}

const AR_DIGITS = {'٠':'0','١':'1','٢':'2','٣':'3','٤':'4','٥':'5','٦':'6','٧':'7','٨':'8','٩':'9'};
function normDigits(s) { return String(s == null ? '' : s).replace(/[\u0660-\u0669]/g, (d) => AR_DIGITS[d]); }

function fillExit(tpl, v) {
  return normDigits(String(tpl || '').replace('{total}', v.total).replace('{open}', v.open).replace('{high}', v.high == null ? '—' : v.high).replace('{rides}', v.rides == null ? '—' : v.rides));
}

function exitChecks(b, ctx) {
  const open = b.total - b.done;
  const list = [{ key: 'items_open', label: 'بنود المرحلة المفتوحة', value: open, target: 0, met: open === 0 }];
  if (b.done > 0) list.push({ key: 'proofs', label: 'بنود مقفولة ليها دليل مرفوع', value: b.done_with_proof, target: b.done, met: b.done_with_proof === b.done });
  if (b.n === 1 || b.n === 4) list.push({ key: 'high_defects', label: 'عيوب عالية مفتوحة', value: ctx.high, target: 0, met: ctx.high === 0 });
  if (b.n === 4) list.push({ key: 'rides_day', label: 'رحلات/يوم (آخر ٣٠ يوم)', value: ctx.rides, target: 500, met: ctx.rides != null && ctx.rides >= 500 });
  return list;
}

function overview() {
  ensureSchema();
  const rows = D.db.prepare('SELECT id, title, status, pct, pr_total, p4, p4_why FROM dev_plan').all();
  const buckets = PHASES.map((p) => ({ n: p.n, key: p.key, name: p.name, exit: p.exit, total: 0, done: 0, done_with_proof: 0, pct: 0, items: [] }));
  const un = { n: 0, key: 'unclassified', name: 'غير مصنّف', exit: '', total: 0, done: 0, done_with_proof: 0, pct: 0, items: [] };
  const pf = proofIds();
  for (const r of rows) {
    const b = r.p4 ? buckets[Number(r.p4) - 1] : un;
    if (!b) continue;
    const dn = DONE(r);
    b.total++; if (dn) { b.done++; if (pf.has(Number(r.id))) b.done_with_proof++; }
    b.items.push({ id: r.id, title: r.title, status: r.status, pct: Number(r.pct || 0), pr: Number(r.pr_total || 0), why: r.p4_why || '', proof: pf.has(Number(r.id)) });
  }
  const ctx = { high: highDefectsOpen(), rides: ridesPerDay() };
  for (const b of buckets.concat([un])) {
    b.pct = b.total ? Math.round((b.done / b.total) * 1000) / 10 : 0;
    const v = { total: b.total, open: b.total - b.done, high: ctx.high, rides: ctx.rides };
    b.exit_text = b.exit ? fillExit(b.exit, v) : '';
    b.exit_checks = b.exit ? exitChecks(b, ctx) : [];
    b.exit_met = b.exit_checks.length > 0 && b.exit_checks.every((c) => c.met);
  }
  return { phases: buckets, unclassified: un, total_items: rows.length, generated_at: D.now(), context: ctx };
}

module.exports = { PHASES, RULES, ensureSchema, classifyRow, reassign, overview, DONE };
