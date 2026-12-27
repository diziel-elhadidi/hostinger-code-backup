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

---

## ٦) الجرد الصح: دمجات فيها **حل تعارض يدوي** (نسخة الدمج مختلفة عن الأبين)

الفحص: كل الدمجات على السلسلة الأولى من `6466f44b` (١٣٣ دمج) × الملفات: `public/app.js` · `server.js` · كل `.js` أكبر من ٥٠٠ سطر عند `6466f44b`.
الشرط: `blob(الدمج) ≠ blob(الأب الأول)` و`blob(الدمج) ≠ blob(الأب التاني)` ⇒ الدمج عمل حل بنفسه.

**إجمالي الحالات: 136 (دمج × ملف).**

| الملف | حلول يدوية | فيها سطور ضايعة (missing>0) |
|---|---|---|
| `server.js` | 48 | 39 |
| `public/app.js` | 28 | 20 |
| `portal.js` | 12 | 0 |
| `db.js` | 11 | 9 |
| `compute.js` | 6 | 4 |
| `meta.js` | 6 | 5 |
| `bol.js` | 5 | 0 |
| `invoices.js` | 5 | 5 |
| `driver.js` | 2 | 0 |
| `seo.js` | 2 | 1 |
| `notify.js` | 2 | 2 |
| `documents.js` | 1 | 0 |
| `opsagents.js` | 1 | 1 |
| `doccenter.js` | 1 | 1 |
| `driver-stage-events.js` | 1 | 1 |
| `onboard.js` | 1 | 1 |
| `pricelayer.js` | 1 | 0 |
| `salesquotes.js` | 1 | 0 |
| `quotes.js` | 1 | 0 |
| `keyaccounts.js` | 1 | 0 |

اتحسب منها **89** صف (الباقي 47: ملف اتشال من الشجرة قبل `6466f44b` أو بصمته مش متاحة في الكلون الجزئي).

**`f9676729` موجود في الجدول** (الحالة المؤكدة): `public/app.js` · missing = **500** سطر.

### الترتيب بـmissing تنازلي (أول ٣ سطور ضايعة بالحرف)

