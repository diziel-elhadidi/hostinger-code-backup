#!/usr/bin/env bash
# بناء تطبيقات ديزل من مكان واحد للقيم.
#   ./tool/build.sh client web      # ويب
#   ./tool/build.sh client apk      # أندرويد
#   ./tool/build.sh partner aab
#   ./tool/build.sh staff ios
# القيم بتتقرا من config/diziel.env، ومفيش أي --dart-define مكتوب في مكان تاني.
# DRY_RUN=1 يطبع الأمر من غير ما يبني.
set -euo pipefail

APP="${1:-}"; TARGET="${2:-web}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ENV_FILE="$ROOT/config/diziel.env"

case "$APP" in
  client)  DIR="$ROOT/apps/client_app" ;;
  partner) DIR="$ROOT/apps/provider_app" ;;
  staff)   DIR="$ROOT/apps/staff_app" ;;
  *) echo "usage: tool/build.sh <client|partner|staff> <web|apk|aab|ios>" >&2; exit 2 ;;
esac

if [ ! -f "$ENV_FILE" ]; then echo "مش لاقي $ENV_FILE" >&2; exit 2; fi

# قراءة المفتاح من الملف (بيسيب القيم الفاضية فاضية)
env_value() {
  local key="$1"
  sed -n "s/^[[:space:]]*${key}=//p" "$ENV_FILE" | tail -1 | sed 's/[[:space:]]*$//'
}

# عنوان الـ API: ممنوع بناء نسخة من غير سيرفر (بتطلع بيانات وهمية)،
# وممنوع نسخة اختبار تروح على الإنتاج.
PROD_API='https://dashboard.diziel.app'
API_VALUE="$(env_value DIZIEL_API)"
if [ -n "${DIZIEL_API_OVERRIDE:-}" ]; then
  if [ "${DIZIEL_API_OVERRIDE}" = "$PROD_API" ]; then
    echo "مرفوض: DIZIEL_API_OVERRIDE بيشاور على الإنتاج. نسخة الاختبار ما تروحش للإنتاج." >&2; exit 2
  fi
  API_VALUE="${DIZIEL_API_OVERRIDE}"
fi
if [ -z "$API_VALUE" ]; then
  echo "مرفوض: DIZIEL_API فاضي — التطبيق هيتعمل من غير سيرفر. حدده في config/diziel.env أو استخدم DIZIEL_API_OVERRIDE=same-origin." >&2; exit 2
fi

DEFINES=("--dart-define=DIZIEL_API=${API_VALUE}")
for key in GOOGLE_WEB_CLIENT_ID GOOGLE_IOS_CLIENT_ID; do
  value="$(env_value "$key")"
  if [ -n "$value" ]; then DEFINES+=("--dart-define=${key}=${value}"); fi
done

# flutter من PATH، وإلا من مجلد التطوير
FLUTTER="$(command -v flutter || true)"
if [ -z "$FLUTTER" ] && [ -x "$HOME/flutter/bin/flutter" ]; then FLUTTER="$HOME/flutter/bin/flutter"; fi
if [ -z "$FLUTTER" ]; then echo "flutter مش موجود في PATH" >&2; exit 2; fi

case "$TARGET" in
  web) CMD=("$FLUTTER" build web --profile --no-pub --no-wasm-dry-run --no-web-resources-cdn --base-href "/app/$APP/" "${DEFINES[@]}" --output build/web_after) ;;
  apk) CMD=("$FLUTTER" build apk --release "${DEFINES[@]}") ;;
  aab) CMD=("$FLUTTER" build appbundle --release "${DEFINES[@]}") ;;
  ios) CMD=("$FLUTTER" build ios --release --no-codesign "${DEFINES[@]}") ;;
  *) echo "هدف غير معروف: $TARGET" >&2; exit 2 ;;
esac

echo "== $APP ($TARGET)"
echo "   القيم: ${DEFINES[*]:-مفيش (كلها فاضية)}"
if [ "${DRY_RUN:-0}" = "1" ]; then
  echo "   (dry run) cd $DIR && ${CMD[*]}"
  exit 0
fi
cd "$DIR" && "${CMD[@]}"
