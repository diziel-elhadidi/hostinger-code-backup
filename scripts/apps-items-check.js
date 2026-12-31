'use strict';
// ============================================================================
// scripts/apps-items-check.js — APPS-REPO-NO-ACCESS
//   بنود التطبيقات (Flutter) في الشيت مش قابلة للفحص لأن شجرة التطبيقات في ريبو
//   منفصل (diziel-elhadidi/diziel-apps) والتوكن الحالي مالوش وصول عليه.
//   السكربت ده بيحوّل الحالة دي من «مش قابلة للفحص» لحاجة قابلة للتشغيل في لحظة
//   ما الوصول يتفتح: بياخد APPS_DIR (أو APPS_REF داخل الريبو) وبيشغّل كل تيست
//   تطبيق موجود، وبيطبع لكل بند PASS / FAIL / BLOCKED بسبب مكتوب.
//
//   التشغيل:
//     APPS_DIR=/workspace/apps node scripts/apps-items-check.js
//     APPS_DIR=/workspace/apps APPS_REF=<sha> node scripts/apps-items-check.js
//     node scripts/apps-items-check.js --json
//   بدون شجرة تطبيقات: كل بند بيطلع BLOCKED مع السبب — مش فشل ومش نجاح.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const APPS = process.env.APPS_DIR || '/workspace/apps';
const REF = process.env.APPS_REF || '';
const JSON_OUT = process.argv.includes('--json');

// البنود اللي بتتحقق من كود التطبيقات — كل بند واسم التيست اللي بيقيسه
const ITEMS = [
  { item: 'APP-CLIENT-SIGNUP-CLIENT-CLASS', test: 'g4-APP-CLIENT-SIGNUP-CLIENT-CLASS.test.js', needs: 'packages/diziel_core/lib/src/api/http_auth_repository.dart' },
  { item: 'APP-SUPPLIER-SIGNUP-SUPPLIER-CLASS', test: 'g4-APP-SUPPLIER-SIGNUP-SUPPLIER-CLASS.test.js', needs: 'packages/diziel_core/lib/src/api/http_auth_repository.dart' },
  { item: 'APP-SIGNUP-KIND-FIELDS', test: 'JOIN-PER-KIND-FIELDS.test.js', needs: 'packages/diziel_core/lib/src/api/http_auth_repository.dart' },
  { item: 'APP-DRIVER-SOS', test: 'g4-SIGNUP-SUPPLIER-JOIN-CRASH.test.js', needs: 'apps/driver' },
];

function treeState() {
  if (REF) return { ok: true, how: 'APPS_REF=' + REF };
  try {
    const st = fs.statSync(APPS);
    if (!st.isDirectory()) return { ok: false, why: 'APPS_DIR مش مجلد: ' + APPS };
    return { ok: true, how: 'APPS_DIR=' + APPS };
  } catch (e) {
    return { ok: false, why: 'شجرة التطبيقات مش محمّلة محليًا: ' + APPS + ' — الريبو diziel-elhadidi/diziel-apps بيتقرا بالتكامل (tools github get-file-content) لكن مفيش نسخة على القرص للتشغيل' };
  }
}

const tree = treeState();
const rows = ITEMS.map((it) => {
  const testPath = path.join(ROOT, 'test', it.test);
  if (!fs.existsSync(testPath)) return { item: it.item, status: 'BLOCKED', why: 'التيست نفسه مش موجود في الريبو: test/' + it.test };
  if (!tree.ok) return { item: it.item, status: 'BLOCKED', why: tree.why };
  const r = spawnSync(process.execPath, [testPath], { encoding: 'utf8', env: Object.assign({}, process.env, { APPS_DIR: APPS, APPS_REF: REF }), timeout: 180000 });
  const out = String((r.stdout || '') + (r.stderr || ''));
  if (/APP_TREE_MISSING/.test(out)) return { item: it.item, status: 'BLOCKED', why: 'التيست محتاج ملف في شجرة التطبيقات مش موجود: ' + it.needs };
  return { item: it.item, status: r.status === 0 ? 'PASS' : 'FAIL', why: r.status === 0 ? '' : (out.split('\n').filter((l) => /^(x|✗|FAIL)/.test(l.trim())).slice(0, 2).join(' · ') || ('exit ' + r.status)) };
});

const summary = rows.reduce((a, r) => { a[r.status] = (a[r.status] || 0) + 1; return a; }, {});
if (JSON_OUT) {
  console.log(JSON.stringify({ tree: tree.how || null, blocked_reason: tree.ok ? null : tree.why, rows, summary }, null, 1));
} else {
  console.log('APPS-ITEMS-CHECK — ' + (tree.ok ? 'شجرة التطبيقات موجودة (' + tree.how + ')' : 'مفيش شجرة تطبيقات'));
  if (!tree.ok) console.log('  السبب: ' + tree.why);
  for (const r of rows) console.log('  ' + r.status.padEnd(7) + ' ' + r.item + (r.why ? ' — ' + r.why : ''));
  console.log('  الإجمالي: PASS ' + (summary.PASS || 0) + ' · FAIL ' + (summary.FAIL || 0) + ' · BLOCKED ' + (summary.BLOCKED || 0));
}
process.exit((summary.FAIL || 0) ? 1 : 0);
