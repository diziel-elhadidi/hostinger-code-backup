'use strict';
// ============================================================================
// test/uj-rf9-referral-channels.test.js — بند UJ-RF-9: «تقرير إحالات لكل قناة».
//
// قبل الإصلاح: referral.js:409 byChannel() بيرجّع channels في /api/growth/referrers،
// بس تاب «الإحالات والمستقطبين» في public/adv.js مكانش بيعرضها خالص — يعني التقرير
// محسوب على السيرفر ومش واصل للمستخدم.
// بعد الإصلاح: جدول «قنوات الوصول» في نفس التاب (القناة · المصدر · العدد · رحلات مقفولة · مكافآت · المبلغ).
//
//   node test/uj-rf9-referral-channels.test.js
// ============================================================================
const H = require('./_evharness').boot('ujrf9');
const { ins } = H;
let pass = 0, fail = 0;
const ok = (cond, label, x) => { if (cond) { pass++; console.log('✓ ' + label); } else { fail++; console.log('✗ ' + label + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } };

const admin = H.user('adm9', 'admin');
const ck = H.sess(admin);

ins('users', { username: 'ref9a', name: 'محيل أ', role: 'portal', ref_code: 'RC-9-A', referrer_user: 'adm9', active: 1, salt: 'x', hash: 'y', must_change: 0 });
ins('users', { username: 'ref9b', name: 'محيل ب', role: 'portal', ref_code: 'RC-9-B', referrer_user: 'adm9', active: 1, salt: 'x', hash: 'y', must_change: 0 });

(async () => {
  const r = await H.call('GET', '/api/growth/referrers', { cookie: ck });
  ok(r.status === 200, 'تقرير الإحالات بيرد 200', r.status + ' ' + (r.body || '').slice(0, 160));
  const j = r.json || {};
  const ch = (j.channels && j.channels.rows) || [];
  ok(!!j.channels && Array.isArray(ch), 'السيرفر بيرجّع channels.rows', Object.keys(j));
  ok(ch.length > 0, 'فيه صف قناة واحد على الأقل من الحسابين', j.channels);
  const c0 = ch[0] || {};
  ok('channel' in c0 && 'accounts' in c0 && 'trips' in c0 && 'reward_value' in c0, 'كل صف قناة فيه القناة والعدد والرحلات والمكافأة', c0);

  // الشاشة بقت بتعرض الجدول من نفس الحقل
  const fs = require('node:fs'), path = require('node:path');
  const ui = fs.readFileSync(path.join(__dirname, '..', 'public', 'adv.js'), 'utf8');
  ok(/d\.channels/.test(ui), 'public/adv.js بيقرا d.channels');
  ok(ui.includes("'قنوات الوصول'"), 'جدول «قنوات الوصول» موجود في التاب');
  ok(/c\.reward_count/.test(ui) && /c\.reward_value/.test(ui), 'الجدول بيعرض عدد المكافآت وقيمتها');
  // كل النصوص المستخدمة موجودة في القاموس (مفيش نص عربي جديد في الكود)
  const cat = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'i18n', 'catalog.json'), 'utf8'));
  const have = new Set(Object.values(cat.entries || {}).map((e) => String(e.ar || '')));
  const used = ['قنوات الوصول', 'القناة', 'المصدر', 'العدد', 'الرحلات', 'مكافآت', 'المبلغ'];
  const miss = used.filter((x) => !have.has(x));
  ok(miss.length === 0, 'كل نصوص الجدول موجودة في قاموس الترجمة (مفيش نص جديد)', miss);

  console.log('\n' + (fail ? '✗' : '✓') + ' UJ-RF-9: ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})();
