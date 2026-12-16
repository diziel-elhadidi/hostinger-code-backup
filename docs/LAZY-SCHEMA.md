# جرد الجداول والأعمدة اللي بتتعمل كسول (مش في الترحيل)

آخر تحديث: 2026-12-16 · المصدر: فحص آلي لكل `*.js` في جذر التطبيق.

## الأرقام

- **266** جدول مختلف بيتعمل بـ`CREATE TABLE IF NOT EXISTS` **بره `db.js`** (يعني مش في الترحيل المركزي).
- **94** عمود بيتضاف بـ`ALTER TABLE … ADD COLUMN` بره `db.js`.
- **115** ملف بيعمل جداول بنفسه، و**47** ملف بيضيف أعمدة بنفسه.
- من **126** موديول: **53** بينادي `ensure()` وقت التحميل (فبيتعافى مع أول إقلاع)، و**73** بيعمل الجداول **جوه المسار بس** — قاعدة فاضية تفضل ناقصة لحد ما حد يفتح الشاشة الصح.

## الخطر العملي

تثبيت جديد أو استرجاع أرشيف قديم على قاعدة فاضية بيطلع ناقص من غير ما يشتكي. اللي اتأكدنا منه بالتجربة:

| الناقص | اللي بيحصل |
|---|---|
| `place_distances` + عمود `minutes` | `pricing.quote` بترمي `no such table` / `no such column` فكل تسعيرة تفشل |
| `owner_pay_accounts` | `compute payOwners` بترمي خطأ عند الإقلاع، وسيرفر الاختبار ما بيقومش |
| `api_credit_holds` | كنس حجوزات الائتمان بيرجع صفر بصمت لحد أول طلب API |

## الموديولات اللي بتعمل الجداول جوه المسار (الأخطر)

| الموديول | جداول | أعمدة |
|---|---|---|
| `portal.js` | 10 | 7 |
| `devplan.js` | 7 | 6 |
| `documents.js` | 8 | 3 |
| `appapi.js` | 8 | 1 |
| `driver-stage-events.js` | 2 | 7 |
| `fuel.js` | 8 | 1 |
| `hr.js` | 8 | 1 |
| `server.js` | 9 | 0 |
| `bol.js` | 5 | 2 |
| `invoices.js` | 5 | 2 |
| `devdocs.js` | 3 | 3 |
| `devices.js` | 3 | 3 |
| `doccenter.js` | 5 | 1 |
| `backupx.js` | 5 | 0 |
| `codes.js` | 3 | 2 |
| `otp.js` | 2 | 3 |
| `public-api.js` | 5 | 0 |
| `salesquotes.js` | 2 | 3 |
| `apps.js` | 3 | 1 |
| `landing-rfq.js` | 1 | 3 |
| `decisions.js` | 1 | 2 |
| `decismap.js` | 3 | 0 |
| `drvgate.js` | 1 | 2 |
| `landing.js` | 2 | 1 |
| `list.js` | 1 | 2 |
| `notify.js` | 1 | 2 |
| `paytransfer.js` | 3 | 0 |
| `periodlock.js` | 1 | 2 |
| `pwreset.js` | 2 | 1 |
| `axleload.js` | 1 | 1 |
| `docacl-migrate.js` | 2 | 0 |
| `features.js` | 2 | 0 |
| `imgretain.js` | 0 | 2 |
| `incomplete.js` | 2 | 0 |
| `liccalc.js` | 2 | 0 |
| `plan4.js` | 0 | 2 |
| `recovery.js` | 2 | 0 |
| `reqquote.js` | 0 | 2 |
| `s14plates.js` | 1 | 1 |
| `secstatus.js` | 2 | 0 |
| `webauthn.js` | 2 | 0 |
| `adhan.js` | 1 | 0 |
| `adminwatch.js` | 1 | 0 |
| `agent-actions.js` | 1 | 0 |
| `approve.js` | 1 | 0 |
| `assist-voice.js` | 1 | 0 |
| `caps.js` | 1 | 0 |
| `cargo.js` | 1 | 0 |
| `cashproj.js` | 1 | 0 |
| `credit-holds.js` | 1 | 0 |
| `credits.js` | 1 | 0 |
| `db-aihq.js` | 0 | 1 |
| `deficit.js` | 1 | 0 |
| `demomode.js` | 0 | 1 |
| `driver.js` | 1 | 0 |
| `emailauth.js` | 0 | 1 |
| `faceapprove.js` | 0 | 1 |
| `fcm.js` | 1 | 0 |
| `itperms.js` | 1 | 0 |
| `licalert.js` | 1 | 0 |
| `licgate.js` | 1 | 0 |
| `nightly.js` | 1 | 0 |
| `nlog.js` | 1 | 0 |
| `onboard.js` | 0 | 1 |
| `partnergrants.js` | 1 | 0 |
| `podpurge.js` | 1 | 0 |
| `projtasks.js` | 1 | 0 |
| `rate.js` | 1 | 0 |
| `stages.js` | 1 | 0 |
| `sysdec.js` | 1 | 0 |
| `taskreview.js` | 1 | 0 |
| `tasksync.js` | 0 | 1 |
| `testcreds.js` | 1 | 0 |

