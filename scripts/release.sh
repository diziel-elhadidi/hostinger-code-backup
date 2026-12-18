#!/bin/bash
# scripts/release.sh — بوابة الرفع والنشر الإلزامية (ديزل)
#
# الفكرة: أمر واحد بيمنع الرفعة لو أي شرط ما اتحققش. كل شرط بيطبع YES أو NO،
# وأي NO = خروج بكود غير صفر، ومفيش لمس للشجرة الحية.
#
# الاستخدام:
#   bash scripts/release.sh preflight [dashboard|test]      فحص فقط، مفيش كتابة
#   bash scripts/release.sh deploy    dashboard <sha>        رفعة كاملة + تحقق + رجوع تلقائي
#   bash scripts/release.sh deploy    test      <sha>        رفعة التيست + تشغيل الاختبارات + ختم
#   bash scripts/release.sh verify    dashboard <sha>        تحقق بعد الرفع فقط
#   bash scripts/release.sh rollback  dashboard <sha>        رجوع لنسخة منشورة قبل كده
#
# أكواد الخروج: 0 نجاح · 1 شرط فشل (الرفعة اتمنعت) · 2 خطأ استخدام/إعداد · 3 مفيش حاجة تتنفذ · 4 نشر تاني شغال
#
# قاعدة واحدة: السكربت بيقرا ويكتب بره الشجرة الحية بس (deploy.log و .deployed_sha).
# مفيش أي كتابة جوه الشجرة الحية غير اللي ops-tools/deploy.sh بيعملها من git.

set -uo pipefail

CMD="${1:-preflight}"
APP="${2:-dashboard}"
TARGET="${3:-}"

FAILED=0
ok()  { printf 'GATE %-3s %-22s YES  %s\n' "$1" "$2" "$3"; }
bad() { printf 'GATE %-3s %-22s NO   %s\n' "$1" "$2" "$3"; FAILED=1; }

case "$APP" in
  dashboard) BASE="${DZ_BASE:-$HOME/domains/dashboard.diziel.app}"; URL="${DZ_URL:-https://dashboard.diziel.app}"; RSAPP=dashboard ;;
  test)      BASE="${DZ_TEST_BASE:-$HOME/domains/test.diziel.app}"; URL="${DZ_TEST_URL:-https://test.diziel.app}"; RSAPP=test ;;
  *) echo "UNKNOWN_APP $APP (dashboard|test)"; exit 2 ;;
esac

HB="$BASE/hbuilds"
if [ "$APP" = "test" ]; then
  # 2026-12-18: مسار شجرة التيست متأكد منه: domains/test.diziel.app/nodejs (مفيش hbuilds/current)
  LIVE="${DZ_LIVE:-$BASE/nodejs}"
  DEPLOYED_SHA="${DZ_DEPLOYED_SHA:-$BASE/nodejs/.deployed_sha}"
else
  LIVE="${DZ_LIVE:-$(readlink -f "$HB/current" 2>/dev/null)/nodejs}"
  DEPLOYED_SHA="${DZ_DEPLOYED_SHA:-$HB/.deployed_sha}"
fi
DBFILE="${DZ_DB:-$BASE/ops-data/app.db}"
SLOG="$BASE/ops-data/startup.log"
LOG="${DZ_DEPLOY_LOG:-$HOME/private-backups-diziel/deploy.log}"
RST="${DZ_RESTART:-$HOME/private-backups-diziel/tools/restart-verified.sh}"
STAMPDIR="${DZ_STAMP_DIR:-$HOME/private-backups-diziel/release}"
REMOTE="${DZ_REMOTE:-bk}"
BRANCH="${DZ_BRANCH:-snapshot-dashboard-20261214}"
NODE="${DZ_NODE:-/opt/alt/alt-nodejs22/root/bin/node}"
[ -x "$NODE" ] || NODE=node
TEST_STAMP_MAX_AGE="${DZ_TEST_STAMP_AGE:-21600}"   # 6 ساعات

