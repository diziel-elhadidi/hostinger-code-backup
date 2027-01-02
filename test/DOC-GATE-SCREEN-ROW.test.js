'use strict';
// ============================================================================
// test/DOC-GATE-SCREEN-ROW.test.js — ٢ يناير ٢٠٢٧ · بند DOC-GATE-SCREEN-ROW (أمر main 10:02 AM)
//   المطلوب: على شاشة التسعير، **قبل** ما الموظف يضغط «سعّر»، تكون قدامه قائمة سطور —
//   كل مستند ناقص/مرفوض/مستني اعتماد سطر باسمه وحالته والمطلوب منه بالظبط.
//   مش رسالة عامة، ومش رسالة بعد المحاولة (قاعدة محمد: «كل شرط منع يظهر قبل الضغط كسبب مقفول»).
//
//   المصدر واحد: الشاشة بتقرا من نفس اللي بيحرس الزرار (orderflow.stageOf ⇒ docsInfo ⇒ pricingBlocker).
//   الجزء (أ) بيشغّل السيرفر الحقيقي بالـHTTP ويصوّر رد /api/orderflow/stage في كل حالة.
//   الجزء (ب) بيرمي **نفس الرد الحقيقي** في شاشة public/app.js (jsdom) ويفحص اللي الموظف شايفه.
//
//   node test/DOC-GATE-SCREEN-ROW.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { JSDOM } = require('jsdom');
const H = require('./_evharness').boot('docgaterow');
const D = H.D;
const now = D.now();
const DAY = 86400000;
const dayFromNow = (n) => new Date(Date.now() + n * DAY).toISOString().slice(0, 10);

let pass = 0, bad = 0;
const ok = (c, n, x) => {
  if (c) { pass++; console.log('✓ ok DOC-GATE-SCREEN-ROW: ' + n); }
  else { bad++; console.log('✗ x DOC-GATE-SCREEN-ROW: ' + n + (x !== undefined ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 260) : '')); }
};
const S = (r) => (r && r.status) + ' ' + String((r && (r.body || r.json)) || '').slice(0, 180).replace(/\n/g, ' ');
const sess = (role, extra) => H.sess(H.user('dg_' + role + '_' + Math.random().toString(36).slice(2, 6), role, extra || {}));
const ADMIN = sess('admin'), EXEC = sess('executive'), SALES = sess('sales', { employee: 'EMP-DG' });

setTimeout(() => { console.log('✗ x DOC-GATE-SCREEN-ROW: HARD TIMEOUT'); process.exit(3); }, 150000);

const KIND_CR = 'السجل التجاري', KIND_TAX = 'البطاقة الضريبية', KIND_NID = 'بطاقة الرقم القومي';
// كل نداء بياخد رقماً قومياً وتليفوناً جديداً — نفس الرقم بيترفض «مسجّل بالفعل»
let _seq = 0;
const _phone = () => '0100000' + String(6600 + (++_seq)).slice(-4);
const _nid = () => '290010100' + String(6600 + _seq).padStart(5, '0');

