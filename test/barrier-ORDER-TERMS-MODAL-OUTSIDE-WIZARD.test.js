'use strict';
// ============================================================================
// test/barrier-ORDER-TERMS-MODAL-OUTSIDE-WIZARD.test.js — حاجز إطلاق (٣١ ديسمبر ٢٠٢٦)
//   العيب: نافذة «شروط الدفع» كانت بتفتح **بعد** الخطوة ٦ (المراجعة) وضغط «إرسال» —
//   يعني شرط فلوس بيتوافق عليه بره المعالج وبره المراجعة.
//   الفحص: (أ) المنطق الحقيقي اللي الشاشة بتستخدمه (public/orderterms.js) بالقرار والتشكيل،
//          (ب) السيرفر الحقيقي بيرفض الطلب قبل القبول المسجل في وضع enforce،
//          (ج) الملف مخدوم للمتصفح ومحمّل قبل app.js.
//   node test/barrier-ORDER-TERMS-MODAL-OUTSIDE-WIZARD.test.js
// ============================================================================
const H = require('./_barrier');
const B = H.boot('orderterms');
const T = H.harness('ORDER-TERMS-MODAL-OUTSIDE-WIZARD');
const OT = require('../public/orderterms');

// h وهمي بيسجّل الشجرة (نفس فكرة تيست ordererr)
const h = (tag, attrs, ...kids) => {
  const a = attrs || {};
  return { tag, attrs: a, kids: kids.flat(9).filter((k) => k !== null && k !== undefined && k !== false && k !== '') };
};
const walk = (n, out = []) => { if (!n || typeof n !== 'object') return out; out.push(n); for (const k of (n.kids || [])) walk(k, out); return out; };
const textOf = (n) => {
  const parts = [];
  const rec = (x) => { if (x == null || x === false) return; if (typeof x === 'string') { parts.push(x); return; } if (Array.isArray(x)) { x.forEach(rec); return; } if (x.kids) x.kids.forEach(rec); };
  rec(n); return parts.join(' ');
};

const INFO_OPEN = { accepted: false, required_version: '2026-12', text: 'شروط الدفع: ١٠٪ عربون، ٥٠٪ بعد التحميل، ٤٠٪ قبل التفريغ.' };
const INFO_OK = { accepted: true, version: '2026-12', accepted_at: '2026-12-30' };

// ---- (أ) القرار ----
{
  const d = OT.decide(INFO_OPEN, { checked: false });
  T.ok(d.action === 'block', 'مفيش قبول ومفيش إقرار ⇒ الإرسال بيقف (block)', d);
  T.ok(/شروط الدفع/.test(d.message), 'والرسالة بتقول السبب (شروط الدفع) مش سكوت', d.message);
  const d2 = OT.decide(INFO_OPEN, { checked: true });
  T.ok(d2.action === 'accept-then-send', 'علّم الإقرار ⇒ نسجل الموافقة وبعدها نرسل', d2);
  const d3 = OT.decide(INFO_OK, { checked: false });
  T.ok(d3.action === 'send', 'فيه قبول مسجل ⇒ الإرسال بيكمل عادي', d3);
}

// ---- (ب) شكل القسم جوه المراجعة ----
{
  const open = OT.section(h, INFO_OPEN, { checked: false });
  const nodes = walk(open);
  T.ok(open && open.attrs && open.attrs.id === 'dz-order-terms', 'القسم بيتولد بـid معروف جوه المراجعة', open && open.attrs);
  T.ok(nodes.some((n) => n.tag === 'input' && n.attrs.type === 'checkbox'), 'وفيه مربع إقرار جوه المراجعة', nodes.filter((n) => n.tag === 'input').length);
  T.ok(/اقرأ نص شروط الدفع/.test(textOf(open)), 'ونص الشروط نفسه متاح من نفس القسم', textOf(open).slice(0, 80));
  const ok = OT.section(h, INFO_OK, {});
  T.ok(/موافق على الإصدار 2026-12/.test(textOf(ok)), 'القبول المسجل بيبان سطر واحد بدل مربع تاني', textOf(ok));
  T.ok(!walk(ok).some((n) => n.tag === 'input'), 'ومفيش مربع إقرار لما القبول مسجل');
  const err = OT.section(h, INFO_OPEN, { checked: false, error: 'لازم توافق على شروط الدفع قبل الإرسال.' });
  T.ok(/لازم توافق/.test(textOf(err)), 'رسالة المنع بتظهر جوه القسم نفسه (مش توست بعيد)', textOf(err).slice(-60));
  // الإقرار بيبلّغ الحالة لفوق
  let got = null;
  const box = walk(OT.section(h, INFO_OPEN, { onChange: (v) => { got = v; } })).find((n) => n.tag === 'input');
  box.attrs.onchange({ target: { checked: true } });
  T.ok(got === true, 'الضغط على الإقرار بيوصل الحالة للشاشة', got);
}

