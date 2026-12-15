#!/usr/bin/env node
/* backfill-weigh-tol.js — تثبيت سماحية الميزان على النقلات اللي لسه مفتوحة وقت النشر.
   السبب: التثبيت بقى عند إنشاء النقلة بس، فالنقلات اللي اتفتحت قبل كده عمرها ما هتتثبت.
   نطاق العمل (2026-12-15، main): النقلات غير المقفولة ماليًا بس — النقلة المقفولة مالهاش فايدة
   من تثبيت سماحية عليها، وخطر إننا نقلبها من «جوّه السماح» لـ«مستنية موافقة» ونوقف فاتورتها.
   idempotent: بيتخطى أي نقلة عندها weigh_tol_frozen_at.
   القيمة: من عرض النقلة لو أكبر من صفر، وإلا صفر.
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
// الافتراضي في النسخة المنشورة (bd03000) — بنقارن بيه عشان نعرف النقلة هتقلب ولا لأ.
const PREV_DEFAULT = 0.003;
const at = D.now();
const by = "backfill:deploy";

const rows = D.db.prepare("SELECT code, offer, status, load_weight, unload_weight, weigh_tol, weigh_tol_frozen_at FROM operations ORDER BY id").all();
const out = {
  scanned: rows.length, total: rows.length,
  to_fill: 0, filled: 0, frozen: 0, skipped_closed: 0, offer_null: 0,
  flips: 0, flips_unclosed: 0, flip_rows: [], errors: [],
};

const statusCounts = {};
for (const r of rows) { const k = String(r.status || "بدون حالة"); statusCounts[k] = (statusCounts[k] || 0) + 1; }
out.status_counts = statusCounts;

const setTol = D.db.prepare("UPDATE operations SET weigh_tol=?, weigh_tol_frozen_at=?, weigh_tol_frozen_by=? WHERE code=? AND weigh_tol_frozen_at IS NULL");
const num = (v) => { if (v === null || v === undefined || v === "") return null; const x = Number(v); return Number.isFinite(x) ? x : null; };

try {
  D.tx(() => {
    for (const r of rows) {
      if (r.weigh_tol_frozen_at) { out.frozen++; continue; }
      const closed = CLOSED.indexOf(String(r.status || "")) >= 0;
      if (closed) { out.skipped_closed++; }
      const of = r.offer ? D.db.prepare("SELECT weigh_tol FROM offers WHERE code=?").get(String(r.offer)) : null;
      const raw = of ? num(of.weigh_tol) : null;
      const hasOfferVal = raw != null && raw > 0;
      const val = hasOfferVal ? raw : 0;
      if (!hasOfferVal) out.offer_null++;

      // هل النقلة هتقلب من «جوّه السماح» لـ«بره» بسبب التثبيت؟
      const load = num(r.load_weight), unload = num(r.unload_weight);
      if (load != null && unload != null && load > 0) {
        const diff = Math.abs(Math.round((load - unload) * 100) / 100);
        // سلوك النسخة المنشورة (bd03000): الافتراضي ٠٫٠٠٣ لما العرض مالوش قيمة
        const before = hasOfferVal ? raw : PREV_DEFAULT;
        const outBefore = diff > Math.round(load * before * 100) / 100 + 1e-9;
        const outAfter = diff > Math.round(load * val * 100) / 100 + 1e-9;
        if (!outBefore && outAfter) {
          out.flips++;
          const open = !closed && String(r.status || "") !== DELIVERED;
          if (open) { out.flips_unclosed++; out.flip_rows.push({ code: r.code, status: String(r.status || ""), diff: diff, allowed_before: Math.round(load * before * 100) / 100 }); }
        }
      }

      // مفيش تثبيت على المقفول ماليًا
      if (closed) continue;
      out.to_fill++;
      if (DRY) continue;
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
if (out.flips_unclosed > 0) {
  console.log("--- نقلات مفتوحة هتقلب لبره السماح ---");
  for (const r of out.flip_rows) console.log(r.code + " | " + r.status + " | الفرق " + r.diff + " | المسموح قبل " + r.allowed_before + " | بعد 0");
}
