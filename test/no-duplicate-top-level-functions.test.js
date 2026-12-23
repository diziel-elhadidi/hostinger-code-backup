'use strict';
// ============================================================================
// test/no-duplicate-top-level-functions.test.js
// DUPLICATE-FUNCTION-DEFINITIONS — دالة معرّفة مرتين على المستوى الأعلى في نفس الملف:
//   الثانية بتلغي الأولى بصمت، فالكود الميت بيفضل في الملف ومحدش عارف إنه ميت.
//   الشغل ده كشف: custodyAckCard (app.js) · _sgPeerIp و _sgDrillLocal (server.js).
//   ملاحظة مهمة: الدوال المتعرّفة **جوه** دوال تانية (refresh/draw/load/render/paint) مش تكرار —
//   دول مساعدين محليين في سكوبات مختلفة، والتيست ده بيفلترهم بالمسافة البادئة.
//   node test/no-duplicate-top-level-functions.test.js
// ============================================================================
const fs = require('node:fs'); const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };
const ROOT = path.join(__dirname, '..');
const FILES = ['public/app.js', 'server.js', 'db.js', 'portal.js', 'driver.js', 'stages.js', 'custodyack.js', 'tripdiversion.js'];

function dups(file) {
  const src = fs.readFileSync(path.join(ROOT, file), 'utf8').split('\n');
  const seen = new Map(); const out = [];
  src.forEach((l, i) => {
    const m = l.match(/^(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(/);   // عمود صفر = المستوى الأعلى بس
    if (!m) return;
    const n = m[1];
    if (seen.has(n)) out.push(n + ' (' + seen.get(n) + ' و' + (i + 1) + ')'); else seen.set(n, i + 1);
  });
  return out;
}

for (const f of FILES) {
  if (!fs.existsSync(path.join(ROOT, f))) continue;
  const d = dups(f);
  ok(d.length === 0, 'مفيش دالة معرّفة مرتين على المستوى الأعلى: ' + f, d.join(' · '));
}

// والثلاثة اللي اتصلحوا تحديدًا
const APP = fs.readFileSync(path.join(ROOT, 'public/app.js'), 'utf8');
const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
ok((APP.match(/^function custodyAckCard\(/gm) || []).length === 1, 'custodyAckCard معرّفة مرة واحدة في app.js');
ok((SRV.match(/^function _sgPeerIp\(/gm) || []).length === 1, '_sgPeerIp معرّفة مرة واحدة في server.js');
ok((SRV.match(/^function _sgDrillLocal\(/gm) || []).length === 1, '_sgDrillLocal معرّفة مرة واحدة في server.js');
// والدوال المحلية مش بتتحسب تكرار
const localHelpers = (APP.match(/^\s+(?:async\s+)?function\s+refresh\s*\(/gm) || []).length;
ok(localHelpers > 0, 'الدوال المحلية (refresh) لسه موجودة ومش بتتحسب تكرار', String(localHelpers));

console.log(fail ? '\nFAILED ' + fail : '\nOK — ' + pass + ' فحص: مفيش دالة معرّفة مرتين على المستوى الأعلى');
process.exit(fail ? 1 : 0);
