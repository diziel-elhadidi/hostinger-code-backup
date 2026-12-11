# سجل التغييرات — نظام ديزل

> الملف ده **آلي**: بيتولّد من `ops-changelog.md` (السجل التشغيلي على السيرفر) + `release-files.json` (الإصدارات والملفات).
> متعدّلوش بالإيد — أي صف جديد يتكتب في `ops-changelog.md` وبعدها `node docs/build.js`.

| البند | القيمة |
|---|---|
| آخر تحديث للملف | 2026-12-08 |
| عدد البنود | 109 |
| عدد الأيام اللي فيها حركة | 4 |
| مصدر السجل | `~/domains/test.diziel.app/ops-data/ops-changelog.md` |

## الإصدارات والملفات

كل ملف متتبَّع بإصدار (`release-files.json`). الإصدار الحالي: **p84mob-D25-D30**، وعدد الملفات المتتبَّعة: 142.

| الإصدار | عدد الملفات | أمثلة |
|---|---|---|
| `14fa0d3cfcf165ddb701` | 1 | public/style.css |
| `9ae17ee5239067cb1a2f` | 1 | public/app.js |
| `p54h43` | 1 | release-files.json |
| `p54h44` | 73 | accountsimport.js, activity.js, actlog.js, agent.js, analysis.js, approve.js … |
| `p54h49` | 1 | assist.js |
| `p54h51` | 1 | chain.js |
| `p54h53b` | 5 | cargo.js, public/vendor/diziel-style.js, public/vendor/leaflet.css, public/vendor/leaflet.js, public/vendor/protomaps-leaflet.js |
| `p54h54b` | 1 | recommend.js |
| `p54h57` | 1 | list.js |
| `p54h59` | 2 | extras.js, sysdec.js |
| `p54h60` | 1 | hr.js |
| `p54h61` | 5 | compute.js, db.js, places.js, portal.js, rating.js |
| `p54h63` | 2 | meta.js, salesquotes.js |
| `p54h66` | 45 | public/team/index.html, public/team/voices/ahmed.mp3, public/team/voices/amir.mp3, public/team/voices/aya.mp3, public/team/voices/basem.mp3, public/team/voices/dina.mp3 … |
| `p54h67` | 2 | server.js, bol.js |

## خط زمني لكل تعديل على السيرفر (من ملفات النسخ)

كل تعديل بيسيب نسخة `.bak-<اسم العملية>` جانب الملف الأصلي. الجدول ده بيتولّد من ملفات النسخ نفسها: توقيت أول نسخة + الملفات اللي اتلمست، فالتعديل اللي محدش كتبه في السجل بيظهر هنا برضه.

