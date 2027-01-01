'use strict';
// UJ-ADMIN-09 — تصفير بيانات التشغيل: **سلوك مش نص**.
// التيست القديم (test/uj-admin-09.test.js) كان بيتأكد إن فيه راوت وتوكن ومتغير بيئة — كله على النص.
// تصفير بيانات بتيست نصي خطر: ممكن الكود يمسح اللي مش المفروض ومحدش يعرف. هنا بنشغّل التصفير الحقيقي
// (نسخة احتياطية حقيقية على مجلد مؤقت + تصدير + مسح جوه معاملة) وبنشوف الصفوف بعينها بعده.
const N = require('./_named')('UJ-ADMIN-09-BEHAVIOR');
const H = require('./_ujops');
const { D } = H.boot('wipebehavior');
const W = require('../wipeops');

(async () => {
  const cnt = (t) => { try { return D.db.prepare('SELECT COUNT(*) n FROM "' + t + '"').get().n; } catch (e) { return -1; } };

  // ---- زرع: صف تشغيلي + صف مرجعي في كل تصنيف ----
  const party = H.code(D.insert('parties', { name: 'عميل تصفير', type: 'عميل مباشر', phone: '01000000881', status: 'نشط' }, 'test'));
  const truck = H.code(D.insert('trucks', { head_plate: 'WP-1', status: 'متاحة' }, 'test'));
  const driver = H.code(D.insert('drivers', { name: 'سواق تصفير', phone: '01000000882', status: 'نشط' }, 'test'));
  const offer = H.code(D.insert('offers', { client: party, from_place: 'القاهرة', to_place: 'أسوان', status: 'جديد', date: '2026-12-20', tons: 20, cargo: 'حديد' }, 'test'));
  const op = H.code(D.insert('operations', { offer: offer, truck: truck, driver: driver, status: 'جاري التنفيذ', start_date: '2026-12-20' }, 'test'));
  D.db.prepare("INSERT INTO places(code,name,kind) VALUES('PL-WP1','مكان مرجعي','city')").run();
  const lead = H.code(D.insert('leads', { name: 'ليد مرجعي', phone: '01000000883', stage: 'جديدة' }, 'test'));
  D.db.prepare("INSERT INTO users(username,name,role,active) VALUES(?,?,?,1)").run('wp-portal', 'حساب بوابة', 'portal');
  D.db.prepare("INSERT INTO users(username,name,role,active) VALUES(?,?,?,1)").run('wp-emp', 'موظف', 'admin');
  const before = { operations: cnt('operations'), offers: cnt('offers'), parties: cnt('parties'), trucks: cnt('trucks'), drivers: cnt('drivers'), places: cnt('places'), leads: cnt('leads'), gl_accounts: cnt('gl_accounts') };
  N.ok(before.operations > 0 && before.places > 0 && before.leads > 0, '٠) الزرع اتم (تشغيلي + مرجعي)', JSON.stringify(before));

  // ---- الحراسات: من غير أمر صريح أو بتوكن غلط = مفيش مسح ----
  let refused1 = null; try { await W.run({ confirm: W.CONFIRM }); } catch (e) { refused1 = e.message; }
  N.ok(/explicit order|DIZIEL_ALLOW_WIPE/.test(String(refused1)), '١) من غير DIZIEL_ALLOW_WIPE=1 مفيش تصفير', String(refused1).slice(0, 100));
  process.env.DIZIEL_ALLOW_WIPE = '1';
  let refused2 = null; try { await W.run({ confirm: 'غلط' }); } catch (e) { refused2 = e.message; }
  N.ok(/توكن/.test(String(refused2)), '٢) توكن تأكيد غلط = مفيش تصفير', String(refused2).slice(0, 100));
  N.ok(cnt('operations') === before.operations, '٣) بعد الرفضين: النقلات زي ما هي (مفيش مسح نصفي)', cnt('operations'));

  // ---- التنفيذ الحقيقي ----
  let out = null, err = null;
  try { out = await W.run({ confirm: W.CONFIRM }); } catch (e) { err = e; }
  N.ok(!err, '٤) التصفير اتنفّذ من غير خطأ', err && err.message);
  if (err) { N.done(); return; }

  // ---- التشغيلي اختفى فعلًا ----
  N.ok(cnt('operations') === 0, '٥أ) النقلات اتمسحت', cnt('operations'));
  N.ok(cnt('offers') === 0, '٥ب) العروض اتمسحت', cnt('offers'));
  N.ok(cnt('parties') === 0, '٥ج) الأطراف اتمسحت', cnt('parties'));
  N.ok(cnt('trucks') === 0, '٥د) العربيات اتمسحت', cnt('trucks'));
  N.ok(cnt('drivers') === 0, '٥هـ) السواقين اتمسحوا', cnt('drivers'));

  // ---- المرجعي فضل ----
  N.ok(cnt('places') === before.places, '٦أ) الأماكن المرجعية فضلت', { before: before.places, after: cnt('places') });
  N.ok(cnt('leads') === before.leads, '٦ب) الليدز فضلت', { before: before.leads, after: cnt('leads') });
  N.ok(cnt('gl_accounts') === before.gl_accounts, '٦ج) دليل الحسابات فضل', { before: before.gl_accounts, after: cnt('gl_accounts') });
  const st = D.getSettings() || {};
  N.ok(st && typeof st === 'object' && Object.keys(st).length > 0, '٦د) الإعدادات فضلت', Object.keys(st).length);

  // ---- الحسابات: البوابة اتمسحت والموظف فضل ----
  const portalLeft = D.db.prepare("SELECT COUNT(*) c FROM users WHERE username='wp-portal'").get().c;
  const empLeft = D.db.prepare("SELECT COUNT(*) c FROM users WHERE username='wp-emp'").get().c;
  N.ok(portalLeft === 0, '٧أ) حسابات البوابة اتمسحت مع أطرافها', portalLeft);
  N.ok(empLeft === 1, '٧ب) حساب الموظف فضل', empLeft);

  // ---- الأثر والتكرار ----
  N.ok(Array.isArray(st.wipe_done) && st.wipe_done.indexOf(W.ID) >= 0, '٨) التصفير متسجل في الإعدادات (wipe_done)', JSON.stringify(st.wipe_done || null));
  const again = await W.run({ confirm: W.CONFIRM });
  N.ok(again && again.ran === false, '٩) التصفير ما بيتكررش من غير force', JSON.stringify(again));
  N.ok(out && out.ran !== false, '١٠) النداء الأول رجّع تنفيذ فعلي', JSON.stringify(out && { ran: out.ran, wiped: (out.wiped || []).length }));

  N.done();
})().catch((e) => { console.error((e && e.stack) || e); process.exit(1); });
