'use strict';
// ops/schema-objects.js — 2026-12-23 (أمر main بعد سؤال «إيه تاني في schema.sql ما بيتنفّذش؟»).
//
// الحقيقة: db.js بينادي schemaboot.applyOn(db, { schema: false }) — يعني الجداول بتتعمل من الكود،
// لكن الـviews والـtriggers والـindexes اللي في schema.sql ما بتتنفّذش أبدًا على قاعدة موجودة.
// القياس على برود (٢٢ ديسمبر): views ٢ من ٤ ناقصة (v_fin_by_currency · v_ledger_unified) ⇒ شاشة
// العملات ميتة؛ triggers ناقص ٢ · indexes ناقص ٢.
//
// الحل: نطبّق الناقص بس — كل تعريف في schema.sql بـIF NOT EXISTS أصلاً، فالتنفيذ آمن ومتكرر.
// أي كائن بيفشل بيتسجل باسمه (مش بيتبلع) والعملية تكمل.
const fs = require('node:fs');
const path = require('node:path');

const KINDS = [
  { kind: 'view', re: /CREATE\s+VIEW\s+(?:IF\s+NOT\s+EXISTS\s+)?["'`]?(\w+)/i },
  { kind: 'trigger', re: /CREATE\s+TRIGGER\s+(?:IF\s+NOT\s+EXISTS\s+)?["'`]?(\w+)/i },
  { kind: 'index', re: /CREATE\s+(?:UNIQUE\s+)?INDEX\s+(?:IF\s+NOT\s+EXISTS\s+)?["'`]?(\w+)/i },
];

// تقسيم schema.sql لتعريفات: كل تعريف من CREATE لحد الفاصلة المنقوطة على مستوى السطر
function statements(sql) {
  const out = [];
  const lines = sql.split('\n');
  let buf = null, isTrig = false;
  for (const ln of lines) {
    if (buf === null) {
      if (/^\s*CREATE\s+(VIEW|TRIGGER|(?:UNIQUE\s+)?INDEX)\b/i.test(ln)) { buf = ln; isTrig = /^\s*CREATE\s+TRIGGER\b/i.test(ln); }
      else continue;
    } else buf += '\n' + ln;
    // جسم الـtrigger جواه فاصلة منقوطة كتير — بنقفل على END; بس. غير كده أي ; في آخر السطر.
    if (isTrig ? /^\s*END\s*;\s*$/i.test(ln) : /;\s*$/.test(ln)) { out.push(buf); buf = null; isTrig = false; }
  }
  return out;
}

function missing(db, sql, opts) {
  const o = opts || {};
  const hasTable = (n) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(n);
  const have = { view: new Set(), trigger: new Set(), index: new Set() };
  for (const r of db.prepare("SELECT type, name FROM sqlite_master WHERE type IN ('view','trigger','index') AND name NOT LIKE 'sqlite_%'").all()) {
    if (have[r.type]) have[r.type].add(String(r.name).toLowerCase());
  }
  const out = [];
  for (const st of statements(sql)) {
    for (const k of KINDS) {
      const m = st.match(k.re);
      if (!m) continue;
      if (have[k.kind].has(m[1].toLowerCase())) break;
      // كائن على جدول مش موجود = مش ناقص، الجدول نفسه بيتعمل من الكود عند أول استخدام
      const on = /\bON\s+["'`]?(\w+)/i.exec(st);
      if (o.existingTablesOnly && k.kind !== 'view' && on && !hasTable(on[1])) break;
      out.push({ kind: k.kind, name: m[1], sql: st.trim() });
      break;
    }
  }
  return out;
}


// 2026-12-31 (بند FX-CENTER-VIEWS-MISSING): statements() بتقسّم schema.sql بالسطر، وأي تعريف
// بيتقسم غلط (زي v_fin_by_currency / v_ledger_unified) كان بيختفي من القايمة — فـapplyMissing
// ماكانش بيرجّع view اتشال من قاعدة موجودة، ومركز العملات يفضل ميت على برود.
// الحل: مسار تاني مستقل — بنلاقي كل تعريف CREATE VIEW بالاسم وناخد نصه لحد آخر ';' على عمق أقواس صفر،
// وبننفّذه لو الـview مش موجود. مابيعتمدش على تقسيم السطور خالص.
function viewDefs(sql) {
  const out = [];
  const re = /CREATE\s+VIEW\s+(?:IF\s+NOT\s+EXISTS\s+)?["'`]?(\w+)/gi;
  let m;
  while ((m = re.exec(String(sql || '')))) {
    const start = m.index;
    let i = start, depth = 0, end = -1;
    for (; i < sql.length; i++) {
      const ch = sql[i];
      if (ch === '(') depth++;
      else if (ch === ')') depth = Math.max(0, depth - 1);
      else if (ch === ';' && depth === 0) { end = i + 1; break; }
    }
    if (end > start) out.push({ name: m[1], sql: sql.slice(start, end).trim() });
  }
  return out;
}
function ensureViews(db, sql, created, failed) {
  let have = new Set();
  try { have = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type='view'").all().map((r) => String(r.name).toLowerCase())); } catch (e) { return; }
  for (const v of viewDefs(sql)) {
    if (have.has(String(v.name).toLowerCase())) continue;
    try { db.exec(v.sql); created.push('view:' + v.name); } catch (e) { failed.push({ what: 'view:' + v.name, err: String((e && e.message) || e).slice(0, 160) }); }
  }
}

// DQ-TRIGGER-DEL-AUDIT-OP-STAGE-EVENTS (٤٠٢): التريجرات كانت بتتزرع مرة واحدة بـCREATE TRIGGER IF NOT EXISTS،
// فأي نسخة قديمة مكسورة بتفضل على القاعدة للأبد — والنسخة اللي بتشاور على عمود مش موجود بتخلّي **كل حذف**
// على الجدول يرمي، يعني التدقيق بيتحوّل لمانع كتابة. النسخ دي تعريفها في schema.sql بيتغيّر، فبتتشال قبل
// التطبيق وبتتحزر من جديد من المصدر.
const REPLACE_TRIGGERS = ['del_audit_op_stage_events'];

function applyMissing(db, opts) {
  const o = opts || {};
  const file = o.schemaFile || path.join(__dirname, '..', 'schema.sql');
  let sql = '';
  try { sql = fs.readFileSync(file, 'utf8'); } catch (e) { return { ok: false, reason: 'schema.sql مش مقروء: ' + e.message, created: [], failed: [] }; }
  for (const _t of REPLACE_TRIGGERS) { try { db.exec('DROP TRIGGER IF EXISTS "' + _t + '"'); } catch (e) { /* مش موجود */ } }
  const list = missing(db, sql);
  const created = [], failed = [], skipped = [];
  const hasTable = (n) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(n);
  for (const it of list) {
    // index/trigger على جدول لسه ما اتعملش: مش فشل — الجدول بيتعمل من الكود عند أول استخدام.
    const on = /\bON\s+["'`]?(\w+)/i.exec(it.sql);
    if (it.kind !== 'view' && on && !hasTable(on[1])) { skipped.push(it.kind + ':' + it.name + ' — table ' + on[1] + ' missing'); continue; }
    // 2026-12-23: تريجر جسمه بيـINSERT في جدول مش موجود = بيتزرع مكسور ويكسر أي كتابة بعد كده
    // (fin_audit: التريجرات ON expenses/custody/ledger موجودة، والجدول بيتعمل من fin-audit-schema.js
    // اللي مش متوصّل بمسار الإقلاع). بنتخطاه — وبنسجّله بالاسم، مش في السكات.
    if (it.kind === 'trigger') {
      const targets = [...it.sql.matchAll(/INSERT\s+INTO\s+["'`]?(\w+)/gi)].map((x) => x[1]);
      const miss = targets.find((t) => !hasTable(t));
      if (miss) { skipped.push(it.kind + ':' + it.name + ' — table ' + miss + ' missing'); continue; }
    }
    try { db.exec(it.sql); created.push(it.kind + ':' + it.name); }
    catch (e) { failed.push({ what: it.kind + ':' + it.name, err: String((e && e.message) || e).slice(0, 160) }); }
  }
  ensureViews(db, sql, created, failed);
  for (const f of failed) { try { console.error('[schema-objects] ' + f.what + ' — ' + f.err); } catch (e) {} }
  // 2026-12-23: التريجرات المتخطّاة تتكتب بالاسم (تدقيق مالي مش متزرع لازم يبان)، والفهارس بعدد.
  { const trg = skipped.filter((x) => x.startsWith('trigger:'));
    for (const sk of trg) { try { console.log('[schema-objects] SKIPPED ' + sk); } catch (e) {} }
    const idx = skipped.length - trg.length;
    if (idx) { try { console.log('[schema-objects] SKIPPED ' + idx + ' index/view على جداول لسه مش موجودة'); } catch (e) {} } }
  return { ok: failed.length === 0, total: list.length, created, skipped, failed };
}

module.exports = { applyMissing, missing, statements, viewDefs };