g() { git -C "$LIVE" "$@"; }
log() { printf '%s %s\n' "$(date -u +%FT%TZ)" "$*" >> "$LOG" 2>/dev/null; }

# ---------- نسخة الأصول: نفس معادلة assetV() في server.js بالحرف ----------
asset_version() {
  "$NODE" -e '
const fs=require("fs"),path=require("path"),crypto=require("crypto");
const ROOT=process.argv[1];
const h=(rel)=>{try{return crypto.createHash("sha1").update(fs.readFileSync(path.join(ROOT,rel))).digest("hex")}catch(e){return null}};
let v=null;
try{
  const m=JSON.parse(fs.readFileSync(path.join(ROOT,"release-files.json"),"utf8"));
  const hs=m.hashes||{}; const files=Object.keys(hs).sort();
  if(files.length) v=crypto.createHash("sha1").update(files.map(f=>f+":"+(h(f)||hs[f]||"")).join("|")).digest("hex").slice(0,10);
}catch(e){}
if(!v) v=crypto.createHash("sha1").update(["app.js","style.css","sw.js"].map(n=>h(path.join("public",n))||"").join("|")).digest("hex").slice(0,10);
console.log(v);
' "$1" 2>/dev/null
}

live_version() { curl -s -m 15 "$URL/api/version" 2>/dev/null | sed -n 's/.*"v":"\([0-9a-f]\{6,40\}\)".*/\1/p' | head -1; }

