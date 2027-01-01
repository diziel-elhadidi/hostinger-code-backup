'use strict';
/* ============================================================================
   scripts/owner-room-sync.js — مزامنة غرفة المالك مع الشيت
   ----------------------------------------------------------------------------
   السيرفر مش بيدخل جوجل شيت بنفسه. المزامنة بتتم من برّه بمفتاح X-Sync-Key
   (نفس مفتاح تصدير الشيت: /api/sheet-key عند مدير النظام).

   أوامر:
     # ١) ارفع snapshot الشيت للسيرفر (الخطط/القرارات) — الملف شكله { rows: [...] }
     DZ_SYNC_KEY=… node scripts/owner-room-sync.js push --kind plans --file plans.json --base https://dashboard.diziel.app

     # ٢) اسحب طلبات القرارات المستنية الكتابة على الشيت
     DZ_SYNC_KEY=… node scripts/owner-room-sync.js outbox --base https://dashboard.diziel.app > outbox.json

     # ٣) أكّد إن الطلب اتكتب في الشيت (أو فشل)
     DZ_SYNC_KEY=… node scripts/owner-room-sync.js ack --id 12 --base https://dashboard.diziel.app
     DZ_SYNC_KEY=… node scripts/owner-room-sync.js ack --id 12 --error "الصف مش موجود"
   ========================================================================== */
const fs = require('node:fs');

function args(argv) {
  const o = { _: [] };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) { const k = a.slice(2); const v = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true; o[k] = v; }
    else o._.push(a);
  }
  return o;
}

const A = args(process.argv);
const BASE = String(A.base || process.env.DZ_BASE || 'http://127.0.0.1:3000').replace(/\/+$/, '');
const KEY = String(A.key || process.env.DZ_SYNC_KEY || '');
const cmd = A._[0];

function need(cond, msg) { if (!cond) { console.error('FAIL: ' + msg); process.exit(2); } }

async function call(method, path, body) {
  const r = await fetch(BASE + path, {
    method,
    headers: Object.assign({ 'X-Sync-Key': KEY }, body ? { 'Content-Type': 'application/json' } : {}),
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  let json = null; try { json = JSON.parse(text); } catch (e) { json = { raw: text }; }
  if (!r.ok) { console.error('HTTP ' + r.status + ': ' + text.slice(0, 400)); process.exit(1); }
  return json;
}

(async () => {
  need(KEY, 'مفتاح المزامنة مطلوب (DZ_SYNC_KEY أو --key)');
  if (cmd === 'push') {
    const kind = String(A.kind || 'plans');
    need(A.file, 'محتاج --file');
    const payload = JSON.parse(fs.readFileSync(String(A.file), 'utf8'));
    need(Array.isArray(payload.rows), 'الملف لازم يكون فيه rows[]');
    const body = {}; body[kind] = { rows: payload.rows, generated_at: payload.generated_at, source: payload.source };
    const out = await call('POST', '/api/owner-room/ingest', body);
    console.log(JSON.stringify(out));
  } else if (cmd === 'outbox') {
    const out = await call('GET', '/api/owner-room/outbox');
    console.log(JSON.stringify(out, null, 1));
  } else if (cmd === 'ack') {
    need(A.id, 'محتاج --id');
    const out = await call('POST', '/api/owner-room/outbox/' + encodeURIComponent(String(A.id)) + '/ack', A.error ? { error: String(A.error) } : {});
    console.log(JSON.stringify(out));
  } else {
    console.error('استخدم: push | outbox | ack');
    process.exit(2);
  }
})().catch((e) => { console.error('FAIL: ' + (e && e.message)); process.exit(1); });
