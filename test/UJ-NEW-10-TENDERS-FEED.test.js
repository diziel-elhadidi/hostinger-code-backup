'use strict';
// test/UJ-NEW-10-TENDERS-FEED.test.js — بريف ١٦ · ربط مناقصات حكومية (٣٠ ديسمبر ٢٠٢٦)
//   من غير شبكة: السحب بيتمرر كدالة fetch مزيفة. القاعدة الأولى: مصدر مكسور مايوقفش النظام.
//   node test/UJ-NEW-10-TENDERS-FEED.test.js
const T = require('../tendersfeed');

let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const eq = (a, b, n) => ok(a === b, n, a);

// ---- stub قاعدة بيانات ----
function fakeDb() {
  const t = { tender_sources: [], tender_feed_log: [], tenders: [] };
  return {
    _t: t,
    exec() { return true; },
    prepare(sql) {
      const s = sql.replace(/\s+/g, ' ').trim();
      return {
        run(...a) {
          if (/^UPDATE tender_sources SET last_ok_at/i.test(s)) { const r = t.tender_sources.find((x) => x.code === a[1]); if (r) { r.last_ok_at = a[0]; r.last_err = null; r.fail_streak = 0; } return { changes: 1 }; }
          if (/^UPDATE tender_sources SET last_err/i.test(s)) { const r = t.tender_sources.find((x) => x.code === a[3]); if (r) { r.last_err = a[0]; r.fail_streak = a[1]; if (a[2]) r.disabled_at = a[2]; } return { changes: 1 }; }
          if (/^INSERT INTO tender_feed_log/i.test(s)) { t.tender_feed_log.push({ source: a[0], at: a[1], ok: a[2], fetched: a[3], inserted: a[4], updated: a[5], skipped: a[6], error: a[7], note: a[8] }); return { lastInsertRowid: t.tender_feed_log.length }; }
          if (/^UPDATE tenders SET deadline/i.test(s)) { const r = t.tenders.find((x) => x.source_ref === a[4]); if (r) { if (a[0]) r.deadline = a[0]; if (a[1] != null) r.estimated_value = a[1]; r.updated_at = a[2]; } return { changes: 1 }; }
          if (/^INSERT INTO tenders/i.test(s)) { t.tenders.push({ code: a[0], ref_no: a[1], title: a[2], issuer: a[3], deadline: a[4], estimated_value: a[5], status: a[6], source_ref: a[7], notes: a[8] }); return { lastInsertRowid: t.tenders.length }; }
          return { changes: 0 };
        },
        get(...a) {
          if (/FROM tender_sources WHERE code=\?/i.test(s)) return t.tender_sources.find((x) => x.code === a[0]) || undefined;
          if (/FROM tenders WHERE source_ref=\?/i.test(s)) return t.tenders.find((x) => x.source_ref === a[0]) || undefined;
          return undefined;
        },
        all(...a) {
          if (/FROM tender_sources WHERE active=1/i.test(s)) return t.tender_sources.filter((x) => x.active && !x.disabled_at);
          if (/FROM tender_sources ORDER BY code/i.test(s)) return t.tender_sources.slice();
          return [];
        }
      };
    }
  };
}
const mkSrc = (db, code, url) => db._t.tender_sources.push({ code, name: code, url, kind: 'json', active: 1, last_ok_at: null, last_err: null, fail_streak: 0, disabled_at: null });

const GOOD = [{ ref: 'T-1', title: 'توريد حديد', buyer: 'وزارة النقل', deadline: '2027-01-15', value: '1,250,000', url: 'https://x/1' },
  { ref: 'T-2', title: 'صيانة طرق', deadline: '2027-02-01', value: 800000 }];