| التوقيت (UTC) | اسم العملية | الملفات اللي اتلمست |
|---|---|---|
| 2026-12-08 13:40 | `permseg-20261208-1542` | docs/build.js |
| 2026-12-08 13:39 | `modfix-20261208-1541` | docs/build.js |
| 2026-12-08 13:38 | `perm-20261208-1538` | docs/build.js |
| 2026-12-08 13:32 | `sosgate-20261208-133220` | server.js |
| 2026-12-08 13:20 | `filterfix3-20261208-132039` | public/app.js |
| 2026-12-08 13:18 | `filterfix2-20261208-131828` | public/app.js |
| 2026-12-08 13:17 | `filterfix-20261208-131740` | public/app.js |
| 2026-12-08 13:10 | `name-20261208-131019` | public/snt-quote.html |
| 2026-12-08 13:07 | `gate-%Y%m%d-%H%M%S` | release-files.json |
| 2026-12-08 13:06 | `gate-20261208-130654` | bol.js, public/app.js |
| 2026-12-08 13:00 | `expcolor-130010` | public/app.js |
| 2026-12-08 12:42 | `my2fa-124212` | release-files.json |
| 2026-12-08 12:42 | `my2fa-20261208-124206` | extras.js, public/app.js |
| 2026-12-08 12:34 | `vehfilter-1234` | cargo.js, recommend.js |
| 2026-12-08 12:31 | `cargotrucks-1231` | cargo.js, public/app.js |
| 2026-12-08 12:26 | `noacct-1226` | onboard.js, public/app.js |
| 2026-12-08 12:22 | `partners-1222` | onboard.js, public/app.js |
| 2026-12-08 12:21 | `partners-1221` | onboard.js |
| 2026-12-08 12:16 | `partners-1216` | release-files.json |
| 2026-12-08 11:48 | `gaps-20261208-1148` | bol.js, server.js |
| 2026-12-08 11:21 | `accwire-20261208` | public/app.js |
| 2026-12-08 10:45 | `sntq-20261208` | public/app.js |
| 2026-12-08 09:44 | `restamp-20261208` | release-files.json |
| 2026-12-08 09:06 | `drvid-20261208090632` | driver.js, portal.js, public/app.js, public/index.html, server.js |
| 2026-12-08 01:31 | `imgaccept-013107` | public/app.js |
| 2026-12-08 01:26 | `unlinkreason-012606` | agent.js |
| 2026-12-08 01:26 | `fileui-012602` | public/app.js |
| 2026-12-08 01:23 | `agextra-012345` | public/app.js |
| 2026-12-08 01:18 | `aggrid2-011822` | public/app.js |
| 2026-12-08 01:16 | `filewrap-011608` | public/app.js |
| 2026-12-08 01:06 | `policy-010610` | otp.js |
| 2026-12-08 01:01 | `testcreds-20261208-010144` | public/app.js, server.js |
| 2026-12-08 01:01 | `testcreds-20261208-010134` | public/app.js, server.js |
| 2026-12-08 00:59 | `cdocs2-005945` | public/app.js |
| 2026-12-08 00:56 | `cdocs-005652` | agent.js, public/app.js |
| 2026-12-08 00:53 | `agtight-005353` | public/style.css |
| 2026-12-08 00:51 | `agbar-005117` | public/style.css |
| 2026-12-08 00:50 | `agsearch2-005031` | public/app.js |
| 2026-12-08 00:48 | `agid-20261208-004859` | public/app.js, public/style.css |
| 2026-12-08 00:47 | `aggrid-20261208-004720` | public/app.js, public/style.css |
| 2026-12-08 00:46 | `agland-20261208-004605` | public/app.js |
| 2026-12-08 00:45 | `agfile-20261208-004547` | public/app.js |
| 2026-12-08 00:44 | `agsecsearch-20261208-004446` | public/app.js |
| 2026-12-08 00:44 | `agmaint2-20261208-004412` | public/app.js |
| 2026-12-08 00:43 | `agmaint-20261208-004324` | public/app.js |
| 2026-12-08 00:42 | `agdrvui2-20261208-004239` | public/app.js |
| 2026-12-08 00:42 | `agdrvui-20261208-004201` | public/app.js |
| 2026-12-08 00:41 | `agdrv-20261208-004139` | agent.js |
| 2026-12-08 00:40 | `hero-20261208-004020` | public/app.js |
| 2026-12-08 00:38 | `landing-20261208-003859` | seo.js |
| 2026-12-08 00:38 | `agcount-20261208-003853` | public/app.js |
| 2026-12-08 00:35 | `agsec2-20261208-003525` | public/app.js |
| 2026-12-08 00:34 | `agsec-20261208-003422` | public/app.js |
| 2026-12-08 00:18 | `agsearch-20261208-001829` | public/app.js |
| 2026-12-08 00:18 | `search-20261208-001805` | agent.js |
| 2026-12-08 00:18 | `exports-20261208-001805` | list.js |
| 2026-12-08 00:17 | `agentnourl-20261208-001703` | public/app.js |
| 2026-12-08 00:16 | `agenttrucks2-20261208-001619` | agent.js |
| 2026-12-08 00:13 | `agenttrucks-20261208-001338` | agent.js, public/app.js |
| 2026-12-07 23:47 | `signupui-20261207-234756` | public/app.js |
| 2026-12-07 23:47 | `mailsend-20261207-234756` | emailauth.js |
| 2026-12-07 23:47 | `signup-20261207-234756` | server.js |
| 2026-12-07 23:43 | `loadframe-234316` | public/app.js |
| 2026-12-07 23:42 | `search-234253` | list.js |
| 2026-12-07 23:11 | `tatasadar-231141` | public/app.js |
| 2026-12-07 23:09 | `echosend-230926` | server.js |
| 2026-12-07 23:03 | `relink-230321` | appapi.js |
| 2026-12-07 22:55 | `bidipct-225532` | public/app.js |
| 2026-12-07 22:53 | `asstmenu-225318` | public/app.js |
| 2026-12-07 22:51 | `name390-225145` | public/style.css |
| 2026-12-07 22:51 | `mob390-20261207-225112` | public/app.js, public/style.css |
| 2026-12-07 22:49 | `menuitem-20261207-224903` | public/style.css |
| 2026-12-07 22:45 | `errck-20261207-224534` | server.js |
| 2026-12-07 22:44 | `tourflag-20261207-224446` | tour.js |
| 2026-12-07 22:43 | `tourdismiss-20261207-224334` | public/tour.js |
| 2026-12-07 22:36 | `ownercar3-20261207-223619` | appapi.js |
| 2026-12-07 22:35 | `ownercar2-20261207-223549` | appapi.js |
| 2026-12-07 22:34 | `ownercar-20261207-223454` | appapi.js, caracct.js, db.js, links.js |
| 2026-12-07 22:31 | `applicantotp-20261207-223139` | server.js |
| 2026-12-07 22:29 | `askcode-20261207-222935` | public/app.js |
| 2026-12-07 22:17 | `signupotp-20261207-221747` | public/app.js |
| 2026-12-07 22:16 | `applicantarea-20261207-221652` | server.js |
| 2026-12-07 22:13 | `signupemail-20261208-001324` | public/app.js |
| 2026-12-07 21:47 | `mobtables-20261207-215547` | public/app.js |
| 2026-12-07 21:45 | `agtblmob-20261207-214705` | public/app.js |
| 2026-12-07 21:39 | `mobcards-20261207-214558` | public/app.js, public/style.css |
| 2026-12-07 21:34 | `ownerinvite-20261207-213930` | public/app.js |
| 2026-12-07 21:32 | `portalagents-20261207-213431` | public/app.js |
| 2026-12-07 21:29 | `agent4panel2-20261207-213212` | public/app.js |
| 2026-12-07 21:19 | `agent4panel-20261207-212908` | public/app.js |
| 2026-12-07 21:16 | `carscreen-20261207-2120` | public/app.js |
| 2026-12-07 21:11 | `agent4managed-20261207-2116` | public/app.js |
| 2026-12-07 20:02 | `agent3fix-20261207-2112` | public/app.js |
| 2026-12-07 18:58 | `repairs-20261207-2134` | appapi.js |
| 2026-12-07 17:55 | `mobhdr-20261207-214224` | public/style.css |
| 2026-12-07 14:59 | `demo2-20261207-145918` | public/app.js |
| 2026-12-07 14:58 | `demo-20261207-145859` | approve.js, public/app.js |
| 2026-12-07 14:55 | `20261207-145504` | public/app/.htaccess |
| 2026-12-07 14:23 | `calib-20261207-1630` | pricing-calibrate.js, pricing.js |
| 2026-12-07 12:07 | `20261207-120732-mediav2` | documents.js, public/documents.js, public/i18n-en.js |
| 2026-12-07 12:07 | `20261207-120725-mediav2` | documents.js, public/documents.js, public/i18n-en.js |
| 2026-12-07 11:56 | `20261207-1156guide` | public/app.js |
| 2026-12-07 11:49 | `20261207-1149dk` | public/style.css |
| 2026-12-07 11:47 | `20261207-1147gs` | public/style.css |
| 2026-12-07 11:46 | `20261207-1146clienthome` | public/app.js |
| 2026-12-07 11:43 | `20261207-1143st` | decismap.js, public/declog.js |
| 2026-12-07 11:42 | `20261207-1142` | public/nlog.js |
| 2026-12-07 11:38 | `20261207-1139nlog` | public/app.js, public/index.html, server.js |
| 2026-12-07 11:37 | `20261207-1137amend` | decismap.js, public/declog.js |
| 2026-12-07 11:35 | `myactlog-1135` | actlog.js |
| 2026-12-07 10:45 | `20261207-1134lic` | public/app.js, public/index.html, server.js |
| 2026-12-07 10:39 | `20261207103950` | server.js |
| 2026-12-07 10:30 | `dc-2026-12-07T10-30-25-762Z` | driver.js, opsaccept.js, portal.js, public/app.js, server.js |
| 2026-12-07 10:29 | `dc-2026-12-07T10-29-45-805Z` | driver.js, opsaccept.js, portal.js, public/app.js, server.js |
| 2026-12-07 10:29 | `mainfix-20261207-102927` | public/app.js |
| 2026-12-07 10:23 | `dc-2026-12-07T10-23-20-846Z` | driver.js, opsaccept.js, portal.js, public/app.js, server.js |
| 2026-12-07 10:11 | `dc-2026-12-07T10-11-04-807Z` | driver.js, portal.js, public/app.js, server.js |
| 2026-12-07 09:55 | `adhan-20261207-095813` | server.js |
| 2026-12-07 09:43 | `plan4-2026120709433` | server.js |
| 2026-12-07 09:27 | `2026120709273` | public/devplan-detail.js, server.js |
| 2026-12-07 09:19 | `deficit-20261207-092116` | deficit.js, public/deficitview.js, release-files.json |
| 2026-12-07 09:17 | `cmd-20261207-1117` | aihq.js |
| 2026-12-07 09:14 | `deficit-hash` | release-files.json |
| 2026-12-07 09:13 | `deficit-portal-20261207-091806` | server.js |
| 2026-12-07 09:11 | `ownerfn-20261207-1116` | aihq.js |
| 2026-12-07 09:11 | `ctlsess-20261207-1115` | aihq.js |
| 2026-12-07 09:09 | `iso-20261207-1110` | devmap.js |
| 2026-12-07 09:09 | `deficit-090917` | release-files.json |
| 2026-12-07 09:07 | `deficit-race-20261207-091314` | public/app.js |
| 2026-12-07 09:07 | `prayer-20261207-094210` | public/index.html, public/room.html |
| 2026-12-07 09:07 | `2026120709073` | public/app.js |
| 2026-12-07 09:07 | `deficit-20261207-091911` | deficit.js, public/deficitview.js, release-files.json |
| 2026-12-07 09:03 | `grace-20261207-090329` | public/twofa.js, twofa.js |
| 2026-12-07 09:02 | `2026120709022` | public/app.js, server.js |
| 2026-12-07 09:00 | `2026120709001` | aihq.js, executive.js, server.js |
| 2026-12-07 09:00 | `hqfull-20261207-1059` | aihq.js |
| 2026-12-07 08:58 | `opsbar-085815` | public/app.js |
| 2026-12-07 08:54 | `secfix-20261207-085420` | public/app.js, server.js |
| 2026-12-07 08:54 | `deficit-20261207-090744` | public/app.js, public/index.html, server.js |
| 2026-12-07 08:50 | `darkmuted-085018` | public/app.js |
| 2026-12-07 08:49 | `dem-20261207-1820` | bol.js |
| 2026-12-07 08:49 | `foot-20261207-084913` | bol.js |
| 2026-12-07 08:49 | `recv-20261207-084913` | public/app.js, server.js |
| 2026-12-07 08:34 | `money-20261207-083421` | bol.js |
| 2026-12-07 08:32 | `bolqr3-083242` | public/app.js |
| 2026-12-07 08:29 | `docdata-082902` | bol.js |
| 2026-12-07 08:27 | `ucard-20261207082831` | public/app.js |
| 2026-12-07 08:26 | `bolqr2-082640` | public/app.js |
| 2026-12-07 08:24 | `reapply-20261207082728` | public/app.js, server.js |
| 2026-12-07 08:23 | `nlall-20261207082332` | public/app.js |
| 2026-12-07 08:22 | `notifdark-20261207082224` | public/app.js |
| 2026-12-07 08:22 | `bolqr-20261207-082216` | bol.js, public/app.js |
| 2026-12-07 08:18 | `plural-20261207081925` | notify.js |
| 2026-12-07 08:09 | `devbg-20261207081256` | public/app.js |
| 2026-12-07 08:09 | `appsroute-20261207081205` | server.js |
| 2026-12-07 08:09 | `defectref-20261207081423` | apps.js |
| 2026-12-07 08:06 | `parity2-20261207080922` | public/app.js |
| 2026-12-07 07:48 | `fm-20261207-074833` | public/app.js, server.js |
| 2026-12-07 07:27 | `docs-20261207-072745` | public/app.js, server.js |
| 2026-12-07 07:07 | `parity-20261207080915` | apps.js, public/app.js, server.js |
| 2026-12-07 07:02 | `apps-20261207090228` | public/app.js, server.js |
| 2026-12-07 06:51 | `tabfix-20261207065652` | public/app.js |
| 2026-12-07 05:49 | `nologin-20261207081803` | notify.js, public/app.js, server.js |
| 2026-12-07 04:37 | `043722` | public/tour.js |
| 2026-12-07 04:29 | `20261207042900` | public/app.js, public/style.css, server.js |
| 2026-12-07 04:10 | `sw-20261207-041052` | public/index.html |
| 2026-12-07 04:10 | `pwa-20261207-041024` | server.js |
| 2026-12-07 04:02 | `enf-040614` | otp.js |
| 2026-12-07 03:53 | `client-no2fa-040716` | otp.js, portal.js |
| 2026-12-07 03:52 | `dupfix-035313` | portal.js |
| 2026-12-07 03:47 | `2fa-20261207-034700` | portal.js |
| 2026-12-07 03:46 | `2fa-20261207-034644` | portal.js |
| 2026-12-07 03:40 | `2fabanner-040251` | public/app.js |
| 2026-12-07 03:40 | `clientfix-20261207-034014` | portal.js, public/app.js |
| 2026-12-07 03:39 | `clientfix-20261207-033934` | quotes.js |
| 2026-12-06 23:21 | `clientfixes-20261207-033501` | release-files.json |
| 2026-12-06 23:21 | `parity-20261206-232102` | approve.js, notify.js, public/i18n-en.js, release-files.json |
| 2026-12-06 23:08 | `clientfixes-20261207-033439` | public/app.js |
| 2026-12-06 23:08 | `notifph1-20261206-230813` | public/app.js, release-files.json |
| 2026-12-06 23:03 | `2fa-ext-20261207-040227` | server.js |
| 2026-12-06 23:03 | `notifph1-20261206-230343` | approve.js, claims.js, db.js, extras.js, notify.js, public/i18n-en.js, release-files.json, server.js |
| 2026-12-06 19:26 | `hqdepts-20261206-192632` | public/hqview.js |
| 2026-12-06 15:30 | `2fasoft3-20261206-153045` | public/app.js, release-files.json |
| 2026-12-06 15:25 | `2fasoft2-20261206-152552` | public/app.js, release-files.json |
| 2026-12-06 14:53 | `pickuptime2-20261206-145316` | portal.js, public/app.js, release-files.json |
| 2026-12-06 14:50 | `pickuptime-20261206-145012` | release-files.json |
| 2026-12-06 14:46 | `pickuptime-20261206-144608` | public/app.js |
| 2026-12-06 14:04 | `npref3-140410` | portal.js |
| 2026-12-06 14:02 | `npref2-140217` | portal.js |
| 2026-12-06 13:59 | `npref-20261206-135941` | portal.js, public/app.js |
| 2026-12-06 13:59 | `npref-20261206-135916` | notify.js, quotes.js, rent.js, server.js |
| 2026-12-06 13:54 | `accdel-20261206-135452` | portal.js, public/app.js |
| 2026-12-06 13:53 | `export-20261206-135344` | portal.js, public/app.js |
| 2026-12-06 13:50 | `appapi-20261207-185739` | docs.js |
| 2026-12-06 13:50 | `docsup-20261206-135034` | docs.js, public/app.js |
| 2026-12-06 13:43 | `docs-20261206-134308` | portal.js, public/app.js |
| 2026-12-06 13:37 | `portsess-20261206-133755` | portal.js, public/app.js |
| 2026-12-06 13:25 | `arabicnums-20261206-132533` | public/app.js |
| 2026-12-06 13:20 | `validity-20261206-132050` | public/app.js |
| 2026-12-06 13:18 | `lastlogin-20261206-131800` | public/app.js |
| 2026-12-06 13:00 | `offers-20261206-130319` | public/app.js |
| 2026-12-06 13:00 | `pricehint-035313` | meta.js |
| 2026-12-06 12:02 | `offersin-20261206-125652` | public/app.js |
| 2026-12-06 12:02 | `offersin-20261206-125710` | public/app.js |
| 2026-12-06 12:02 | `offersin-20261206-125753` | public/app.js |
| 2026-12-06 12:00 | `20261206-120203` | public/app.js |
| 2026-12-06 11:39 | `20261206-115955` | portal.js |
| 2026-12-06 11:39 | `20261206-114313` | public/app.js |
| 2026-12-06 11:22 | `20261206-120007` | public/app.js, public/style.css |
| 2026-12-06 03:40 | `fixbatch-20261206-213208` | driver.js, portal.js, public/app.js, quotes.js, release-files.json, server.js |
| 2026-12-06 03:03 | `20261206-121826` | aihq.js |
| 2026-12-06 02:54 | `hqroute-20261206025420` | public/app.js, public/index.html |
| 2026-12-06 02:52 | `hq-20261206025202` | aihq.js |
| 2026-12-06 02:50 | `portalbanner-20261206025024` | public/app.js |
| 2026-12-06 02:49 | `agentsadmin-20261206024936` | aihq.js |
| 2026-12-06 02:48 | `portal2fa-20261206024849` | server.js |
| 2026-12-06 02:45 | `2fa-ext-040251` | otp.js |
| 2026-12-06 02:45 | `2fasoft-20261206024549` | otp.js, public/app.js |
| 2026-12-06 02:12 | `usersblank-021235` | release-files.json |
| 2026-12-06 02:12 | `usersblank-20261206021223` | public/app.js |
| 2026-12-06 02:04 | `v5-20261206-0204` | installments.js |
| 2026-12-06 01:59 | `v4-20261206-0159` | installments.js |
| 2026-12-06 01:58 | `v3-20261206-0158` | installments.js |
| 2026-12-06 01:58 | `v2-20261206-0158` | installments.js |
| 2026-12-06 01:56 | `brand-20261206015637` | aihq.js |
| 2026-12-06 01:51 | `inst-20261206-0152` | server.js |
| 2026-12-06 01:07 | `asstv-20261206-0114` | public/assistant.html |
| 2026-12-06 01:02 | `netfirst-20261206-010819` | public/sw.js |
| 2026-12-06 01:02 | `swfix-20261206-010913` | public/sw.js |
| 2026-12-06 00:53 | `agentbtn-20261206-010545` | public/app.js |
| 2026-12-06 00:25 | `navapi-20261206-005244` | public/app.js |
| 2026-12-06 00:25 | `exec-20261206-0151` | server.js |
| 2026-12-05 23:41 | `offers-20261206-130300` | portal.js, public/app.js, quotes.js |
| 2026-12-05 23:36 | `ek1-20261205-2342` | server.js |
| 2026-12-05 23:33 | `pv3-20261205-2335` | server.js |
| 2026-12-05 23:33 | `pv4-20261205-2336` | codes.js, server.js |
| 2026-12-05 23:33 | `pv2-20261206-0145` | codes.js, public/app.js, server.js |
| 2026-12-05 23:33 | `pv1b-20261206-0142` | server.js |
| 2026-12-05 23:29 | `pubapi-20261206-002524` | bol.js, public/app.js, server.js |
| 2026-12-05 23:29 | `search` | list.js, public/app.js, public/identity-tokens.css, public/identity.css, public/style.css |
| 2026-12-05 23:29 | `pv1-20261206-0135` | bol.js, codes.js, list.js, public/app.js, release-files.json, server.js |
| 2026-12-05 21:18 | `planlines-20261206-0106` | public/requests.js, requests.js |
| 2026-12-05 21:18 | `req-dt-2323` | requests.js |
| 2026-12-05 20:05 | `verify-20261205-2207` | public/index.html, release-files.json |
| 2026-12-05 20:05 | `emailauth-040342` | onboard.js |
| 2026-12-05 18:52 | `contactlay-20261205-2057` | public/style.css |
| 2026-12-05 18:52 | `landing-20261205-2203` | public/app.js |
| 2026-12-05 18:48 | `mapintl2-20261205-2052` | public/app.js, public/style.css |
| 2026-12-05 18:48 | `foot-20261205-2049` | public/app.js |
| 2026-12-05 18:43 | `quoteresume-20261205-2047` | public/app.js |
| 2026-12-05 18:43 | `ads-20261205-1843` | public/app.js |
| 2026-12-05 18:43 | `mapintl-20261205-2048` | public/app.js, public/style.css |
| 2026-12-05 18:43 | `mmap-20261205-1843` | public/app.js, public/style.css |
| 2026-12-05 18:42 | `dark-20261205-1842` | public/app.js |
| 2026-12-05 18:39 | `quote-20261205-1839` | public/app.js |
| 2026-12-05 18:35 | `notel-20261205-1836` | public/app.js |
| 2026-12-05 18:35 | `20261205-1837` | portal.js, public/app.js, track.js |
| 2026-12-05 18:32 | `foot-20261205-1835` | seo.js |
| 2026-12-05 18:32 | `terms2-20261205-1834` | public/app.js, public/style.css |
| 2026-12-05 18:30 | `tip-20261205-1831` | public/app.js |
| 2026-12-05 18:29 | `contact-20261205-2051` | public/app.js, server.js |
| 2026-12-05 18:28 | `pubprice2-20261205-1829` | seo.js |
| 2026-12-05 18:26 | `pubprice-20261205-1826` | public/app.js, public/style.css, release-files.json, seo.js |
| 2026-12-05 18:23 | `pricingcalc-20261207-162300` | pricing.js |
| 2026-12-05 18:21 | `dsheet-1822` | public/style.css |
| 2026-12-05 18:20 | `h1c-1821` | public/site-preview/entry.js |
| 2026-12-05 18:18 | `h1-1818` | public/app.js |
| 2026-12-05 18:16 | `homeclean-1818` | public/app.js |
| 2026-12-05 18:15 | `home2-1821` | public/app.js, public/style.css |
| 2026-12-05 18:14 | `lbl3-1816` | public/app.js |
| 2026-12-05 18:14 | `noinst2-1814` | public/app.js |
| 2026-12-05 18:12 | `lbl2-1814` | public/app.js |
| 2026-12-05 18:12 | `social2-20261205-2214` | public/social.js, release-files.json, social.js |
| 2026-12-05 18:11 | `cssfix-1815` | public/style.css |
| 2026-12-05 18:02 | `h1b-1819` | public/app.js, public/site-preview/entry.js |
| 2026-12-05 17:58 | `dock-1811` | public/app.js, public/style.css |
| 2026-12-05 17:58 | `noinstall-1806` | public/app.js |
| 2026-12-05 17:57 | `soc-1812` | public/app.js, public/index.html, release-files.json, server.js |
| 2026-12-05 17:57 | `req-tz-2318` | public/requests.js, release-files.json, requests.js |
| 2026-12-05 17:57 | `req-date-2314` | public/requests.js, release-files.json |
| 2026-12-05 17:51 | `photo2-1752` | public/site-preview/index.html |
| 2026-12-05 17:51 | `apps3-1759` | public/site-preview/entry.js |
| 2026-12-05 17:09 | `assistneeds-1758` | public/app.js, public/style.css |
| 2026-12-05 17:00 | `photo-1751` | public/site-preview/entry.js, public/site-preview/index.html |
| 2026-12-05 16:57 | `20261205-1831` | portal.js, track.js |
| 2026-12-05 16:55 | `gate-20261205-1655` | server.js |
| 2026-12-05 16:54 | `gbtn-1658` | public/app.js |
| 2026-12-05 16:54 | `dcode-20261205-1654` | external.js, portal.js, public/app.js, track.js |
| 2026-12-05 15:05 | `dedupe-20261205-1710` | docacl.js |
| 2026-12-05 15:05 | `final-20261206-010723` | public/assistant-standalone.js, public/assistant-voice.js, public/assistant.html |
| 2026-12-05 15:02 | `role-20261205-1705` | docacl.js |
| 2026-12-05 15:02 | `sanitize-20261205-1710` | docmark.py |
| 2026-12-05 14:57 | `stageb-20261205-1658` | docacl.js, docs.js |
| 2026-12-05 14:53 | `docacl-20261205-1653` | docs.js, server.js |
| 2026-12-05 14:44 | `platefix-20261205-1644` | seed-track-order.js |
| 2026-12-05 14:44 | `devpin-20261205-1644` | public/app.js, release-files.json |
| 2026-12-05 14:25 | `m3-1425` | extras.js, payproof.js, server.js |
| 2026-12-05 14:20 | `m2signup-1420` | onboard.js, public/app.js, release-files.json |
| 2026-12-05 14:17 | `m2tabs-20261205-1617` | public/app.js, release-files.json |
| 2026-12-05 14:14 | `m2bol-20261205-1614` | bol.js |
| 2026-12-05 14:09 | `m2c-20261205-1411` | server.js |
| 2026-12-05 12:29 | `mobile-20261205-1232` | public/aihq.js, release-files.json |
| 2026-12-05 12:28 | `walk-20261205-1229` | public/aihq.js, release-files.json |
| 2026-12-05 12:27 | `voice-20261205-1705` | public/assistant-voice.js, release-files.json |
| 2026-12-05 12:19 | `state-20261205-1228` | aihq.js, public/aihq.js, release-files.json |
| 2026-12-05 12:18 | `pulse2-20261205-1219` | aihq.js |
| 2026-12-05 11:37 | `m2-20261205-1410` | public/app.js, release-files.json |
| 2026-12-05 11:27 | `20261205-1137` | public/app.js |
| 2026-12-05 11:25 | `tourhash-20261205-1221` | release-files.json |
| 2026-12-05 11:25 | `install-1709` | public/app.js, public/style.css |
| 2026-12-05 11:22 | `hero-1701` | public/site-preview/index.html |
| 2026-12-05 11:21 | `hero-1700` | public/site-preview/entry.js |
| 2026-12-05 11:15 | `mobfix-20261205-1324` | public/app.js, public/style.css |
| 2026-12-05 11:03 | `v4-20261205-1103` | assist-voice.js |
| 2026-12-05 10:33 | `mobfix-20261205-1316` | public/style.css |
| 2026-12-05 10:26 | `req-1757` | public/app.js, public/index.html, release-files.json, server.js |
| 2026-12-05 10:26 | `nopulse-20261205-1222` | public/aihq.js, release-files.json |
| 2026-12-05 10:26 | `stampv-20261205-1026` | server.js |
| 2026-12-05 10:25 | `mobfix-20261205-1315` | public/app.js |
| 2026-12-05 10:23 | `mobfix-20261205-1233` | public/style.css |
| 2026-12-05 10:23 | `mobfix-20261205-1223` | public/seo.css, public/style.css |
| 2026-12-05 10:22 | `mobfix-20261205-1224` | release-files.json |
| 2026-12-05 10:19 | `wire-1019` | public/aihq.js |
| 2026-12-05 10:19 | `mobfix-20261205-1226` | public/app.js |
| 2026-12-05 10:16 | `mobfix-20261205-1217` | public/index.html |
| 2026-12-05 10:16 | `mobfix-20261205-1219` | public/app.js |
| 2026-12-05 10:13 | `rail2-20261205-1013` | public/aihq.js, public/app.js |
| 2026-12-05 10:10 | `mobfix-20261205-1212` | public/style.css |
| 2026-12-05 10:08 | `mobfix-20261205-1210` | public/style.css |
| 2026-12-05 10:06 | `mobfix-20261205-1207` | public/style.css |
| 2026-12-05 10:05 | `20261205-1127` | portal.js, public/app.js |
| 2026-12-05 10:02 | `mobfix-20261205-1202` | seo.js |
| 2026-12-05 10:02 | `cta-1703` | seo.js |
| 2026-12-05 09:56 | `mobfix-20261205-1205` | public/style.css |
| 2026-12-05 09:53 | `20261205-1227` | public/assistant-voice.js |
| 2026-12-05 09:53 | `v3-20261205-1154` | assist-voice.js |
| 2026-12-05 09:50 | `20261205-1005` | portal.js, public/app.js |
| 2026-12-05 09:44 | `20261205-1151` | public/guide/index.html |
| 2026-12-05 09:42 | `20261205-1145` | public/guide/index.html |
| 2026-12-05 09:41 | `mobfix-20261205-1153` | release-files.json |
| 2026-12-05 09:41 | `20261205-1143` | public/guide/index.html |
| 2026-12-05 09:38 | `guidegate-20261205-1149` | server.js |
| 2026-12-05 09:37 | `20261205-1144` | public/guide/index.html |
| 2026-12-05 09:35 | `pv2-20261205-1138` | server.js |
| 2026-12-05 09:35 | `landing-20261205-1321` | public/site-preview-v1/entry.css, public/site-preview-v1/entry.js, public/site-preview-v1/index.html |
| 2026-12-05 09:33 | `preview-20261205-1136` | server.js |
| 2026-12-05 09:33 | `set-20261205-1153` | assist-voice.js, assistant-knowledge.json, public/assistant-voice.js |
| 2026-12-05 09:33 | `v2-20261205-1142` | public/assistant-voice.js |
| 2026-12-05 09:30 | `wt-20261205-1144` | public/index.html, release-files.json |
| 2026-12-05 09:28 | `co2co7-20261205-1140` | tour.js |
| 2026-12-05 09:25 | `pulse-20261205-1218` | aihq.js |
| 2026-12-05 09:25 | `hbslash-20261205-1132` | server.js |
| 2026-12-05 09:22 | `aihqlive-20261205-0922` | public/index.html |
| 2026-12-05 09:22 | `design-20261205-1130` | public/index.html |
| 2026-12-05 09:22 | `design-20261205-1129` | public/aihq.js, release-files.json |
| 2026-12-05 09:22 | `live-20261205-0922` | public/aihq.js |
| 2026-12-05 09:21 | `aihq-20261205-0921` | server.js |
| 2026-12-05 09:21 | `aihqgate-20261205-1126` | aihq.js, server.js |
| 2026-12-05 09:18 | `20261205-0918` | public/devplan-detail.js |
| 2026-12-05 09:18 | `devplan2-20261205-0918` | public/index.html |
| 2026-12-05 09:05 | `devplan-20261205-0905` | public/index.html |
| 2026-12-05 09:03 | `tour2-20261205-0903` | public/index.html |
| 2026-12-05 09:03 | `20261205-0903` | tour.js |
| 2026-12-05 09:03 | `u-20261205-1128` | tour.js |
| 2026-12-05 09:03 | `mobfix-20261205-1152` | public/app.js, public/index.html, public/style.css |
| 2026-12-05 09:03 | `alerts4-20261205-0903` | public/style.css |
| 2026-12-05 09:02 | `alerts3-20261205-0902` | public/style.css |
| 2026-12-05 09:01 | `wt-20261205-1142` | public/app.js |
| 2026-12-05 09:01 | `alerts2-20261205-0901` | public/app.js, release-files.json |
| 2026-12-05 09:00 | `alerts-20261205-0900` | release-files.json |
| 2026-12-05 08:59 | `alerts-20261205-0859` | public/index.html |
| 2026-12-05 08:58 | `alerts-20261205-0858` | public/app.js, public/style.css |
| 2026-12-05 08:50 | `tour-20261205-0850` | public/index.html, server.js |
| 2026-12-05 07:30 | `repaint-20261205-1141` | public/tour.js |
| 2026-12-05 07:27 | `devpldel-20261205-0929` | public/app.js |
| 2026-12-05 07:27 | `stages12key-20261205-0930` | public/app.js |
| 2026-12-05 07:27 | `hide12-20261205-0727` | public/app.js |
| 2026-12-05 07:21 | `ver-20261205-0721` | release-files.json |
| 2026-12-05 07:21 | `stagebtn-20261205-0721` | public/app.js |
| 2026-12-05 07:06 | `owner-20261205-0706` | portal.js |
| 2026-12-05 06:58 | `aihq-20261205-0658` | public/site-preview/sitemap.xml, public/site-preview-v1/sitemap.xml |
| 2026-12-05 06:28 | `ga-20261205-0628` | public/site-preview/index.html, public/site-preview-v1/index.html |
| 2026-12-05 06:11 | `20261205-0611` | release-files.json |
| 2026-12-05 06:10 | `20261205-0610` | public/index.html |
| 2026-12-05 06:09 | `20261205-0609` | onboard.js, portal.js, public/app.js |
| 2026-12-05 06:02 | `20261205-0602` | server.js |
| 2026-12-05 02:59 | `brand-20261206-0155` | public/aihq-agents.json |
| 2026-12-05 01:57 | `rmpriv-1796435852996` | server.js |
| 2026-12-05 01:57 | `priv-1796435828171` | server.js |
| 2026-12-04 23:41 | `rep-1796427712168` | server.js |
| 2026-12-04 23:37 | `1796427466777` | places.js |
| 2026-12-04 22:33 | `drvdocs-20261205-2205` | docs.js, driver.js, onboard.js, public/app.js, public/index.html, release-files.json |
| 2026-12-04 22:23 | `priv-20261205-1148` | portal.js, track.js |
| 2026-12-04 22:19 | `m2-20261205-1409` | meta.js, server.js |
| 2026-12-04 21:10 | `mobloop-20261206-010243` | public/index.html, public/mobfix.js, public/sw.js, release-files.json |
| 2026-12-04 21:07 | `wt-20261205-1147` | compute.js |
| 2026-12-04 20:29 | `20261204-211050` | release-files.json |
| 2026-12-04 06:00 | `20261204-0840-bolcol` | public/app.js |
| 2026-12-04 05:59 | `20261204-0830-selw` | public/app.js |
| 2026-12-04 05:58 | `20261204-0820-role2` | public/app.js |
| 2026-12-04 05:57 | `20261204-0810-role` | public/app.js |
| 2026-12-04 05:55 | `20261204-0805-bolbar` | public/app.js |
| 2026-12-04 05:49 | `20261204-0750-runnote` | public/app.js |
| 2026-12-04 04:58 | `20261204-0458-p63` | public/app.js |
| 2026-12-04 04:54 | `20261204-0454-p62` | public/app.js |
| 2026-12-04 04:44 | `20261204-044913-planfeat` | public/app.js |
| 2026-12-04 04:44 | `20261204-044932-dept8` | public/app.js |
| 2026-12-04 04:39 | `20261204-044447-plans3` | public/app.js |
| 2026-12-04 04:32 | `20261204-043853-p57` | public/app.js |
| 2026-12-04 04:30 | `20261204-043226-plan-col2` | public/app.js |
| 2026-12-04 02:05 | `noindex-022726` | public/site-preview/.htaccess, public/site-preview/index.html, public/site-preview-v1/.htaccess, public/site-preview-v1/index.html |
| 2026-12-04 02:04 | `apk-022040` | public/site-preview/index.html, public/site-preview-v1/index.html |
| 2026-12-04 01:58 | `20261204-020446` | public/site-preview/index.html, public/site-preview-v1/index.html |
| 2026-12-04 01:43 | `20261204-020502` | public/site-preview/.htaccess, public/site-preview-v1/.htaccess |
| 2026-12-04 01:36 | `dem-20261207-1815` | pricing.js, salesquotes.js |
| 2026-12-04 01:23 | `20261204-043008-plan-col` | public/app.js |
| 2026-12-03 23:02 | `20261204-015643` | public/site-preview/index.html, public/site-preview-v1/index.html |
| 2026-12-03 21:51 | `qt1-20261205-2341` | quotes.js |
| 2026-12-03 21:50 | `20261204-0430` | public/index.html |
| 2026-12-03 21:50 | `20261204-0336` | public/i18n-en.js |
| 2026-12-03 21:50 | `fcm-20261206-0119` | notify.js |
| 2026-12-03 21:50 | `voice-20261205-1133` | assist.js, public/index.html, server.js |
| 2026-12-03 21:48 | `20261204-0332` | public/style.css |
| 2026-12-03 03:34 | `20261204-0344` | public/site-preview/.htaccess, public/site-preview/entry.css, public/site-preview/entry.js, public/site-preview-v1/.htaccess, public/site-preview-v1/entry.css, public/site-preview-v1/entry.js |
| 2026-12-03 03:34 | `20261204-020425` | public/site-preview/entry.css, public/site-preview-v1/entry.css |
| 2026-12-02 03:07 | `20261204-0259` | public/app/.htaccess |
| 2026-12-02 03:06 | `mobfix-20261205-1158` | public/seo.css |
| 2026-12-02 03:03 | `20261204-0323` | public/adv.js, public/app.js, public/quote.html, public/snt/quote.js, public/track.html |
| 2026-12-02 02:56 | `trackqr-20261208` | bol.js, portal.js, public/app.js, server.js, site.js, track.js |
| 2026-12-02 02:56 | `price1-1823` | pricing.js, public/app.js, server.js |