# =====================================================================
#  preflight — كل الشروط اللي لازم تتحقق قبل أي رفعة
# =====================================================================
preflight() {
  echo "== PREFLIGHT app=$APP live=$LIVE url=$URL"
  echo "   target=${TARGET:-<لسه مش محدد>}"

  # C01 الشجرة موجودة وgit شغال
  if [ -d "$LIVE/.git" ] && g rev-parse --git-dir >/dev/null 2>&1; then
    ok C01 LIVE_TREE "worktree موجود: $LIVE"
  else
    bad C01 LIVE_TREE "مفيش git worktree على $LIVE"
    return 1
  fi

  # C02 الـHEAD معروف ومؤشر النشر موجود
  HEAD_SHA=$(g rev-parse HEAD 2>/dev/null)
  PREV=$(cat "$DEPLOYED_SHA" 2>/dev/null)
  if [ -n "$HEAD_SHA" ] && [ -n "$PREV" ]; then
    ok C02 HEAD_KNOWN "HEAD=${HEAD_SHA:0:7} deployed=${PREV:0:7}"
  else
    bad C02 HEAD_KNOWN "HEAD=${HEAD_SHA:-فاضي} deployed=${PREV:-مفيش .deployed_sha}"
  fi

  # C03 مفيش تعديل باليد على الشجرة الحية: كل ملف لازم يطابق النسخة المنشورة
  if [ -n "$PREV" ] && g diff --quiet "$PREV" -- . 2>/dev/null; then
    ok C03 NO_HAND_EDITS "الشجرة مطابقة للنسخة المنشورة ${PREV:0:7}"
  else
    bad C03 NO_HAND_EDITS "فيه ملفات على السيرفر مختلفة عن ${PREV:0:7}: $(g diff --name-only "$PREV" -- . 2>/dev/null | head -20 | tr '\n' ' ')"
  fi

  # C04 مفيش ملف شغال على السيرفر ومش في git
  UNTRACKED=$(g ls-files --others --exclude-standard 2>/dev/null)
  if [ -z "$UNTRACKED" ]; then
    ok C04 NO_UNTRACKED "كل ملف على السيرفر متسجل في git"
  else
    N=$(printf '%s\n' "$UNTRACKED" | wc -l | tr -d ' ')
    bad C04 NO_UNTRACKED "$N ملف خارج git: $(printf '%s\n' "$UNTRACKED" | head -12 | tr '\n' ' ')"
  fi

  # C04b مفيش كود متخبي في مسار مستثنى: الاستثناء لبناءات التطبيقات بس، مش لكود
  # 2026-12-18 (قرار محمد): مخرجات بناء Flutter web مش كود مكتوب بإيد. الاستثناء للتلات جذور بس،
  # وأي .sh/.py/.cjs/.mjs في أي مسار متجاهل يوقف الرفعة حتى جوه الجذور — دي مش بتطلع من build أبدًا.
  IGN_ALL=$(g ls-files --others --ignored --exclude-standard 2>/dev/null | grep -v '^node_modules/')
  IGN_CODE=$(printf '%s\n' "$IGN_ALL" | grep -E '\.(js|cjs|mjs|sh|py)$' | awk '/(\.sh|\.py|\.cjs|\.mjs)$/ {print; next} { if ($0 !~ /^(public\/apps\/|public\/app\/|app-private\/)/) print }' | head -20)
  if [ -z "$IGN_CODE" ]; then
    ok C04b NO_IGNORED_CODE "مفيش كود جوه مسار مستثنى (public/apps/ و public/app/ و app-private/ بناءات بس)"
  else
    bad C04b NO_IGNORED_CODE "كود في مسار مستثنى ومش في git: $(printf '%s\n' "$IGN_CODE" | tr '\n' ' ')"
  fi

  # C05 مفيش حذف متسجل ولسه ما اتعتمدش
  PEND=$(g status --porcelain 2>/dev/null | grep -E '^( D|D )' | head -20)
  if [ -z "$PEND" ]; then
    ok C05 NO_PENDING_DELETE "مفيش ملف محذوف من السيرفر ولسه متسجل"
  else
    bad C05 NO_PENDING_DELETE "$(printf '%s\n' "$PEND" | wc -l | tr -d ' ') حذف معلّق: $(printf '%s\n' "$PEND" | awk '{print $2}' | tr '\n' ' ')"
  fi

  # C06 الهدف منشور على الريموت قبل الرفعة (مش كوميت محلي اتعمل بعد الرفعة)
  if g fetch -q --prune "$REMOTE" "+refs/heads/$BRANCH:refs/remotes/$REMOTE/$BRANCH" 2>/dev/null; then
    ok C06 REMOTE_FETCH "fetch $REMOTE/$BRANCH تمام"
    TIP=$(g rev-parse "refs/remotes/$REMOTE/$BRANCH" 2>/dev/null)
    if [ -n "$TARGET" ]; then
      if [ "$TIP" = "$TARGET" ]; then
        ok C07 TARGET_IS_TIP "الهدف = رأس $BRANCH المنشور"
      else
        bad C07 TARGET_IS_TIP "الهدف ${TARGET:0:7} مش رأس $BRANCH (الرأس ${TIP:0:7})، ارفع الكوميت الأول"
      fi
      if g cat-file -e "$TARGET^{commit}" 2>/dev/null && g merge-base --is-ancestor "$TARGET" "refs/remotes/$REMOTE/$BRANCH" 2>/dev/null; then
        ok C08 TARGET_ON_REMOTE "الكوميت موجود على $REMOTE/$BRANCH"
      else
        bad C08 TARGET_ON_REMOTE "الكوميت ${TARGET:0:7} مش موجود على الريموت: كوميت محلي مش مصدر رفع"
      fi
    else
      bad C07 TARGET_IS_TIP "مفيش هدف محدد: bash scripts/release.sh deploy $APP <sha>"
      bad C08 TARGET_ON_REMOTE "مفيش هدف محدد"
    fi
  else
    bad C06 REMOTE_FETCH "مش قادر أجيب $REMOTE/$BRANCH: مفيش دليل على إن الهدف منشور"
    bad C07 TARGET_IS_TIP "متوقف على C06"
    bad C08 TARGET_ON_REMOTE "متوقف على C06"
  fi

  # C09 فحص الصيغة لكل ملف .js متغير
  if [ -n "$TARGET" ] && [ -n "$PREV" ]; then
    CHK=$(mktemp -d); SYNFAIL=""
    for f in $(g diff --name-only "$PREV" "$TARGET" -- . 2>/dev/null); do
      case "$f" in
        *.js|*.cjs)
          g show "$TARGET:$f" > "$CHK/x.js" 2>/dev/null || { SYNFAIL="$SYNFAIL $f(استخراج)"; continue; }
          "$NODE" --check "$CHK/x.js" >/dev/null 2>&1 || SYNFAIL="$SYNFAIL $f"
          ;;
      esac
    done
    rm -rf "$CHK"
    if [ -z "$SYNFAIL" ]; then ok C09 SYNTAX "كل ملفات .js المتغيرة سليمة"; else bad C09 SYNTAX "ملفات بصيغة غلط:$SYNFAIL"; fi
  else
    bad C09 SYNTAX "مفيش هدف/نسخة سابقة أفحص بينهم"
  fi

  # C10 كل require نسبي على القرص ليه ملف
  if [ -f "$LIVE/ops/preflight-requires.js" ]; then
    OUT=$("$NODE" "$LIVE/ops/preflight-requires.js" "$LIVE" 2>&1); RC=$?
    if [ $RC -eq 0 ]; then ok C10 REQUIRES "$(printf '%s\n' "$OUT" | grep -o 'missing=[0-9]*')"; else
      bad C10 REQUIRES "require ناقص: $(printf '%s\n' "$OUT" | grep MISSING | head -8 | tr '\n' ' ')"; fi
  else
    bad C10 REQUIRES "ops/preflight-requires.js مش موجود: مفيش فحص require"
  fi

  # C11 نسخة العملية الشغالة = نسخة الملفات على القرص (قبل أي لمس)
  V_DISK=$(asset_version "$LIVE"); V_LIVE=$(live_version)
  if [ -n "$V_DISK" ] && [ "$V_DISK" = "$V_LIVE" ]; then
    ok C11 RUNNING_MATCHES_DISK "النسخة الشغالة $V_LIVE = ملفات القرص"
  else
    bad C11 RUNNING_MATCHES_DISK "الشغال=${V_LIVE:-مفيش رد} القرص=${V_DISK:-فشل الحساب}: العملية مش على نفس الملفات"
  fi

  # C12 بوابة التيست: مفيش رفعة لداشبورد من غير تيست ناجح على نفس الكوميت
  if [ "$APP" = "dashboard" ]; then
    S="$STAMPDIR/test-ok-$TARGET"
    if [ -n "$TARGET" ] && [ -f "$S" ]; then
      AGE=$(( $(date +%s) - $(stat -c %Y "$S") ))
      if [ "$AGE" -le "$TEST_STAMP_MAX_AGE" ]; then
        ok C12 TEST_PASSED "تيست ناجح على ${TARGET:0:7} قبل $((AGE/60)) دقيقة"
      else
        bad C12 TEST_PASSED "ختم التيست أقدم من $((TEST_STAMP_MAX_AGE/3600)) ساعة: أعد التيست"
      fi
    else
      bad C12 TEST_PASSED "مفيش ختم تيست للكوميت ${TARGET:-<مفيش هدف>}: شغّل deploy test الأول"
    fi
  else
    ok C12 TEST_PASSED "التطبيق تيست: الاختبارات بتتشغل بعد الرفع"
  fi

  # C13 نسخة احتياطية حديثة لو الرفعة بتلمس قاعدة البيانات
  if [ -n "$TARGET" ] && [ -n "$PREV" ] && g diff --name-only "$PREV" "$TARGET" -- . 2>/dev/null | grep -qE '(^db\.js$|schema|\.sql$|db-)'; then
    NEWEST=$(find "$HOME/private-backups-diziel" -type f \( -name '*.db' -o -name '*.tgz' -o -name '*.zip' \) -newermt '-24 hours' 2>/dev/null | head -1)
    if [ -n "$NEWEST" ]; then ok C13 BACKUP_FRESH "نسخة احتياطية خلال ٢٤ ساعة: $(basename "$NEWEST")"
    else bad C13 BACKUP_FRESH "الرفعة بتلمس قاعدة البيانات ومفيش نسخة احتياطية خلال ٢٤ ساعة"; fi
  else
    ok C13 BACKUP_FRESH "الرفعة مش بتلمس قاعدة البيانات"
  fi

  # C14 أداة الرفع نفسها موجودة
  if [ -x "$LIVE/ops-tools/deploy.sh" ] && [ -x "$RST" ]; then
    ok C14 DEPLOY_TOOLING "deploy.sh + restart-verified.sh موجودين"
  else
    bad C14 DEPLOY_TOOLING "ناقص: $([ -x "$LIVE/ops-tools/deploy.sh" ] || echo deploy.sh) $([ -x "$RST" ] || echo restart-verified.sh)"
  fi

  # C15 أداة الرفع تخص نفس التطبيق (deploy.sh مكتوب فيه مسار الداشبورد)
  DTOOL="${DZ_TEST_DEPLOY:-$LIVE/ops-tools/deploy.sh}"
  if [ "$APP" = "test" ] && grep -q 'dashboard\.diziel\.app' "$DTOOL" 2>/dev/null; then
    bad C15 DEPLOY_TOOL_MATCHES_APP "أداة الرفع دي بتاعة الداشبورد: حدد أداة التيست في DZ_TEST_DEPLOY"
  else
    ok C15 DEPLOY_TOOL_MATCHES_APP "أداة الرفع تخص $APP"
  fi

  echo "== RESULT $([ $FAILED -eq 0 ] && echo PASS || echo BLOCKED)"
  return $FAILED
}

