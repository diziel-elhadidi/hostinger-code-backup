'use strict';
// ARCHIVE-NAME-COLLISION — اسم الأرشيف بالدقيقة (dz-<يوم>-<ساعةدقيقة>) كان بيخلي نسختين
// في نفس الدقيقة يكتبوا على نفس الملف، فالأولى تضيع في السكوت.
// المطلوب: اسم فريد + حجز wx + حارس قراءة للتحذير + نسختين = ملفين بمحتوى سليم.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const ROOT = path.join(__dirname, '..');
const D = require('./_drill').mk('archcollision');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' :: ' + x : '')); } };
const sha = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');

(async () => {
  try {
    process.env.DATA_DIR = D;
    process.env.DZ_ARCHIVE_HOUR = '0';
    const SRC = path.join(D, 'app.db');
    const filesDir = path.join(D, 'files');
    fs.mkdirSync(filesDir, { recursive: true });
    fs.writeFileSync(path.join(filesDir, 'x.txt'), 'hello');
    const { DatabaseSync } = require('node:sqlite');
    const s = new DatabaseSync(SRC);
    s.exec("CREATE TABLE t (id INTEGER PRIMARY KEY, v TEXT); INSERT INTO t (v) VALUES ('a'),('b');");
    s.close();
    // مفتاح نسخة للدريل بس (زي daily-archive.test.js) — بيئة تيست مش سلوك منتج
    const BK = require(path.join(ROOT, 'bkkeypair'));
    if (!BK.activeKey()) {
      const { generateKeyPairSync } = require('node:crypto');
      const { publicKey } = generateKeyPairSync('rsa', { modulusLength: 3072 });
      BK.registerPublic('ci-drill', publicKey.export({ type: 'spki', format: 'pem' }), false);
      console.log('seeded backup keypair for the drill');
    }
    const A = require(path.join(ROOT, 'backuparchive'));
    const opts = { srcDb: SRC, srcFiles: filesDir, srcApps: path.join(D, 'no-apps-here') };

    const r1 = await A.build('test', opts);
    const r2 = await A.build('test', opts);   // نفس الدقيقة (وغالبًا نفس الثانية)

    ok('النسخة الأولى اتبنت', r1 && r1.ok === true, JSON.stringify(r1));
    ok('النسخة التانية اتبنت', r2 && r2.ok === true, JSON.stringify(r2));
    ok('الاسمين مختلفين', !!r1.name && !!r2.name && r1.name !== r2.name, r1.name + ' / ' + r2.name);
    ok('صيغة الاسم dz-YYYYMMDD-HHMM-<6hex>.dzbk', /^dz-\d{8}-\d{4}-[0-9a-f]{6}\.dzbk$/.test(String(r2.name || '')), String(r2.name));

    const p1 = path.join(A.DIR, r1.name), p2 = path.join(A.DIR, r2.name);
    ok('ملف النسخة الأولى موجود', fs.existsSync(p1), p1);
    ok('ملف النسخة التانية موجود', fs.existsSync(p2), p2);
    ok('بصمة الملف الأول = اللي رجع من build', fs.existsSync(p1) && sha(p1) === r1.sha256);
    ok('بصمة الملف التاني = اللي رجع من build', fs.existsSync(p2) && sha(p2) === r2.sha256);
    ok('محتوى النسختين مش واحد (مفيش واحدة داست على التانية)', r1.sha256 !== r2.sha256);
    ok('الملفين مش فاضيين', fs.existsSync(p1) && fs.existsSync(p2) && fs.statSync(p1).size > 0 && fs.statSync(p2).size > 0);

    const lat = JSON.parse(fs.readFileSync(path.join(A.DIR, 'latest.json'), 'utf8'));
    ok('latest.json على أحدث نسخة', lat.name === r2.name, lat.name + ' vs ' + r2.name);

    // حارس القراءة: نفس الدقيقة = تحذير
    const dup = A.scanDuplicates();
    ok('حارس القراءة شايف نسختين في نفس الدقيقة', dup.sameMinute.length === 1 && dup.sameMinute[0].length === 2, JSON.stringify(dup.sameMinute));
    ok('حارس القراءة مش بيعتبر المحتوى مكرر', dup.sameHash.length === 0, JSON.stringify(dup.sameHash));

    // لوحة تحقق: نسخة منسوخة بنفس البايتات = بصمة مكررة
    const st = A.stampOf(r2.name);
    const clone = `dz-${st.day}-${st.hm}-ffffff.dzbk`;
    fs.copyFileSync(p2, path.join(A.DIR, clone));
    const dup2 = A.scanDuplicates();
    ok('البصمة المكررة اتكشفت', dup2.sameHash.length === 1 && dup2.sameHash[0].length === 2, JSON.stringify(dup2.sameHash));
    ok('نفس الدقيقة بقوا ٣ ملفات', dup2.sameMinute.length === 1 && dup2.sameMinute[0].length === 3, JSON.stringify(dup2.sameMinute));
    fs.unlinkSync(path.join(A.DIR, clone));

    // ما نكسرش dailyTick: لسه شايف إن النهاردة ليه أرشيف
    const t = await A.dailyTick();
    ok('dailyTick لسه شايف أرشيف النهاردة (الصيغة الجديدة)', t.built === false && t.reason === 'exists', JSON.stringify(t));

    // الملفات ما بتتمسحش من prune وهي أقل من ٧
    const left = fs.readdirSync(A.DIR).filter((f) => /^dz-.*\.dzbk$/.test(f));
    ok('النسختين فضلوا على القرص', left.length === 2, JSON.stringify(left));

    // قرار main 2026-12-25: تصادم واحد = إشارة، اتنين في ٢٤ ساعة = كرون مكرر → تحذير ظاهر في /api/health
    const a0 = A.collisionAlert();
    ok('من غير تصادمات: مفيش تحذير', a0.alert === false && a0.count === 0, JSON.stringify(a0));
    const DD = require(path.join(ROOT, 'db'));
    const ins = (at) => DD.db.prepare('INSERT INTO audit(at,user,action,entity,code,detail,ip) VALUES(?,?,?,?,?,?,?)').run(at, 'النظام', 'backup_archive_name_collision', 'settings', 'x', null, null);
    ins(new Date(Date.now() - 60 * 1000).toISOString());
    const a1 = A.collisionAlert();
    ok('تصادم واحد: إشارة مش تحذير', a1.count === 1 && a1.alert === false, JSON.stringify(a1));
    ins(new Date(Date.now() - 2 * 60 * 1000).toISOString());
    const a2 = A.collisionAlert();
    ok('تصادمين في ٢٤ ساعة: تحذير ظاهر', a2.count === 2 && a2.alert === true, JSON.stringify(a2));
    ins(new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString());
    const a3 = A.collisionAlert();
    ok('تصادم أقدم من ٢٤ ساعة مش بيتحسب', a3.count === 2 && a3.alert === true, JSON.stringify(a3));

    // التحذير لازم يبان في /api/health نفسه، مش في التدقيق وبس
    try {
      const H = require(path.join(ROOT, 'health'));
      let body = null;
      H.serve({ req: { method: 'GET' }, url: new URL('http://x/api/health'), D: DD, PUB: ROOT, appDir: ROOT, staffOf: () => false, adminOf: () => false, send: (r, c, b) => { body = b; } });
      ok('التحذير ظاهر في /api/health', !!(body && body.archive_name_collisions && body.archive_name_collisions.alert === true && (body.reasons || []).some((x) => String(x).indexOf('archive_name_collision') === 0)), JSON.stringify(body && { ac: body.archive_name_collisions, reasons: body.reasons }));
    } catch (e) { ok('التحذير ظاهر في /api/health', false, 'ERR ' + (e && e.message)); }

    console.log('archive-name-collision: ' + pass + ' pass, ' + fail + ' fail');
    process.exit(fail ? 1 : 0);
  } catch (e) {
    console.log('SETUP_FAIL ' + (e && e.stack || e));
    process.exit(1);
  }
})();
