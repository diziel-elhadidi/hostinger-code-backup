#!/bin/bash
# بعد أي نشر لتطبيقات Flutter: بيحط بصمة إصدار على flutter_bootstrap.js و index.html
# عشان الحافة (edge) ما تخدمش نسخة قديمة من main.dart.js
cd $(dirname $0)/../public/app || exit 1
TS=$(date +%s)
for a in partner client staff; do
  [ -d $a ] || continue
  sed -i "s|main\.dart\.js?v=[0-9]*|main.dart.js|g; s|main\.dart\.js|main.dart.js?v=$TS|g" $a/flutter_bootstrap.js
  sed -i "s|flutter_bootstrap\.js?v=[0-9]*|flutter_bootstrap.js|g; s|flutter_bootstrap\.js|flutter_bootstrap.js?v=$TS|g" $a/index.html
done
echo "stamped $TS"
