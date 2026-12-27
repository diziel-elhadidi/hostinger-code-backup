# دفعة MERGE-LOST-CHANGES-1225 — جرد الدمج الضايع

- الفرع: `batch-merge-lost-1225` · الأساس: `6466f44b`
- كل الأرقام مقاسة على الشجرة نفسها؛ مفيش رقم من الشيت (قراءة الشيت موقوفة بأمر مين — عمود «هل له بند؟» محتاج استعلام من مين).

---

## ١) الشاشات الأربعة — تيست سلوكي اتجاهين

- **التيست:** `test/merge-lost-1225.routes.test.cjs`
- **sha256:** `405cf76463ae2dd6859cbdc057d3ee8de241d588f42b9e0c039893a7e278e282`
- **الأمر:** `DZ_ENVGUARD_CI=1 node test/merge-lost-1225.routes.test.cjs`
- التيست بيشغّل `public/app.js` الحقيقي في jsdom، وكل نداءات `/api` بتروح لسيرفر الهارنس نفسه.

| الشجرة | الخروج | النتيجة |
|---|---|---|
| `6466f44b` (بعد الدمج) | **١** | ٢ ✓ / **٤ ✗** — `#/changelog` · `#/price-policy` · `#/mgrdesk` · `#/twofaadmin` كلهم «الصفحة غير موجودة» |
| `73128719` (أول أب للدمج `f9676729`) | **٠** | **٦ ✓ / ٠ ✗** — الأربعة شغالين، والـcontrol `#/dashboard` شغال في الاتنين |

**الدمج اللي شال البلوك:** `f9676729` «دمج instinct/build-431-D-1225» — ٢٥ ديسمبر ٢٠٢٦ ١٨:٤٥. الأب الأول `73128719` فيه `/*DZ-STAFF-ROUTES-START*/` + `EXT_SCREENS` + `screenVerdict`، والدمج مفيهوش ولا واحد منهم.

---

## ٢) جرد الدمجات: الملف عند الدمج بقى نسخة الأب التاني بالحرف

الشرط: `blob(الأب الأول) ≠ blob(الدمج) = blob(الأب التاني)` — يعني الدمج خد نسخة الأب التاني وضيّع تعديلات الأب الأول في الملف.

| الدمج | التاريخ | الملف | سطور اتشالت من نسخة الأب الأول | رموز ضاعت في الدمج | لسه غايبة على 6466f44b |
|---|---|---|---|---|---|
| `bdd32422` | 2026-12-26 | `server.js` | 3 | — | — |
| `c05e02a8` | 2026-12-25 | `quotes.js` | 2 | — | — |
| `e90acf37` | 2026-12-25 | `server.js` | 3 | — | — |
| `df144659` | 2026-12-25 | `server.js` | 3 | — | — |
| `1965f463` | 2026-12-25 | `portal.js` | 1 | — | — |
| `1965f463` | 2026-12-25 | `pricing.js` | 1 | — | — |
| `ea660a4c` | 2026-12-25 | `server.js` | 16 | _sgDrillLocal, _sgPeerIp | — |
| `bc98bb40` | 2026-12-25 | `portal.js` | 32 | — | — |
| `526adffe` | 2026-12-22 | `server.js` | 1 | — | — |
| `82dbb00b` | 2026-12-22 | `public/app.js` | 7 | — | — |
| `82dbb00b` | 2026-12-22 | `server.js` | 28 | — | — |
| `82dbb00b` | 2026-12-22 | `quotes.js` | 2 | — | — |
| `82dbb00b` | 2026-12-22 | `portal.js` | 53 | — | — |
| `8c236aff` | 2026-12-22 | `server.js` | 9 | — | — |
| `83911977` | 2026-12-22 | `portal.js` | 1 | — | — |
| `a43b90d0` | 2026-12-22 | `pricing.js` | 1 | — | — |
| `a5169554` | 2026-12-22 | `public/app.js` | 1 | — | — |
| `a5169554` | 2026-12-22 | `server.js` | 1 | — | — |
| `07699c02` | 2026-12-22 | `public/app.js` | 244 | BK_WEAK, TRANSPORT_TYPES, TRUCK_DESCS, apkBtn, apprBadge, bookBox … | BK_WEAK, TRANSPORT_TYPES, TRUCK_DESCS, apkBtn, apprBadge, bookBox … |
| `07699c02` | 2026-12-22 | `quotes.js` | 9 | — | — |
| `ac70ec04` | 2026-12-22 | `quotes.js` | 4 | — | — |
| `4e064c42` | 2026-12-22 | `quotes.js` | 3 | — | — |
| `4e064c42` | 2026-12-22 | `pricing.js` | 2 | — | — |
| `5f80c6b4` | 2026-12-22 | `public/app.js` | 3 | — | — |
| `de379df2` | 2026-12-22 | `public/app.js` | 4 | — | — |
| `0d1101ba` | 2026-12-21 | `server.js` | 1 | — | — |
| `f6a50008` | 2026-12-21 | `public/app.js` | 1499 | NAV_IC | NAV_IC |
| `f6a50008` | 2026-12-21 | `server.js` | 521 | — | — |
| `f6a50008` | 2026-12-21 | `quotes.js` | 67 | — | — |
| `f6a50008` | 2026-12-21 | `portal.js` | 350 | — | — |
| `f6a50008` | 2026-12-21 | `pricing.js` | 63 | — | — |

