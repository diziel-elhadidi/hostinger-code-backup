'use strict';
// ============================================================================
// agentpublish.js — النشر على الوكلاء وطلب العروض منهم:
//   UJ-PRICE-09 · تجهيز قائمة النشر — الوكلاء والوكلاء المؤهلون حسب نوع الشاحنة
//   UJ-PRICE-10 · النشر وطلب العروض — مهلة الرد بالساعات وملاحظة للوكلاء
// ----------------------------------------------------------------------------
// القواعد:
//  • صفر إرسال تلقائي: النشر ضغطة بني آدم، والرسالة بتخرج من طابور notify.js نفسه عن طريق
//    agentwa.js (تحقق الرقم · سقف الساعة · مفتاح إيقاف · سجل). مفيش طابور تاني ومفيش توكن في الكود.
//  • التأهيل بيتقرا من البيانات نفسها: الوكيل مؤهل لنوع شاحنة لو عنده شاحنة مفعّلة من النوع ده
//    (truck_agents active → trucks.type). مفيش جدول تأهيل مخترع ولا قايمة مكتوبة في الكود.
//  • مهلة الرد بالساعات **إلزامية** (من ١ إلى ٧٢٠) — مفيش مهلة افتراضية مخترعة في الكود.
//  • رد الوكيل بيتسجل في الطلب وفي سجل أسعار السوق (price_log · جانب المورد) — نفس السجل القائم.
//  • كل نص عربي وإنجليزي.
// ============================================================================
const M = require('./meta');
const D = require('./db');

const ST = {
  pending: { ar: 'بانتظار الرد', en: 'Waiting' },
  replied: { ar: 'تم الرد', en: 'Replied' },
  declined: { ar: 'اعتذر', en: 'Declined' },
  late: { ar: 'فات الميعاد', en: 'Late' },
  blocked: { ar: 'الرسالة ما خرجتش', en: 'Message blocked' },
  void: { ar: 'ملغى', en: 'Void' },
};
const VIA = ['واتساب', 'مكالمة', 'تطبيق الوكيل', 'أخرى'];
const BASIS = ['للنقلة', 'للطن', 'للبالتة'];
const norm = (s) => String(s || '').trim().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/\s+/g, ' ');
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;
const who = (u) => (u && (u.name || u.username)) || 'system';
// الطلب من الجدول مباشرة (مش من كاش compute) — النشر ما يحتاجش أرقام محسوبة
function offerRow(code) { try { return D.db.prepare('SELECT * FROM offers WHERE code=?' + D.noTest('offers')).get(String(code || '')) || null; } catch (e) { try { require('./procsafe').note('silent_empty_read', e, { where: 'agentpublish.js:33' }); } catch (x) {} return null; } }

let ready = false;
function ensure() {
  if (ready) return;
  D.db.exec(`CREATE TABLE IF NOT EXISTS agent_quote_requests(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT UNIQUE, offer TEXT NOT NULL, agent TEXT, party TEXT, agent_name TEXT,
    truck_type TEXT, hours INTEGER, deadline TEXT, note TEXT,
    status TEXT NOT NULL DEFAULT 'pending', blocked_why TEXT, wa_id INTEGER,
    price REAL, basis TEXT, trucks INTEGER, reply_note TEXT, replied_at TEXT, replied_by TEXT, via TEXT,
    created_at TEXT, created_by TEXT)`);
  D.db.exec('CREATE INDEX IF NOT EXISTS agent_qr_offer ON agent_quote_requests(offer)');
  D.db.exec('CREATE INDEX IF NOT EXISTS agent_qr_agent ON agent_quote_requests(agent)');
  ready = true;
}

// ---------- تأهيل الوكلاء حسب نوع الشاحنة ----------
const AGENT_TYPES = ['مورد', 'مالك فرد', 'بروكر'];
const DEAD_STATUS = ['في صيانة', 'خارج الخدمة'];

