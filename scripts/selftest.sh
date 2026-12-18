#!/bin/bash
# harness: شجرة وهمية فيها نفس أنواع العيوب الموجودة على السيرفر النهاردة،
# بيشغّل scripts/release.sh عليها. الغرض: إثبات إن البوابة بتمنع بكود غير صفر،
# وإن التحقق بعد الرفع بيكشف العملية القديمة ويرجع لوحده.
# ده اختبار منطق البوابة، مش تحقق على السيرفر الحي.
set -u
R=/tmp/rt
rm -rf $R; mkdir -p $R/bin $R/base/hbuilds $R/base/ops-data $R/logs $R/stamps

cat > $R/bin/curl <<'EOF'
#!/bin/bash
for a in "$@"; do case "$a" in -w) printf '200'; exit 0;; esac; done
cat /tmp/rt/v.txt 2>/dev/null || echo '{"v":""}'
EOF
chmod +x $R/bin/curl
export PATH=$R/bin:$PATH

ver() {  # $1=dir  -> يكتب {"v":...} في /tmp/rt/v.txt بنفس معادلة assetV()
node -e '
const fs=require("fs"),path=require("path"),crypto=require("crypto");
const ROOT=process.argv[1];
const h=(rel)=>{try{return crypto.createHash("sha1").update(fs.readFileSync(path.join(ROOT,rel))).digest("hex")}catch(e){return null}};
let v=null;
try{const m=JSON.parse(fs.readFileSync(path.join(ROOT,"release-files.json"),"utf8"));const hs=m.hashes||{};const f=Object.keys(hs).sort();
 if(f.length)v=crypto.createHash("sha1").update(f.map(x=>x+":"+(h(x)||hs[x]||"")).join("|")).digest("hex").slice(0,10);}catch(e){}
if(!v)v=crypto.createHash("sha1").update(["app.js","style.css","sw.js"].map(n=>h(path.join("public",n))||"").join("|")).digest("hex").slice(0,10);
console.log(JSON.stringify({v}));
' "$1" > $R/v.txt
}

git init -q --bare $R/remote.git
git clone -q $R/remote.git $R/work 2>/dev/null
cd $R/work
git config user.email t@t; git config user.name t
mkdir -p public ops ops-tools scripts
echo '{"hashes":{"public/app.js":"x","server.js":"y"}}' > release-files.json
printf 'const a=1;\n' > public/app.js
printf "'use strict';\n" > server.js
SELFTEST_REPO="$(cd "$(dirname "$0")/.." && pwd)"   # 2026-12-18: بدل المسارات المحلية — الهارنس بياخد البوابة من الشجرة اللي هو جواها
cp "$SELFTEST_REPO/scripts/release.sh" scripts/release.sh
cp "$SELFTEST_REPO/ops/preflight-requires.js" ops/preflight-requires.js
# أداة رفع وهمية بتقلد ops-tools/deploy.sh: checkout + مؤشر نشر + سطر إقلاع + نسخة العملية
cat > ops-tools/deploy.sh <<'EOF'
#!/bin/bash
T=$(git -C "$DZ_LIVE" rev-parse "refs/remotes/bk/$DZ_BRANCH")
git -C "$DZ_LIVE" checkout -f "$T" -- . || exit 1
echo "$T" > "$DZ_BASE/hbuilds/.deployed_sha"
printf '{"at":"%s"}\n' "$(date -u +%FT%TZ)" >> "$DZ_BASE/ops-data/startup.log"
[ "${STALE:-0}" = "1" ] && exit 0
node -e '
const fs=require("fs"),path=require("path"),crypto=require("crypto");
const ROOT=process.argv[1];
const h=(rel)=>{try{return crypto.createHash("sha1").update(fs.readFileSync(path.join(ROOT,rel))).digest("hex")}catch(e){return null}};
let v=null;
try{const m=JSON.parse(fs.readFileSync(path.join(ROOT,"release-files.json"),"utf8"));const hs=m.hashes||{};const f=Object.keys(hs).sort();
 if(f.length)v=crypto.createHash("sha1").update(f.map(x=>x+":"+(h(x)||hs[x]||"")).join("|")).digest("hex").slice(0,10);}catch(e){}
if(!v)v=crypto.createHash("sha1").update(["app.js","style.css","sw.js"].map(n=>h(path.join("public",n))||"").join("|")).digest("hex").slice(0,10);
console.log(JSON.stringify({v}));
' "$DZ_LIVE" > /tmp/rt/v.txt
EOF
chmod +x ops-tools/deploy.sh
git add -A; git commit -qm "A"; git branch -M snapshot-dashboard-20261214
git remote add bk $R/remote.git; git push -q bk snapshot-dashboard-20261214
A=$(git rev-parse HEAD)
echo "$A" > $R/base/hbuilds/.deployed_sha
echo '{"at":"2026-12-18T00:00:00Z"}' > $R/base/ops-data/startup.log
git clone -q -b snapshot-dashboard-20261214 $R/remote.git $R/dev
git -C $R/dev config user.email t@t; git -C $R/dev config user.name t

