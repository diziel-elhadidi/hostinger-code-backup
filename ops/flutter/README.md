# tool/build.sh — النسخة المصلّحة (من apps 555d22d)

`tool-build.sh` هنا هو `tool/build.sh` من ريبو التطبيقات عند `555d22d` بعد إرجاع فلاجين اتنين كانوا اتشالوا منه:

- `--base-href "/app/$APP/"` — من غيره الملفات بتحاول تتحمّل من جذر الدومين مش من `/app/partner/`.
- `--no-web-resources-cdn` — من غيره Flutter بيحمّل `canvaskit` من gstatic ومش بينسخه جوّه الباندل.

الباندل اللي كان منشور على تيست (`provider_app 0.4.1 build 2206`، ١٨ ديسمبر) اتبنى بالسكربت الناقص: مجلد `canvaskit` فيه **٠ ملف** مقابل **١٤** في العميل والستاف.

## بناء ويب صحيح للشريك

```bash
flutter pub get
flutter build web --release --no-wasm-dry-run --no-web-resources-cdn \
  --base-href "/app/partner/" \
  --dart-define=DIZIEL_API=https://test.diziel.app \
  --dart-define=GOOGLE_WEB_CLIENT_ID=<id> \
  --output build/web_after
```

بيئة البناء المستخدمة: Flutter 3.50.1 (stable) · Dart 3.14.0 · على السيرفر في `~/flutter`.