function agentTrucks(agentCode) {
  ensure();
  let rows = [];
  try {
    rows = D.db.prepare(`SELECT t.code, t.type, t.head_plate, t.status, t.supplier
      FROM truck_agents ta JOIN trucks t ON t.code=ta.truck
      WHERE ta.agent=? AND ta.status='active'`).all(String(agentCode));
  } catch (e) { rows = []; }
  // الوكيل اللي هو نفسه المورد على شاحناته (مالك فرد/بروكر مسجّل مورد): شاحناته بتتحسب كمان
  try {
    // TEST-FILTER: صف واحد بالكود (ربط الوكيل بشاحناته) — مش قايمة ولا عدّاد
    const p = D.db.prepare('SELECT code FROM parties WHERE UPPER(code)=?').get(String(agentCode || '').toUpperCase());
    if (p) rows = rows.concat(D.db.prepare('SELECT code, type, head_plate, status, supplier FROM trucks WHERE supplier=?').all(p.code));
  } catch (e) { /* الجدول مش موجود — بنكمل باللي معانا */ }
  const seen = new Set(); const out = [];
  for (const t of rows) { if (seen.has(t.code)) continue; seen.add(t.code); out.push(t); }
  return out;
}

// الوكيل مؤهل لنوع الشاحنة لو عنده شاحنة من النوع ده مش واقفة
function qualifiedFor(agentCode, truckType) {
  const want = norm(truckType);
  const trucks = agentTrucks(agentCode);
  const usable = trucks.filter((t) => !DEAD_STATUS.includes(String(t.status || '')));
  if (!want) return { qualified: usable.length > 0, why: usable.length ? null : { ar: 'الوكيل مالوش شاحنات مفعّلة', en: 'Agent has no active trucks' }, trucks: usable };
  const hit = usable.filter((t) => norm(t.type) === want);
  return {
    qualified: hit.length > 0, trucks: hit,
    why: hit.length ? null : { ar: 'الوكيل مالوش شاحنة نوعها ' + truckType, en: 'Agent has no truck of type ' + truckType },
  };
}

// قائمة النشر (UJ-PRICE-09): نوع شاحنة الطلب + الوكلاء المؤهلين + المؤهلين اللي اتطلبوا قبل كده
function publishList(offerCode) {
  ensure();
  const f = offerRow(offerCode);
  if (!f) { const e = new Error('الطلب غير موجود'); e.status = 404; throw e; }
  const truckType = String(f.truck_type || '').trim();
  let agents = [];
  try { agents = D.db.prepare(`SELECT code, name, phone, status FROM agents WHERE COALESCE(status,'') NOT IN ('موقوف','ملغي') ORDER BY name LIMIT 500`).all(); } catch (e) { agents = []; }
  const asked = new Map();
  for (const r of D.db.prepare('SELECT agent, status FROM agent_quote_requests WHERE offer=?').all(f.code)) asked.set(r.agent, r.status);
  const WA = require('./agentwa');
  const rows = agents.map((a) => {
    const q = qualifiedFor(a.code, truckType);
    const types = [...new Set(agentTrucks(a.code).map((t) => String(t.type || '').trim()).filter(Boolean))];
    // TEST-FILTER: صف واحد بالكود — مفيش قايمة ولا عدّاد
    const party = (() => { try { return D.db.prepare('SELECT code FROM parties WHERE UPPER(code)=?').get(String(a.code).toUpperCase()); } catch (e) { try { require('./procsafe').note('silent_empty_read', e, { where: 'agentpublish.js:101' }); } catch (x) {} return null; } })();
    const ph = party ? WA.state(party.code) : { ok: false, code: 'NOT_FOUND' };
    return {
      agent: a.code, name: a.name, truck_types: types, qualified: q.qualified, qualified_trucks: q.trucks.length,
      why: q.why, asked: asked.get(a.code) || null,
      phone_mask: ph.phone_mask || null, phone_ok: ph.ok === true, phone_state: ph.ok ? 'verified' : (ph.code || 'unverified'), phone_why: ph.ok ? null : ph.reason,
    };
  });
  rows.sort((x, y) => (y.qualified - x.qualified) || (y.phone_ok - x.phone_ok) || String(x.name).localeCompare(String(y.name)));
  return {
    offer: f.code, truck_type: truckType || null, from_place: f.from_place || null, to_place: f.to_place || null,
    untyped_offer: !truckType,
    agents: rows, qualified: rows.filter((r) => r.qualified).length, ready_to_send: rows.filter((r) => r.qualified && r.phone_ok && !r.asked).length,
    labels: { status: ST },
    note: truckType ? null : { ar: 'الطلب مش محدد نوع شاحنة — كل وكيل عنده شاحنات مفعّلة بيتحسب مؤهل', en: 'Offer has no truck type — any agent with active trucks counts as qualified' },
  };
}

