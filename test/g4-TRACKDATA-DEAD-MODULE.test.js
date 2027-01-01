'use strict';
// test/g4-TRACKDATA-DEAD-MODULE.test.js — كود ميت: trackdata.js كان موديول مش مستدعى من أي مكان
//   وله تيست ناجح بيوهم إن حجب اللوحة شغال. المطلوب: الملف وتيسته اتشالوا، والاسم مش مستدعى في أي مكان.
const fs = require('node:fs'), path = require('node:path');
const { ROOT, ok, done } = require('./_g4');
ok(!fs.existsSync(path.join(ROOT, 'trackdata.js')), 'TRACKDATA-DEAD-MODULE · trackdata.js اتشال');
ok(!fs.existsSync(path.join(ROOT, 'test', 'track-timeline-api-plate-hidden.test.js')), 'TRACKDATA-DEAD-MODULE · تيسته اتشال');
const hits = [];
const walk = (dir, depth) => {
  if (depth > 2) return;
  let ents = [];
  try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return; }
  for (const e of ents) {
    if (e.name === 'node_modules' || e.name === '.git' || e.name === 'app' || e.name.startsWith('.')) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) { walk(full, depth + 1); continue; }
    if (!/\.(js|cjs|mjs|json)$/.test(e.name)) continue;   // الوثائق (.md) مش استدعاء
    let t = '';
    try { t = fs.readFileSync(full, 'utf8'); } catch (x) { continue; }
    if (full === __filename) continue;
    if (/trackdata/.test(t)) hits.push(path.relative(ROOT, full));
  }
};
walk(ROOT, 0);
ok(hits.length === 0, 'TRACKDATA-DEAD-MODULE · الاسم مش مستدعى في أي ملف بعد الشيل', hits);
done('TRACKDATA-DEAD-MODULE');