// ---- (ج) السيرفر: مفيش إرسال قبل القبول المسجل ----
const BODY = { price_accepted: true,
  from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, truck_type: 'تريلا', calc: 'بالوزن (طن)', unit: 'طن',
  from_lat: 30.0444, from_lng: 31.2357, from_desc: 'القاهرة', to_lat: 27.1809, to_lng: 31.1837, to_desc: 'أسيوط',
  ins_type: 'uninsured', cargo_value: 500000, cargo: 'أسمنت', trucks_needed: 1,
  pay_method: 'كاش', deliver_by: '2027-01-05', unload_papers: 'واتساب',
};

(async () => {
  B.ins('parties', { code: 'CL-OT', name: 'عميل شروط', type: 'عميل مباشر', status: 'نشط', client_class: 'فرد' });
  // البوابة اللي قبل شروط الدفع: أوراق العميل. بنسجّلها معتمدة عشان الفحص يشوف بوابة الشروط نفسها.
  B.ins('attachments', { entity: 'parties', ref_code: 'CL-OT', kind: 'بطاقة الرقم القومي', name: 'id.jpg', mime: 'image/jpeg', size: 10, stored: 'qa', review: 'معتمد', created_at: new Date().toISOString(), created_by: 'qa' });
  try { B.D.setSetting('pay_terms_text', '١٠٪ عربون · ٥٠٪ بعد التحميل · ٤٠٪ قبل التفريغ.', 'qa'); } catch (e) { }
  const uid = B.user('ot-client', 'portal', { party: 'CL-OT' });
  const CK = 'csid=' + B.sess(uid);
  try { B.D.setSetting('pay_terms_accept_mode', 'enforce', 'qa'); } catch (e) { }

  const g1 = await B.call('GET', '/api/pay-terms', { cookie: CK });
  T.ok(g1.status === 200 && g1.json && g1.json.accepted === false, 'الحالة قبل أي موافقة: مفيش قبول مسجل', g1.status + ' ' + String(g1.body).slice(0, 120));
  T.ok(g1.json && String(g1.json.required_version || '').length > 0, 'وفي إصدار مطلوب معروف', g1.json && g1.json.required_version);
  T.ok(g1.json && /عربون/.test(String(g1.json.text || '')), 'ونص الشروط نفسه راجع من السيرفر', g1.json && String(g1.json.text || '').slice(0, 40));

  const r1 = await B.call('POST', '/api/portal/requests', { cookie: CK, body: Object.assign({}, BODY) });
  T.ok(r1.status === 400 || r1.status === 403 || r1.status === 409, 'طلب من غير قبول مسجل = مرفوض على السيرفر', r1.status + ' ' + String(r1.body).slice(0, 160));
  T.ok(r1.json && /شروط الدفع|PAY_TERMS/.test(String(r1.json.error || '') + String(r1.json.code || '')), 'والرفض بيسمّي شروط الدفع', r1.json && (r1.json.error || r1.json.code));
  const made = B.D.db.prepare('SELECT COUNT(*) c FROM offers WHERE client=?').get('CL-OT').c;
  T.ok(made === 0, 'ومفيش طلب اتحفظ قبل الموافقة', made);

  const a1 = await B.call('POST', '/api/pay-terms/accept', { cookie: CK, body: { accepted: true, version: (g1.json || {}).required_version } });
  T.ok(a1.status === 200, 'الموافقة اتسجلت على السيرفر', a1.status + ' ' + String(a1.body).slice(0, 120));
  const g2 = await B.call('GET', '/api/pay-terms', { cookie: CK });
  T.ok(g2.json && g2.json.accepted === true, 'وبعدها الحالة «مقبول»', g2.json && g2.json.accepted);

  const r2 = await B.call('POST', '/api/portal/requests', { cookie: CK, body: Object.assign({}, BODY) });
  T.ok(r2.status === 200, 'بعد الموافقة الإرسال بيكمل: 200', r2.status + ' ' + String(r2.body).slice(0, 160));
  const made2 = B.D.db.prepare('SELECT COUNT(*) c FROM offers WHERE client=?').get('CL-OT').c;
  T.ok(made2 === 1, 'وطلب واحد اتحفظ فعلًا', made2);

  // ---- (د) الملف مخدوم للمتصفح ومحمّل قبل app.js ----
  const js = await B.call('GET', '/orderterms.js', { cookie: CK });
  T.ok(js.status === 200 && /dzOrderTerms/.test(String(js.body || '')), 'public/orderterms.js مخدوم للمتصفح', js.status);
  const fs = require('node:fs'); const path = require('node:path');
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
  const iOT = html.indexOf('/orderterms.js'), iApp = html.indexOf('/app.js');
  T.ok(iOT > -1 && iApp > -1 && iOT < iApp, 'ومحمّل في الصفحة قبل app.js', { iOT, iApp });
  T.done();
})();
