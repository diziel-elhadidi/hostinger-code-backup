#!/usr/bin/env bash
# 2026-12-25 (أمر main، وقرار محمد ٦:١٧ م + مراجعة كلود ٦:٣٣ م): حكم موحّد لبوابة النشر.
# كان في نسختين للحكم: واحدة في run-all.js وواحدة هنا — وده اللي خلّى ملفات تطبع فشل وتعدّي.
# القاعدة دلوقتي من test/_marks.js:judge بس (مصدر واحد):
#   فشل  = سطر بيبدأ بـ✗ أو x · أو عدّاد ✗ أكبر من صفر · أو «N فاشل / N fail»
#   نجاح = خروج ٠ + دليل نجاح («0 ✗» · PASSED · ALL OK · ✓ · ok)
#   خروج ٠ ومفيش دليل = FAIL no-verdict
L="${1:?usage: gate-marks.sh <logfile> [rc]}"
RC="${2:-0}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
node -e '
const fs = require("fs");
const { judge } = require(process.argv[1] + "/test/_marks");
const out = fs.readFileSync(process.argv[2], "utf8");
const rc = Number(process.argv[3]);
const j = judge(out, rc);
console.log("MARKS pass=" + j.pass + " fail=" + j.fail + " rc=" + rc + " verdict=" + j.status + (j.why ? "/" + j.why : ""));
if (j.status === "OK" || j.status === "SKIP") { console.log("PASS"); process.exit(0); }
console.log(j.why && j.why.indexOf("marks=") === 0 ? "FAIL_MARKS" : "FAIL_" + String(j.why || "RC").toUpperCase());
process.exit(1);
' "$ROOT" "$L" "$RC"
