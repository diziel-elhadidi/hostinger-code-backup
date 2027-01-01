'use strict';
// بند 2651 — الجرس للنواقص بس: عقد الأنواع.
//   * أنواع العميل المعتمدة (2653) خمسة بالظبط — النواقص مش بتحشر نفسها فيهم.
//   * نوع «بيانات ناقصة» نوع داخلي للنواقص، بيتبعت من gaps() ومالوش كارت ولا تاب.
//   * أي نوع مجهول ما يتبعتش (مفيش إشعار بلا نوع معروف).
//   node test/notifbell-gap-kind-2651.test.cjs
const { DatabaseSync } = require('node:sqlite');

let pass = 0, fail = 0;
const ok = (cond, name, extra) => {
  if (cond) { pass++; console.log('✓ ' + name); }
  else { fail++; console.log('✗ ' + name + (extra ? ' — ' + extra : '')); }
};

// db وهمي: notifbell بيقرأ منه recipients/notifications — بنمرّر notify بديل
const db = new DatabaseSync(':memory:');
db.exec('CREATE TABLE notifications (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, title TEXT, body TEXT, url TEXT, kind TEXT, ref_type TEXT, ref_code TEXT, tag TEXT, at TEXT, read_at TEXT)');
require.cache[require.resolve('../db')] = { id: require.resolve('../db'), filename: require.resolve('../db'), loaded: true, exports: { db, now: () => '2026-12-28T09:00:00.000Z', audit: () => {} } };
const sent = [];
require.cache[require.resolve('../notify')] = { id: require.resolve('../notify'), filename: require.resolve('../notify'), loaded: true, exports: {
  party: (code) => (String(code) === 'C1' ? [7] : []),
  notify: (ids, n) => { sent.push(Object.assign({ ids }, n)); return ids.length; },
} };

const B = require('../notifbell');

// ١) عقد 2653: خمسة أنواع معتمدة بالظبط
{
  const keys = Object.keys(B.TYPES);
  ok(keys.length === 5, 'أنواع العميل المعتمدة خمسة', keys.join(','));
  ok(['bol', 'truck', 'close', 'docs', 'quote'].every((k) => keys.includes(k)), 'الخمسة هم: بوليصة · موافقة عربية · موافقة إقفال · مستند ناقص · عرض بيخلص', keys.join(','));
  ok(!('data' in B.TYPES), 'نوع «بيانات ناقصة» مش من الخمسة', keys.join(','));
}

// ٢) النوع الداخلي للنواقص شغال ومفصول
{
  ok(!!B.GAP_TYPES.data, 'نوع النواقص الداخلي موجود');
  ok(B.GAP_TYPES.data.kind === 'data_missing', 'نوع النواقص الداخلي بكوده الصح', B.GAP_TYPES.data.kind);
  ok(typeof B.GAP_TYPES.data.url === 'function' && B.GAP_TYPES.data.url('OF-1').includes('OF-1'), 'كل إشعار نقص ليه رابط صفحته بالكود');
  const n = B.emit('data', 'C1', { code: 'OF-9', title: 'طلبك ناقص بيانات', body: 'ناقص بيانات' });
  ok(n === 1, 'إشعار النقص الداخلي بيتبعت عادي', String(n));
  ok(sent.length === 1 && sent[0].kind === 'data_missing' && sent[0].ref_code === 'OF-9', 'الإشعار اتسجل بنوعه ومرجعه', JSON.stringify(sent[0] && { k: sent[0].kind, r: sent[0].ref_code }));
  ok(sent[0].url === '/client/#/request/OF-9', 'رابط الإشعار على صفحة الطلب', sent[0].url);
}

// ٣) نوع مجهول مايتبعتش
{
  const before = sent.length;
  const n = B.emit('nonsense', 'C1', { code: 'X' });
  ok(n === 0 && sent.length === before, 'نوع مجهول ما بيبعتش إشعار');
}

// ٤) الخمسة المعتمدة لسه بتتبعت زي ما هي
{
  const before = sent.length;
  B.bolIssued({ code: 'OP-1', client: 'C1', bol_no: 'B-1' });
  B.truckApprovalNeeded({ code: 'OP-1', client: 'C1' });
  B.closeApprovalNeeded({ code: 'OP-1', client: 'C1' });
  B.docMissing('C1', ['السجل التجاري']);
  B.quoteExpiring({ code: 'OF-2', client: 'C1', days_left: 2 });
  ok(sent.length - before === 5, 'الخمسة اتبعتوا', String(sent.length - before));
  ok(sent.slice(before).every((x) => x.kind !== 'data_missing'), 'ولا واحد منهم اتحسب نقص بيانات');
}

console.log('\n' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