**قراءة الجدول:** الأغلبية (٢٨ من ٣١ صف) الدمج خد نسخة الأب التاني في الملف، بس الرموز (الدوال/الثوابت) موجودة في النسختين — يعني الفرق محتوى/تعديلات جوّه دوال موجودة، مش دوال ضايعة. الصف الوحيد اللي فيه رموز ضايعة فعلاً هو `07699c02` (`public/app.js`).

---

## ٣) تأكيد الـ٢٥ اسم واحد واحد على `6466f44b`

| الاسم | في `public/app.js` | في أي ملف .js تاني | الحكم |
|---|---|---|---|
| `BK_WEAK` | 0 | — | غايب |
| `NAV_IC` | 15 | — | موجود |
| `TRANSPORT_TYPES` | 0 | — | غايب |
| `TRUCK_DESCS` | 0 | — | غايب |
| `apkBtn` | 0 | apkpage.js | انتقل: apkpage.js |
| `apprBadge` | 0 | — | غايب |
| `bookBox` | 0 | — | غايب |
| `browserLang` | 0 | — | غايب |
| `convertLead` | 0 | — | غايب |
| `cpScnModal` | 0 | — | غايب |
| `driverWa` | 1 | — | موجود |
| `loadAllRows` | 0 | — | غايب |
| `matchDialog` | 0 | — | غايب |
| `mdHl` | 0 | — | غايب |
| `ocISO` | 0 | — | غايب |
| `parseCSV` | 0 | — | غايب |
| `playBtn` | 0 | — | غايب |
| `portalPlacesPane` | 0 | — | غايب |
| `salesFlow` | 0 | — | غايب |
| `showHistory` | 0 | — | غايب |
| `signupSteps` | 0 | — | غايب |
| `stepsRoad` | 0 | — | غايب |
| `timelineBox` | 0 | — | غايب |
| `transportPicker` | 0 | — | غايب |
| `truckSvg` | 0 | — | غايب |
| `waIconBtn` | 0 | — | غايب |

**إيجابية كاذبة مؤكدة:** `NAV_IC` موجود ١٥ مرة في `public/app.js` على `6466f44b` — الفحص بالاسم (regex على تعريفات `const/function`) فوّته. باقي الأسماء الـ٢٤ غايبة فعلاً من `public/app.js` (و`apkBtn` موجود في `apkpage.js`).

**تنبيه:** بعض الغياب مقصود. مثال: دالة `driverWa` (واتساب السواق) اتشالت بقرار WB-06 في `aa161581`، ولسه لها ذكر واحد في `public/app.js` على `6466f44b`. فكل اسم محتاج حكم كلود: غياب مقصود ولا شغل ضاع.

---

## ٤) عمود «هل له بند في المطلوب للقفل؟»
محتاج استعلام من مين: قراءة الشيت موقوفة عندي (حد ٦٠ قراءة/دقيقة على الحساب المشترك). كل صف فوق عنده الكوميت + الملف + أسماء الرموز، فالربط بالبند سهل من الشيت.
---

