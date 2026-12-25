# إقفالات الرادار والخط الزمني — الأربعة لكل بند

القاعدة (محمد ٨:٢٤ م): كل بند مقفول لازم جنبه: اسم التيست · sha الإصلاح · sha الأب · النتيجة على الاتنين.
الأرقام دي متجمّعة بتشغيل **نفس ملف التيست اللي في كوميت الإصلاح** على الشجرة المنشورة في الكوميت ده وعلى شجرة الأب.

| البند | التيست | sha الإصلاح | sha الأب | الأب | الإصلاح | فشل-أول |
|---|---|---|---|---|---|---|
| RADAR-STALE-AS-OLD | test/radar-stale-as-old.test.js | 6e56fc0e | df144659 | 5 ✓ / 2 ✗ | 7 ✓ / 0 ✗ | نعم |
| RADAR-RADIUS-SETTINGS | test/radar-radius-settings.test.js | 433c228a | 6e56fc0e | CRASH (radar.radii مش موجودة) | 6 ✓ / 0 ✗ | نعم |
| RADAR-RETURNING-EMPTY | test/radar-returning-empty.test.js | 97a675fc | 433c228a | 1 ✓ / 7 ✗ | 8 ✓ / 0 ✗ | نعم |
| RADAR-ROAD-DISTANCE (خط مستقيم معلَّم) | test/radar-road-distance.test.js | 84c17f0e | 97a675fc | 2 ✓ / 6 ✗ | 8 ✓ / 0 ✗ | نعم |
| RADAR-CLIENT-SCREEN | test/radar-client-screen.test.js | fc2debdf | 84c17f0e | 0 ✓ / 1 ✗ | 10 ✓ / 0 ✗ | نعم |
| RADAR-PLATE-HIDDEN-UNTIL-AGREED | test/radar-plate-hidden-until-agreed.test.js | f468f24c (+49e5b848 فحص الدور/الجلسة) | fc2debdf | 5 ✓ / 4 ✗ | 9 ✓ / 0 ✗ (12 بعد 49e5b848) | نعم |
| RADAR-RADIUS-FROM-SETTINGS | test/radar-radius-from-settings.test.js | 894f8b12 | f468f24c | 4 ✓ / 3 ✗ | 7 ✓ / 0 ✗ | نعم |
| RADAR-STALE-NOT-AVAILABLE | test/radar-stale-not-available.test.js | 6e537ed4 | 894f8b12 | 2 ✓ / 3 ✗ | 5 ✓ / 0 ✗ | نعم |
| RADAR-TRUCKS-AS-DOTS | test/radar-trucks-as-dots.test.js | 91bc8d7d | 6e537ed4 | CRASH (RC.dots مش موجودة) | 12 ✓ / 0 ✗ | نعم |
| RADAR-ROAD-DISTANCE (محرك التوجيه) | test/radar-road-distance-engine.test.js | 608c169f | 91bc8d7d | CRASH (emptyTrucksRoad مش موجودة) | 9 ✓ / 0 ✗ | نعم |
| TRACK-CLIENT-ONE-TIMELINE | test/track-client-one-timeline.test.js | 02e20799 | 608c169f | CRASH (track-client.js مش موجود) | 11 ✓ / 0 ✗ | نعم |
| TRACK-TIMELINE-API-PLATE | test/track-timeline-api-plate-hidden.test.js | 97b53902 | 02e20799 | CRASH (trackdata.js مش موجود) | 8 ✓ / 0 ✗ | نعم |
| RADAR-FOOTER-FOLLOWS-SOURCE | test/radar-footer-follows-distance-source.test.js | 97b53902 | 02e20799 | 2 ✓ / 3 ✗ | 5 ✓ / 0 ✗ | نعم |

## الـ١٤ بتوع خطط النقل (WP) — تيستات موجودة، وفشل-أول متحقق على شجرة الأب

الكود والتيستات جم مع بعض في `7f19efee` (٢٠ ديسمبر)، فأبو الكوميت `3714dc9e` مفيهوش `transportplans.js` أصلاً —
والتيست الموجود اتشغّل على الشجرة دي فوقع بـ CRASH (الموديول مش موجود). ده فشل-أول حقيقي، ومش خطأ بيئة.

