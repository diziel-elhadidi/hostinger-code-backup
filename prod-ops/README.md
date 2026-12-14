# prod-ops — نسخة مطابقة لما هو شغال على برود (ops.diziel.app)

نسخة **قراءة فقط** مأخوذة من السيرفر 2026-12-14 (01:42Z). مش كود جديد ومش مصدر بناء.
المصدر: `~/domains/ops.diziel.app/nodejs/` (النسخة الشغالة `versions/release-20261212T173150`).

## الفرق عن `src/rooms-webview`

- `src/rooms-webview` خط الداشبورد/التيست. `prod-ops/` تطبيق الأوبس الشغال على برود — **تطبيق تاني** مش نسخة متفرقة: سكيمة جلسات مختلفة، وراوترات ووحدات مش في خط الداشبورد.
- نشر `server.js` من جذر الريبو على الداشبورد بيرجع 500، ونشر نسخة الريبو على برود ممنوع (حاجز `PROD_BLOCKED`).

## بصمات الملفات (58 ملف)

| الملف | md5 | الحجم | الحالة |
|---|---|---|---|
| `adminwatch.js` | `20eb1772a11690ee6f0a47fa556ac726` | 3861 | differs |
| `agent.js` | `d9e9d5806eaa8ae9cea510541b4381cb` | 25940 | differs |
| `app-private/app/agent/agent.js` | `70c902f6386654842a59bf63d929a529` | 16604 | missing_from_repo |
| `app-private/app/agent/onboarding.js` | `b80e92851dbb74b479c76061fd0402be` | 9233 | missing_from_repo |
| `app-private/app/client/assets/packages/flutter_local_notifications_web/web/notifications_service_worker.js` | `087634de8a8c1c49d00bcd212bf7feb4` | 3407 | missing_from_repo |
| `app-private/app/client/canvaskit/canvaskit.js` | `7dadf4a04a0349ef0f8ee681bddfb6de` | 87031 | missing_from_repo |
| `app-private/app/client/canvaskit/chromium/canvaskit.js` | `ceafeb10aaadee4c27f76b4cac6a64fa` | 86270 | missing_from_repo |
| `app-private/app/client/canvaskit/skwasm.js` | `6f2142db617183a061379aa0e0b25451` | 63987 | missing_from_repo |
| `app-private/app/client/canvaskit/skwasm_heavy.js` | `28dde2a02fe4adb39836a37233949b37` | 64100 | missing_from_repo |
| `app-private/app/client/canvaskit/webparagraph/canvaskit.js` | `d1037ee4a7e59f39a341e7a220fd09d7` | 76114 | missing_from_repo |
| `app-private/app/client/canvaskit/wimp.js` | `6616a3744adf8dff3019177edb629f40` | 59634 | missing_from_repo |
| `app-private/app/client/flutter.js` | `755336c430d7f9f9d714e123f0d39529` | 13169 | missing_from_repo |
| `app-private/app/client/flutter_bootstrap.js` | `cd390a072d51545ff7ada02854e8e6ea` | 14127 | missing_from_repo |
| `app-private/app/client/flutter_service_worker.js` | `a6ff63cfa46daa7ef767ba90044cf0a9` | 784 | missing_from_repo |
| `app-private/app/client/main.dart.js` | `688944ab7395c5379d39b582f795c5d2` | 4188780 | missing_from_repo |
| `app-private/app/partner/onboarding.js` | `6ee44562c7fdb9360857273c6983e592` | 7610 | missing_from_repo |
| `app-private/app/partner/partner.js` | `a24e9f7c2a39b417f6c4577a7d660ce7` | 9125 | missing_from_repo |
| `app-private/app/staff/canvaskit/canvaskit.js` | `7dadf4a04a0349ef0f8ee681bddfb6de` | 87031 | missing_from_repo |
| `app-private/app/staff/canvaskit/chromium/canvaskit.js` | `ceafeb10aaadee4c27f76b4cac6a64fa` | 86270 | missing_from_repo |
| `app-private/app/staff/canvaskit/skwasm.js` | `6f2142db617183a061379aa0e0b25451` | 63987 | missing_from_repo |
| `app-private/app/staff/canvaskit/skwasm_heavy.js` | `28dde2a02fe4adb39836a37233949b37` | 64100 | missing_from_repo |
| `app-private/app/staff/canvaskit/webparagraph/canvaskit.js` | `d1037ee4a7e59f39a341e7a220fd09d7` | 76114 | missing_from_repo |
| `app-private/app/staff/canvaskit/wimp.js` | `6616a3744adf8dff3019177edb629f40` | 59634 | missing_from_repo |
| `app-private/app/staff/flutter.js` | `755336c430d7f9f9d714e123f0d39529` | 13169 | missing_from_repo |
| `app-private/app/staff/flutter_bootstrap.js` | `6ea449f3f906c11c69274d712e555cd3` | 14187 | missing_from_repo |
| `app-private/app/staff/flutter_service_worker.js` | `a6ff63cfa46daa7ef767ba90044cf0a9` | 784 | missing_from_repo |
| `app-private/app/staff/main.dart.js` | `61b58406cdc043a663facf8b0dce4d1b` | 10504553 | missing_from_repo |
| `app-private/app/staff/staff.js` | `aa28a6c0efb95e7c49c006a614d048ed` | 33131 | missing_from_repo |
| `approve.js` | `0184395a781614f68a114724201be0a0` | 19124 | differs |
| `compute.js` | `bcdfbe2a33431182c4c471750a24a46a` | 126768 | differs |
| `docs/build.js` | `1dc9434bb0653493d808f432eedb3503` | 29528 | missing_from_repo |
| `envguard.js` | `019a93cea4df1266747a427fa3337785` | 8533 | differs |
| `extras.js` | `e6d1d56a1b05686a86bd15831411cd9f` | 43132 | differs |
| `finpermit.js` | `b94024f08498970f0b419485059d95f4` | 9347 | differs |
| `fleet.js` | `6100598dd32097919f674665512248d0` | 16051 | differs |
| `links.js` | `e492903c73c30acd86f2c0943f4ff192` | 38079 | differs |
| `maintenance.js` | `0b8f8357563bccf822fdf1bb531abd60` | 7508 | differs |
| `meta.js` | `df72d98ea8e285b815517cac7de186d1` | 122852 | differs |
| `notify.js` | `c67b8725bc3ff3a9014c29635e5017b3` | 36782 | differs |
| `otp.js` | `8fb34dc03f8bfe27881ff19eefaee2ac` | 8860 | differs |
| `payments.js` | `ea870b6d8be042334a037935a1859b59` | 6840 | differs |
| `paytransfer.js` | `f56193a6f534d81cd5de6649d259a156` | 22586 | differs |
| `portal.js` | `000e1d1080abc5b314199154048efb50` | 234052 | differs |
| `scope.js` | `c723b91f7d830775c93fe2b01d3f2a22` | 16037 | differs |
| `server.js` | `1f9b742d2ab2d6f243d7f01a2acf1613` | 450158 | differs |
| `stages.js` | `83b150019fa42463745a054e8e17af24` | 9464 | differs |
| `taskplan.js` | `e7e41cc57055aa21663312144c5ba6a9` | 24286 | differs |
| `test/accountdelete.js` | `d24465a441f0e94f6ee6f319f364096b` | 17478 | missing_from_repo |
| `test/accountroute.js` | `e8c8788b7fede1a216a60cbe6f603ea3` | 14806 | missing_from_repo |
| `test/cashproj.test.js` | `7a9355fb90ea75a85d861ed0bff6508c` | 15423 | missing_from_repo |
| `test/documents-photos.test.js` | `d908a29a93efd7fc63f2373fda609c84` | 25396 | missing_from_repo |
| `test/documents.test.js` | `3af43ff91fe95fa34af359f2afbdd3e7` | 24500 | missing_from_repo |
| `test/paylink-code.test.js` | `bcc6ca9a18e2b8b441289bbfb8c0d3e7` | 5463 | missing_from_repo |
| `test/testguard.js` | `7ad81f746dc1c4859620704a8e35fdbe` | 4042 | missing_from_repo |
| `test/testview.js` | `7b348fc55f9903b5e3ba3164a62477b9` | 17644 | missing_from_repo |
| `tools/rolematrix.js` | `5bb0e2a544faf312a481c51eec63e295` | 4000 | missing_from_repo |
| `twofa.js` | `3de7481dbe2fe2c95e25cbe71ed7131c` | 27450 | differs |
| `weighmatch.js` | `8e73c2d864f89442dbdd8e0f7c2bcb87` | 46707 | differs |

| `public/app.js` | `84ff2158b3d205ec4d4ba33ab65e335b` | 1905643 | differs |

أي سؤال «إيه اللي شغال على برود» — الإجابة هنا. التحديث بأخذ نسخة جديدة من السيرفر وكوميت.
