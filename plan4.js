// plan4.js — المراحل الأربعة (خطة محمد): توزيع البنود + نسبة الإنجاز من البنود فقط.
// المرجع: رسالة محمد ٣ ديسمبر (66395815) عبر Main — أربع مراحل، البند في أول مرحلة محتاجاه، مفيش تكرار،
// والمش واضح ← «غير مصنّف». النسبة من البنود بس، والمهام تتحط كدليل تحت البند.
const D = require('./db');

const PHASES = [
  { n: 1, key: 'app', name: 'التطبيق ونقفل عليه النظام بثغرة-بثغرة بدليل', exit: 'صفر عيوب عالية مفتوحة + كل بنود المرحلة خلصت' },
  { n: 2, key: 'landing', name: 'صفحة الهبوط والفيديوهات', exit: 'اللاندنج منشورة والفيديوهات مرفوعة + كل بنود المرحلة خلصت' },
  { n: 3, key: 'reach', name: 'منصات التواصل والعملاء والتشغيل', exit: 'القنوات مفعّلة والتشغيل شغال يوميًا + كل بنود المرحلة خلصت' },
  { n: 4, key: 'market', name: 'الجاهزية للسوق', exit: 'صفر ثغرات توقف التشغيل + ٥٠٠ رحلة/يوم بعد ٣ شهور' }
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
  }
  return out;
}

const DONE = (r) => String(r.status || '') === 'تم' || Number(r.pct || 0) >= 100;

function overview() {
  ensureSchema();
  const rows = D.db.prepare('SELECT id, title, status, pct, pr_total, p4, p4_why FROM dev_plan').all();
  const buckets = PHASES.map((p) => ({ n: p.n, key: p.key, name: p.name, exit: p.exit, total: 0, done: 0, pct: 0, items: [] }));
  const un = { n: 0, key: 'unclassified', name: 'غير مصنّف', exit: '', total: 0, done: 0, pct: 0, items: [] };
  for (const r of rows) {
    const b = r.p4 ? buckets[Number(r.p4) - 1] : un;
    if (!b) continue;
    b.total++; if (DONE(r)) b.done++;
    b.items.push({ id: r.id, title: r.title, status: r.status, pct: Number(r.pct || 0), pr: Number(r.pr_total || 0), why: r.p4_why || '' });
  }
  for (const b of buckets.concat([un])) b.pct = b.total ? Math.round((b.done / b.total) * 1000) / 10 : 0;
  return { phases: buckets, unclassified: un, total_items: rows.length, generated_at: D.now() };
}

module.exports = { PHASES, RULES, ensureSchema, classifyRow, reassign, overview, DONE };