# =====================================================================
#  verify — التحقق بعد الرفع: النسخة الشغالة هي الكوميت المطلوب
# =====================================================================
verify() {
  echo "== VERIFY app=$APP target=${TARGET:0:7}"
  FAILED=0

  # 2026-12-18: التيست ورا basic-auth (401 قبل الدخول) — 401 على الصفحات مش فشل، والـAPI هو الفحص الحقيقي
  for p in / /api/health /api/version; do
    C=$(curl -s -o /dev/null -m 15 -w '%{http_code}' "$URL$p" 2>/dev/null)
    if [ "$p" = "/" ] && [ "$APP" = "test" ] && [ "$C" = "401" ]; then
      ok V1 "PAGE$p" "401 (basic-auth على التيست)"
    else
      [ "$C" = "200" ] && ok V1 "PAGE$p" "200" || bad V1 "PAGE$p" "كود $C"
    fi
  done
  C=$(curl -s -o /dev/null -m 15 -w '%{http_code}' "$URL/staff/" 2>/dev/null)
  case "$C" in 200|301|302) ok V1 "PAGE/staff/" "$C";; 401) [ "$APP" = "test" ] && ok V1 "PAGE/staff/" "401 (basic-auth)" || bad V1 "PAGE/staff/" "كود 401";; *) bad V1 "PAGE/staff/" "كود $C";; esac

  D=$(cat "$DEPLOYED_SHA" 2>/dev/null)
  [ "$D" = "$TARGET" ] && ok V2 DEPLOYED_SHA "${D:0:7}" || bad V2 DEPLOYED_SHA "الملف بيقول ${D:-فاضي} والمطلوب ${TARGET:0:7}"

  if g diff --quiet "$TARGET" -- . 2>/dev/null; then ok V3 TREE_EQ_COMMIT "الشجرة = الكوميت"
  else bad V3 TREE_EQ_COMMIT "فرق: $(g diff --name-only "$TARGET" -- . 2>/dev/null | head -10 | tr '\n' ' ')"; fi

  V_DISK=$(asset_version "$LIVE"); V_LIVE=$(live_version)
  [ -n "$V_DISK" ] && [ "$V_DISK" = "$V_LIVE" ] && ok V4 VERSION_EQ "الشغال $V_LIVE = الكوميت" || bad V4 VERSION_EQ "الشغال=${V_LIVE:-مفيش رد} الكوميت=${V_DISK:-فشل}"

  if [ -n "${SLOG_LINES:-}" ]; then
    NOWL=$(wc -l < "$SLOG" 2>/dev/null || echo 0)
    LAST=$(tail -1 "$SLOG" 2>/dev/null | sed -n 's/.*"at":"\([^"]*\)".*/\1/p')
    if [ "${NOWL:-0}" -gt "${SLOG_LINES:-0}" ] && [ -n "$LAST" ]; then
      ok V5 RESTARTED "إقلاع جديد $LAST"
    else
      bad V5 RESTARTED "مفيش سطر إقلاع جديد في startup.log (قبل=$SLOG_LINES بعد=${NOWL:-0})"
    fi
  elif [ "$CMD" = "verify" ]; then
    ok V5 RESTARTED "مفيش خط أساس في التشغيل المنفصل: الفحص الكامل بيحصل جوه deploy"
  else
    bad V5 RESTARTED "مفيش خط أساس للإقلاع"
  fi

  # V6 شروط البوليصة مش فاضية: لو فاضية الطباعة بترجع لكتالوج ثابت، والطباعة المفروض تقف
  if [ -f "$DBFILE" ]; then
    WT=$("$NODE" -e '
const {DatabaseSync}=require("node:sqlite");
try{const d=new DatabaseSync(process.argv[1],{readOnly:true});
const r=d.prepare("SELECT v FROM settings WHERE k=?").get("waybill_terms");d.close();
process.stdout.write(String((r&&r.v)||"").trim().length?"OK":"EMPTY");}catch(e){process.stdout.write("ERR");}
' "$DBFILE" 2>/dev/null)
    case "$WT" in
      OK)    ok V6 WAYBILL_TERMS "waybill_terms مليان: الطباعة بتطبع الشروط المعتمدة" ;;
      EMPTY) bad V6 WAYBILL_TERMS "waybill_terms فاضي: الطباعة هتطبع كتالوج ثابت بدل الشروط، لازم يوقف ويتعبى" ;;
      *)     bad V6 WAYBILL_TERMS "مش قادر أقرا waybill_terms من $DBFILE" ;;
    esac
  else
    bad V6 WAYBILL_TERMS "مفيش قاعدة بيانات على $DBFILE: مش قادر أتحقق من شروط البوليصة"
  fi

  echo "== VERIFY $([ $FAILED -eq 0 ] && echo PASS || echo FAIL)"
  return $FAILED
}

