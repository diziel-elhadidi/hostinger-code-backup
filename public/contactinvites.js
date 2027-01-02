/* contactinvites.js — FEAT-CONTACT-INVITES (بند الشيت): دعوة جهة اتصال من داخل التطبيق.
   الشغل:
     • اختيار رقم من جهات الاتصال (Contact Picker API لو المتصفح/التطبيق بيدعمها، وإلا إدخال يدوي).
     • POST /api/invite-links { phone, name, kind } ⇒ كود دعوة + لينك /join?c=<code>.
     • INVITE-TYPE (٢ يناير ٢٠٢٧): الدعوة بقت بنوع حساب — النوع بيتحفظ مع الكود، والتسجيل بياخده من الكود
       مش من الفورم، فالمدعو مايقدرش يغيّره. الافتراضي «عميل» لو محدش اختار.
     • نص رسالة جاهزة للنسخ/المشاركة بلغة المستخدم (عربي/إنجليزي).
   حدود: مفيش أي مبلغ ولا فلوس هنا — دعوة بس. */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.dzContactInvites = api;
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  var T = {
    ar: {
      title: 'دعوة جهة اتصال',
      pick: 'اختار من جهات الاتصال',
      manual: 'أو اكتب الرقم',
      phone: 'رقم الموبايل',
      name: 'الاسم (اختياري)',
      kind: 'نوع الحساب',
      kind_hint: 'المدعو هيتسجل بالنوع ده، ومش هيقدر يغيّره وقت التسجيل.',
      party: 'نوع الطرف',
      party_hint: 'بيتسجل مع الدعوة وبيروح للحساب وقت التسجيل.',
      send: 'اعمل دعوة',
      copy: 'انسخ اللينك',
      share: 'شارك',
      done: 'الدعوة جاهزة',
      msg: 'انضم لديزل من اللينك ده:',
      msgKind: 'انضم لديزل كـ«{v}» من اللينك ده:',
      msgKindParty: 'انضم لديزل كـ«{v} — {p}» من اللينك ده:',
      bad_phone: 'رقم غير صالح',
      failed: 'مقدرناش نعمل الدعوة — حاول مرة أخرى'
    },
    en: {
      title: 'Invite a contact',
      pick: 'Pick from contacts',
      manual: 'Or type the number',
      phone: 'Mobile number',
      name: 'Name (optional)',
      kind: 'Account type',
      kind_hint: 'They register with this type and cannot change it at signup.',
      party: 'Party type',
      party_hint: 'Saved with the invite and carried to the account at signup.',
      send: 'Create invite',
      copy: 'Copy link',
      share: 'Share',
      done: 'Invite ready',
      msg: 'Join Diziel with this link:',
      msgKind: 'Join Diziel as a {v}:',
      msgKindParty: 'Join Diziel as a {v} ({p}):',
      bad_phone: 'Invalid number',
      failed: 'Could not create the invite — try again'
    }
  };

  // INVITE-TYPE: نفس أنواع الحساب اللي السيرفر بيقبلها (invites.js KINDS_AR) — مفيش نوع من عند الواجهة.
  var KINDS = ['client', 'driver', 'supplier', 'agent'];
  // نفس أسماء السيرفر (invites.js KINDS_AR) — اسم واحد للنوع في كل الشاشات
  var KIND_AR = { client: 'عميل', driver: 'سائق', supplier: 'مورد', agent: 'وكيل' };
  var KIND_EN = { client: 'Client', driver: 'Driver', supplier: 'Supplier', agent: 'Agent' };
  // INVITE-PARTY: نوع الطرف في دعوة المورد — نفس قايمة السيرفر (invites.js PARTY).
  var PARTY = [
    { key: 'owner', ar: 'مالك فرد', en: 'Individual owner' },
    { key: 'agent', ar: 'وكيل', en: 'Agent' },
    { key: 'provider', ar: 'مزوّد خدمة', en: 'Service provider' },
    { key: 'other', ar: 'تاني', en: 'Other' }
  ];
  var PARTY_BY_KEY = PARTY.reduce(function (m, x) { m[x.key] = x; return m; }, {});
  function partyOf(v) { return PARTY_BY_KEY[v] ? String(v) : null; }
  function partyLabel(v, lang) { var x = PARTY_BY_KEY[v]; return x ? (/^en/i.test(String(lang || '')) ? x.en : x.ar) : ''; }
  function kindOf(v) { return KIND_AR[v] ? String(v) : 'client'; }
  function kindLabel(kind, lang) {
    var L = /^en/i.test(String(lang || '')) ? 'en' : 'ar';
    return (L === 'en' ? KIND_EN : KIND_AR)[kindOf(kind)];
  }

  function t(lang, k) { var L = /^en/i.test(String(lang || '')) ? 'en' : 'ar'; return (T[L] && T[L][k]) || k; }

  function phoneOf(v) { return String(v == null ? '' : v).replace(/[^\d+]/g, '').trim(); }
  function phoneOk(v) { return /^\+?\d{8,15}$/.test(phoneOf(v)); }

  // من نتيجة جهاز الاتصال (Contact Picker بيرجّع {tel:[...], name:[...]}) لصف واحد
  function fromContact(c) {
    c = c || {};
    var tel = c.tel || c.phone || c.number || '';
    if (Array.isArray(tel)) tel = tel[0] || '';
    var name = c.name || '';
    if (Array.isArray(name)) name = name[0] || '';
    return { phone: phoneOf(tel), name: String(name || '').trim().slice(0, 80) };
  }

  function canPick(nav) {
    var n = nav || (typeof navigator !== 'undefined' ? navigator : null);
    return !!(n && n.contacts && typeof n.contacts.select === 'function');
  }

  function pickContact(nav) {
    var n = nav || (typeof navigator !== 'undefined' ? navigator : null);
    if (!canPick(n)) return Promise.resolve(null);
    return n.contacts.select(['tel', 'name'], { multiple: false })
      .then(function (rows) { return rows && rows.length ? fromContact(rows[0]) : null; })
      .catch(function () { return null; });
  }

  function bodyFor(c) {
    var r = fromContact(c);
    var k = kindOf(c && c.kind);
    var out = { phone: r.phone, name: r.name || undefined, kind: k };
    var p = partyOf(c && c.party);
    if (k === 'supplier' && p) out.party = p;   // نوع الطرف للمورد بس
    return out;
  }

  function linkOf(invite, origin) {
    var code = (invite && (invite.code || invite.c)) || '';
    var base = String(origin || (typeof location !== 'undefined' ? location.origin : '') || '');
    return base + '/join?c=' + code;
  }

  function shareText(invite, lang, origin) {
    var k = (invite && (invite.kind || (invite.invite && invite.invite.kind))) || 'client';
    var p = partyLabel(invite && invite.party, lang);
    var line = (k === 'supplier' && p)
      ? t(lang, 'msgKindParty').replace('{v}', kindLabel(k, lang)).replace('{p}', p)
      : t(lang, 'msgKind').replace('{v}', kindLabel(k, lang));
    return line + ' ' + linkOf(invite, origin);
  }

  // send: بيعمل الدعوة فعلًا. fetchImpl بيتحط من الاختبار
  function send(contact, opts) {
    var o = opts || {};
    var f = o.fetch || (typeof fetch !== 'undefined' ? fetch : null);
    var body = bodyFor(contact);
    if (!phoneOk(body.phone)) return Promise.reject(new Error(t(o.lang, 'bad_phone')));
    if (!f) return Promise.reject(new Error(t(o.lang, 'failed')));
    // FETCH-CAP (١ يناير ٢٠٢٧): fetch من غير سقف ممكن يعلّق للأبد — والزرار اللي مستنيه بيفضل مقفول.
    var ac = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    var tid = ac ? setTimeout(function () { try { ac.abort(); } catch (e) { } }, 20000) : 0;
    var pr = f('/api/invite-links', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: ac ? ac.signal : undefined
    });
    return pr.then(function (r) {
      return r.json().then(function (j) {
        if (!r.ok) throw new Error((j && (j.error || j.message)) || t(o.lang, 'failed'));
        return j;
      });
    }).then(function (v) { clearTimeout(tid); return v; }, function (e) {
      clearTimeout(tid);   // السقف بيتشال في النجاح والفشل
      if (e && e.name === 'AbortError') throw new Error(t(o.lang, 'failed'));
      throw e;
    });
  }

  return { t: t, phoneOf: phoneOf, phoneOk: phoneOk, fromContact: fromContact, canPick: canPick,
    pickContact: pickContact, bodyFor: bodyFor, linkOf: linkOf, shareText: shareText, send: send,
    kindOf: kindOf, kindLabel: kindLabel, KINDS: KINDS, KIND_AR: KIND_AR, KIND_EN: KIND_EN,
    partyOf: partyOf, partyLabel: partyLabel, PARTY: PARTY, STRINGS: T };
});
