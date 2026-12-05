# تسجيل الدخول بجوجل — الإعداد

الحالة: الشاشة والكود جاهزين في التطبيقات التلاتة، والزرار **مش شغال** لحد ما الإعداد يتحط.
مفيش أي مفتاح ولا سر في الكود.

## مكان واحد للقيم

`config/diziel.env` هو المكان الوحيد لكل قيمة بتتحط وقت البناء، و`tool/build.sh` هو اللي بيحوّلها لـ`--dart-define`:

```bash
./tool/build.sh client apk        # أندرويد
./tool/build.sh client web        # ويب
./tool/build.sh partner aab
./tool/build.sh staff ios
DRY_RUN=1 ./tool/build.sh client apk   # يطبع الأمر بس
```

الكود بيقرا القيم من مكان واحد كمان: `packages/diziel_core/lib/src/auth/google_signin.dart`
(`GOOGLE_WEB_CLIENT_ID`, `GOOGLE_IOS_CLIENT_ID`)، و`packages/diziel_core/lib/src/app/backend.dart`
(`DIZIEL_API`). مفيش `String.fromEnvironment` تاني في التطبيقات.

## اللي بيتغير لما الـ Client ID يوصل

| الحالة | الملفات |
|---|---|
| أندرويد + ويب | `config/diziel.env` بس (سطر `GOOGLE_WEB_CLIENT_ID=`). صفر ملفات كود. |
| iOS كمان | `config/diziel.env` (`GOOGLE_IOS_CLIENT_ID=`) + `apps/*/ios/Runner/Info.plist` (URL scheme = الـ reversed client id، زي `com.googleusercontent.apps.123-abc`) |

بعد كده: `./tool/build.sh client apk`.

## الباكدج نيم (ثابتة، مش هتتغير)

| التطبيق | أندرويد applicationId | iOS bundle id |
|---|---|---|
| العميل | `app.diziel.client` | `app.diziel.clientApp` |
| الشريك/السواق | `app.diziel.partner` | `app.diziel.providerApp` |
| الاستاف | `app.diziel.staff` | `app.diziel.staffApp` |

## التوقيع والبصمة

مفتاح الإصدار برا المستودع: `~/diziel-keys/key.properties` على جهاز البناء
(بيقراه `apps/*/android/app/build.gradle.kts`). لو الملف مش موجود، نسخة الـ release بتتوقّع
بمفتاح الـ debug بتاع الجهاز — يعني بصمتها مؤقتة وبتتغير مع كل جهاز.

لحد ما يتعمل مفتاح إصدار ثابت، مفيش فايدة نسجّل بصمة في Google Cloud. الترتيب الصح:

1. يتعمل مفتاح إصدار ثابت مرة واحدة ويتحفظ في `~/diziel-keys/` (وبنسخة احتياطية برا الجهاز).
2. تتطلع البصمة:
   ```bash
   keytool -list -v -keystore <storeFile> -alias <keyAlias>     # من المفتاح
   keytool -printcert -jarfile app-release.apk                   # أو من APK مبني، بدون باسورد
   ```
3. تتكتب في `config/diziel.env` (`ANDROID_SHA1`, `ANDROID_SHA256`) كسجل للفريق.
4. يتعمل **Android OAuth client** في Google Cloud بالباكدج نيم + البصمة دي.
5. لو التطبيق على Google Play، البصمة الصح للنسخ المنزّلة هي بتاعة Play App Signing
   (Play Console → Setup → App integrity)، وبتتضاف كبصمة إضافية على نفس الـ client.

## شاشة الموافقة (OAuth consent screen)

اسم التطبيق، إيميل الدعم، الشعار، والمجالات: `email` و`profile` و`openid`.
لو التطبيق لسه على وضع Testing، محدش يقدر يدخل غير الإيميلات المضافة كـ test users.

## السيرفر (لسه محتاج شغل باك إند)

التطبيق بيبعت التوكن ومش بيعمل جلسة بنفسه:

```
POST /login/google
{ "id_token": "<Google ID token>", "remember": 1 }
→ نفس رد /login العادي (ثم /me)
```

السيرفر لازم:
1. يتحقق من توقيع التوكن عبر مفاتيح جوجل العامة (JWKS).
2. يتأكد إن `aud` = الـ Web Client ID، وإن `iss` = `accounts.google.com` أو `https://accounts.google.com`.
3. يتأكد إن `email_verified` = true، وإن `exp` لسه ما عدّاش.
4. يربط الإيميل بحساب موجود، أو يرفض برسالة واضحة لو مفيش حساب (مش بيعمل حساب لوحده).

## الحالة اللي بيشوفها المستخدم لو الإعداد ناقص

الزرار بيبان عادي، وتحته سطر صغير: «الدخول بجوجل لسه مش متظبط في النسخة دي.»
ولو ضغط: صندوق أحمر «الدخول بجوجل لسه مش متظبط في النسخة دي (ناقص Client ID).
استخدم الموبايل وكلمة السر، أو كلّم فريق ديزل.»