## ٥) الـ٣١ صف: إيه اللي اتغيّر بالظبط، وهل ده فقد؟

القياس: `git diff --unified=0 <الأب الأول> <الدمج> -- <الملف>` — سطور الأب الأول اللي مش في نسخة الدمج (`rem`)، سطور الدمج اللي مش عند الأب الأول (`add`)، وسطور الأب الأول اللي لسه مش موجودة على `6466f44b` (`missing`).

| الدمج | التاريخ | الملف | سطور الأب الأول الضايعة | سطور زيادة عند الطرف التاني | لسه مش موجودة على 6466f44b | أول سطر ضايع |
|---|---|---|---|---|---|---|
| `bdd32422` | 2026-12-26 | `server.js` | 3 | 4 | 3 | const S0 = D.getSettings(); const base = { entities: {}, settings: { company_name: S0.comp |
| `c05e02a8` | 2026-12-25 | `quotes.js` | 2 | 5 | 2 | if (r.covered) { const f3 = D.getRow('offers', f.code); if (f3 && f3.status !== 'تم الاتفا |
| `e90acf37` | 2026-12-25 | `server.js` | 3 | 6 | 0 | — |
| `df144659` | 2026-12-25 | `server.js` | 3 | 12 | 3 | function readBody(req, limit = 2e6) { if (req._rb !== undefined) return req._rb; return (r |
| `1965f463` | 2026-12-25 | `portal.js` | 1 | 1 | 1 | const permsOf = (u, role) => { const p = rawPerms(u); let r = role ·· null; if (!r) { try  |
| `1965f463` | 2026-12-25 | `pricing.js` | 1 | 8 | 1 | function publicQuote(cfg, q) { if (q.on_request) return q; const o = { from: q.from, to: q |
| `ea660a4c` | 2026-12-25 | `server.js` | 16 | 27 | 5 | req.on('data', c => { n += c.length; if (over) { if (n > limit + 8e6) req.destroy(); retur |
| `bc98bb40` | 2026-12-25 | `portal.js` | 32 | 55 | 30 | const s = { offer: o.offer ·· null, trucks_needed: of_.trucks_needed ?? null, code: o.code |
| `526adffe` | 2026-12-22 | `server.js` | 1 | 4 | 1 | module.exports = { server, wrongApp }; // بند ٤٧٦: wrongApp لازم يوصل لدخول البصمة (webaut |
| `82dbb00b` | 2026-12-22 | `public/app.js` | 7 | 49 | 6 | const all = TRUCK_TYPES().filter(x => x !== 'أخرى'); |
| `82dbb00b` | 2026-12-22 | `server.js` | 28 | 110 | 20 | if (_tl.length) throw bad('لن تُسند العربية قبل الرخصة: ' + _tl.map(i => i.msg).join(' · ' |
| `82dbb00b` | 2026-12-22 | `quotes.js` | 2 | 9 | 2 | if (f) { const spn = (c.maps.par.get(q.supplier) ·· {}).name ·· q.supplier; toClient(f, {  |
| `82dbb00b` | 2026-12-22 | `portal.js` | 53 | 119 | 52 | if (perms.accounts && ['مرسل للعميل', 'تفاوض', 'تم الاتفاق'].includes(f.status) && AP.isAp |
| `8c236aff` | 2026-12-22 | `server.js` | 9 | 11 | 9 | const M = require('./meta'); const D = require('./db'); const K = require('./compute'); co |
| `83911977` | 2026-12-22 | `portal.js` | 1 | 1 | 1 | const _known = new Set(['custody_amount', 'settle_amount', 'installment_request', 'install |
| `a43b90d0` | 2026-12-22 | `pricing.js` | 1 | 17 | 1 | module.exports = { get, defaults, clean, quote, distance, resolve, placeNames, publicOptio |
| `a5169554` | 2026-12-22 | `public/app.js` | 1 | 1 | 1 | h('td', {}, (EDITABLE.includes(n) && !e) ? h('button', { class: 'btn ghost sm', onclick: ( |
| `a5169554` | 2026-12-22 | `server.js` | 1 | 1 | 1 | D.tx(() => { rows.forEach((row, i) => { try { const { out, after } = prepare(e, resolveNam |
| `07699c02` | 2026-12-22 | `public/app.js` | 244 | 743 | 192 | if (!r.ok) { const _m0 = errMsgOf(j); if (r.status !== 401 && _m0) dzErrToast(_m0); const  |
| `07699c02` | 2026-12-22 | `quotes.js` | 9 | 9 | 9 | const REQUESTERS = ['admin', 'executive', 'operations']; |
| `ac70ec04` | 2026-12-22 | `quotes.js` | 4 | 4 | 4 | const REQUESTERS = ['admin', 'executive', 'operations']; |
| `4e064c42` | 2026-12-22 | `quotes.js` | 3 | 3 | 3 | const VIA = ['تطبيق المورد', 'مكالمة', 'واتساب', 'أخرى']; |
| `4e064c42` | 2026-12-22 | `pricing.js` | 2 | 21 | 2 | const wt = Array.isArray(b.weight_tiers) ? b.weight_tiers : []; if (wt.length > 10) throw  |
| `5f80c6b4` | 2026-12-22 | `public/app.js` | 3 | 102 | 3 | const NAV = [['admin', 'الإدارة'], ['reports', 'التقارير'], ['dashboard', 'لوحة التحكم'],  |
| `de379df2` | 2026-12-22 | `public/app.js` | 4 | 4 | 4 | const NAV = [['admin', 'الإدارة'], ['reports', 'التقارير'], ['dashboard', 'لوحة التحكم'],  |
| `0d1101ba` | 2026-12-21 | `server.js` | 1 | 19 | 1 | const KNOWN = ['ai_staff_block','otp_channel','vat_rate','wht_client_rate','wht_supplier_r |
| `f6a50008` | 2026-12-21 | `public/app.js` | 1499 | 4769 | 1452 | b.textContent = "بيانات مقترحة — الشاشة دي ملهاش بيانات حقيقية، اللي ظاهر صفوف عرض مش من ق |
| `f6a50008` | 2026-12-21 | `server.js` | 521 | 1704 | 510 | function ssoKeyPath() { // 2026-12-11: مسار مفتاح البوابة — HOME مش مضمون في بيئة الاستضاف |
| `f6a50008` | 2026-12-21 | `quotes.js` | 67 | 122 | 66 | // النشر للموردين: الطلب بيروح لكل الموردين اللي عندهم شاحنات معتمدة. كل مورد يوافق بسعره، |
| `f6a50008` | 2026-12-21 | `portal.js` | 350 | 824 | 338 | // الجدول بيتعمل عند التحميل مش عند أول كتابة (setImmediate = بعد ما الموديول يكمل تحميله) |
| `f6a50008` | 2026-12-21 | `pricing.js` | 63 | 202 | 60 | // معامل السولار = السعر الحالي ÷ السعر المرجعي (قرار محمد ١٦ ديسمبر ٢٠٢٦: بيتطبق على السع |

**النتيجة الميكانيكية:** في **٣١ صف من ٣١**، الطرف التاني (اللي الدمج خده) فيه سطور أكتر من اللي الأب الأول كان فيه (`add ≥ rem`) — يعني الدمج كان **دمج فرع أحدث**، مش إسقاط شغل. الصفوف اللي فيها `rem = add` (مثل `1965f463` · `83911977` · `a5169554` · `ac70ec04` · `4e064c42` · `de379df2`) استبدال سطر بسطر = تعديل محتوى، مش فقد.

**اللي ده معناه:** قاعدة «الملف عند الدمج بقى نسخة الأب التاني بالحرف» **مش هي بصمة الفقد**. الحالة المؤكدة (`f9676729`) مش في الجدول ده أصلاً، لأن الدمج عمل **حل تعارض بنفسه** (نسخة الدمج مش نسخة أي أب) — والفقد حصل جوه الحل. يعني الفحص لازم يتوسّع للحلول اليدوية، مش للنسخ بالحرف.

**الحكم النهائي لكل صف يحتاج كلود:** الأرقام فوق ميكانيكية؛ تحديد «مقصود ولا فقد» في الصفوف اللي فيها `missing > 0` محتاج نظرة على السطر نفسه (أول سطر ضايع مذكور في العمود الأخير).
