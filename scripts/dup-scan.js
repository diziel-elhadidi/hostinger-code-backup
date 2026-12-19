'use strict';
// scripts/dup-scan.js — كاشف التكرار: أزرار مكررة جوه الشاشة · شاشات بتعمل نفس الشغل · مهام بعناوين متطابقة/متشابهة.
// القاعدة (المستخدم 2026-12-19): مفيش حذف تلقائي — القايمة للعرض والقرار للمستخدم.
//   node scripts/dup-scan.js --db=/path/app.db [--save]
const { DatabaseSync } = require('node:sqlite');

const norm = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
const toks = (s) => {
  const t = norm(s).toLowerCase().replace(/[^\w\u0600-\u06FF ]+/g, ' ');
  return new Set(t.split(' ').filter((x) => x.length > 1));
};

const STD_FALLBACK = ['رجوع', 'إغلاق', 'حفظ', 'إلغاء', 'اعتماد', 'رفض', 'تعديل', 'حذف', 'إضافة', 'بحث', 'تصفير', 'طباعة', 'تصدير', 'تحديث', 'إرسال', 'التالي', 'السابق', 'موافق', 'لا', 'تم', 'تأكيد'];

// قايمة الأزرار القياسية: من إعدادات النظام (k='dup_std_labels')، والقيمة الافتراضية للحالة الأولى بس
function stdLabels(db) {
  try {
    const r = db.prepare("SELECT v FROM settings WHERE k='dup_std_labels'").get();
    if (r) { const a = JSON.parse(String(r.v)); if (Array.isArray(a) && a.length) return a.map((x) => norm(x)).filter(Boolean); }
  } catch (e) { /* الجدول مش موجود في التيست */ }
  return STD_FALLBACK.map((x) => norm(x));
}
function isStd(label, std) {
  const l = norm(label).replace(/^[+📁📎🔗✕✓\s]+/, '').trim();
  if (!l) return false;
  return std.includes(l);
}

function ensure(db) {
  db.exec("CREATE TABLE IF NOT EXISTS dup_findings(id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, a TEXT, b TEXT, evidence TEXT, score REAL, seen INTEGER DEFAULT 0, decided TEXT, decided_by TEXT, decided_at TEXT, created_at TEXT NOT NULL)");
}

function scan(db, opts) {
  const o = Object.assign({ minHandler: 15, screenJaccard: 0.60, titleSim: 0.90, skipAutoTasks: false }, opts || {});
  const out = { button_groups: [], screen_pairs: [], exact_title_groups: [], similar_pairs: [] };
  const btns = db.prepare("SELECT screen_no, button_no, COALESCE(button_label,'') l, COALESCE(handler,'') h FROM buttons ORDER BY screen_no, button_no").all();
  const std = stdLabels(db);
  const groups = new Map();
  for (const b of btns) {
    const h = norm(b.h);
    if (h.length < o.minHandler) continue;
    if (isStd(b.l, std)) continue;   // زر قياسي (رجوع/إغلاق/حفظ…) — التكرار فيه طبيعي مش حقيقي
    const k = b.screen_no + '\u0001' + h;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(b);
  }
  for (const g of groups.values()) if (g.length > 1) out.button_groups.push(g);

  const per = new Map();
  for (const b of btns) {
    const h = norm(b.h);
    if (h.length < o.minHandler) continue;
    if (!per.has(b.screen_no)) per.set(b.screen_no, new Set());
    per.get(b.screen_no).add(h);
  }
  const names = new Map(db.prepare('SELECT screen_no, screen_name FROM screens').all().map((r) => [r.screen_no, r.screen_name]));
  const keys = [...per.keys()].filter((k) => per.get(k).size >= 5).sort((a, b) => a - b);
  for (let i = 0; i < keys.length; i++) {
    for (let j = i + 1; j < keys.length; j++) {
      const A = per.get(keys[i]), B = per.get(keys[j]);
      let inter = 0;
      for (const x of A) if (B.has(x)) inter++;
      if (inter < 5) continue;
      const jac = inter / (A.size + B.size - inter);
      if (jac >= o.screenJaccard) out.screen_pairs.push({ a: names.get(keys[i]) || keys[i], b: names.get(keys[j]) || keys[j], inter, na: A.size, nb: B.size, score: Math.round(jac * 1000) / 1000 });
    }
  }
  out.screen_pairs.sort((x, y) => y.score - x.score);

  let tasks = db.prepare("SELECT code, COALESCE(title,'') t, COALESCE(auto_key,'') ak FROM tasks").all();
  if (o.skipAutoTasks) tasks = tasks.filter((t) => !/^(edit:|appr:)/.test(String(t.ak)));
  tasks = tasks.filter((t) => !isStd(t.t, std));   // عنوان قياسي (رجوع/إغلاق/اعتماد…) مش تكرار
  const ex = new Map();
  for (const t of tasks) {
    const k = norm(t.t).toLowerCase();
    if (!ex.has(k)) ex.set(k, []);
    ex.get(k).push(t.code);
  }
  for (const v of ex.values()) if (v.length > 1) out.exact_title_groups.push(v);
  const tk = tasks.map((t) => ({ code: t.code, t: t.t, s: toks(t.t) }));
  for (let i = 0; i < tk.length; i++) {
    for (let j = i + 1; j < tk.length; j++) {
      const A = tk[i].s, B = tk[j].s;
      if (!A.size || !B.size) continue;
      let inter = 0;
      for (const x of A) if (B.has(x)) inter++;
      const jac = inter / (A.size + B.size - inter);
      if (jac >= o.titleSim) out.similar_pairs.push({ a: tk[i].code, b: tk[j].code, t1: tk[i].t.slice(0, 60), t2: tk[j].t.slice(0, 60), score: Math.round(jac * 1000) / 1000 });
    }
  }
  out.similar_pairs.sort((x, y) => y.score - x.score);
  return out;
}