## موديولات بتعمل جداول بس بتتعافى وقت التحميل

| الموديول | جداول | أعمدة |
|---|---|---|
| `chat.js` | 7 | 3 |
| `linking.js` | 7 | 0 |
| `ownerroom.js` | 6 | 0 |
| `taskplan.js` | 4 | 1 |
| `drvsess.js` | 2 | 2 |
| `geocatalog.js` | 4 | 0 |
| `installments.js` | 2 | 2 |
| `invites.js` | 3 | 1 |
| `planops.js` | 4 | 0 |
| `referral.js` | 3 | 1 |
| `actionlog.js` | 3 | 0 |
| `aihq.js` | 3 | 0 |
| `bank.js` | 3 | 0 |
| `contractdocs.js` | 3 | 0 |
| `gl.js` | 3 | 0 |
| `opencontracts.js` | 2 | 1 |
| `paylink.js` | 1 | 2 |
| `requests.js` | 2 | 1 |
| `vaultgate.js` | 3 | 0 |
| `weighmatch.js` | 3 | 0 |
| `drvsos.js` | 2 | 0 |
| `entrypermits.js` | 1 | 1 |
| `geo.js` | 2 | 0 |
| `idem.js` | 2 | 0 |
| `ocprice.js` | 0 | 2 |
| `partyroles.js` | 0 | 2 |
| `perms.js` | 2 | 0 |
| `podpolicy.js` | 2 | 0 |
| `radar.js` | 2 | 0 |
| `secrets.js` | 2 | 0 |
| `share.js` | 2 | 0 |
| `truckauthority.js` | 2 | 0 |
| `trucklicence.js` | 2 | 0 |
| `accountdel.js` | 1 | 0 |
| `apkpage.js` | 1 | 0 |
| `authtok.js` | 1 | 0 |
| `combination.js` | 1 | 0 |
| `convo.js` | 1 | 0 |
| `ctrtpl.js` | 1 | 0 |
| `docslib.js` | 1 | 0 |
| `executive.js` | 1 | 0 |
| `finpermit.js` | 1 | 0 |
| `geoproof.js` | 1 | 0 |
| `imgsrc.js` | 1 | 0 |
| `ocrequests.js` | 1 | 0 |
| `permshadow.js` | 1 | 0 |
| `pflow.js` | 1 | 0 |
| `planprio.js` | 1 | 0 |
| `report.js` | 1 | 0 |
| `social.js` | 1 | 0 |
| `truckmanagers.js` | 1 | 0 |
| `twoway.js` | 1 | 0 |
| `uploads.js` | 1 | 0 |

## ملاحظة
`db.js` عنده ٥١ جدول و٢٣ عمود في الترحيل المركزي — دول الأساس. الباقي فوق ده.