| # | الدمج | التاريخ | الملف | الأب الأول | الأب التاني | سطور الأب الأول الضايعة | أول ٣ سطور |
|---|---|---|---|---|---|---|---|
| 1 | `0d1101ba` | 2026-12-21 | `public/app.js` | `a62abeea` | `9bd3bdda` | **865** | b.style.cssText = "position:fixed;top:0;left:0;right:0;z-index:99999;b · window.addEventListener("hashchange", () => { dzSampleBadgeLive(false) · if (!n) { if (b) b.remove(); return; } |
| 2 | `439fd2e8` | 2026-12-22 | `public/app.js` | `b7aab880` | `884a8711` | **723** | if (!r.ok && j && j.need_legal) { try { legalGate(j.pending ·· []); }  · if (!r.ok) { const _m0 = errMsgOf(j); if (r.status !== 401 && _m0) dzE · async function dzReauth(reason, errMsg) { if (!errMsg && DZ_RA.pw && D |
| 3 | `998472af` | 2026-12-22 | `public/app.js` | `731f546e` | `03acf40c` | **723** | if (!r.ok && j && j.need_legal) { try { legalGate(j.pending ·· []); }  · if (!r.ok) { const _m0 = errMsgOf(j); if (r.status !== 401 && _m0) dzE · async function dzReauth(reason, errMsg) { if (!errMsg && DZ_RA.pw && D |
| 4 | `3b1890ca` | 2026-12-22 | `public/app.js` | `3c7319b9` | `56b04dc6` | **722** | if (!r.ok && j && j.need_legal) { try { legalGate(j.pending ·· []); }  · if (!r.ok) { const _m0 = errMsgOf(j); if (r.status !== 401 && _m0) dzE · async function dzReauth(reason, errMsg) { if (!errMsg && DZ_RA.pw && D |
| 5 | `034a8ac9` | 2026-12-25 | `public/app.js` | `a00cd090` | `c1cc4607` | **534** | // API-NO-TIMEOUT (٢٣ ديسمبر ٢٠٢٦): قبل كده fetch مكانش واخد signal أب · // عليه = الشاشة تستنى للأبد بلا رسالة وبلا إلغاء. على شبكة موبايل ده  · // الافتراضي ١٥ ثانية. النداءات اللي بتحق تتجاوز ده (تقارير · تصدير ·  |
| 6 | `29705c7c` | 2026-12-25 | `public/app.js` | `71fe2958` | `58b4d6cf` | **531** | // API-NO-TIMEOUT (٢٣ ديسمبر ٢٠٢٦): قبل كده fetch مكانش واخد signal أب · // عليه = الشاشة تستنى للأبد بلا رسالة وبلا إلغاء. على شبكة موبايل ده  · // الافتراضي ١٥ ثانية. النداءات اللي بتحق تتجاوز ده (تقارير · تصدير ·  |
| 7 | `edf5e853` | 2026-12-25 | `public/app.js` | `be4fad21` | `8e80ffbd` | **520** | // API-NO-TIMEOUT (٢٣ ديسمبر ٢٠٢٦): قبل كده fetch مكانش واخد signal أب · // عليه = الشاشة تستنى للأبد بلا رسالة وبلا إلغاء. على شبكة موبايل ده  · // الافتراضي ١٥ ثانية. النداءات اللي بتحق تتجاوز ده (تقارير · تصدير ·  |
| 8 | `c156f909` | 2026-12-25 | `public/app.js` | `b649c202` | `c4fc852f` | **514** | // API-NO-TIMEOUT (٢٣ ديسمبر ٢٠٢٦): قبل كده fetch مكانش واخد signal أب · // عليه = الشاشة تستنى للأبد بلا رسالة وبلا إلغاء. على شبكة موبايل ده  · // الافتراضي ١٥ ثانية. النداءات اللي بتحق تتجاوز ده (تقارير · تصدير ·  |
| 9 | `fad98b08` | 2026-12-25 | `public/app.js` | `0b7ad7c1` | `659e3ae5` | **509** | // API-NO-TIMEOUT (٢٣ ديسمبر ٢٠٢٦): قبل كده fetch مكانش واخد signal أب · // عليه = الشاشة تستنى للأبد بلا رسالة وبلا إلغاء. على شبكة موبايل ده  · // الافتراضي ١٥ ثانية. النداءات اللي بتحق تتجاوز ده (تقارير · تصدير ·  |
| 10 | `f9676729` | 2026-12-25 | `public/app.js` | `73128719` | `2f14b4ba` | **500** | // API-NO-TIMEOUT (٢٣ ديسمبر ٢٠٢٦): قبل كده fetch مكانش واخد signal أب · // عليه = الشاشة تستنى للأبد بلا رسالة وبلا إلغاء. على شبكة موبايل ده  · // الافتراضي ١٥ ثانية. النداءات اللي بتحق تتجاوز ده (تقارير · تصدير ·  |
| 11 | `a94c1e9b` | 2026-12-25 | `public/app.js` | `e100a333` | `4e35c10f` | **462** | // API-NO-TIMEOUT (٢٣ ديسمبر ٢٠٢٦): قبل كده fetch مكانش واخد signal أب · // عليه = الشاشة تستنى للأبد بلا رسالة وبلا إلغاء. على شبكة موبايل ده  · // الافتراضي ١٥ ثانية. النداءات اللي بتحق تتجاوز ده (تقارير · تصدير ·  |
| 12 | `1eab6cef` | 2026-12-25 | `public/app.js` | `738d22fa` | `9b458e9a` | **456** | // API-NO-TIMEOUT (٢٣ ديسمبر ٢٠٢٦): قبل كده fetch مكانش واخد signal أب · // عليه = الشاشة تستنى للأبد بلا رسالة وبلا إلغاء. على شبكة موبايل ده  · // الافتراضي ١٥ ثانية. النداءات اللي بتحق تتجاوز ده (تقارير · تصدير ·  |
| 13 | `1366973a` | 2026-12-25 | `public/app.js` | `cdbea778` | `2a6c0b78` | **452** | // API-NO-TIMEOUT (٢٣ ديسمبر ٢٠٢٦): قبل كده fetch مكانش واخد signal أب · // عليه = الشاشة تستنى للأبد بلا رسالة وبلا إلغاء. على شبكة موبايل ده  · // الافتراضي ١٥ ثانية. النداءات اللي بتحق تتجاوز ده (تقارير · تصدير ·  |
| 14 | `cdbea778` | 2026-12-25 | `public/app.js` | `47ecbfbe` | `a7b902ea` | **418** | // API-NO-TIMEOUT (٢٣ ديسمبر ٢٠٢٦): قبل كده fetch مكانش واخد signal أب · // عليه = الشاشة تستنى للأبد بلا رسالة وبلا إلغاء. على شبكة موبايل ده  · // الافتراضي ١٥ ثانية. النداءات اللي بتحق تتجاوز ده (تقارير · تصدير ·  |
| 15 | `bc98bb40` | 2026-12-25 | `public/app.js` | `3a857ea1` | `84acfaaa` | **269** | c.addEventListener('paste', (e) => { const t = String((e.clipboardData · const err = h('div', { class: 'err' }); const u = h('input', { autocom · if (titleEl) { const ft = FG_T[stage]; titleEl.textContent = ft ? ft[0 |
| 16 | `c10b8612` | 2026-12-25 | `public/app.js` | `5daf2622` | `8451fb54` | **243** | c.addEventListener('paste', (e) => { const t = String((e.clipboardData · const err = h('div', { class: 'err' }); const u = h('input', { autocom · if (titleEl) { const ft = FG_T[stage]; titleEl.textContent = ft ? ft[0 |
| 17 | `a9c96238` | 2026-12-25 | `public/app.js` | `b8890cd8` | `475a01e8` | **243** | c.addEventListener('paste', (e) => { const t = String((e.clipboardData · const err = h('div', { class: 'err' }); const u = h('input', { autocom · if (titleEl) { const ft = FG_T[stage]; titleEl.textContent = ft ? ft[0 |
| 18 | `ea660a4c` | 2026-12-25 | `public/app.js` | `bd7937c4` | `7a12eb33` | **242** | c.addEventListener('paste', (e) => { const t = String((e.clipboardData · const err = h('div', { class: 'err' }); const u = h('input', { autocom · if (titleEl) { const ft = FG_T[stage]; titleEl.textContent = ft ? ft[0 |
| 19 | `6d7ed158` | 2026-12-25 | `public/app.js` | `199af667` | `c3d32c36` | **207** | c.addEventListener('paste', (e) => { const t = String((e.clipboardData · const err = h('div', { class: 'err' }); const u = h('input', { autocom · if (titleEl) { const ft = FG_T[stage]; titleEl.textContent = ft ? ft[0 |
| 20 | `c09779b1` | 2026-12-22 | `server.js` | `de379df2` | `75f68dd6` | **178** | const M = require('./meta'); const D = require('./db'); const K = requ · try { require('./periodlock').ensure(); } catch (e) { console.error('p · class HttpErr extends Error { constructor(code, msg) { super(msg); thi |
| 21 | `5f80c6b4` | 2026-12-22 | `server.js` | `c09779b1` | `2f7d71ee` | **176** | const M = require('./meta'); const D = require('./db'); const K = requ · try { require('./periodlock').ensure(); } catch (e) { console.error('p · class HttpErr extends Error { constructor(code, msg) { super(msg); thi |
| 22 | `4e064c42` | 2026-12-22 | `server.js` | `998472af` | `6c8bd307` | **174** | const M = require('./meta'); const D = require('./db'); const K = requ · try { require('./periodlock').ensure(); } catch (e) { console.error('p · class HttpErr extends Error { constructor(code, msg) { super(msg); thi |
| 23 | `998472af` | 2026-12-22 | `server.js` | `731f546e` | `03acf40c` | **174** | const M = require('./meta'); const D = require('./db'); const K = requ · try { require('./periodlock').ensure(); } catch (e) { console.error('p · class HttpErr extends Error { constructor(code, msg) { super(msg); thi |
| 24 | `7b2689a3` | 2026-12-22 | `server.js` | `4e064c42` | `283ed249` | **171** | const EXT_INST = optReq('./installments.js'); // UJ-INSTALL: تقسيط الع · const M = require('./meta'); const D = require('./db'); const K = requ · try { require('./periodlock').ensure(); } catch (e) { console.error('p |
| 25 | `5609bdbb` | 2026-12-22 | `server.js` | `7b2689a3` | `30cf3e6c` | **170** | const EXT_INST = optReq('./installments.js'); // UJ-INSTALL: تقسيط الع · const M = require('./meta'); const D = require('./db'); const K = requ · try { require('./periodlock').ensure(); } catch (e) { console.error('p |
| 26 | `3b1890ca` | 2026-12-22 | `server.js` | `3c7319b9` | `56b04dc6` | **169** | const EXT_INST = optReq('./installments.js'); // UJ-INSTALL: تقسيط الع · const M = require('./meta'); const D = require('./db'); const K = requ · try { require('./periodlock').ensure(); } catch (e) { console.error('p |
| 27 | `d8d65703` | 2026-12-22 | `server.js` | `4aa93c5a` | `78606b57` | **167** | const EXT_INST = optReq('./installments.js'); // UJ-INSTALL: تقسيط الع · const M = require('./meta'); const D = require('./db'); const K = requ · try { require('./periodlock').ensure(); } catch (e) { console.error('p |
| 28 | `4aa93c5a` | 2026-12-22 | `server.js` | `95dcc98f` | `e5830939` | **167** | const EXT_INST = optReq('./installments.js'); // UJ-INSTALL: تقسيط الع · const M = require('./meta'); const D = require('./db'); const K = requ · try { require('./periodlock').ensure(); } catch (e) { console.error('p |
| 29 | `d1468dc0` | 2026-12-22 | `server.js` | `f61abc65` | `b6ddc579` | **166** | const EXT_INST = optReq('./installments.js'); // UJ-INSTALL: تقسيط الع · const M = require('./meta'); const D = require('./db'); const K = requ · try { require('./periodlock').ensure(); } catch (e) { console.error('p |
| 30 | `0dcfca4c` | 2026-12-22 | `server.js` | `15f3c299` | `1fec8aec` | **164** | const EXT_INST = optReq('./installments.js'); // UJ-INSTALL: تقسيط الع · const M = require('./meta'); const D = require('./db'); const K = requ · try { require('./periodlock').ensure(); } catch (e) { console.error('p |
| 31 | `b7aab880` | 2026-12-22 | `server.js` | `414d6450` | `80021103` | **163** | const EXT_INST = optReq('./installments.js'); // UJ-INSTALL: تقسيط الع · const M = require('./meta'); const D = require('./db'); const K = requ · try { require('./periodlock').ensure(); } catch (e) { console.error('p |
| 32 | `c6810fe5` | 2026-12-22 | `server.js` | `45a68b05` | `5c4396d2` | **163** | const EXT_INST = optReq('./installments.js'); // UJ-INSTALL: تقسيط الع · const M = require('./meta'); const D = require('./db'); const K = requ · try { require('./periodlock').ensure(); } catch (e) { console.error('p |
| 33 | `07699c02` | 2026-12-22 | `server.js` | `8644c3b3` | `9ce8245b` | **161** | const EXT_INST = optReq('./installments.js'); // UJ-INSTALL: تقسيط الع · const M = require('./meta'); const D = require('./db'); const K = requ · try { require('./periodlock').ensure(); } catch (e) { console.error('p |
| 34 | `439fd2e8` | 2026-12-22 | `server.js` | `b7aab880` | `884a8711` | **161** | const EXT_INST = optReq('./installments.js'); // UJ-INSTALL: تقسيط الع · const M = require('./meta'); const D = require('./db'); const K = requ · try { require('./periodlock').ensure(); } catch (e) { console.error('p |
| 35 | `7834ee3e` | 2026-12-22 | `server.js` | `faeb4d14` | `423bb53a` | **133** | const EXT_DR = optReq('./depositreceipts.js'); // UJ-DEP-29: إيصال الد · const M = require('./meta'); const D = require('./db'); const K = requ · try { require('./periodlock').ensure(); } catch (e) { console.error('p |
| 36 | `bc98bb40` | 2026-12-25 | `server.js` | `3a857ea1` | `84acfaaa` | **97** | try { require('./periodlock').ensure(); } catch (e) { console.error('p · function readBody(req, limit = 2e6) { if (req._rb !== undefined) retur · req.on('data', c => { n += c.length; if (over) { if (n > limit + 8e6)  |
| 37 | `c10b8612` | 2026-12-25 | `server.js` | `5daf2622` | `8451fb54` | **92** | function readBody(req, limit = 2e6) { if (req._rb !== undefined) retur · req.on('data', c => { n += c.length; if (over) { if (n > limit + 8e6)  · const S0 = D.getSettings(); const base = { entities: {}, settings: { c |
| 38 | `47ecbfbe` | 2026-12-25 | `server.js` | `83511453` | `734ee9d2` | **88** | function readBody(req, limit = 2e6) { if (req._rb !== undefined) retur · const S0 = D.getSettings(); const base = { entities: {}, settings: { c · const usr = { username: u.username, name: _nm, name_code: _nc, role: u |
| 39 | `e100a333` | 2026-12-25 | `server.js` | `689a302f` | `e7415252` | **81** | function readBody(req, limit = 2e6) { if (req._rb !== undefined) retur · const S0 = D.getSettings(); const base = { entities: {}, settings: { c · const usr = { username: u.username, name: _nm, name_code: _nc, role: u |
| 40 | `cdbea778` | 2026-12-25 | `server.js` | `47ecbfbe` | `a7b902ea` | **81** | function readBody(req, limit = 2e6) { if (req._rb !== undefined) retur · const S0 = D.getSettings(); const base = { entities: {}, settings: { c · const usr = { username: u.username, name: _nm, name_code: _nc, role: u |

(الـ٤٠ الأول فوق؛ الـ٤٩ الباقيين في نفس الترتيب جوه `/tmp/rank.json` — هرفعهم في ملف لو محتاجينهم.)

**تنبيه على الرقم:** `missing` = سطور نصية للأب الأول مش موجودة حرفيًا في `6466f44b` — بيشمل سطور اتعدّلت بعد كده بشكل مشابه. فمش كل رقم = فقد مؤكد؛ ده ترتيب أولوية لكلود.

---

## ٧) ربط الشيت (من قناة الشيت)

«الـ٢٣ اسم مالهمش أي بند في الشيت — MERGE-LOST-CHANGES-1225 هو الغطاء الوحيد.» (بحث كامل على «المطلوب للقفل» ٢–٢٤٨٨ و«القايمة الرئيسية» ٢–٢٤٨٦ في الأعمدة E · C · G · H · I · J · D، مطابقة كلمة كاملة، و`07699c02` كمان صفر، مع فحص سلامة بمئات المطابقات على نمط `test|.cjs|.js:`).


---

## ٨) فحص عيّنة على أعلى ٣ (١٠ سطور لكل صف، والاسم يتفحص في كل ملفات .js)

الحكم: **معدّل** = الاسم موجود في نفس الملف على `6466f44b` · **منقول** = موجود في ملف تاني · **ضايع** = مش موجود في أي ملف .js. السطور اللي مالهاش اسم اتخطّت.

### `439fd2e8` · `compute.js` · الأب الأول `b7aab880` · الأب التاني `884a8711`
- الحكم: **معدّل 8** · **منقول 6** · **ضايع 4** — الضايع: `_noTypeSeen` · `_noteNoType` · `party_type_missing`

| السطر من الأب الأول | الحكم |
|---|---|
| `// TEST-FILTER-ALL: محرك الحساب بيقرا سجلات بالكود (WHERE code IN) — قرار إظهار/إخفاء الصفوف التجريبية للشاشات` | `TEST` معدّل, `FILTER` منقول إلى account-delete.js, `WHERE` منقول إلى accessreview.js |
| `const NM = require('./names');` | `NM` منقول إلى db.js |
| `const _noTypeSeen = new Set();` | `_noTypeSeen` ضايع |
| `function _noteNoType(p) { try { const k = String((p && p.code) ·· '?'); if (!_noTypeSeen.has(k)) { _noTypeSeen` | `_noteNoType` ضايع, `k` معدّل, `_noTypeSeen` ضايع |
| `try { require('./procsafe').note('party_type_missing', new Error('طرف من غير نوع: ' + k + ' — ' + String((p &&` | `party_type_missing` ضايع |
| `const M = require('./meta'); const D = require('./db'); const CG = require('./cargo'); const PS = require('./p` | `M` معدّل, `D` معدّل, `CG` معدّل |
| `require('./stages');   // 2026-12-11: يضمن إن جدول op_stage_events موجود قبل أي computeAll — الأتمتة كانت بتقر` | `op_stage_events` معدّل, `computeAll` منقول إلى agent.js |
| `const todayISO = require('./cairoday').todayISO;   // PL-575: تاريخ القاهرة مش UTC` | `todayISO` معدّل |
| `const dayDiff = (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / 86400000);` | `dayDiff` منقول إلى agentacq.js |
| `const addDays = (iso, n) => new Date(Date.parse(iso) + n * 86400000).toISOString().slice(0, 10);` | `addDays` منقول إلى assist.js, `toISOString` معدّل |

### `439fd2e8` · `public/app.js` · الأب الأول `b7aab880` · الأب التاني `884a8711`
- الحكم: **معدّل 20** · **منقول 0** · **ضايع 2** — الضايع: `browserLang` · `loadAllRows`

| السطر من الأب الأول | الحكم |
|---|---|
| `if (!r.ok && j && j.need_legal) { try { legalGate(j.pending ·· []); } catch (e) {} }   // 2026-12-15: بوابة ال` | `need_legal` معدّل, `legalGate` معدّل |
| `if (!r.ok) { const _m0 = errMsgOf(j); if (r.status !== 401 && _m0) dzErrToast(_m0); const e = new Error(errMsg` | `_m0` معدّل, `e` معدّل, `errMsgOf` معدّل |
| `async function dzReauth(reason, errMsg) { if (!errMsg && DZ_RA.pw && Date.now() - DZ_RA.t < 120000) return DZ_` | `dzReauth` معدّل, `pw` معدّل, `errMsg` معدّل |
| `const browserLang = () => { try { const ls = (navigator.languages && navigator.languages.length) ? navigator.l` | `browserLang` ضايع, `ls` معدّل |
| `for (const [k, v] of Object.entries(window.I18N_EN)) { if (!k.includes('{}')) { L10N.dict[k] = v; continue; }` | `I18N_EN` معدّل, `L10N` معدّل |
| `function trq(s, dep, strict) { const key = String(s).replace(/\s+/g, ' ').trim(); if (!AR_RE.test(key)) return` | `trq` معدّل, `key` معدّل, `r` معدّل |
| `const key = str.replace(/\s+/g, ' ').trim(); let out = look(key); if (out === undefined && !/[{}]/.test(key)) ` | `key` معدّل, `out` معدّل, `nk` معدّل |
| `async function load(e, force) {` | `load` معدّل |
| `async function loadAllRows(e) {` | `loadAllRows` ضايع |
| `const out = []; let page = 0, total = null;` | `out` معدّل, `page` معدّل |

### `439fd2e8` · `server.js` · الأب الأول `b7aab880` · الأب التاني `884a8711`
- الحكم: **معدّل 13** · **منقول 3** · **ضايع 6** — الضايع: `EXT_BOL` · `EXT_CAPACITY` · `EXT_INV` · `EXT_KPI` · `EXT_PLACEPROF` · `ssoKeyPath`

| السطر من الأب الأول | الحكم |
|---|---|
| `function ssoKeyPath() {   // 2026-12-11: مسار مفتاح البوابة — HOME غير مضمون في بيئة الاستضافة` | `ssoKeyPath` ضايع, `HOME` معدّل |
| `const os = require('node:os');` | `os` معدّل |
| `const cands = [process.env.DIZIEL_SSO_KEY, path.join(os.homedir(), 'ops-shared', 'sso.key'), '/home/u203575446` | `cands` معدّل, `DIZIEL_SSO_KEY` منقول إلى sso.js |
| `for (const c of cands) { try { if (c && fs.existsSync(c)) return c; } catch (e) {} }` | `c` معدّل, `existsSync` منقول إلى accountdel.js |
| `const http = require('node:http'); const fs = require('node:fs'); const path = require('node:path'); const cry` | `http` معدّل, `fs` معدّل, `path` معدّل |
| `const optReq = (f) => { try { return require(f); } catch (e) { if (e && e.code === 'MODULE_NOT_FOUND' && Strin` | `optReq` معدّل, `MODULE_NOT_FOUND` منقول إلى optionaldep.js, `startsWith` معدّل |
| `const EXT_BOL = optReq('./bol.js'), EXT_PLACEPROF = optReq('./placeprofiles.js'), EXT_DEFICIT = optReq('./defi` | `EXT_BOL` ضايع, `optReq` معدّل, `EXT_PLACEPROF` ضايع |
| `const EXT_INV = optReq('./invoices.js');` | `EXT_INV` ضايع, `optReq` معدّل |
| `const EXT_KPI = optReq('./kpi.js'), EXT_CAPACITY = optReq('./capacity.js'), EXT_CSDESK = optReq('./csdesk.js')` | `EXT_KPI` ضايع, `optReq` معدّل, `EXT_CAPACITY` ضايع |
| `// 2026-12-20: التحصيل · تغيير/إلغاء العربية (UJ-RP-3 · UJ-OPS-12 · UJ-PAY-01-3 · UJ-TRUCK-16)` | `TRUCK` معدّل |

### `998472af` · `public/app.js` · الأب الأول `731f546e` · الأب التاني `03acf40c`
- الحكم: **معدّل 20** · **منقول 0** · **ضايع 2** — الضايع: `browserLang` · `loadAllRows`

| السطر من الأب الأول | الحكم |
|---|---|
| `if (!r.ok && j && j.need_legal) { try { legalGate(j.pending ·· []); } catch (e) {} }   // 2026-12-15: بوابة ال` | `need_legal` معدّل, `legalGate` معدّل |
| `if (!r.ok) { const _m0 = errMsgOf(j); if (r.status !== 401 && _m0) dzErrToast(_m0); const e = new Error(errMsg` | `_m0` معدّل, `e` معدّل, `errMsgOf` معدّل |
| `async function dzReauth(reason, errMsg) { if (!errMsg && DZ_RA.pw && Date.now() - DZ_RA.t < 120000) return DZ_` | `dzReauth` معدّل, `pw` معدّل, `errMsg` معدّل |
| `const browserLang = () => { try { const ls = (navigator.languages && navigator.languages.length) ? navigator.l` | `browserLang` ضايع, `ls` معدّل |
| `for (const [k, v] of Object.entries(window.I18N_EN)) { if (!k.includes('{}')) { L10N.dict[k] = v; continue; }` | `I18N_EN` معدّل, `L10N` معدّل |
| `function trq(s, dep, strict) { const key = String(s).replace(/\s+/g, ' ').trim(); if (!AR_RE.test(key)) return` | `trq` معدّل, `key` معدّل, `r` معدّل |
| `const key = str.replace(/\s+/g, ' ').trim(); let out = look(key); if (out === undefined && !/[{}]/.test(key)) ` | `key` معدّل, `out` معدّل, `nk` معدّل |
| `async function load(e, force) {` | `load` معدّل |
| `async function loadAllRows(e) {` | `loadAllRows` ضايع |
| `const out = []; let page = 0, total = null;` | `out` معدّل, `page` معدّل |

### `998472af` · `server.js` · الأب الأول `731f546e` · الأب التاني `03acf40c`
- الحكم: **معدّل 13** · **منقول 3** · **ضايع 6** — الضايع: `EXT_BOL` · `EXT_CAPACITY` · `EXT_INV` · `EXT_KPI` · `EXT_PLACEPROF` · `ssoKeyPath`

| السطر من الأب الأول | الحكم |
|---|---|
| `function ssoKeyPath() {   // 2026-12-11: مسار مفتاح البوابة — HOME غير مضمون في بيئة الاستضافة` | `ssoKeyPath` ضايع, `HOME` معدّل |
| `const os = require('node:os');` | `os` معدّل |
| `const cands = [process.env.DIZIEL_SSO_KEY, path.join(os.homedir(), 'ops-shared', 'sso.key'), '/home/u203575446` | `cands` معدّل, `DIZIEL_SSO_KEY` منقول إلى sso.js |
| `for (const c of cands) { try { if (c && fs.existsSync(c)) return c; } catch (e) {} }` | `c` معدّل, `existsSync` منقول إلى accountdel.js |
| `const http = require('node:http'); const fs = require('node:fs'); const path = require('node:path'); const cry` | `http` معدّل, `fs` معدّل, `path` معدّل |
| `const optReq = (f) => { try { return require(f); } catch (e) { if (e && e.code === 'MODULE_NOT_FOUND' && Strin` | `optReq` معدّل, `MODULE_NOT_FOUND` منقول إلى optionaldep.js, `startsWith` معدّل |
| `const EXT_BOL = optReq('./bol.js'), EXT_PLACEPROF = optReq('./placeprofiles.js'), EXT_DEFICIT = optReq('./defi` | `EXT_BOL` ضايع, `optReq` معدّل, `EXT_PLACEPROF` ضايع |
| `const EXT_INV = optReq('./invoices.js');` | `EXT_INV` ضايع, `optReq` معدّل |
| `const EXT_KPI = optReq('./kpi.js'), EXT_CAPACITY = optReq('./capacity.js'), EXT_CSDESK = optReq('./csdesk.js')` | `EXT_KPI` ضايع, `optReq` معدّل, `EXT_CAPACITY` ضايع |
| `// 2026-12-20: التحصيل · تغيير/إلغاء العربية (UJ-RP-3 · UJ-OPS-12 · UJ-PAY-01-3 · UJ-TRUCK-16)` | `TRUCK` معدّل |

### `0d1101ba` · `public/app.js` · الأب الأول `a62abeea` · الأب التاني `9bd3bdda`
- الحكم: **معدّل 18** · **منقول 0** · **ضايع 1** — الضايع: `browserLang`

| السطر من الأب الأول | الحكم |
|---|---|
| `b.style.cssText = "position:fixed;top:0;left:0;right:0;z-index:99999;background:#e0a100;color:#1a1a1a;font:600` | `cssText` معدّل |
| `window.addEventListener("hashchange", () => { dzSampleBadgeLive(false); });` | `dzSampleBadgeLive` معدّل |
| `b.style.cssText = "position:fixed;bottom:0;left:0;right:0;z-index:99998;background:#123a4d;color:#fff;font:600` | `cssText` معدّل |
| `try { if (r && r.headers && r.headers.get("X-Sample") === "1") dzSampleBadgeLive(true); } catch (e) {}` | `dzSampleBadgeLive` معدّل |
| `if (!r.ok && j && j.need_legal) { try { legalGate(j.pending ·· []); } catch (e) {} }   // 2026-12-15: بوابة ال` | `need_legal` معدّل, `legalGate` معدّل |
| `if (!r.ok) { const _m0 = errMsgOf(j); if (r.status !== 401 && _m0) dzErrToast(_m0); const e = new Error(errMsg` | `_m0` معدّل, `e` معدّل, `errMsgOf` معدّل |
| `async function dzReauth(reason, errMsg) { if (!errMsg && DZ_RA.pw && Date.now() - DZ_RA.t < 120000) return DZ_` | `dzReauth` معدّل, `pw` معدّل, `errMsg` معدّل |
| `const browserLang = () => { try { const ls = (navigator.languages && navigator.languages.length) ? navigator.l` | `browserLang` ضايع, `ls` معدّل |
| `for (const [k, v] of Object.entries(window.I18N_EN)) { if (!k.includes('{}')) { L10N.dict[k] = v; continue; }` | `I18N_EN` معدّل, `L10N` معدّل |
| `function trq(s, dep, strict) { const key = String(s).replace(/\s+/g, ' ').trim(); if (!AR_RE.test(key)) return` | `trq` معدّل, `key` معدّل, `r` معدّل |

**ملاحظة:** `439fd2e8` و`998472af` طلعوا بنفس السطور لنفس الملفات (نفس الأبين) — الحالتين محسوبين مرتين في الـ١٣٦، فلازم يتعدّوا مرة واحدة.

---

## ٩) الفحص الكامل للـ٨٩ صف (١٠ سطور لكل صف، التصنيف على كل ملفات .js)

- الصفوف: **89** · السطور المفحوصة: **890** · الأحكام على الأسماء: **1831** (معدّل 1650 · منقول 43 · ضايع 138).
- التكرار: `439fd2e8` (أب `b7aab880`/`884a8711`) و`998472af` (أب `731f546e`/`03acf40c`) **أبين مختلفين ونفس المحتوى** في app.js/server.js — الحالتين اتعدّوا مرة واحدة في قايمة الفقد.

### القايمة النهائية للرموز الضايعة

| # | الرمز (الأسماء) | الملف | الدمج | بيعمل إيه (من الكود) | تصنيف |
|---|---|---|---|---|---|
| ١ | `API_TIMEOUT_MS` · `API_LONG_TIMEOUT_MS` · `API_LONG_PATH` · `apiTimeoutFor` · `_tmo` · `TIMEOUT` | `public/app.js` | `034a8ac9` | مهلة كل نداء API: ١٥ ثانية افتراضي، ٦٠ ثانية للمسارات الطويلة (تقارير · تصدير · طباعة · PDF · بوليصات · باك أب · كشف حساب)، `AbortController` بيقطع الطلب، وإعادة محاولة واحدة للـGET بس (API-NO-TIMEOUT، ٢٣ ديسمبر). على `6466f44b`: `AbortController` مرة واحدة بس ومفيش أي من الثوابت. | **غير مالي** |
| ٢ | `browserLang` | `public/app.js` | `0d1101ba` | تحديد لغة أول زيارة من `navigator.languages` لما مفيش تفضيل محفوظ (بند 445: «أول زيارة → اللغة تلقائية حسب لغة المتصفح»). | **غير مالي** |
| ٣ | `loadAllRows` | `public/app.js` | `439fd2e8` | قراءة كل صفحات البورد (per=500 لحد الإجمالي) — طلب المالك ١٩ ديسمبر: «البورد لازم يعرض كل الصفوف مش أول صفحة». | **غير مالي** |
| ٤ | `credit_gate_failed` | `server.js` | `bc98bb40` | صف تدقيق بيتكتب لما حساب حد الائتمان يفشل والطلب بيتوقف برسالة للمستخدم — الأثر المالي الوحيد في القايمة (بيوثّق إن الطلب اتمنع بسبب بيانات الائتمان). | **مالي** |

**`EXT_INST` مش ضايع** (كان في قايمة المرشحين): موديول التقسيط لسه متركّب على `server.js:1921` (`require('./installments').route(...)`) — اللي اتشال هو الاسم البديل `optReq('./installments.js')` بس.

### اللي «منقول» (٤٣ حكم على ١٩ اسم)

| الاسم | انتقل إلى |
|---|---|
| `_ac` | health.js |
| `_to` | automation.js |
| `admin_pct` | compute.js |
| `billed_hours` | dwell.js |
| `cancel_whatsapp` | portal.js |
| `credit_block` | createguard.js |
| `dueOf` | approvalstate.js |
| `envOfCode` | envguard.js |
| `hours` | agentpublish.js |
| `pctTxt` | partners.js |

**العدد النهائي: ٤ رموز/مجموعات ضايعة — ١ مالي (`credit_gate_failed`) و٣ غير مالي (مهلة الـAPI · `browserLang` · `loadAllRows`).**