// ---------- النشر وطلب العروض (UJ-PRICE-10) ----------
function deadlineFrom(hours, bad) {
  if (hours == null || hours === '') throw bad('مهلة الرد بالساعات مطلوبة (من ١ إلى ٧٢٠)');
  const h = Number(hours);
  if (!(h > 0) || h > 720) throw bad('مهلة الرد بالساعات (من ١ إلى ٧٢٠)');
  return { hours: Math.round(h), deadline: new Date(Date.now() + h * 3600000).toISOString() };
}

function publish(b, u) {
  ensure();
  const bad = (m) => Object.assign(new Error(m), { status: 400 });
  const f = offerRow(b && b.offer);
  if (!f) { const e = new Error('الطلب غير موجود'); e.status = 404; throw e; }
  if (['مرفوض', 'ملغي'].includes(String(f.status || ''))) throw bad('الطلب مقفول — مفيش نشر عليه');
  const { hours, deadline } = deadlineFrom(b && b.hours, bad);
  const note = String((b && b.note) || '').trim().slice(0, 300);
  const want = [...new Set((Array.isArray(b && b.agents) ? b.agents : []).map((x) => String(x || '').trim()).filter(Boolean))];
  if (!want.length) throw bad('اختار وكيل واحد على الأقل من قائمة النشر');
  const truckType = String(f.truck_type || '').trim();
  // التأهيل شرط: مفيش نشر على وكيل مش مؤهل لنوع الشاحنة
  const notQ = want.filter((a) => !qualifiedFor(a, truckType).qualified);
  if (notQ.length) throw bad('وكلاء مش مؤهلين لنوع الشاحنة ' + (truckType || '(غير محدد)') + ': ' + notQ.join('، '));
  const existing = D.db.prepare('SELECT agent FROM agent_quote_requests WHERE offer=? AND status<>?').all(f.code, 'void').map((r) => r.agent);
  const dups = want.filter((a) => existing.includes(a));
  if (dups.length) throw bad('اتطلب من الوكلاء دول قبل كده على نفس الطلب: ' + dups.join('، '));

  const route = [f.from_place, f.to_place].filter(Boolean).join(' ← ');
  const WA = require('./agentwa');
  const out = { offer: f.code, hours, deadline, note: note || null, truck_type: truckType || null, created: [], blocked: [] };
  D.tx(() => {
    for (const agent of want) {
      const a = (() => { try { return D.db.prepare('SELECT code,name FROM agents WHERE code=?').get(agent); } catch (e) { try { require('./procsafe').note('silent_empty_read', e, { where: 'agentpublish.js:150' }); } catch (x) {} return null; } })();
      // TEST-FILTER: صف واحد بالكود — مفيش قايمة ولا عدّاد
      const party = (() => { try { const p = D.db.prepare('SELECT code FROM parties WHERE UPPER(code)=?').get(String(agent).toUpperCase()); return p ? p.code : null; } catch (e) { try { require('./procsafe').note('silent_empty_read', e, { where: 'agentpublish.js:152' }); } catch (x) {} return null; } })();
      const ins = D.db.prepare(`INSERT INTO agent_quote_requests(code,offer,agent,party,agent_name,truck_type,hours,deadline,note,status,created_at,created_by)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`).run('', f.code, agent, party, a ? a.name : agent, truckType || null, hours, deadline, note || null, 'pending', D.now(), (u && u.username) || 'system');
      const id = Number(ins.lastInsertRowid);
      const code = 'APQ-' + String(id).padStart(4, '0');
      D.db.prepare('UPDATE agent_quote_requests SET code=? WHERE id=?').run(code, id);
      const row = { code, agent, name: a ? a.name : agent };
      // الرسالة: نفس نص قالب طلب عرض سعر، وفيه المهلة والملاحظة
      const body = 'عندنا نقلة ' + f.code + (route ? ' (' + route + ')' : '') + (truckType ? ' — نوع العربية ' + truckType : '') +
        '. محتاجين سعرك قبل ' + String(deadline).slice(0, 16).replace('T', ' ') + ' (مهلة ' + hours + ' ساعة).' + (note ? ' ملاحظة: ' + note : '') + ' رد بالسعر وعدد العربيات المتاحة.';
      let wa = null;
      try {
        if (!party) throw Object.assign(new Error('الوكيل مش مسجّل كطرف في الأطراف — سجّله الأول عشان رقمه يتأكد'), { code: 'NOT_FOUND' });
        wa = WA.send(party, { template: 'quote_request', ref: f.code, body, url: '/staff/#/offers/' + encodeURIComponent(f.code) }, u);
        D.db.prepare('UPDATE agent_quote_requests SET wa_id=? WHERE id=?').run(wa.id || null, id);
        out.created.push(Object.assign(row, { wa: wa.status, to: wa.to }));
      } catch (e) {
        const why = String((e && e.message) || e).slice(0, 200);
        D.db.prepare("UPDATE agent_quote_requests SET status='blocked', blocked_why=? WHERE id=?").run(why, id);
        out.blocked.push(Object.assign(row, { why, code: (e && e.code) || null }));
      }
    }
    try { D.audit((u && u.username) || 'system', 'agent_publish', 'offers', f.code, { agents: want, hours, deadline, note: note || null, blocked: out.blocked.length }); } catch (e) { console.error('agentpublish audit:', e && e.message); }
  });
  D.bump();
  out.list = list(f.code);
  out.note_ar = out.blocked.length ? 'الطلبات اتسجلت، والرسائل اللي ما خرجتش مكتوب سببها — مفيش رسالة ضاعت من غير سبب.' : null;
  return out;
}