# =====================================================================
#  rollback — رجوع لكوميت منشور قبل كده
# =====================================================================
rollback() {
  echo "== ROLLBACK app=$APP to=${TARGET:0:7}"
  g cat-file -e "$TARGET^{commit}" 2>/dev/null || { echo "ROLLBACK_FAIL: الكوميت مش موجود في الشجرة"; exit 1; }
  g merge-base --is-ancestor "$TARGET" "refs/remotes/$REMOTE/$BRANCH" 2>/dev/null || { echo "ROLLBACK_FAIL: الكوميت مش على الريموت"; exit 1; }
  g checkout -f "$TARGET" -- . || { echo "ROLLBACK_FAIL: checkout"; exit 1; }
  # 2026-12-18: الرجوع بيحصل بعد رفعة بدقايق — حارس الـ600 ثانية بيمنع الريستارت، والرجوع أهم من الحارس
  bash "$RST" "$RSAPP" --force "rollback بعد فشل تحقق الرفعة" || { echo "ROLLBACK_FAIL: restart"; exit 1; }
  echo "$TARGET" > "$DEPLOYED_SHA"   # المؤشر يتكتب بعد نجاح الريستارت بس
  SLOG_LINES=0
  verify || { echo "ROLLBACK_VERIFY_FAIL"; exit 1; }
  log "ROLLBACK_OK app=$APP commit=$TARGET"
  echo "ROLLBACK_OK ${TARGET:0:7}"
}

