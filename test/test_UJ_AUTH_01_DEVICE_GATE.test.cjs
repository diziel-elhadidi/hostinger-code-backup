'use strict';
// test_UJ_AUTH_01_DEVICE_GATE — UJ-AUTH-01 «شيل باب اعتماد الأجهزة»
// القرار (٢١ ديسمبر، مثبت في devices.js:60): الجهاز الجديد للمالك بيتسجل **معتمد** فورًا،
//   والدخول مايتقفلش مستني موافقة. التسجيل والتنبيه بيفضلوا (معلومة للأدمن، مش تصريح).
// التيست ده بيثبت إن مفيش رفض في ownerGate، وإن الجهاز بيتسجل approved مش pending.
const H = require('./_evharness').boot('ujauth01');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } else { pass++; console.log('ok ' + l); } };
const fs = require('fs'), path = require('path');

(async () => {
  // حساب أدمن + تعليمه مالك بنفس مسار المنتج (owner_accounts)
  const uid = H.user('melhadidi', 'admin');
  H.ins('owner_accounts', { username: 'melhadidi', decision_txt: 'قرار محمد 50239267', set_by: 'test', at: new Date().toISOString() });
  const u = H.db.prepare('SELECT * FROM users WHERE id=?').get(uid);
  const BX = require('../backupx');
  ok(BX.ownerNames().includes('melhadidi'), '٠) الحساب معلَّم كمالك', { owners: BX.ownerNames() });

  const DV = require('../devices');
  const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120';

  // ١) جهاز جديد تمامًا: مفيش رفض
  const did1 = 'didtest' + Math.random().toString(36).slice(2, 12).padEnd(8, 'a');
  const g1 = DV.ownerGate(u, did1, UA, '203.0.113.10', null, false, null);
  ok(g1 === null || g1.ok === true, '١) جهاز جديد للمالك: مفيش رفض (null أو ok:true)', g1);
  ok(!(g1 && (g1.ok === false || g1.blocked || g1.action === 'pending')), '١) مفيش «بانتظار الموافقة» في الرد', g1);

  // ٢) الجهاز اتسجل معتمد على طول
  const row1 = H.db.prepare('SELECT status, approved_by FROM registered_devices WHERE user_id=? AND did=?').get(uid, did1);
  ok(!!row1, '٢) الجهاز اتسجل', row1);
  ok(row1 && row1.status === 'approved', '٢) حالة الجهاز «approved» مش «pending»', row1 && { status: row1.status });

  // ٣) نفس الجهاز تاني: لسه مسموح
  const g1b = DV.ownerGate(u, did1, UA, '203.0.113.10', null, false, null);
  ok(g1b === null || g1b.ok === true, '٣) نفس الجهاز تاني: مسموح', g1b);

  // ٤) جهاز تاني من شبكة تانية: مسموح برضه (التنبيه بس)
  const did2 = 'didtest' + Math.random().toString(36).slice(2, 12).padEnd(8, 'b');
  const g2 = DV.ownerGate(u, did2, 'Mozilla/5.0 (iPhone) Safari', '198.51.100.7', null, false, null);
  ok(g2 === null || g2.ok === true, '٤) جهاز من شبكة تانية: مسموح', g2);
  const row2 = H.db.prepare('SELECT status FROM registered_devices WHERE user_id=? AND did=?').get(uid, did2);
  ok(row2 && row2.status === 'approved', '٤) واتسجل معتمد', row2);

  // ٥) مصدر الكود: مفيش أي مسار بيسجل «pending» جديد ولا بيرجّع رفض
  const src = fs.readFileSync(path.join(__dirname, '..', 'devices.js'), 'utf8');
  // الـ'pending' الباقي في devices.js بيتعامل مع صفوف قديمة (تنظيف/اعتماد/رفض) — المهم مفيش INSERT جديد بيحطها
  ok(!/INSERT INTO registered_devices[\s\S]{0,400}?'pending'/i.test(src), '٥) مفيش INSERT بيسجل جهاز pending في devices.js', '');
  ok(/مفيش رفض هنا/.test(src), '٥) تعليق القرار موجود في devices.js (٢١ ديسمبر)', '');

  console.log('\n' + pass + ' pass · ' + fail + ' fail');
  H.done({}, { pass, fail });
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
