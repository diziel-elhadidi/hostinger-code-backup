# تحذير دمج — فرع `instinct/i18n-1222b`

**قبل أي دمج أو نشر من الفرع ده: شغّل `node scripts/i18n-build.js` — وإلا ٤٢٠٨ نص مش هيظهروا.**

- المقاس في: ٢٢ ديسمبر ٢٠٢٦، على `origin/instinct/i18n-1222b` (آخر كوميت `51cc54e`).
- إيه اللي بيحصل: `i18n/catalog.json` فيه مفاتيح أكتر من `public/i18n-en.js`. تشغيل البناء على الفرع بيضيف **٤٢٠٨ سطر** للملف المولّد.
- يعني الكتالوج اتحدّث والملف المولّد ما اتولّدش بعده. `public/i18n-en.js` مش بيتبني وقت النشر، فالملف القديم هو اللي هيتنشر — والنصوص الجديدة مش هتظهر.
- إزاي تتأكد بنفسك:
  ```
  git worktree add /tmp/wt-1222b --detach origin/instinct/i18n-1222b
  cd /tmp/wt-1222b && node scripts/i18n-build.js && git diff --numstat public/i18n-en.js
  node scripts/i18n-build.js --check   # لازم يرجّع ٠ بعد البناء
  ```
- مالك الفرع: فرع وكيل (Instinct Agent)، آخر شغل عليه ١٧:٤٢ بتوقيت القاهرة يوم ٢٢ ديسمبر.