| البند | التيست | sha الإصلاح | sha الأب | الأب | الإصلاح | فشل-أول |
|---|---|---|---|---|---|---|
| UJ-PLAN-8 | test/ujplan-08-reminder.test.cjs | 7f19efee | 3714dc9e | CRASH (transportplans.js مش موجود) | 8 ✓ / 0 ✗ | نعم |
| UJ-PLAN-9 | test/ujplan-09-generate.test.cjs | 7f19efee | 3714dc9e | CRASH (transportplans.js مش موجود) | 9 ✓ / 0 ✗ | نعم |
| UJ-PLAN-10 | test/ujplan-10-templates.test.cjs | 7f19efee | 3714dc9e | CRASH (transportplans.js مش موجود) | 6 ✓ / 0 ✗ | نعم |
| UJ-PLAN-11 | test/ujplan-11-copy-edit.test.cjs | 7f19efee | 3714dc9e | CRASH (transportplans.js مش موجود) | 5 ✓ / 0 ✗ | نعم |
| UJ-PLAN-12 | test/ujplan-12-lock.test.cjs | 7f19efee | 3714dc9e | CRASH (transportplans.js مش موجود) | 4 ✓ / 0 ✗ | نعم |
| UJ-PLAN-13 | test/ujplan-13-delete.test.cjs | 7f19efee | 3714dc9e | CRASH (transportplans.js مش موجود) | 3 ✓ / 0 ✗ | نعم |
| UJ-PLAN-14 | test/ujplan-14-link.test.cjs | 7f19efee | 3714dc9e | CRASH (transportplans.js مش موجود) | 5 ✓ / 0 ✗ | نعم |
| UJ-PLAN-15 | test/ujplan-15-contract.test.cjs | 7f19efee | 3714dc9e | CRASH (transportplans.js مش موجود) | 6 ✓ / 0 ✗ | نعم |
| UJ-PLAN-16 | test/ujplan-16-analysis.test.cjs | 7f19efee | 3714dc9e | CRASH (transportplans.js مش موجود) | 6 ✓ / 0 ✗ | نعم |
| UJ-PLAN-17 | test/ujplan-17-suggest.test.cjs | 7f19efee | 3714dc9e | CRASH (transportplans.js مش موجود) | 7 ✓ / 0 ✗ | نعم |
| UJ-PLAN-18 | test/ujplan-18-risks.test.cjs | 7f19efee | 3714dc9e | CRASH (transportplans.js مش موجود) | 7 ✓ / 0 ✗ | نعم |
| UJ-PLAN-18.1 | test/ujplan-18-1-permit.test.cjs | 7f19efee | 3714dc9e | CRASH (transportplans.js مش موجود) | 4 ✓ / 0 ✗ | نعم |
| UJ-PLAN-18.2 | test/ujplan-18-2-overload.test.cjs | 7f19efee | 3714dc9e | CRASH (transportplans.js مش موجود) | 5 ✓ / 0 ✗ | نعم |
| UJ-PLAN-18.3 | test/ujplan-18-3-banned.test.cjs | 7f19efee | 3714dc9e | CRASH (transportplans.js مش موجود) | 3 ✓ / 0 ✗ | نعم |

### حذف الدالة في نسخة تجريبية (الثلاثة اللي بيحرّكوا فلوس — طلب محمد)

النسخة في `/workspace/wt-strip` (نسخة منفصلة، الفرع مالمسوش): الدالة اتعطّلت هناك بس، والتيست الموجود اتشغّل عليها.

| البند | الدالة | التيست على النسخة المعطّلة | التيست على الفرع |
|---|---|---|---|
| UJ-PLAN-18.2 حمولة فوق الحد | `maxLoadOf` (ترجّع null ⇒ شرط الحمولة مابيشتغلش) | CRASH — `TypeError: Cannot read properties of undefined (reading 'level')` | 5 ✓ / 0 ✗ |
| UJ-PLAN-15 تحويل الخطة لعقد | `toContract` (جسم فاضي) | CRASH — `TypeError: Provided value cannot be bound to SQLite parameter 1` | 7 ✓ / 0 ✗ |
| UJ-PLAN-17 اقتراح نوع العربية | `suggest` (ترجّع `{}`) | 0 ✓ / 7 ✗ | 7 ✓ / 0 ✗ |

يعني التيستات دي ماسكة الدالة نفسها: تشيلها ⇒ يقع. الدرجة: **فشل-أول (دالة)**.
الباقي من الـ١٤: **فشل-أول (موديول)** — الأب مفيهوش `transportplans.js` أصلاً.
| RADAR-ANIMATED | test/radar-animated.test.js | ae941a2c | 30360fed | 7 ✓ / 12 ✗ ثم وقف (RC.countWord مش موجودة) | 66 ✓ / 0 ✗ | نعم |

**ملاحظات:**
- «CRASH» يعني التيست وقف قبل ما يطبع العدّاد لأن الدالة/الملف اللي بيقيسه مش موجود في شجرة الأب — ده فشل-أول، مش خطأ بيئة (نفس التيست بيعدّي على الإصلاح بنفس الشجرة والمجلد).
- كل التيستات بتشتغل على قاعدة درايل في مجلد مؤقت، ومفيش أي بيانات حقيقية.
- التيستات بتعدّي على HEAD الحالي كمان (شغّلتها كلها بعد آخر كوميت).