# =====================================================================
#  deploy — البوابة ثم الرفعة ثم التحقق، ورجوع تلقائي لو التحقق فشل
# =====================================================================
deploy() {
  [ -n "$TARGET" ] || { echo "استخدام: bash scripts/release.sh deploy $APP <sha>"; exit 2; }

  SLOG_LINES=$(wc -l < "$SLOG" 2>/dev/null || echo 0)
  PREV=$(cat "$DEPLOYED_SHA" 2>/dev/null)

  preflight || { echo "DEPLOY_BLOCKED — الرفعة اتمنعت، مفيش أي لمس للشجرة"; log "DEPLOY_BLOCKED app=$APP target=$TARGET"; exit 1; }

  if [ "$PREV" = "$TARGET" ]; then echo "NOTHING_TO_DO: ${TARGET:0:7} هو المنشور حاليًا"; exit 3; fi

  echo "== DEPLOY $APP ${PREV:0:7} -> ${TARGET:0:7}"
  DTOOL="${DZ_TEST_DEPLOY:-$LIVE/ops-tools/deploy.sh}"
  if ! bash "$DTOOL"; then
    echo "DEPLOY_FAILED — أداة الرفع رجعت بفشل، الشجرة زي ما هي أو رجعت لوحدها"
    log "DEPLOY_FAILED app=$APP target=$TARGET prev=$PREV"
    exit 1
  fi

  if verify; then
    if [ "$APP" = "test" ]; then
      echo "== TESTS $LIVE/test/run-all.js"
      if ! ( cd "$LIVE" && "$NODE" test/run-all.js ); then
        echo "TESTS_FAILED — مفيش ختم تيست، والداشبورد مش هتقدر تنشر الكوميت ده"
        log "TESTS_FAILED commit=$TARGET"
        exit 1
      fi
      mkdir -p "$STAMPDIR"
      printf '%s %s\n' "$TARGET" "$(date -u +%FT%TZ)" > "$STAMPDIR/test-ok-$TARGET"
      echo "TEST_STAMP $STAMPDIR/test-ok-$TARGET"
    fi
    log "DEPLOY_OK app=$APP commit=$TARGET prev=$PREV"
    echo "DEPLOY_OK ${TARGET:0:7}"
    echo "سطر السجل (يتضاف في الكوميت اللي بعده):"
    printf '| %s | %s | %s | %s |\n' "$(TZ=Africa/Cairo date '+%Y-%m-%d %H:%M')" "${TARGET:0:7}" "$(live_version)" "${WHAT:-<اكتب اللي اتنشر>}"
    exit 0
  fi

  echo "VERIFY_FAILED — رجوع تلقائي لـ ${PREV:0:7}"
  log "DEPLOY_VERIFY_FAIL app=$APP target=$TARGET prev=$PREV"
  TARGET="$PREV"; SLOG_LINES=$(wc -l < "$SLOG" 2>/dev/null || echo 0)
  rollback
  echo "DEPLOY_ROLLED_BACK ${PREV:0:7}"
  exit 1
}

case "$CMD" in
  preflight) preflight; exit $? ;;
  verify)    SLOG_LINES="${SLOG_LINES:-}" ; verify; exit $? ;;
  rollback)  [ -n "$TARGET" ] || { echo "استخدام: rollback $APP <sha>"; exit 2; }; rollback; exit $? ;;
  deploy)    deploy ;;
  *) echo "UNKNOWN_COMMAND $CMD (preflight|deploy|verify|rollback)"; exit 2 ;;
esac