// يكريت عميل بالـAPI (بالنوع اللي نحدده) + عرض، ويرجّع كود العرض
async function makeOffer(cls) {
  const pc = await H.call('POST', '/api/parties', {
    cookie: ADMIN, body: {
      name: 'عميل بوابة المستندات ' + _seq, type: 'عميل مباشر', status: 'نشط', approval: 'معتمد',
      client_class: cls, phone: _phone(), national_id: _nid(), owner_id: 'EMP-DG', sales_emp: 'EMP-DG',
      tax_no: '700-666-666', address: 'القاهرة — شارع المستندات ١', contact: 'مسؤول', commercial_reg: 'CR-6600',
    },
  });
  const client = (pc.json && pc.json.code) || null;
  if (!client) return { client: null, offer: null, party: S(pc) };
  try { D.bump(); } catch (e) { }
  for (const kind of ['بطاقة الرقم القومي', 'السجل التجاري', 'البطاقة الضريبية']) {
    const aid = H.ins('attachments', { entity: 'parties', ref_code: client, kind, name: 'doc.pdf', mime: 'application/pdf', size: 1, stored: 'fixture', review: 'معتمد', created_at: now });
    H.ins('docscore_approvals', { entity: 'parties', ref_code: client, kind, attachment_id: aid, state: 'معتمد', by_user: 'acc_dg', at: now });
  }
  await H.call('POST', '/api/approvals/parties/' + client + '/approve', { cookie: EXEC, body: {} });
  try { D.bump(); } catch (e) { }
  const c = await H.call('POST', '/api/offers', {
    cookie: SALES, body: {
      client, from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, date: dayFromNow(-2), deliver_by: dayFromNow(5),
      status: 'جديد', trip_type: 'نقل محلي', truck_type: 'تريلا', weigh_tol: 0.003, unit: 'طن', qty_plan: 20,
      pay_method: 'كاش', pay_terms: 'كاش', cargo_type: 'بضائع عامة', receiver_name: 'مستلم', receiver_phone: '01000000999', sales_emp: 'EMP-DG',
    },
  });
  try { D.bump(); } catch (e) { }
  const offer = (c.json && (c.json.code || (c.json.row && c.json.row.code))) || null;
  if (offer) { await H.call('POST', '/api/approvals/offers/' + offer + '/approve', { cookie: ADMIN, body: {} }); try { D.bump(); } catch (e) { } }
  return { client, offer, party: S(pc) + ' | ' + S(c) };
}
const stageOf = async (code) => { const r = await H.call('GET', '/api/orderflow/stage/' + encodeURIComponent(code), { cookie: ADMIN }); return { status: r.status, json: r.json, raw: S(r) }; };
const setDoc = (client, kind, review) => {
  const row = D.db.prepare("SELECT id FROM attachments WHERE entity='parties' AND ref_code=? AND kind=?").get(client, kind);
  if (!row) return false;
  D.db.prepare('UPDATE attachments SET review=? WHERE id=?').run(review, row.id);
  try { D.bump(); } catch (e) { }
  return true;
};

