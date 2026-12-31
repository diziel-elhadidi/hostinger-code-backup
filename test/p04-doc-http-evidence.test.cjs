'use strict';
// P04 · DOC-HTTP-EVIDENCE-DEAD — `checkHttp` كانت معرّفة ومش بتتنادى، فكل دليل بستوره رابط HTTP
// كان بيفضل «لم يُفحص بعد» للأبد. القياس على المسار الحقيقي: نفتح شاشة التوثيق، وبعدها لازم
// الكاش يكون فيه نتيجة فعلية لكل رابط (200 ⇒ بيرد · 404 ⇒ المسار غير موجود)، مش «لم يُفحص».
const H = require('./_browserharness.js');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('  FAIL ' + l + (x ? '  [' + x + ']' : '')); } else { pass++; console.log('  ok   ' + l + (x ? '  [' + x + ']' : '')); } };

(async () => {
  const s = await H.start('p04docev');
  const DC = require('../doccenter');
  const HDR = { cookie: s.cookie, 'x-requested-with': 'app', accept: 'application/json' };
  const get = async (q) => { const r = await fetch(s.base + '/api/doccenter' + (q || ''), { headers: HDR }); return { st: r.status, txt: (await r.text()).slice(0, 200) }; };

  // شاشة التوثيق للمالك: لازم الحساب يكون أدمن + مسجّل في owner_accounts
  { try { s.D.db.prepare("INSERT OR IGNORE INTO owner_accounts(username) VALUES('melhadidi')").run(); } catch (e) { console.log('  (owner seed: ' + e.message + ')'); } }
  ok(DC.HTTP_STATUS.size === 0, 'الكاش فاضي قبل أي فتح للشاشة', 'size=' + DC.HTTP_STATUS.size);

  const r0 = await get('?format=json');
  console.log('  (فتح الشاشة: ' + r0.st + ' ' + r0.txt.slice(0, 90) + ')');
  ok(r0.st === 200, 'شاشة التوثيق بتفتح للمالك', r0.st + ' ' + r0.txt.slice(0, 80));

  // نزرع دليلين: واحد بيرد 200 (نفس السيرفر) وواحد 404
  const good = s.base + '/api/meta';
  const bad = s.base + '/__no_such_evidence_page__';
  const now = new Date().toISOString();
  const links = JSON.stringify([{ kind: 'http', href: good, label: 'دليل حي' }, { kind: 'http', href: bad, label: 'دليل ميت' }]);
  s.D.db.prepare("INSERT OR REPLACE INTO doc_point(key,area,ar_title,en_title,ar_desc,en_desc,audience,proof,owner,std_ref,links,updated_at) VALUES('t.http.evidence','test','دليل HTTP','HTTP evidence','د','d','owner','x','owner','',?,?)").run(links, now);

  // الفحص بيشتغل على أول ٢٥ رابط في الشاشة — بنفضّي روابط الباقي عشان المقياس يبقى على دليلينا
  s.D.db.prepare("UPDATE doc_point SET links='[]' WHERE key<>'t.http.evidence'").run();
  const r1 = await get('?format=json');
  ok(r1.st === 200, 'الشاشة بتفتح تاني بعد زرع الأدلة', r1.st);
  // الفحص في الخلفية — نستنى شوية وبعدها نقرا الكاش
  await new Promise((r) => setTimeout(r, 1500));
  const g = DC.HTTP_STATUS.get(good), b = DC.HTTP_STATUS.get(bad);
  console.log('  (كاش الفحص: good=' + JSON.stringify(g) + ' · bad=' + JSON.stringify(b) + ')');
  ok(!!g && g.ok === true, 'الرابط اللي بيرد اتفحص واتسجل «بيرد» (مش «لم يُفحص بعد»)', JSON.stringify(g || null));
  ok(!!b && b.ok === false && /404/.test(String(b.why)), 'الرابط الميت اتفحص واتسجل 404', JSON.stringify(b || null));
  ok(DC.HTTP_STATUS.size >= 2, 'الكاش بقى فيه نتايج فعلية بعد فتح الشاشة', 'size=' + DC.HTTP_STATUS.size);

  await s.close();
  console.log('\n' + (fail ? 'FAIL' : 'OK') + ' p04-docevidence — ' + pass + ' ناجح، ' + fail + ' فاشل');
  if (!pass) { console.log('صفر فحوص = دليل باطل'); process.exit(2); }
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('CRASH ' + (e && e.stack || e)); process.exit(3); });