// رد الوكيل: سعر أو اعتذار — وبيتسجل في سجل أسعار السوق كسعر مورد
function reply(code, b, u) {
  ensure();
  const bad = (m) => Object.assign(new Error(m), { status: 400 });
  const r = D.db.prepare('SELECT * FROM agent_quote_requests WHERE code=?').get(String(code));
  if (!r) { const e = new Error('طلب عرض الوكيل غير موجود'); e.status = 404; throw e; }
  if (!['pending', 'late', 'blocked'].includes(String(r.status))) throw bad('الطلب اتقفل — الرد مش متاح');
  const note = String((b && b.note) || '').trim().slice(0, 300);
  const via = VIA.includes(String(b && b.via)) ? String(b.via) : 'مكالمة';
  if (b && b.decline === true) {
    D.db.prepare("UPDATE agent_quote_requests SET status='declined', reply_note=?, replied_at=?, replied_by=?, via=? WHERE id=?").run(note || null, D.now(), who(u), via, r.id);
    D.bump();
    return { ok: true, status: 'declined', code: r.code };
  }
  const price = Number(b && b.price);
  if (!(price > 0)) throw bad('السعر لازم يكون أكبر من صفر');
  const basis = BASIS.includes(String(b && b.basis)) ? String(b.basis) : BASIS[0];
  const trucks = b && b.trucks != null && b.trucks !== '' ? Math.max(1, Math.round(Number(b.trucks))) : null;
  D.tx(() => {
    D.db.prepare("UPDATE agent_quote_requests SET status='replied', price=?, basis=?, trucks=?, reply_note=?, replied_at=?, replied_by=?, via=? WHERE id=?")
      .run(r2(price), basis, trucks, note || null, D.now(), who(u), via, r.id);
    // سجل أسعار السوق: نفس جدول price_log اللي بيسجل أسعار الموردين — الوكيل سعر مورد
    try {
      const f = offerRow(r.offer);
      if (f && r.party) require('./pricelog').add('مورد', 'عرض وكيل', f, { party: r.party, price: r2(price), basis, trucks, via, by: who(u), ref: r.code, truck: r.truck_type });
    } catch (e) { console.error('agentpublish price_log:', e && e.message); }
    try { D.audit((u && u.username) || 'system', 'agent_publish_reply', 'offers', r.offer, { code: r.code, agent: r.agent, price: r2(price), basis, via }); } catch (e) { console.error('agentpublish audit:', e && e.message); }
  });
  D.bump();
  return { ok: true, status: 'replied', code: r.code, price: r2(price), basis, trucks };
}