**430 عملية** من 2026-12-01 لحد دلوقتي.

## البنود بالتاريخ

كل صف: الوقت · إيه اللي اتغير · ليه · مين طلبه · الإثبات/النتيجة. الأحدث فوق.

### 2026-12-08 — 12 بند

| # | الوقت | إيه اللي اتغير | ليه | مين طلبه | إثبات/نتيجة |
|---|---|---|---|---|---|
| 2026-12-08 15:40 | docs/build.js, docs/API.md, docs/CHANGELOG.md | مرجع الـAPI: عمود «مين له حق» بقى بيتولّد من شرط الصلاحية جوه كود كل مسار (مع دليل الشرط)، وسجل التغييرات بقى فيه خط زمني آلي لكل تعديل من ملفات النسخ على السيرفر | طلب محمد: التوثيق يتولّد من الكود نفسه عشان ما يقدمش | Main (تيست) | — |
| 2026-12-08 15:35 | ops.diziel.app (برود، قراءة بس) | جولة فلترة على 21 كيان في برود: بحث بقيمة حقيقية + فلتر عمود + ترتيب — كل الكيانات اللي فيها بيانات رجّعت صفوف، مفيش عيب تاني | طلب محمد بعد عيب القايمة | Main (برود، قراءة) | — |
| 2026-12-08 13:32 | server.js | زرار الاستغاثة SOS يعدّي قبل بوابة «غيّر كلمة المرور المؤقتة» — جلسة ودور سواق لسه مطلوبين | محمد: الزرار مايتقفلش عشان السواق لسه ماغيّرش الباسورد | Main (تيست a73b79c9f7، برود 4f90121ce1) | — |
| 2026-12-08 13:23 | ops.diziel.app (برود) | نشر على برود: ألوان التواريخ + إصلاح الفلترة + printable في /gate + بوابة SOS + company_cr 231450 — نسخة 7812c9709b وبعدها 4f90121ce1 | أمر محمد بالنشر (بوليصات/عمليات) | Main (برود) | — |
| 2026-12-08 13:17-13:20 | public/app.js | إصلاح عيب: البحث وفلتر العمود كانوا بيرجعوا صفر صفوف في أي قايمة. السبب إن القايمة كانت بتعيد استخدام نسخة قديمة من الصفوف بدل صفحة السيرفر | عيب اتلقط في شاشة السواقين وكان في كل الشاشات اللي بتستخدم نفس الجدول | Main (تيست، ثم برود) | — |
| 2026-12-08 13:10 | public/snt-quote.html (تيست بس) | اسم الشركة في عرض السعر: «الشبكة العنكبوتية للنقل البرى» — 5 مواضع. نسخة برود ما اتلمستش | كلمة محمد على الاسم القانوني | Main (تيست بس) | — |
| 2026-12-08 13:06 | bol.js | صفحة /gate بترجّع printable مع أسباب المنع بدل ما الشاشة تحسبها بنفسها | طلب محمد | Main (تيست، ثم برود) | — |
| 2026-12-08 13:00 | public/app.js | ألوان تواريخ الانتهاء في كل القوايم: أصفر لما يفضل 30 يوم أو أقل، وأحمر لما ينتهي أو يفضل 7 أيام (المدى من settings.alert_days) | طلب محمد: يشوف المستندات اللي قربت تنتهي من غير ما يفتح كل صف | Main (تيست، ثم برود) | — |
| 2026-12-08 12:42 | extras.js, public/app.js | بطاقة «التحقق بخطوتين» لجهاز المستخدم | شغل مستمر على تيست | Hostinger task agent (تيست) | — |
| 2026-12-08 12:31-12:34 | cargo.js, recommend.js, public/app.js | فلتر العربيات في الكارجو والترشيح | شغل مستمر على تيست | Hostinger task agent (تيست) | — |
| 2026-12-08 12:16-12:26 | onboard.js, public/app.js | صفحة الشركاء + التسجيل من غير حساب | شغل مستمر على تيست | Hostinger task agent (تيست) | — |
| 2026-12-08 09:06 | driver.js, portal.js, public/app.js, public/index.html, server.js | هوية السائق + رابط/QR التتبع في البوابة والتطبيق | شغل مستمر على تيست | Hostinger task agent (تيست) | — |