function save(db, out) {
  ensure(db);
  db.exec('DELETE FROM dup_findings');
  const now = new Date().toISOString();
  const ins = db.prepare('INSERT INTO dup_findings(kind,a,b,evidence,score,created_at) VALUES(?,?,?,?,?,?)');
  let n = 0;
  for (const g of out.button_groups) {
    for (let i = 0; i < g.length; i++) {
      for (let j = i + 1; j < g.length; j++) {
        ins.run('زر مكرر', g[i].screen_no + '/' + g[i].button_no, g[j].screen_no + '/' + g[j].button_no,
          'نفس الـhandler: ' + norm(g[i].h).slice(0, 300) + ' | ' + (g[i].l || '(بدون اسم)') + ' / ' + (g[j].l || '(بدون اسم)'), 1, now);
        n++;
      }
    }
  }
  for (const p of out.screen_pairs) { ins.run('شاشة مكررة', String(p.a), String(p.b), p.inter + ' handler مشترك من ' + p.na + ' و' + p.nb + ' — تشابه ' + Math.round(p.score * 100) + '%', p.score, now); n++; }
  for (const v of out.exact_title_groups) {
    for (let i = 0; i < v.length; i++) for (let j = i + 1; j < v.length; j++) { ins.run('عنوان مهمة متطابق', v[i], v[j], 'العنوان حرفيًا واحد', 1, now); n++; }
  }
  for (const p of out.similar_pairs) { ins.run('عنوان مهمة متشابه', p.a, p.b, p.t1 + ' || ' + p.t2, p.score, now); n++; }
  return n;
}

module.exports = { scan, save, ensure, norm, toks, stdLabels, isStd, STD_FALLBACK };

if (require.main === module) {
  const argv = process.argv.slice(2);
  const dbArg = argv.find((a) => a.startsWith('--db='));
  const dbPath = dbArg ? dbArg.slice(5) : process.env.DZ_DB;
  if (!dbPath) { console.error('مطلوب --db=/path/app.db'); process.exit(2); }
  const db = new DatabaseSync(dbPath);
  try { db.exec('PRAGMA busy_timeout=5000'); } catch (e) { /* ignore */ }
  const out = scan(db, { skipAutoTasks: argv.includes('--no-auto') });
  console.log(JSON.stringify({ button_groups: out.button_groups.length, buttons_in_groups: out.button_groups.reduce((s, g) => s + g.length, 0), screen_pairs: out.screen_pairs.length, exact_title_groups: out.exact_title_groups.length, exact_tasks: out.exact_title_groups.reduce((s, g) => s + g.length, 0), similar_pairs: out.similar_pairs.length }, null, 1));
  if (argv.includes('--save')) console.log('اتسجل في dup_findings:', save(db, out));
  try { db.close(); } catch (e) { /* ignore */ }
}