// ١) التطبيع
{
  const n = T.normalize(GOOD[0], { code: 'S1', url: 'https://src' });
  eq(n.ref, 'T-1', '١) التطبيع بياخد الـref');
  eq(n.buyer, 'وزارة النقل', '٢) الجهة المشترية');
  eq(n.deadline, '2027-01-15', '٣) الموعد بتاريخ صافي');
  eq(n.value, 1250000, '٤) القيمة رقم مش نص بفواصل');
  eq(T.normalize({ title: 'بلا مرجع' }, { code: 'S1' }), null, '٥) سطر بلا ref = null (مفيش مطابقة بالعنوان)');
  eq(T.normalize({ ref: 'T-9' }, { code: 'S1' }), null, '٦) سطر بلا عنوان = null');
}
// ٢) الإنشاء والتحديث
{
  const db = fakeDb(); mkSrc(db, 'S1', 'https://src');
  const a = T.upsert([Object.assign({ source: 'S1' }, T.normalize(GOOD[0], { code: 'S1' }))], { db });
  eq(a.inserted, 1, '٧) مناقصة جديدة بتتإنشاء');
  eq(db._t.tenders[0].status, 'جديدة', '٨) حالة الجديدة = «جديدة»');
  const b = T.upsert([Object.assign({ source: 'S1' }, T.normalize({ ref: 'T-1', title: 'توريد حديد', deadline: '2027-01-20', value: 900000 }, { code: 'S1' }))], { db });
  eq(b.updated, 1, '٩) نفس الـref بيتحدّث مش بيتكرر');
  eq(db._t.tenders.length, 1, '١٠) مفيش صف مكرر');
  eq(db._t.tenders[0].deadline, '2027-01-20', '١١) الموعد اتحدّث');
  eq(db._t.tenders[0].estimated_value, 900000, '١٢) القيمة اتحدّثت');
}
async function main() {
// ٣) مصدر شغال + مصدر مكسور: النظام بيكمّل
{
  const db = fakeDb(); mkSrc(db, 'OK', 'https://good'); mkSrc(db, 'BAD', 'https://bad');
  const fetch = async (url) => (String(url).includes('good') ? { ok: true, json: async () => GOOD } : { ok: false, status: 404 });
  const runs = await T.runAll({ db, fetch, cfg: { fail_limit: 3 } });
  const good = runs.find((r) => r.source === 'OK'), bad = runs.find((r) => r.source === 'BAD');
  ok(good && good.ok && good.inserted === 2, '١٣) المصدر الشغال سحب وأنشأ ٢ مناقصات', good);
  ok(bad && !bad.ok && !bad.disabled, '١٤) المصدر المكسور اتسجل فشل من غير تعطيل لسه', bad);
  eq(db._t.tender_feed_log.length, 2, '١٥) كل مصدر ليه صف في اللوج');
  eq(db._t.tenders.filter((x) => x.source_ref.startsWith('OK|')).length, 2, '١٦) مناقصات المصدر الشغال اتسجلت رغم فشل التاني');
}
// ٤) القاطع: ٣ فشل ورا بعض ⇒ تعطيل + إشعار مرة واحدة
{
  const db = fakeDb(); mkSrc(db, 'BAD', 'https://bad');
  const fetch = async () => ({ ok: false, status: 500 });
  let notes = 0; const notify = () => { notes++; };
  await T.run('BAD', { db, fetch, notify, cfg: { fail_limit: 3 } });
  await T.run('BAD', { db, fetch, notify, cfg: { fail_limit: 3 } });
  const third = await T.run('BAD', { db, fetch, notify, cfg: { fail_limit: 3 } });
  ok(third && third.disabled === true, '١٧) بعد ٣ فشل المصدر اتعطّل', third);
  eq(notes, 1, '١٨) إشعار واحد بس للأوبس');
  const st = T.status({ db }).find((s) => s.code === 'BAD');
  eq(st.state, 'disabled', '١٩) الحالة في الشاشة = disabled');
  const after = await T.run('BAD', { db, fetch, notify, cfg: { fail_limit: 3 } });
  ok(after.skipped && after.reason === 'disabled', '٢٠) المصدر المعطّل بيتخطى بعد كده', after);
  eq(notes, 1, '٢١) ومفيش إشعار تاني');
}
// ٥) سطر ناقص في الدفعة مايكسرهاش + شكل رد غريب = فشل مسجل مش استثناء
{
  const db = fakeDb(); mkSrc(db, 'S1', 'https://src');
  const fetch = async () => ({ ok: true, json: async () => [{ ref: 'A', title: 'سليم' }, { title: 'بلا مرجع' }, { ref: 'B' }] });
  const r = await T.run('S1', { db, fetch });
  ok(r.ok && r.inserted === 1 && r.skipped === 2, '٢٢) سطرين ناقصين اتخطوا والدفعة كمّلت', r);
  const db2 = fakeDb(); mkSrc(db2, 'W', 'https://weird');
  const r2 = await T.run('W', { db: db2, fetch: async () => ({ ok: true, json: async () => ({ nope: 1 }) }) });
  ok(!r2.ok && /شكل الرد/.test(r2.error), '٢٣) شكل رد غير معروف = فشل مسجل مش استثناء', r2.error);
  const db3 = fakeDb(); mkSrc(db3, 'N', 'https://net');
  const r3 = await T.run('N', { db: db3, fetch: async () => { throw new Error('ECONNRESET'); } });
  ok(!r3.ok && /ECONNRESET/.test(r3.error), '٢٤) خطأ شبكة اتسجل ومفيش استثناء طلع', r3.error);
}
// ٦) الحالة
{
  const db = fakeDb(); mkSrc(db, 'S1', 'https://src');
  const s = T.status({ db });
  ok(s.length === 1 && s[0].state === 'new' && s[0].active === true, '٢٥) الحالة الابتدائية = new', s);
}


}
main().then(() => { // ٧) قرار محمد ٣٠ ديسمبر: السحب مقفول افتراضيًا لحد ما البند يتأطّر من جديد
{
  const db = fakeDb(); mkSrc(db, 'S1', 'https://src');
  const t = T.startTimer({ db, settings: {} });
  ok(t === null, '٢٦) التايمر مش بيشتغل من غير tendersfeed_enabled', t && typeof t);
  eq(T.enabled({ settings: {} }), false, '٢٧) البوابة مقفولة افتراضيًا');
  eq(T.enabled({ settings: { tendersfeed_enabled: true } }), true, '٢٨) بتتفتح بمفتاح صريح بس');
}
console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗'); process.exit(fail ? 1 : 0); }).catch((e) => { console.log('✗ انفجر: ' + (e && e.stack || e)); process.exit(1); });