cat > $R/bin/restart.sh <<'EOF'
#!/bin/bash
printf '{"at":"%s"}\n' "$(date -u +%FT%TZ)" >> "$DZ_BASE/ops-data/startup.log"
node -e '
const fs=require("fs"),path=require("path"),crypto=require("crypto");
const ROOT=process.argv[1];
const h=(rel)=>{try{return crypto.createHash("sha1").update(fs.readFileSync(path.join(ROOT,rel))).digest("hex")}catch(e){return null}};
let v=null;
try{const m=JSON.parse(fs.readFileSync(path.join(ROOT,"release-files.json"),"utf8"));const hs=m.hashes||{};const f=Object.keys(hs).sort();
 if(f.length)v=crypto.createHash("sha1").update(f.map(x=>x+":"+(h(x)||hs[x]||"")).join("|")).digest("hex").slice(0,10);}catch(e){}
if(!v)v=crypto.createHash("sha1").update(["app.js","style.css","sw.js"].map(n=>h(path.join("public",n))||"").join("|")).digest("hex").slice(0,10);
console.log(JSON.stringify({v}));
' "$DZ_LIVE" > /tmp/rt/v.txt
EOF
chmod +x $R/bin/restart.sh

export DZ_BASE=$R/base DZ_LIVE=$R/work DZ_URL=https://dashboard.diziel.app DZ_STAMP_DIR=$R/stamps \
       DZ_DEPLOY_LOG=$R/logs/deploy.log DZ_RESTART=$R/bin/restart.sh \
       DZ_NODE=node DZ_REMOTE=bk DZ_BRANCH=snapshot-dashboard-20261214
ver $R/work

echo "########## ١: عيوب النهاردة (ملف خارج git + حذف معلّق + كوميت مش مرفوع) ##########"
printf 'module.exports=1;\n' > $R/work/owner-recovery.js     # ملف على السيرفر مش في git
rm $R/work/public/app.js                                     # حذف لسه ما اتعتمدش
git -C $R/work add -A; git -C $R/work commit -qm "تسجيل اللي على السيرفر بعد الرفعة"
bash $R/work/scripts/release.sh preflight dashboard; echo "EXIT=$?"

echo; echo "########## ٢: شجرة نظيفة، هدف منشور، تيست ناجح ##########"
git -C $R/work reset -q --hard $A; git -C $R/work clean -qfd
printf 'const a=2;\n' > $R/dev/public/app.js
git -C $R/dev add -A; git -C $R/dev commit -qm "بند C"; git -C $R/dev push -q origin HEAD:snapshot-dashboard-20261214
C=$(git -C $R/dev rev-parse HEAD)
git -C $R/work fetch -q bk; git -C $R/work reset -q --hard refs/remotes/bk/snapshot-dashboard-20261214
echo "$C" > $R/base/hbuilds/.deployed_sha
ver $R/work
printf 'const a=2; // D\n' > $R/dev/server.js
git -C $R/dev add -A; git -C $R/dev commit -qm "بند D"; git -C $R/dev push -q origin HEAD:snapshot-dashboard-20261214
D=$(git -C $R/dev rev-parse HEAD)
touch $R/stamps/test-ok-$D
bash $R/work/scripts/release.sh preflight dashboard "$D"; echo "EXIT=$?"

echo; echo "########## ٣: رفعة سليمة ##########"
bash $R/work/scripts/release.sh deploy dashboard "$D"; echo "EXIT=$?"
echo "DEPLOYED_NOW=$(cut -c1-7 $R/base/hbuilds/.deployed_sha)  TARGET=$(echo $D | cut -c1-7)"

echo; echo "########## ٤: الصفحة بترد بس العملية القديمة لسه شغالة ##########"
printf 'const a=3;\n' > $R/dev/public/app.js
git -C $R/dev add -A; git -C $R/dev commit -qm "بند F"; git -C $R/dev push -q origin HEAD:snapshot-dashboard-20261214
F=$(git -C $R/dev rev-parse HEAD)
touch $R/stamps/test-ok-$F
STALE=1 bash $R/work/scripts/release.sh deploy dashboard "$F"; echo "EXIT=$?"
echo "DEPLOYED_AFTER=$(cut -c1-7 $R/base/hbuilds/.deployed_sha)  EXPECTED_BACK_TO=$(echo $D | cut -c1-7)"