### 2026-12-07 — 1 بند

| # | الوقت | إيه اللي اتغير | ليه | مين طلبه | إثبات/نتيجة |
|---|---|---|---|---|---|
| 2026-12-07 09:35 | docs/ (README, ARCHITECTURE, SCREENS, API, TABLES, CHANGELOG, build.js) + public/app.js + server.js | تاب «التوثيق» جوه الداشبورد بيقرا ملفات docs/ بالعربي مع بحث فوري + 6 وثائق (347 مسار API، 149 جدول، دليل شاشات، معمارية، سجل تغييرات) | توثيق كامل للنظام بأمر المالك عبر Main | Hostinger task agent (تيست بس) | — |

### 2026-12-06 — 3 بند

| # | الوقت | إيه اللي اتغير | ليه | مين طلبه | إثبات/نتيجة |
|---|---|---|---|---|---|
| — | 2026-12-06 01:12 | backup_auto (enabled=0)، نسخة app-before-nightlyoff-20261205-2310.db + backup_auto-before-nightlyoff-20261205-2310.sql | تعطيل النسخة الليلية على تيست بأمر Main 01:09 (محمد 65785129): keys/bk.key اتولد جديد 12-05 01:56Z والكلمة المخزنة مشفرة بمفتاح لايف فبقيت 24 محاولة فاشلة من 12-05 19:27Z. التعطيل بتعديل صف الإعداد في الداتابيز (backup_auto.enabled=0) — مفيش تعديل في كود nightly.js. لايف ما اتلمسش | Hostinger task agent (تيست بس) | |
| — | 2026-12-06 00:32 | users (rv.client/rv.driver/rv.supplier/rv.owner جديدة)، trucks TR-RV01 جديدة، restart | حسابات مراجعة تجريبية على تيست بأمر Main 00:28: rv.client->CD-001، rv.driver->DR-001، rv.supplier->SP-003، rv.owner->OW-001 (+عربية تجريبية TR-RV01 لـOW-001)؛ من غير 2FA وبصلاحيات portal/driver؛ نسخة app-before-rvaccts-*.db؛ ريستارت عشان كاش العربيات | Hostinger task agent (تيست بس) | |
| — | 2026-12-06 00:12 | users (elhadidi: salt/hash فقط) | تغيير كلمة سر elhadidi على تيست بأمر Main 00:11 (محمد مش قادر يدخل)؛ الجلسات والـ2FA ما اتلمستش؛ نسخة app-before-elhpw-*.db | Hostinger task agent (تيست بس) | |