(async () => {
  const shots = {};
  try {
    H.ins('employees', { code: 'EMP-DG', name: 'سيلز بوابة المستندات', role: 'سيلز', status: 'نشط', created_at: now });

    // ── (أ) السيرفر: نفس المسار اللي الشاشة بتنادي
    const A = await makeOffer('شركة');
    ok(!!A.offer, '١) عميل + عرض اتكريوا', A.party);

    if (A.offer) {
      // كل المستندات معتمدة عند الإنشاء ⇒ مفيش صفوف
      let st = await stageOf(A.offer);
      shots.passed = st.json;
      ok(st.status === 200 && Array.isArray(st.json.docs.rows), '٢) الرد فيه docs.rows (مصفوفة دايمًا)', st.raw);
      ok((st.json.docs.rows || []).length === 0 && st.json.docs.state === 'معتمد', '٣) كل المستندات معتمدة ⇒ مفيش سطور', st.json.docs);

      // مستند ناقص ⇒ سطر باسمه وحالته
      D.db.prepare("DELETE FROM attachments WHERE entity='parties' AND ref_code=? AND kind IN (?,?)").run(A.client, KIND_CR, KIND_TAX);
      try { D.bump(); } catch (e) { }
      st = await stageOf(A.offer);
      shots.missing = st.json;
      const r1 = (st.json.docs.rows || []).filter((x) => x.kind === KIND_CR)[0];
      ok(!!r1 && r1.state === 'ناقص' && r1.code === 'missing', '٤) مستند ناقص ⇒ سطر باسمه وحالته «ناقص»', st.json.docs.rows);
      ok(st.json.docs.state === 'ناقص' && st.json.stage === 'docs', '٥) حالة الحاجز على السيرفر «ناقص» والمرحلة «docs»', st.json.docs.state + '/' + st.json.stage);
      ok((st.json.docs.rows || []).length === 2, '٥ب) ناقص اتنين ⇒ سطرين (مش سطر واحد)', st.json.docs.rows);
      H.ins('attachments', { entity: 'parties', ref_code: A.client, kind: KIND_TAX, name: 'tax.pdf', mime: 'application/pdf', size: 1, stored: 'fixture', review: 'معتمد', created_at: now });
      try { D.bump(); } catch (e) { }

      // مرفوع ولسه مش معتمد ⇒ سطر «مستني»
      H.ins('attachments', { entity: 'parties', ref_code: A.client, kind: KIND_CR, name: 'doc2.pdf', mime: 'application/pdf', size: 1, stored: 'fixture', review: '', created_at: now });
      try { D.bump(); } catch (e) { }
      st = await stageOf(A.offer);
      shots.waiting = st.json;
      const r2 = (st.json.docs.rows || []).filter((x) => x.kind === KIND_CR)[0];
      ok(!!r2 && r2.state === 'مستني' && r2.code === 'waiting', '٦) مرفوع ومش معتمد ⇒ سطر «مستني اعتماد»', st.json.docs.rows);

      // مرفوض ⇒ سطر «مرفوض»
      setDoc(A.client, KIND_CR, 'مرفوض');
      st = await stageOf(A.offer);
      shots.rejected = st.json;
      const r3 = (st.json.docs.rows || []).filter((x) => x.kind === KIND_CR)[0];
      ok(!!r3 && r3.state === 'مرفوض' && r3.code === 'rejected', '٧) مستند مرفوض ⇒ سطر «مرفوض»', st.json.docs.rows);
      // DOC-GATE-EXACT-KIND: نوعه هو بس اللي يأثر على حالته
      const _nidRow = (st.json.docs.rows || []).filter((x) => x.kind === KIND_NID)[0];
      ok(!_nidRow, '٧ب) سجل تجاري مرفوض مايأثرش على «بطاقة الرقم القومي» (المطابقة بالنوع مش بالاحتواء)', st.json.docs.rows);
      setDoc(A.client, KIND_NID, 'مرفوض');
      const stNid = await stageOf(A.offer);
      const _nid2 = (stNid.json.docs.rows || []).filter((x) => x.kind === KIND_NID)[0];
      ok(!!_nid2 && _nid2.state === 'مرفوض', '٧ج) بطاقة قومي مرفوعة ومرفوضة ⇒ «مرفوض»', stNid.json.docs.rows);
      setDoc(A.client, KIND_NID, 'معتمد');
      D.db.prepare("DELETE FROM attachments WHERE entity='parties' AND ref_code=? AND kind=?").run(A.client, KIND_NID);
      try { D.bump(); } catch (e) { }
      const stNoNid = await stageOf(A.offer);
      const _nid3 = (stNoNid.json.docs.rows || []).filter((x) => x.kind === KIND_NID)[0];
      ok(!!_nid3 && _nid3.state === 'ناقص', '٧د) بطاقة قومي مش مرفوعة خالص ⇒ «ناقص» مش «مرفوض»', stNoNid.json.docs.rows);
      H.ins('attachments', { entity: 'parties', ref_code: A.client, kind: KIND_NID, name: 'nid.pdf', mime: 'application/pdf', size: 1, stored: 'fixture', review: 'معتمد', created_at: now });
      try { D.bump(); } catch (e) { }

      // اعتماد الكل ⇒ مفيش سطور
      setDoc(A.client, KIND_CR, 'معتمد');
      st = await stageOf(A.offer);
      shots.passed = st.json;
      ok((st.json.docs.rows || []).length === 0 && st.json.docs.state === 'معتمد', '٨) بعد الاعتماد ⇒ مفيش سطور والحالة «معتمد»', st.json.docs);

      // مصدر واحد: نفس الحالة اللي الشاشة بتقراها هي اللي بتحرس الزرار
      const OF = require('../orderflow.js');
      const blocked = OF.pricingBlocker(A.offer);
      ok(blocked === null, '٩) الحارس نفسه (pricingBlocker) مفتوح لما الحالة «معتمد» — مصدر واحد', blocked);
      setDoc(A.client, KIND_CR, 'مرفوض');
      const blocked2 = OF.pricingBlocker(A.offer);
      ok(!!blocked2 && blocked2.indexOf(KIND_CR) >= 0, '١٠) الحارس بيقفل بنفس المستند اللي ظهر في السطر', blocked2);
      setDoc(A.client, KIND_CR, 'معتمد');
    }

    // عميل من غير نوع حساب ⇒ سطر «نوع الحساب»
    const B = await makeOffer('شركة');
    if (B.client) { D.db.prepare("UPDATE parties SET client_class=NULL WHERE code=?").run(B.client); try { D.bump(); } catch (e) { } }   // طرف قديم قبل ما التصنيف يبقى إجباري
    if (B.offer) {
      const st = await stageOf(B.offer);
      shots.type = st.json;
      const rt = (st.json.docs.rows || []).filter((x) => x.code === 'type')[0];
      ok(!!rt && rt.kind === 'نوع الحساب' && rt.state === 'ناقص', '١١) نوع الحساب مش مسجل ⇒ سطر «نوع الحساب»', st.json.docs.rows);
    } else { bad++; console.log('✗ x DOC-GATE-SCREEN-ROW: ١١) تعذّر إنشاء عميل من غير نوع — ' + B.party); }

    // ── (ب) الشاشة: نفس رد السيرفر الحقيقي جوّه public/app.js
    const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
    const CSS = fs.readFileSync(path.join(__dirname, '..', 'public', 'style.css'), 'utf8');
    async function renderScreen(stageJson) {
      const html = '<!doctype html><html lang="ar" dir="rtl"><head><style>' + CSS + '</style></head><body><div id="app"><div id="main"></div></div><div id="toast"></div></body></html>';
      const dom = new JSDOM(html, { url: 'https://dashboard.diziel.app/staff/#/offers', runScripts: 'outside-only', pretendToBeVisual: true });
      const w = dom.window;
      w.fetch = async (u) => {
        const url = String(u || '');
        const body = url.indexOf('orderflow/stage') >= 0 ? stageJson : (url.indexOf('price-history') >= 0 ? { history: [] } : {});
        return { ok: true, status: 200, headers: { get: () => null }, json: async () => body, text: async () => JSON.stringify(body) };
      };
      w.console = { log() { }, error() { }, warn() { }, info() { }, debug() { } };
      w.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
      w.scrollTo = () => { }; w.alert = () => { }; w.print = () => { };
      const ctx = dom.getInternalVMContext();
      vm.runInContext(SRC, ctx, { filename: 'app.js' });
      const run = (code) => vm.runInContext(code, ctx);
      await run('new Promise((r) => setTimeout(r, 80))');   // البوت الداخلي بتاع app.js — بنستناه يخلص الأول
      try { run("S.meta = { settings: { company_name: 'ديزل' }, user: { name: 'موظف تجربة', role: 'admin' }, lists: { price_units_selectable: ['طن', 'كيلو', 'عربية'] } };"); } catch (e) { }
      // بنفحص العقدة اللي pricePanel بيرجّعها نفسها (مش #main) — البوت الداخلي بيغيّر الصفحة لوحده
      const box = await run('(async () => pricePanel({ code: ' + JSON.stringify(stageJson.code || 'OF-X') + ", price: 0, exp_cost: 0, unit: 'طن' }))()");
      await run('new Promise((r) => setTimeout(r, 120))');   // checkStage نداء شبكة — بنستنى الشرط
      return { w, doc: w.document, box, run };
    }

    if (shots.missing) {
      const R = await renderScreen(shots.missing);
      const rows = R.box.querySelectorAll('.dz-docrow');
      const txt = R.box.textContent;
      ok(rows.length >= 1, '١٢) الشاشة بتعرض سطور المستندات قبل الضغط (مش رسالة عامة)', rows.length);
      ok(txt.indexOf(KIND_CR) >= 0 && txt.indexOf('ناقص') >= 0, '١٣) السطر فيه اسم المستند وحالته', txt.slice(0, 160));
      ok(/ارفع|راجع سبب الرفض|اعتمده من طابور|سجّل نوع العميل/.test(txt), '١٤) السطر بيقول المطلوب منه بالظبط', txt.slice(0, 200));
      const btn = Array.from(R.box.querySelectorAll('button')).filter((b) => String(b.textContent || '').trim() === 'سعّر')[0];
      ok(!!btn && btn.disabled === true, '١٥) زرار «سعّر» مقفول والسطر ظاهر قبله (مفيش رفض بعد الضغط)', btn && btn.disabled);
      ok(txt.indexOf('حاجز مستندات') >= 0, '١٦) العنوان لسه بيقول إنه حاجز مستندات مش رفض للطلب', txt.slice(0, 120));
      // الشكل: الحالة مرة واحدة كشارة بلون · فاصل بين الصفوف · الاسم يمين والشارة في الطرف
      const _r0 = rows[0], _b0 = _r0 && _r0.querySelector('.dz-badge');
      ok(!!_b0, '٢١) الحالة شارة (dz-badge) جنب الاسم مش كلمة في النص', _r0 && _r0.textContent);
      const _allBadges = Array.from(R.box.querySelectorAll('.dz-badge')).map((b) => String(b.getAttribute('style') || ''));
      ok(_allBadges.length >= 2 && _allBadges.every((x) => /background:\s*transparent/.test(x)), '٢١ب) كل الشارات بنفس المعالجة (خلفية فاتحة + خط بلونه) — اللون بس هو اللي يفرّق', _allBadges.join(' | ').slice(0, 200));
      const _bs = String((_b0 && _b0.getAttribute('style')) || '');
      ok(/border:\s*1px solid/.test(_bs) && /color:/.test(_bs), '٢٢) الشارة بلون (حد + خط بلون الحالة) — نفس الشكل للتلاتة', _bs);
      const _word = _b0 ? String(_b0.textContent || '').trim() : '';
      ok(!!_word && String(_r0.textContent || '').split(_word).length - 1 === 1, '٢٣) كلمة الحالة مكررتش في السطر (مرة واحدة بس)', _r0 && _r0.textContent);
      const _rowLine = _r0 && _r0.firstElementChild;
      ok(!!_rowLine && /justify-content:\s*flex-start/.test(String(_rowLine.getAttribute('style') || '')), '٢٤) الاسم والشارة جنب بعض على سطر واحد (الشارة مش على طرف الصندوق)', _rowLine && _rowLine.getAttribute('style'));
      const _lastRow = rows[rows.length - 1];
      ok(rows.length > 1 && /border-bottom:\s*1px/.test(String(rows[0].getAttribute('style') || '')) && /border-bottom:\s*0/.test(String(_lastRow.getAttribute('style') || '')), '٢٥) فاصل بين الصفوف ومفيش فاصل بعد آخر صف', rows.length);
      ok(/padding:\s*2px 10px/.test(String(R.box.querySelector('.dz-docrows').getAttribute('style') || '')), '٢٦) الصفوف جوه صندوق بمسافة من الحد', R.box.querySelector('.dz-docrows').getAttribute('style'));
      R.w.close();
    } else { bad++; console.log('✗ x DOC-GATE-SCREEN-ROW: ١٢-١٦ مفيش رد سيرفر للسيناريو'); }

    if (shots.rejected) {
      const R = await renderScreen(shots.rejected);
      const txt = R.box.textContent;
      ok(txt.indexOf('مرفوض') >= 0, '١٧) المستند المرفوض بيظهر بحالته «مرفوض» على الشاشة', txt.slice(0, 200));
      R.w.close();
    }

    if (shots.passed) {
      const R = await renderScreen(shots.passed);
      const rows = R.box.querySelectorAll('.dz-docrow');
      ok(rows.length === 0, '١٨) كل المستندات معتمدة ⇒ مفيش سطور على الشاشة', rows.length);
      const txt = R.box.textContent;
      ok(txt.indexOf('حاجز مستندات') < 0, '١٩) مفيش تحذير مستندات لما كل حاجة معتمدة', txt.slice(0, 120));
      R.w.close();
    }

    if (shots.type) {
      const R = await renderScreen(shots.type);
      const txt = R.box.textContent;
      ok(txt.indexOf('نوع الحساب') >= 0 && txt.indexOf('نوع العميل') >= 0, '٢٠) نوع الحساب الناقص ظاهر كسطر ومعه المطلوب', txt.slice(0, 200));
      R.w.close();
    }
  } catch (e) {
    bad++; console.log('✗ x DOC-GATE-SCREEN-ROW: استثناء — ' + (e && e.message) + '\n' + String(e && e.stack || '').split('\n').slice(0, 3).join('\n'));
  }
  console.log('COUNTER ok=' + pass + ' bad=' + bad);
  process.exit(bad || !pass ? 1 : 0);
})();