function view(r) {
  const now = Date.now();
  const late = r.status === 'pending' && r.deadline && Date.parse(r.deadline) < now;
  const st = late ? 'late' : String(r.status || 'pending');
  return {
    code: r.code, offer: r.offer, agent: r.agent, agent_name: r.agent_name, party: r.party, truck_type: r.truck_type || null,
    hours: r.hours, deadline: r.deadline, note: r.note || '', status: st, status_label: ST[st] || { ar: st, en: st },
    blocked_why: r.blocked_why || null, price: r.price == null ? null : +r.price, basis: r.basis || null, trucks: r.trucks ?? null,
    reply_note: r.reply_note || '', replied_at: r.replied_at || null, via: r.via || null,
    remaining_hours: r.deadline && !r.replied_at ? r2(Math.max(0, (Date.parse(r.deadline) - now) / 3600000)) : null,
    created_at: r.created_at, created_by: r.created_by,
  };
}

function list(offer) {
  ensure();
  let rows = [];
  try { rows = offer ? D.db.prepare('SELECT * FROM agent_quote_requests WHERE offer=? ORDER BY id DESC').all(String(offer)) : D.db.prepare('SELECT * FROM agent_quote_requests ORDER BY id DESC LIMIT 300').all(); } catch (e) { rows = []; }
  const out = rows.map(view);
  return { offer: offer || null, rows: out, count: out.length, labels: { status: ST, via: VIA, basis: BASIS },
    totals: { asked: out.length, replied: out.filter((x) => x.status === 'replied').length, declined: out.filter((x) => x.status === 'declined').length, late: out.filter((x) => x.status === 'late').length, blocked: out.filter((x) => x.status === 'blocked').length } };
}

const READERS = ['admin', 'executive', 'operations', 'sales', 'sales_mgr', 'ops_mgr', 'accountant', 'data'];
const WRITERS = ['admin', 'executive', 'operations', 'ops_mgr', 'sales', 'sales_mgr'];

async function route(ctx) {
  const { req, res, url, p, method, u, send, readBody, forbid, nf, bad } = ctx;
  if (!p || p[0] !== 'agent-publish') return false;
  if (!u) throw forbid('تسجيل الدخول مطلوب');
  if (!READERS.includes(String(u.role || ''))) throw forbid('النشر على الوكلاء للتشغيل والمبيعات والإدارة');
  if (method === 'GET') {
    if (p[1] === 'list') return send(res, 200, list(url.searchParams.get('offer'))), true;
    if (p[1] === 'publish-list') return send(res, 200, publishList(url.searchParams.get('offer'))), true;
    if (!p[1]) return send(res, 200, list(url.searchParams.get('offer'))), true;
    throw nf();
  }
  if (method !== 'POST') throw nf();
  if (!WRITERS.includes(String(u.role || ''))) throw forbid('النشر على الوكلاء للتشغيل والمبيعات والإدارة');
  const b = (await readBody(req)) || {};
  if (!p[1] || p[1] === 'publish') return send(res, 200, publish(b, u)), true;
  if (p[2] === 'reply') return send(res, 200, reply(p[1], b, u)), true;
  throw nf();
}

module.exports = { ensure, qualifiedFor, agentTrucks, publishList, publish, reply, list, route, ST, VIA, BASIS, qualified: qualifiedFor };
