'use strict';
// ops/payplan-backfill.js — ترحيل لمرة واحدة (قرار محمد 2026-12-21):
// كل نقلة شغالة وقت الترحيل (جاري التنفيذ / تم التحميل / في الطريق) تتعلّم grandfathered وتعدي من غير عربون.
// أي نقلة جديدة بعد الترحيل لازم عربونها ١٠٪ مسجل قبل ما تتحرك.
// التشغيل: node ops/payplan-backfill.js   (مابيتكررش — بيسجل payplan_backfill_done)
const path = require('node:path');
const D = require(path.join(__dirname, '..', 'db.js'));
const PP = require(path.join(__dirname, '..', 'payplan.js'));
const r = PP.migrate({ by: 'system:payplan-backfill' });
console.log(JSON.stringify(r));
