#!/usr/bin/env node
/* backfill-weigh-tol.js — تثبيت سماحية الميزان على النقلات القديمة وقت النشر.
   السبب: التثبيت بقى عند إنشاء النقلة بس، فالنقلات اللي اتفتحت قبل كده عمرها ما هتتثبت
   وكلها هتفضل تقرا من العرض الحيّ للأبد.
   idempotent: بيتخطى أي نقلة عندها weigh_tol_frozen_at (تشغيله مرتين مش بيضر).
   القيمة: من عرض النقلة لو أكبر من صفر، وإلا صفر (مفيش افتراضي).
   الاستخدام: node backfill-weigh-tol.js [--dry] */
"use strict";
// فتح القاعدة والـmigration في try واحدة: أي فشل بيوقف السكربت قبل أي كتابة.
let D = null;
try {
  D = require("./db");
  require("./weighmatch").ensure();
} catch (e) {
  console.error("BACKFILL ABORTED: migration failed — " + String((e && e.message) || e));
  process.exit(2);
}
const DRY = process.argv.indexOf("--dry") >= 0;
const CLOSED = ["مقفلة مالياً", "ملغاة"];
const DELIVERED = "تم التسليم";
const at = D.now();
const by = "backfill:deploy";
const rows = D.db.prepare("SELECT code, offer, status, weigh_tol, weigh_tol_frozen_at FROM operations ORDER BY id").all();
const out = { scanned: rows.length, frozen: 0, skipped_closed: 0, filled: 0, offer_null: 0, filled_zero: 0, filled_zero_open: 0, filled_open: 0, errors: [] };
let dryStop = false;
const setTol = D.db.prepare("UPDATE operations SET weigh_tol=?, weigh_tol_frozen_at=?, weigh_tol_frozen_by=? WHERE code=? AND weigh_tol_frozen_at IS NULL");
try {
D.tx(() => {
  for (const r of rows) {
    if (r.weigh_tol_frozen_at) { out.frozen++; continue; }
    if (CLOSED.indexOf(String(r.status || "")) >= 0) { out.skipped_closed++; continue; }
    const of = r.offer ? D.db.prepare("SELECT weigh_tol FROM offers WHERE code=?").get(String(r.offer)) : null;
    const raw = of ? Number(of.weigh_tol) : NaN;
    const val = Number.isFinite(raw) && raw > 0 ? raw : 0;
    if (!(Number.isFinite(raw) && raw > 0)) out.offer_null++;
    const isOpen = CLOSED.indexOf(String(r.status || "")) < 0 && String(r.status || "") !== DELIVERED;
    if (isOpen) out.filled_open++;
    if (val === 0) { out.filled_zero++; if (isOpen) out.filled_zero_open++; }
    if (DRY) { out.filled++; continue; }
    const res = setTol.run(val, at, by, r.code);
    if (res && res.changes) {
      out.filled++;
      D.audit(by, "weigh_tol_backfill", "operations", r.code, { tol: val, offer: r.offer || null });
    }
  }
  if (DRY) throw Object.assign(new Error("dry"), { dry: true });
});
} catch (e) { if (!(e && e.dry)) throw e; }
console.log(JSON.stringify(Object.assign({ dry: DRY, at: at, by: by }, out), null, 1));
