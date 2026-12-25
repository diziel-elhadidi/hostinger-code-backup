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
| RADAR-ANIMATED | test/radar-animated.test.js | 6028f30d (+c85526e3) | 30360fed | CRASH بعد ٢ فحص (RC.liveOf مش موجودة) | 64 ✓ / 0 ✗ | نعم |

**ملاحظات:**
- «CRASH» يعني التيست وقف قبل ما يطبع العدّاد لأن الدالة/الملف اللي بيقيسه مش موجود في شجرة الأب — ده فشل-أول، مش خطأ بيئة (نفس التيست بيعدّي على الإصلاح بنفس الشجرة والمجلد).
- كل التيستات بتشتغل على قاعدة درايل في مجلد مؤقت، ومفيش أي بيانات حقيقية.
- التيستات بتعدّي على HEAD الحالي كمان (شغّلتها كلها بعد آخر كوميت).
