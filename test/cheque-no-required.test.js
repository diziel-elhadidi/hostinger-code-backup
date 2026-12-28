'use strict';
// ============================================================================
// CHEQUE-NO (2026-12-28) — الشيك بلا رقمه مرفوض، والرقم بيتبعت مع الإيصال.
//
// الأمر (main): لما العميل يختار «شيك» في شاشة الدفع، يظهر حقل «رقم الشيك»
// إجباري ويتبعت cheque_no مع الإيصال، والسيرفر يرفض الشيك من غيره.
// تحويل بنكي/إنستاباي زي ما هما (رقم مرجع التحويل إجباري).
//
// التيست بينادي المسار الحقيقي (POST /api/portal/transfer-receipts) ويقرا
// الصف اللي اتسجل — سلوك، مش نص في الملف.
//   node test/cheque-no-required.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const H = require('./_evharness').boot('cheque-no');
const D = require('../db');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };

const B64 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

(async () => {
  H.ins('parties', { code: 'CL-CHQ', name: 'عميل شيكات', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة' });
  const ck = H.sess(H.user('chq_client', 'portal', { party: 'CL-CHQ', perms: JSON.stringify({ owner: true }) }));
  await H.call('GET', '/api/portal/client-room', { cookie: ck });   // تسخين

  const post = async (body) => {
    const b = Object.assign({ amount: 4200, received_at: H.D.now().slice(0, 10), name: 'r.png', data: B64 }, body);
    let r = await H.call('POST', '/api/portal/transfer-receipts', { cookie: ck, body: b });
    if (!r.status) r = await H.call('POST', '/api/portal/transfer-receipts', { cookie: ck, body: b });
    return r;
  };

  // ---- ١) الشيك من غير رقم: مرفوض على السيرفر ----
  const noNo = await post({ method: 'شيك' });
  ok(noNo.status === 400, 'شيك من غير رقم الشيك → 400', noNo.status + ' ' + noNo.body.slice(0, 140));
  ok(/رقم الشيك/.test(String(noNo.body || '')), 'الرفض بيقول إن رقم الشيك هو الناقص', noNo.body.slice(0, 160));

  const short = await post({ method: 'شيك', cheque_no: '12' });
  ok(short.status === 400, 'رقم شيك قصير (خانتين) → 400', short.status + ' ' + short.body.slice(0, 140));

  const letters = await post({ method: 'شيك', cheque_no: 'AB1234' });
  ok(letters.status === 400, 'رقم شيك فيه حروف → 400', letters.status + ' ' + letters.body.slice(0, 140));

  // ---- ٢) الشيك برقمه: بيمشي، والرقم بيتسجل ----
  // CHEQUE-BANK (٢٨ ديسمبر ٢٠٢٦ — قرار main): البنك بقى إجباري مع الرقم، والمصدر الوحيد للسطر PR.create()
  const noBank = await post({ method: 'شيك', cheque_no: '123456', note: 'من غير بنك' });
  ok(noBank.status === 400, 'شيك برقمه من غير بنك → 400', noBank.status + ' ' + noBank.body.slice(0, 140));
  const chq = await post({ method: 'شيك', cheque_no: '123456', bank: 'بنك مصر', note: 'شيك بنك مصر' });
  const no = chq.json && chq.json.receipt && chq.json.receipt.receipt_no;
  ok(chq.status === 200 && !!no, 'شيك برقمه → 200 ورقم إيصال', chq.status + ' ' + chq.body.slice(0, 160));
  const row = no ? D.withTest(() => D.db.prepare('SELECT * FROM payment_receipts WHERE receipt_no=?').get(String(no))) : null;
  ok(!!row && String(row.method) === 'cheque', 'الصف متسجل بطريقة «cheque»', row && row.method);
  ok(!!row && String(row.reference) === '123456', 'رقم الشيك متسجل كمرجع الإيصال', row && row.reference);
  ok(!!row && String(row.status) === 'pending', 'الشيك برضه مطالبة pending — مش دفعة', row && row.status);
  const aud = no ? D.withTest(() => D.db.prepare("SELECT * FROM audit WHERE action='payment_receipt_create' AND code=?").get(String(no))) : null;
  ok(!!aud && /cheque/.test(String(aud.detail || aud.meta || '')), 'التدقيق فيه الطريقة', aud && String(aud.detail || aud.meta || '').slice(0, 120));
  const audCount = no ? D.withTest(() => D.db.prepare('SELECT COUNT(*) c FROM audit WHERE code=?').get(String(no)).c) : 0;
  ok(Number(audCount) === 1, 'سطر تدقيق واحد بس للحركة (مفيش مسارين)', audCount);

  // ---- ٣) رقم شيك مع طريقة مش شيك: مرفوض (ما يتسجلش رقم شيك على تحويل) ----
  const mixed = await post({ method: 'تحويل بنكي', reference: 'TRX-77', cheque_no: '123456' });
  ok(mixed.status === 400, 'رقم شيك مع تحويل بنكي → 400', mixed.status + ' ' + mixed.body.slice(0, 140));

  // ---- ٤) تحويل بنكي وإنستاباي زي ما هما ----
  const bank = await post({ method: 'تحويل بنكي', reference: 'TRX-8801' });
  ok(bank.status === 200, 'تحويل بنكي برقم مرجع لسه بيمشي', bank.status + ' ' + bank.body.slice(0, 140));
  const bankRow = bank.json && bank.json.receipt && D.db.prepare('SELECT * FROM payment_receipts WHERE receipt_no=?').get(String(bank.json.receipt.receipt_no));
  ok(!!bankRow && String(bankRow.method) === 'bank_transfer' && String(bankRow.reference) === 'TRX-8801', 'التحويل متسجل بطريقته ومرجعه', bankRow && { m: bankRow.method, r: bankRow.reference });
  const insta = await post({ method: 'إنستاباي', reference: 'IP-5566' });
  ok(insta.status === 200, 'إنستاباي لسه بيمشي', insta.status + ' ' + insta.body.slice(0, 140));

  // ---- ٥) الواجهة: البنية (موسوم — app.js بيتنفّذ في المتصفح) ----
  const appjs = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  ok(/mth\.value === 'شيك'/.test(appjs), 'الواجهة: الحقل بيظهر لما الطريقة تكون شيك');
  ok(/cheque_no: isChq/.test(appjs), 'الواجهة: cheque_no بيتبعت مع الإيصال');
  ok(/chqField/.test(appjs) && /display:none/.test(appjs), 'الواجهة: حقل رقم الشيك مخفي افتراضيًا');

  console.log('\n' + (fails ? ('✗ FAILED ' + fails + '/' + checks) : ('✓ OK ' + checks + '/' + checks)));
  H.done();
  process.exit(fails ? 1 : 0);
})();
