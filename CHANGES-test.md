# سجل تغييرات تيست — public/app.js و server.js

**قاعدة من ٩ ديسمبر ٢٠٢٦ (قرار Main):** الملفين دول ملك وكيل النشر (task Diziel deploy) لوحده.
أي وكيل تاني يبعت **سكربت أنكور idempotent** وميتكتبش مباشرة. مفيش diff بأرقام سطور.
كل تطبيق: نسخة قبل (`*.bak-<tag>-<ts>`) + `node --check` + تأكيد إن شغل الوكلاء التانيين لسه موجود.

| الوقت (القاهرة) | الوكيل | الملف | إيه اللي اتغير | الباك أب |
|---|---|---|---|---|
| ١٦:٥٣ | Diziel deploy | public/app.js | D36: صور التحميل + «وصلت نقطة التحميل» في شاشة السواق | app.js.bak-d36ui-20261209-1453 |
| ١٧:٠٤ | Diziel deploy | server.js, scope.js | D38: النطاق من الجلسة (getUser) + sys()/ملكية الطرف | server.js.bak-d38scope-20261209-1504 · scope.js.bak-d38-20261209-1502 |
| ١٨:٣٥ | Diziel deploy | server.js | نقل تعريف `_bgStarted` فوق النداء (TDZ) | server.js.bak-bgfix-20261209-163553 |
| ١٨:٤٤ | Diziel deploy | server.js, meta.js, public/app.js | بلوكات INLINE (tripWeighInline) + TOL (reqNew + تحقق 0<tol<0.1) | *.bak-blocks-202612091644 |
| ١٩:١٣–١٩:١٤ | وكيل تاني (قبل القرار) | public/app.js, server.js | باتش ٣٢ credit override (اتطبق قبلي) | *.bak-p32-20261209-173321 |
| ١٩:٣٤:٥٩ | وكيل تاني (بعد القرار) | — | restart للعملية (pid 1990869) — مش أنا | — |
| ١٩:٣٥ | Diziel deploy | public/app.js, server.js | تحقق فقط: السكربتين رجعوا applied=False، md5 ما اتغيرش، node --check سليم | — |
| ١٩:٣٧ | Diziel deploy | portal.js, public/app.js | طريقة السداد في تفاصيل الطلب (PH-PAYLINE) + restart | *.bak-p33-20261209-173717 |
| ١٩:٤٠ | Diziel deploy | drvidentity.js | الموديول الجديد (TRG_AU + resync) + ensure + resync → صلّح DR-ACC1 + restart | drvidentity.js.bak-drvid2-20261209-174001 |
| ١٩:٤٢ | Diziel deploy | public/app.js | PH-REQMSG: رسالة «لازم تكمل» (الميعاد حي + طول الشاحنة شرطي) | app.js.bak-p34-20261209-174221 |
| ١٩:٤٣ | Diziel deploy | public/index.html | تحديث app.js?v=<sha1> عشان المتصفحات تنزّل البندل الجديد | index.html.bak-cache-20261209-174308 |
