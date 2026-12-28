'use strict';
// test/g4-UJ-CS-SCORECARD.test.js — التقييم نهائي، ورقمين منفصلين للطرف:
//   تقييم النجوم (١–٥) ورقم الالتزام بالميعاد — مفيش درجة مركّبة.
const path = require('node:path');
const { ROOT, ok, done } = require('./_g4');
const CS = require(path.join(ROOT, 'csdesk'));
// قاعدة وهمية بترد على استعلامين بس: تقييمات الطرف + عدّاد النقلات
const fake = {
  db: {
    prepare(sql) {
      if (/trip_ratings/.test(sql)) return { all: () => [{ stars: 5, operation: 'OP-1', created_at: '2026-12-20' }, { stars: 4, operation: 'OP-2', created_at: '2026-12-21' }, { stars: 4, operation: 'OP-3', created_at: '2026-12-22' }], get: () => null };
      if (/COUNT\(\*\) n/.test(sql)) return { get: () => ({ n: 10, ok: 8 }), all: () => [] };
      return { all: () => [], get: () => null };
    },
  },
  getSettings: () => ({ kpi: { satisfaction_target: 4 } }), setSetting: () => { }, noTest: () => '',
};
CS.setDb(fake);
const sc = CS.scorecard('CL-1', 'client');
ok(sc && sc.rating && sc.rating.avg === 4.33, 'UJ-CS-SCORECARD · رقم التقييم = متوسط آخر ٢٠ تقييم', sc && sc.rating);
ok(sc && sc.rating.n === 3 && sc.rating.window === 20, 'UJ-CS-SCORECARD · عدد التقييمات ومدى النافذة', sc && sc.rating.n);
ok(sc && sc.on_time && sc.on_time.pct === 80, 'UJ-CS-SCORECARD · رقم الالتزام بالميعاد منفصل', sc && sc.on_time);
ok(sc && sc.on_time.delivered === 10 && sc.on_time.on_time === 8, 'UJ-CS-SCORECARD · الالتزام: ٨ من ١٠');
const top = Object.keys(sc || {});
ok(!top.some((k) => /score|grade|total|overall/i.test(k)), 'UJ-CS-SCORECARD · مفيش درجة مركّبة (score/total/grade)', top);
done('UJ-CS-SCORECARD');
