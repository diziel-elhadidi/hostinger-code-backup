'use strict';
// ============================================================================
// test/batch3-review-followup.test.js — الحالات اللي جت من وكيل المراجعة.
//   مقاس على برود df069f5140 (٣١ ديسمبر ٢٠٢٦).
// ============================================================================
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const N = require('./_named')('BATCH3-FOLLOWUP');
const H = require('./_evharness').boot('batch3');
const D = H.D;

(async () => {
  // ===== 2244 · PUBLIC-LINK-404-W-TOKEN-PORTAL — لسه مش محسوم =====
  //   /portal: مفيش صفحة في public/ ولا مسار في السيرفر (٤٠٤ حقيقي في الكود، وممكن Caddy بيعمل rewrite على برود).
  //   /w/<token>: بيتحل من site.publicWatch عبر track_links — جرّبت أزرع توكن في قاعدة التيست ورجّع ٤٠٤،
  //   يعني المسار بيعتمد على حالة ربط حقيقية مش على صف مزروع. الحكم النهائي لازم يكون بفحص على برود بتوكن حقيقي.
  //   مش بحوّله لعيب ولا لنجاح من هنا — ده بند مفتوح.

  // ===== 652 · UI-026 — CSP مقابل السكربتات الجوّه (كل الصفحات العامة) =====
  // سياسة الموقع script-src 'self' من غير unsafe-inline ⇒ أي سكربت تنفيذي جوّه الصفحة مابيشتغلش.
  //   index.html نضيفة، لكن offline/reset/recover/verify لسه فيهم بلوك جوّه الصفحة ⇒ الزرار مابيشتغلش.
  //   (ld+json / template / text/plain مش سكربتات تنفيذية — مستثنيين.)
  try {
    const root = await H.call('GET', '/');
    const csp = String(((root.headers || {})['content-security-policy']) || ((root.headers || {})['Content-Security-Policy']) || '');
    const m = csp.match(/script-src([^;]*)/i);
    const inlineAllowed = /unsafe-inline/.test(m ? m[1] : '');
    N.ok(root.status === 200 && csp.length > 0, 'الصفحة الرئيسية بتفتح وفيها CSP', csp.slice(0, 80));
    const pages = ['/', '/offline', '/reset', '/recover', '/verify', '/join'];
    const bad = []; const skipped = [];
    for (const pth of pages) {
      const r = await H.call('GET', pth);
      if (r.status !== 200) { skipped.push(pth + '⇒' + r.status); continue; }
      const html = String(r.body || '');
      const blocks = html.match(/<script(?![^>]*\bsrc=)[^>]*>[\s\S]{0,4000}?<\/script>/gi) || [];
      const exec = blocks.filter((b2) => {
        if (/type\s*=\s*["'](application\/ld\+json|application\/json|text\/template|text\/plain)["']/i.test(b2)) return false;
        return b2.replace(/<script[^>]*>|<\/script>/gi, '').trim().length > 0;
      });
      if (!inlineAllowed && exec.length > 0) bad.push(pth + ' (' + exec.length + ')');
    }
    N.ok(bad.length === 0, 'مفيش سكربت تنفيذي جوّه أي صفحة عامة والـCSP مابيسمحش بالـinline', bad.join(' · ') + (skipped.length ? ' | مسارات مش مقاسة: ' + skipped.join(' ') : ''));
  } catch (e) { N.ok(false, 'UI-026 CSP وقع', String((e && e.message) || e)); }

  // ===== 2018 · UJ-DRV-10 — فصل المهام: السواق مايعتمدش مدفوعاته =====
  // نفس السواق على النقلة ⇒ ممنوع (حتى لو عنده بوابة دور) · سواق تاني مش مدير ⇒ ممنوع · مدير مدفوعات ⇒ مسموح.
  try {
    const LK = require(path.join(ROOT, 'linking'));
    H.ins('parties', { code: 'P-SOD', name: 'مالك العربية', type: 'مالك', status: 'نشط', reg_date: '2026-12-31' });
    H.ins('trucks', { code: 'TR-SOD', head_plate: 'س ط د 2018', owner_party: 'P-SOD', status: 'نشط' });
    const uD = H.user('qa-driver-sod', 'driver');
    const uM = H.user('qa-mgr-sod', 'portal');
    const uO = H.user('qa-other-sod', 'driver');
    H.ins('drivers', { code: 'DRV-SOD', name: 'سواق النقلة', user_id: uD });
    H.ins('drivers', { code: 'DRV-OTHER', name: 'سواق تاني', user_id: uO });
    H.ins('truck_manager_links', { truck: 'TR-SOD', manager_user_id: uM, scope: 'payments', status: 'نشط' });
    const trip = { code: 'OP-SOD', driver: 'DRV-SOD', truck: 'TR-SOD' };
    const me = { id: uD, username: 'qa-driver-sod', role: 'driver' };
    const mgr = { id: uM, username: 'qa-mgr-sod', role: 'portal' };
    const other = { id: uO, username: 'qa-other-sod', role: 'driver' };
    const self = LK.canApprovePayment(trip, me);
    N.ok(self && self.ok === false && self.code === 'self_approve', 'السواق مايعتمدش مدفوعات نقلته (self_approve)', JSON.stringify(self).slice(0, 120));
    const selfRole = LK.canApprovePayment(trip, me, { authority: 'role' });
    N.ok(selfRole && selfRole.ok === false && selfRole.code === 'self_approve', 'وحتى ببوابة دور على الفلوس ⇒ لسه ممنوع (فصل المهام بيفضل)', JSON.stringify(selfRole).slice(0, 120));
    const otherDrv = LK.canApprovePayment(trip, other);
    N.ok(otherDrv && otherDrv.ok === false && otherDrv.code === 'not_manager', 'سواق تاني مش مدير مدفوعات ⇒ ممنوع', JSON.stringify(otherDrv).slice(0, 120));
    const byMgr = LK.canApprovePayment(trip, mgr);
    N.ok(byMgr && byMgr.ok === true, 'مدير المدفوعات على العربية ⇒ مسموح', JSON.stringify(byMgr).slice(0, 120));
    const mgrSelf = LK.canApprovePayment({ code: 'OP-SOD2', driver: 'DRV-OTHER', truck: 'TR-SOD' }, other);
    N.ok(mgrSelf && mgrSelf.ok === false, 'سواق تاني على نفس العربية برضه ممنوع (مش مدير)', JSON.stringify(mgrSelf).slice(0, 110));
  } catch (e) { N.ok(false, 'UJ-DRV-10 وقع', String((e && e.message) || e)); }

  N.done();
})();