### 2026-12-05 — 93 بند

| # | الوقت | إيه اللي اتغير | ليه | مين طلبه | إثبات/نتيجة |
|---|---|---|---|---|---|
| — | 2026-12-05 23:25 | dz_requests, dz_request_events, test-cairo-row.js | تنظيف صفوف الاختبار REQ-TZ1 وREQ-091 وREQ-092 وأحداثها ومسح سكريبت الاختبار؛ نسخة app-before-cleanup3-*.db | Hostinger task agent (تيست بس، Main 23:24) | |
| — | 2026-12-05 23:23 | nodejs/requests.js | فلتر التاريخ: datetime(created_at) في شرطي المقارنة (صيغة ISO مقابل البذور) md5 54e45e3c؛ public/requests.js ما اتغيرش؛ باك أب requests.js.bak-req-dt-2323 | Hostinger task agent (تيست بس، Main 23:23) | |
| — | 2026-12-05 23:19 | nodejs/requests.js, public/requests.js, release-files.json, test-cairo-row.js (مؤقت)، dz_requests صف REQ-TZ1 (اختبار) | فلتر التاريخ بتوقيت القاهرة: nodejs/requests.js md5 32b50194، public/requests.js md5 c62b2d79 (?v b3a5e52f63)؛ صف اختبار REQ-TZ1 (id 90) بـcreated_at 2026-12-04 22:30:00 UTC، لازم يتمسح بعد الاختبار مع السكريبت؛ باك أب *.bak-req-tz-2318 | Hostinger task agent (تيست بس، Main 23:18) | |
| — | 2026-12-05 23:14 | public/requests.js, release-files.json | فلتر التاريخ في شاشة الطلبات (dd/mm/yyyy + رفض التاريخ الغلط) md5 b4aa0954؛ باك أب *.bak-req-date-2314 | Hostinger task agent (تيست بس، Main 23:13) | |
| — | 2026-12-05 22:14 Cairo | social.js, public/social.js, release-files.json | توثيق السوشيال: واتساب أي رقم/لينك (بدل بيزنس)، رسالة لينكدإن «يدوي من الموظف»، لينك القايمة للستاف (typeof S)، تحديث قايمة المراجعة كل 30ث؛ لا سكيمة ولا راوتر؛ باك أب *.bak-social2-20261205-2214 | Hostinger task agent (تيست بس، Main 22:14) | |
| — | 2026-12-05 22:09 Cairo | public/index.html (test) | شيل meta diziel-site-verification المؤقت بعد نجاح الاختبار (أمر Main 22:08) | Hostinger task agent (تيست بس) | |
| — | 2026-12-05 22:07 Cairo | public/index.html (test) | meta diziel-site-verification مؤقت للاختبار، يتشال بعد الاختبار بأمر Main؛ باك أب index.html.bak-verify-20261205-2207 | Hostinger task agent (تيست بس) | |
| — | 2026-12-05 22:05 Cairo | driver.js, onboard.js, docs.js, public/app.js, public/index.html, public/driverdocs.js (جديد), release-files.json, app.db (أعمدة attachments: expiry/review*) | مستندات السواقين الاختيارية (تحليل مخدرات، فيش، تصريح دخول، تأشيرة) + شاشة #/driverdocs للموظفين + كارت للسواق؛ باك أب *.bak-drvdocs-20261205-2205 وapp-before-drvdocs-20261205-2205.db | Hostinger task agent (تيست بس، Main 22:03) | |
| — | 2026-12-05 22:03 Cairo | public/app.js | الرئيسية: استبدال كارتي «أطول مسار» و«أقصى مدى» بثلاثة أسطر (السودان، بنغازي/طرابلس، الخليج) بنص وكيل الصفحة الرئيسية، موافقة محمد (Telegram 64999396)؛ الفوتر «للبضائع» زي ما هو؛ باك أب app.js.bak-landing-20261205-2203 | Hostinger task agent (تيست بس) | |
| — | 2026-12-05 21:27 Cairo | .gemini-key (جديد، 0600) | مفتاح Gemini اتظبط على test: صوت الوكيل Zubenelgenubi شغال (TTS 200 audio/wav + STT للأسئلة الصوتية)، المفتاح من الـvault ومش في الكود ولا في أي لوج | Hostinger task agent (تيست بس، مش لايف) | |
| — | 2026-12-05 20:57 Cairo | public/style.css | تخطيط شريط «تواصل مع الأطراف» عمودي (patch_contact_layout md5 a4ec6ff4)؛ باك أب style.css.bak-contactlay-20261205-2057 | Hostinger task agent (تيست بس) | |
| — | 2026-12-05 20:52 Cairo | public/app.js, style.css | خريطة الموبايل: السودان y=326 وfill الأسماء الدولية .65 (patch_map_intl2 md5 3a11111e)؛ باك أب *.bak-mapintl2-20261205-2052 | Hostinger task agent (تيست بس) | |
| — | 2026-12-05 20:51 Cairo | contactlog.js (جديد), server.js (سطر توجيه), public/app.js (contactBar) | أزرار واتساب/اتصال للموظفين (admin/executive/operations) في شاشة الطلب وسجل (طرف/سائق/وكيل)، وكل ضغطة في audit باسم contact_whatsapp/contact_call مع الشاشة والعملية (قرار 64621500)؛ باك أب *.bak-contact-* | Hostinger task agent (تيست بس) | |
| — | 2026-12-05 20:49 Cairo | public/app.js | siteFoot: عمود «تواصل معنا» بيظهر بس لو فيه رقم واتساب (قبل كده عنوان فاضي)؛ باك أب app.js.bak-foot-20261205-2049 | Hostinger task agent (تيست بس) | |
| — | 2026-12-05 20:48 Cairo | public/app.js, style.css | خريطة الموبايل دولية: viewBox 128 24 424 320، أسماء ليبيا/السودان/السعودية خافتة، الأقصر ضمن المدن (patch_map_intl md5 eda401fa)؛ باك أب *.bak-mapintl-20261205-2048 | Hostinger task agent (تيست بس) | |
| — | 2026-12-05 20:48 Cairo | public/app.js | boot() فرع portal: لو فيه مسودة عرض سعر يوجّه لـ#/request بدل #/home بعد الدخول (patch_quote_resume md5 6cf91c23)؛ باك أب app.js.bak-quoteresume-* | Hostinger task agent (تيست بس) | |
| — | 2026-12-05 20:46 Cairo | public/app.js | adSlot: شيل نص «مساحة محجوزة … CLS» ومربع الإعلان مخفي افتراضيًا ويظهر بس لو فيه إعلان حقيقي (img+url)؛ باك أب bak-ads-20261205-1843 | Hostinger task agent (تيست بس) | |
| — | 2026-12-05 20:45 Cairo | public/app.js, style.css | خريطة الرئيسية على الموبايل (<=700px): viewBox مقصوص على مصر (150 24 380 320)، أسماء الدول مخفية، أسماء المدن الكبيرة بس (القاهرة، الإسكندرية، أسوان، الغردقة، بورسعيد) 13px؛ باك أب bak-mmap-20261205-1843 | Hostinger task agent (تيست بس) | |
| — | 2026-12-05 20:43 Cairo | public/app.js | الثيم الافتراضي غامق لمن لم يختر ثيم (system→dark)؛ اللي اختار فاتح/نظام اختياره محفوظ في dz-prefs وprefs المستخدم؛ باك أب bak-dark-20261205-1842 | Hostinger task agent (تيست بس) | |
| — | 2026-12-05 20:42 Cairo | test app.db: dev_plan | تسجيل 12 متطلب مستشار (الشروط) في خطة تطوير النظام plan_id=1 phase=0 حالة «غير منفذ»؛ باك أب ops-data/backups/app-before-req-*.db | Hostinger task agent (تيست بس) | |
| — | 2026-12-05 20:40 Cairo | public/app.js | زرار «اطلب عرض سعر» بعد سطر السعر (الحاسبة والرئيسية): draft في localStorage ثم الدخول/التسجيل ثم #/request بفورم متعبّي، ويتمسح بعد الإرسال؛ باك أب public/app.js.bak-quote-* | Hostinger task agent (تيست بس) | |
| — | 2026-12-05 20:41 Cairo | public/app.js | patch-order-map-labels5 (8 تعديلات: لافتات على اليابسة، خريطة 400px، maxBounds مصر، عدّاد)؛ باك أب public/app.js.bak-20261205-xxxx من الباتش | Hostinger task agent (تيست بس) | |
| — | 2026-12-05 20:40 Cairo | geo-guard.js v2, track.js live(), portal.js orderView | حارس مواقع v2 (قاعدة المياه فقط + تنبيه دول)؛ باتش track عدّلته لنسخة تيست (شيل unverified من النص)؛ باك أب track.js/portal.js.bak-2026120518xx؛ geo-guard.js.v1-bak | Hostinger task agent (تيست بس) | |
| — | 2026-12-05 20:38 Cairo | test site-preview, site-preview-v1 (html/json) | نفس استبدال وصف الفوتر | Hostinger task agent | |
| — | 2026-12-05 20:36 Cairo | public/app.js | شيل «اتصل» من siteDock (patch_dock_notel md5 b3200b1d)؛ باك أب bak-notel-20261205-1836 | Hostinger task agent (تيست بس) | |
| — | 2026-12-05 20:36 Cairo | track.js, portal.js | رجّعت geo-guard (تعليمات الأب: لا تركّب قبل النسخة المعدلة لأن ديزل دولي)؛ geo-guard.js فضل جنب الملفات بدون استخدام | Hostinger task agent | |
| — | 2026-12-05 20:35 Cairo | public/app.js, style.css, seo.js | /terms: تعديل 3.2/3.3/4.1 + ** كـstrong + عناوين أصغر؛ وصف الفوتر والعنوان في seo.js من غير «بسعر واضح»؛ باك أب bak-terms2/bak-foot-20261205-183x | Hostinger task agent (تيست بس) | |
| — | 2026-12-05 20:31 Cairo | bol.js, server.js, public/app.js | باتش البوليصة p81 (شروط النقل + terms_version/date)، settings terms_version=1 terms_date=05/12/2026، باك أب backup-waybill-p81-2026-12-05T18-29-04-307Z | Hostinger task agent (تيست بس) | |
| — | 2026-12-05 20:32 Cairo | geo-guard.js, track.js (live), portal.js (orderView) | حارس مواقع: يخفي/يصحّح أي نقطة برّه اليابسة؛ track_points_op index موجود؛ باك أب track.js.bak-20261205-1831 وportal.js.bak-20261205-1831 | Hostinger task agent (طلب الأب، تيست بس) | |
| — | 2026-12-05 20:28 Cairo | seo.js, public/app.js, public/style.css | pricesOn=false (كل الأسعار/الشرائح/FAQ الأسعار من الصفحات العامة وllms.txt)، شيل كروت التسليم المحاكية، labels الخريطة فوق الشاحنات، أطول مسار، صفحة /terms بالنص الجديد 17 بند، بند الشروط القديم بالشرائح اتشال | Hostinger task agent (طلب الأب، تيست بس) | |
| — | 2026-12-05 20:23 Cairo | test: pricing.js (publicQuote بلا slabs/lines، tariff:null)، server.js (حقل updated من آخر audit pricing لغير الموظفين)، app.js حاسبة /calculator: سطر سعر واحد بعد إدخال البيانات + «سعر استرشادي، السعر النهائي بعد تأكيد الطلب» + تاريخ التحديث، من غير مثال ولا جدول شرائح (64524741)؛ باكأب .bak-price1-1823 | ops-agent | |
| — | 2026-12-05 20:22 Cairo | test: style.css (dock-sheet، CSS فقط)؛ md5 c1dfaf799fb9ba41؛ باكأب .bak-dsheet-1822 | ops-agent | |
| — | 2026-12-05 20:21 Cairo | test: app.js+style.css+site-preview/entry.js: عنوان الهيرو والوصف الجديدين (64536201)، زرار «اطلب عرض سعر» وشيل PWA، «التغطية»، الفوتر، أرقام 3 مصغّرة، فراغ الخريطة، مواضع أسماء مدن الخريطة؛ app.js d02c4c9d790d9f69c4abaec57fb4cec0؛ باكأب .bak-home2-* و.bak-h1c-* | ops-agent | |
| — | 2026-12-05 20:20 Cairo | test: عنوان الهيرو «اطلب نقلتك، وتابعها لحد ما توصل.» في app.js siteHome وsite-preview/entry.js (قرار محمد 64532292)؛ app.js 438736aa46bb6b724f520798b0522c62، entry.js 938811eee5db0072645301c63f9d495e؛ باكأب .bak-h1b-* | ops-agent | |
| — | 2026-12-05 20:20 Cairo | test: عنوان الهيرو «اطلب نقلتك، وتابعها لحد ما توصل.» في app.js siteHome وsite-preview/entry.js (قرار محمد 64532292)؛ app.js 438736aa46bb6b724f520798b0522c62، entry.js 58120ac2ed05cf83474186747f862aac؛ باكأب .bak-h1b-1819 | ops-agent | |
| — | 2026-12-05 20:18 Cairo | test: app.js رجّع عنوان الهيرو الأصلي (اعتراض محمد 64527205)؛ md5 7e72140676c7f0fcac1531511da0670a | ops-agent | |
| — | 2026-12-05 20:18 Cairo | test: public/app.js siteHome تنضيف نصوص (محمد 64476360): شيل صناديق الإعلان الثلاثة، سطور المصدر، 323، كارت التتبع السريع، شريط الأسعار العلوي، «أسعار النقل» من الفوتر، «احسب السعر» من الهيرو، «أرشيف ميداني»؛ العنوان والوصف الجديدين؛ رحلة، من الطريق، حاوية على تريلا؛ md5 e4206c9780720744272af265d152b44a؛ باكأب public/app.js.bak-homeclean-1818 | ops-agent | |
| — | 2026-12-05 20:16 Cairo | test: public/app.js (patch-order-map-labels3)؛ md5 0b80b4a322e456858fdc0c9de00f9168؛ باكأب .bak-lbl3-* | ops-agent | |
| — | 2026-12-05 20:15 Cairo | test: public/style.css (asst-close-fix + dock-fix) CSS فقط؛ md5 5a3ddf0086fc2045؛ باكأب .bak-cssfix-* | ops-agent | |
| — | 2026-12-05 20:15 Cairo | test: apps «٣ تطبيقات» (site-preview entry.js/index.html/prerender apps) + no-install (app.js dzMissing ni:false، installButton null) | صفوف متأخرة؛ باكأب .bak-apps3-1800 و.bak-noinstall-1806 | ops-agent | |
| — | 2026-12-05 20:15 Cairo | test: public/app.js شيل أيقونة/شارة التثبيت من الهيدر، زرار «حمّل التطبيقات» من حسابي، بند «تطبيقات الموبايل» من قايمة المستخدم (طلب محمد 64508306)؛ md5 5fa2ae1afcdd6271b320bca7ee7b033d | ops-agent | |
| — | 2026-12-05 20:14 Cairo | test: public/app.js (patch-order-map-labels2) | لافتات الخريطة v2؛ md5 518b543c48b74b146d21ea5ee3c5f875؛ باكأب .bak-lbl2-* | ops-agent | |
| — | 2026-12-05 20:12 Cairo | test: social.js (nodejs+public)، server.js سطر راوتر قبل بوابات الأدوار، app.js راوتر #/social وقسم حسابي، index.html سكربت، release-files | توثيق صفحات التواصل (تيست بس)؛ app.js md5 9a99b3227ab2f8e72baf97350e6d3749؛ باكأب .bak-soc-* | ops-agent | |
| — | 2026-12-05 20:11 Cairo | test: public/app.js + style.css (dock «المزيد»)، app.js (patch-order-map-labels)، DB: fix-sea-trucks TEST-MAP-OP-19 (12 نقطة) | باكأب .bak-dock-*، app.db.bak-seafix-*؛ app.js md5 d41ad6358e0ce5f65fc04b03b66c2f78 | ops-agent | |
| — | 2026-12-05 19:58 | nodejs/public/app.js + public/style.css + release-files.json | باتش assist_needs: قايمة المتطلبات الناقصة بقت مكالمة من المساعد الذكي بدل مودال — كارت «فاضل عندك N خطوة» أول المساعد + نقطة حمرا على زر 💬، والضغط على أيقونة التثبيت بيفتح المساعد. 5 أنكرز كلهم 1 ثم patched. md5 app.js 3dc6f389 -> 9a0bf1e0641127cdaf4df35942a61dfc، style.css 345c30fc9d972be4 -> f957b69fa14013af. باك أب .bak-assistneeds-1758. node --check = 0. assetV بقى 68caac221d | وكيل النشر (Instinct) | |
| — | 2026-12-05 19:57 | nodejs/requests.js + public/requests.js + seed-requests.js + public/app.js + server.js + public/index.html + release-files.json | تركيب شاشة «الطلبات والأوامر» (staff) على تيست: موديول جديد بجدولين dz_requests + dz_request_events (من غير أي تعديل على جداول موجودة) + API /api/requests، وسطر راوتر `pageRequestsReg` في app.js (anchor 1)، وسطر `require('./requests').route(ctx)` في server.js جوه بلوك الموظفين، وسطر السكربت في public/index.html. md5: requests.js(public) 74798762205cb968، requests.js(node) 26b4465e4d3e934e، seed 0ece0fef. node --check = 0 على التلاتة + server.js + app.js. البذور: added=88 skipped=0. باك أب app.js.bak-req-1757 / server.js.bak-req-1757 / index.html.bak-req-1757 / release-files.json.bak-req-1757 + قاعدة app-202612051757.db. تحقق: /api/requests من غير دخول = 401، بجلسة عميل = 403، بجلسة موظف = 200 و counts 51 working + 37 waiting + 0 new/done = 88، و/requests.js بيرجع نفس الـmd5 | وكيل النشر (Instinct) | |
| — | 2026-12-05 19:51 | public/site-preview/entry.js + index.html (site-preview-v1) | نسخة الهيرو الخفيفة (طلب محمد ١٩:٥٠): الشاشة الأولى بقت صورة واحدة أساسية (hero-WZJMX6IP.jpg) + العنوان + الوصف + زر «اطلب عرض سعر» بس. التيكت DZ-2041 نزل من جوه الهيرو لقسم hx-below تحت الفاصل، والقسم ده بقى جريد عمودين (النص يمين / التيكت شمال) والصورة اتوسّعت لـ 1.12fr. مفيش أي حاجة اتمسحت. entry.js md5 be159c1b -> da664622f902f2d839e57b11a735bd86، index.html 613f8133d717b87be921585d5fd4ad0c. باك أب entry.js.bak-photo-1951 / index.html.bak-photo-1951 و -photo2-1952. node --check = 0. اللايف ما اتلمسش (entry.js لسه 62f970333e8044fb0c0ee5f2fa683f73) | وكيل النشر (Instinct) | |
| — | 2026-12-05 19:08 | nodejs/public/app.js + style.css + release-files.json | ملاحظتين محمد ٣ و٤: شريط التثبيت/الإشعارات العلوي اتشال وبقى أيقونة في الهيدر بشارة بعدد الناقص، والإذن بيتطلب في نفس خطوة التثبيت، والعلامة بتتسجل لو الصفحة standalone، وتنبيه الآيفون بقى لزوّار iOS بس (+ iPad على MacIntel). باتش وكيل الموبايل: 6 anchors كلهم 1. md5 app.js 0a2c189e -> 96373ccd، style.css 345c30fc9d972be4. باك أب .bak-install-1908. node --check = 0 | وكيل النشر (Instinct) | |
| — | 2026-12-05 19:05 | nodejs/seo.js | ملاحظة محمد ٥: قسم «أسعار النقل بالشرائح» ورابط «تفاصيل الأسعار» اتشالوا من الصفحة العامة الرئيسية واتبدلوا بكارت «اطلب عرض سعر» ← /ar/quote + واتساب. باك أب seo.js.bak-cta-1703. node --check = 0. تحقق: HTML الصفحة بقى 0 «أسعار النقل بالشرائح» و0 «تفاصيل الأسعار» و1 «اطلب عرض سعر» (href /ar/quote، وبيشتغل على اللايف 200). ملاحظة: إعدادات الأسعار العامة على تيست كانت مفتوحة أصلًا (enabled/public_on = true) فمفيش تغيير إعدادات اتعمل | وكيل النشر (Instinct) | |
| — | 2026-12-05 19:01 | public/site-preview/index.html | شال سكريبت pathnameToHash اللي كان بيحوّل /site-preview-v1/ لـ /#/site-preview-v1 (كان بيفتح الداشبورد بدل صفحة الهبوط) + CSS للشاشة الأولى (min-height + فاصل قبل الكتلة اللي تحت). باك أب index.html.bak-hero-1701 | وكيل النشر (Instinct) | |
| — | 2026-12-05 19:00 | public/site-preview/entry.js (+ site-preview-v1 نفس الملف) | صفحة الهبوط (ملاحظات محمد ١+٢): الهيرو بقى عنوان + وصف + زرار واحد «اطلب عرض سعر» بس، والشارة «على الطريق دلوقتي» والشعار «معًا نحو نقل أذكى» وكارت ٩٥٪ وشريط المراحل اتنقلوا تحت الشاشة الأولى (مش اتمسحوا). العنوان بقى «إحنا بنوصّلها لآخرها.» md5 2995cf6b -> be159c1b. باك أب entry.js.bak-hero-1700 | وكيل النشر (Instinct) | |
| — | 2026-12-05 18:58 | nodejs/public/app.js + release-files.json | زر جوجل في شاشة الدخول: زر عربي ثابت ظاهر + زر جوجل الأصلي شفاف فوقه (مفيش اسم/إيميل حساب الجهاز يظهر قبل ما صاحب الحساب يختار). باتش وكيل الموبايل، occurrences 1 ثم patched. md5 2cc49203150a6e9f5bc5c5f477009999 -> 0a2c189e5b56b59dbeec148916d32256. باك أب app.js.bak-gbtn-1858. node --check = 0 | وكيل النشر (Instinct) | |
| — | 2026-12-05 18:57 | test app.db | اختبار التسريب (كود السواق): ٣٠ فحص على ٣ أدوار + الصفحة العامة. ٢٩ نجحوا. الفشل الوحيد: public/app.js فيه أرقام مكتوبة جوّه الملف (أمثلة/بيانات تجريبية) لسه محتاجة تنضيف. اتأكدت إن ردود العميل مفيهاش أي رقم سواق: shipment TEST-MAP-OP-20 بيرجّع driver_name «كابتن اختبار · DR-555» و driver_phone = null | instinct-test | |
| — | 2026-12-05 18:55 | nodejs/server.js | بوابة تيست بقت تفتح الصفحات العامة من غير رابط دخول: / و /prices و /api/public والملفات الثابتة (js/css/صور/خطوط). الـAPI الداخلي لسه 403. باك أب server.js.bak-gate-20261205-1655، node --check = 0 | وكيل النشر (Instinct) | |
| — | 2026-12-05 18:54 | nodejs/portal.js + track.js + external.js + public/app.js | الكود والاسم المستعار بدل الاسم/الرقم في البوابة والتتبع: shipment و request بقوا يعرضوا display_handle + driver_code، /api/portal/contact/wa/<code> بقى يفتح واتساب رقم الشركة 01000192313 بصيغة دولية مع كود السواق، track summary رقم السواق الحقيقي للإدارة بس، external.js شال driver_phone. باك أب .bak-dcode-20261205-1654، node --check = 0 للأربعة، release-files.json اتحدث (app.js hash 2cc49203) | وكيل النشر (Instinct) | |
| — | 2026-12-05 18:53 | test app.db + tmp-upload/migrate-driver-code.js (جديد) | كود واسم مستعار للسواق (مرحلة أولى): عمودين driver_code (DR-###) و display_handle («كابتن <اسم أول> · DR-###») + جدول driver_code_seq + فهرسين unique + trigger بيولّد الكود لأي سواق جديد و trigger بيمنع تعديل الكود. ٥٥٤ سواق اتولّد لهم كود، صفر من غير اسم. باك أب ops-data/backups/app-test-before-drivercode-20261205-1653.db | وكيل النشر (Instinct) | |
| — | 2026-12-05 17:23 | test app.db | اختبار عروض الموردين على RQ-2026-554 (عميل CD-022): نشر لكل الموردين → 11 طلب SPQ (SPQ-0023…0033) والطلب بقى market=نعم/قيد التسعير · المورد SP-003 رد على SPQ-0033 بسعر 21,000 للنقلة → العميل بقى يشوف كارت عرض واحد بـ23,259 (السعر + العمولة) وحالة الطلب «اختار من العروض» | instinct-test | |
| — | 2026-12-05 17:10 | nodejs/docmark.py + nodejs/docacl.js | تصحيح العلامة: sanitize في docmark.py بيحوّل أي حرف مش موجود في الخط لـ«،» (كان فيه شرطة em dash في اسم الحساب بتطلع مربع)، ومنع تكرار الدور لو الاسم نفسه فيه كلمة الدور. باك أب docmark.py.bak-sanitize-20261205-1710 و docacl.js.bak-dedupe-20261205-1710. node --check = 0 وpython ast ok. النص بقى «حساب ويب، عميل، 2026.12.05 الساعة 17:08 القاهرة، طلب رقم 5» | وكيل النشر (Instinct) | |
| — | 2026-12-05 17:05 | public/assistant-voice.js + release-files.json | نسخة جديدة من ملف الصوت (19,075 بايت · md5 352a1df281757cdd2e6423c55bb6ac30، كان 1fb050a1025ac82ce928c0f863e6df1b) — فيها مسار احتياطي لصوت الجهاز لو /api/assist/speak رجّع 503. باك أب assistant-voice.js.bak-voice-20261205-1705 و release-files.json.bak-voice-20261205-1705. المدخلات tour.js وaihq.js وassistant-voice.js موجودة، إجمالي 147. assetV بقى 4fe3f4f179 وnode --check = 0 | وكيل النشر (Instinct) | |
| — | 2026-12-05 17:05 | nodejs/docacl.js | ROLE_AR: «عميل / طرف» بقت «عميل» — الشرطة (/) مش موجودة في خط Noto Naskh وبتطلع مربع في العلامة. باك أب docacl.js.bak-role-20261205-1705. node --check = 0 | وكيل النشر (Instinct) | |
| — | 2026-12-05 17:04 | test app.db | اختبار مرحلة (ب): سحب الطلب 4 → الرخصة 6 اختفت من قايمة العميل (0 ظهور) وdoc-view/4 رجّع 403 + سطر denied · طلب جديد #5 من العميل → موافقة أدمن 24 ساعة (expires 2026-12-06 15:04:43) → الرخصة رجعت للقايمة وdoc-view/5 رجّع 200 image/png 206,169 بايت + سطر viewed | instinct-test | |
| — | 2026-12-05 17:01 | test ops-data/files/92f0f4dbab7e9acbc54d5ce7e5bb376a.png + attachments.id=6 | رفع صورة رخصة اختبار حقيقية 1100×700 (67,531 بايت) مكان الملف اللي كان ناقص على الديسك، وتحديث size=67531 في attachments | وكيل النشر (Instinct) | |
| — | 2026-12-05 17:00 | nodejs/docs.js | إخفاء أسماء الرخص من القوايم: visibleDocs بقت تشيل صفوف LICENSE_KINDS لغير الأدمن إلا لو فيه طلب موافق عليه ولسه ساري. باك أب docs.js.bak-stageb-20261205-1657. node --check = 0 | وكيل النشر (Instinct) | |
| — | 2026-12-05 16:59 | nodejs/docacl.js | مرحلة (ب): sendMarked بدل 501 — بتختم المستند في ops-data/files/marked-<req>-<ts>.png (مش os.tmpdir لأن TMPDIR مش قابل للكتابة في Passenger)، بتسجّل سطر viewed، وبترجّع image/png بـCache-Control: no-store وinline. باك أب docacl.js.bak-stageb-20261205-1657 | وكيل النشر (Instinct) | |
| — | 2026-12-05 16:58 | nodejs/docmark.py (جديد) + nodejs/pylibs + nodejs/fonts/NotoNaskhArabic-Regular.ttf | مرحلة (ب): ختم الرخصة بعلامة مائية (Pillow 11.3.0 متثبتة في pylibs، خط Noto Naskh Arabic 247,336 بايت). النص: الاسم، الدور، التاريخ والساعة بتوقيت القاهرة، ورقم الطلب. الـchild بيتنادى بـ/usr/bin/python3 وPYTHONPATH=pylibs لأن PATH بتاع Passenger بيجيب 3.7 من غير PIL | وكيل النشر (Instinct) | |
| — | 2026-12-05 16:56 | test app.db | اختبار مرحلة (أ): 401 بدون جلسة · 403 عميل على رخصة سواق + سطر denied · 400 بدون سبب · 409 طلب مكرر · موافقة أدمن 200 (expires 24h) · 403 على طلب معلق · سحب 200 ثم 403 · سجل الوصول 200. طلبات 1-4 اتسجلوا كبيانات اختبار (1 مرفوض، 2 و3 مسحوبين، 4 موافق). ملاحظة: ملف المرفق 6 مش موجود على الديسك في تيست → doc-view بيرجع 422 تالف | instinct-test | |
| — | 2026-12-05 16:55 | nodejs/docacl.js (جديد) + server.js + docs.js | مرحلة (أ) من العارض: مسارات doc-requests (طلب/قايمة/موافقة/رفض/سحب) وdoc-view وdocument-access-log، وقاعدة الحجب على /api/docs/:id/file (رخصة قيادة/عربية/مقطورة: 403 + سطر denied لغير صاحبها والأدمن، و501 للأدمن وصاحب الرخصة لحد ما العلامة تتعمل). باك أب server.js.bak-docacl-20261205-1653 و docs.js.bak-docacl-20261205-1653. node --check = 0 للتلاتة | وكيل النشر (Instinct) | |
| — | 2026-12-05 16:51 | test app.db + nodejs/docacl-migrate.js | مرحلة (أ) من العارض: هجرة جدولي document_access_requests (15 عمود) وdocument_access_log (10 أعمدة) + فهرسين + trigger منع UPDATE وDELETE (append only). اتأكدت: UPDATE وDELETE بيرجعوا «append only». صف اختبار واحد في اللوج (user_id 999) مش بيتمسح بحكم الـtrigger | وكيل النشر (Instinct) | |
| — | 2026-12-05 16:49 | public/app.js + release-files.json | تصحيح bidi: تولتيب البين بقى ٣ سطور (الاسم / @username على سطر ltr لوحده / الدور وآخر ظهور)، والبوب أب كمان، ولوحة العربية على خريطة التتبع بقت unicode-bidi:bidi-override LTR فظهرت «أ ب ج 1122» زي الداتا. md5 fa9bfe4c · node --check = 0 | وكيل النشر (Instinct) | |
| — | 2026-12-05 16:45 | test app.db | تشغيل seed-track-order على التيست: 36 نقطة (3×12) + 3 شاحنات TEST-TRK-1/2/3 — خريطة التتبع بقت توري التلات عمليات بعربياتهم مباشر | instinct-test | |
| — | 2026-12-05 16:44 | seed-track-order.js | إصلاح الكراش no such column: plate — operations مفيهاش plate ولا driver_name، بقى يستخدم truck و driver، وبيزرع TEST-TRK-1/2/3 بـhead_plate، وOP-3 على TEST-TRK-3 + DR-001. باك أب seed-track-order.js.bak-platefix-20261205-1644. node --check = 0 | وكيل النشر (Instinct) | |
| — | 2026-12-05 16:44 | public/app.js + release-files.json | بين خريطة الأجهزة بقى يوري اسم الحساب (@username) والدور وآخر ظهور و«قديم» لو stale، وزوّد popup بتفاصيل الجهاز ودقة الموقع. باك أب app.js.bak-devpin-20261205-1644 و release-files.json.bak-devpin-20261205-1644. node --check = 0 | وكيل النشر (Instinct) | |
| — | 2026-12-05 16:41 | test app.db device_locs | نقطة موقع اختبار للحساب tst.web-admin (30.0459,31.2401, acc 12) لتجربة بين خريطة الأجهزة — POST /api/devicepos رجّع 200 | instinct-test | |
| — | 2026-12-05 11:22 | public/aihq.js + public/index.html + release-files.json | شاشة المقر بقت تقرا /api/aihq/agents وتحدّث كل 30 ثانية، «غير متصل» بدل أرقام قديمة، ودرج الوكيل فيه المهمة الحالية وقائمة مهامه، وملاحظة المصدر بقت derived. باك أب aihq.js.bak-live-20261205-1122 و index.html.bak-aihqlive-20261205-1122. node --check = 0 | وكيل النشر (Instinct) | |
| — | 2026-12-05 11:21 | nodejs/aihq.js + nodejs/server.js | المقر التفاعلي: جدولين agent_status/agent_todos + POST /api/aihq/heartbeat بتوكن سري في الإعدادات + GET /api/aihq/agents بيرجع source=live والحالة derived (heartbeat أقدم من 30 دقيقة = واقف). باك أب server.js.bak-aihq-20261205-1121. node --check = 0 | وكيل النشر (Instinct) | |
| — | 2026-12-05 11:19 | public/devplan-detail.js + public/index.html + release-files.json | تحديث شاشة الخطط: نسبة الإنجاز بقت دايرة SVG وصاحب القرار «محمد الحديدي — المالك». باك أب devplan-detail.js.bak-20261205-1119 و index.html.bak-devplan2-20261205-1119. node --check = 0 | وكيل النشر (Instinct) | |
| — | 2026-12-05 11:05 | public/devplan-detail.js + public/index.html + release-files.json | تركيب باتش شاشة الخطط التفاعلية (md5 e91f3c9cc6702c6541efb9ae2a23d786، 11,966 بايت) + سكربت tag بعد app.js + رفع assetV. باك أب index.html.bak-devplan-20261205-1105. node --check = 0 | وكيل النشر (Instinct) | |
| — | 2026-12-05 11:05 | بيانات test | شريك SP-003: 3 شاحنات (TR-901/902/903) + 3 رحلات على RQ-2026-553 بحالات (جاري التنفيذ / في الطريق / تم التسليم) بسواق DR-002؛ وOP-2026-002 اتحولت لـ«في الطريق» مع حدث مرحلة. باك أب test-pre-partner-0904.db.gz | وكيل النشر (Instinct) | |
| — | 2026-12-05 11:03 | nodejs/tour.js + public/index.html | تحديث tour.js لنسخة وكيل الجولات (md5 2333e6e277cd786725a9cb254d9c7ec6، 44,975 بايت) مكان القديمة + رفع رقم نسخته في القشرة. باك أب: tour.js.bak-20261205-1103 و index.html.bak-tour2-20261205-1103. node --check = 0 | وكيل النشر (Instinct) | |
| — | 2026-12-05 11:03 | public/style.css | تنبيه التحقق بخطوتين بقى سطر واحد على الموبايل (النص الطويل بيتقص بنقط والزرار جنبه) | وكيل النشر (Instinct) | |
| — | 2026-12-05 11:02 | public/style.css | تصغير التحذيرات على الموبايل: كل تنبيه في سطر رفيع والزرار جنبه | وكيل النشر (Instinct) | |
| — | 2026-12-05 11:02 | public/app.js + release-files.json | ضبط مكان شريط التحذيرات: الحاوية بقت أول عنصر في #main (كانت آخره فكانت تحت الجدول) وترتيب البناء اتظبط | وكيل النشر (Instinct) | |
| — | 2026-12-05 11:01 | release-files.json | رفع رقم نسخة app.js/style.css بعد تعديل التحذيرات (الملفات بتتخزن في المتصفح سنة، فمن غير كده العميل بيفضل على النسخة القديمة) | وكيل النشر (Instinct) | |
| — | 2026-12-05 11:00 | release-files.json | رفع رقم نسخة app.js/style.css بعد تعديل التحذيرات (الملفات بتتخزن في المتصفح سنة، فمن غير كده العميل بيفضل على النسخة القديمة) | وكيل النشر (Instinct) | |
| — | 2026-12-05 11:00 | public/app.js + public/style.css + public/index.html | تجميع تحذيرات أعلى الصفحة في سطر واحد: حاوية #dz-alerts في آخر #main، تنبيه النسخة (كان شريط ثابت فوق كل حاجة)، شريط تثبيت التطبيق، وبانر التحقق بخطوتين — كلهم بقوا في صف واحد. باك أب: app.js.bak-alerts-20261205-0858 و style.css.bak-alerts-20261205-0858 و index.html.bak-alerts-20261205-0858. node --check على app.js = 0 | وكيل النشر (Instinct) | |
| — | 2026-12-05 10:54 | بيانات test (حساب سواق DR-002) | إنشاء حساب بوابة للسواق DR-002 (01000000408، user id 135) عشان رحلة OP-2026-550 تظهر له ومعاها زرار المرحلة | وكيل النشر (Instinct) | |
| — | 2026-12-05 10:51 | بيانات test (OP-2026-550) | موافقة العميل على السيارة مسجلة (client_ok=موافق) والرحلة جارية عشان زرار المرحلة يظهر للسواق | وكيل النشر (Instinct) | |
| — | 2026-12-05 10:50 | server.js + public/index.html + tour.js | تفعيل الجولات على test: tour.js (نسخة اللايف، md5 f1778415e68ebffe)، مسار require(./tour).route بعد دليل الخطوات، وscript tag v=f1778415e68ebffe في القشرة | وكيل النشر (Instinct) | |
| — | 2026-12-05 10:46 | بيانات test (OP-2026-549 + صلاحيات) | موافقة السيارة بقت مطلوبة من العميل (client_ok=بانتظار الموافقة) + perms approve_truck/offers لحسابات 01000000401/402/406 | وكيل النشر (Instinct) | |
| — | 2026-12-05 10:39 | بيانات test (RQ-2026-553) | اعتماد الطلب + ٣ عروض موردين: SPQ-0016 (SP-003) 15,000 مقبول من العميل بسعر 16,613 — SPQ-0017 (SP-004) 16,500 تم الرد بانتظار — SPQ-0018 (SP-005) بانتظار الرد | وكيل النشر (Instinct) | |
| — | 2026-12-05 10:32 | settings (DB) | إيقاف كود الإيميل لحسابات test: staff_login_otp=false و portal_login_otp=false (البيئة التجريبية بلا بريد مُهيّأ، الكود كان بيقفل دخول الستاف) | وكيل النشر (Instinct) | |
| — | 2026-12-05 09:30 | public/tour.js | إصلاح مكان إطار الجولة بعد التمرير (repaint) | وكيل النشر (tour-1e8d9ccd) | |
| — | 2026-12-05 09:30 | public/app.js | إخفاء شريط ال١٢ مرحلة عن العميل + مفتاح ?stages=12 | وكيل النشر (باتش A2 ed2cde27) | |
