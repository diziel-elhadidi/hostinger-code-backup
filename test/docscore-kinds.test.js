'use strict';
// test/docscore-kinds.test.js — ٢٢ ديسمبر ٢٠٢٦
// docscore بيطلب «توكيل» (١٥٪) و«صورة العربية — أمامي» (١٠٪) بمطابقة حرفية،
// والبوابة بترفع «التوكيل» و«صورة العربية». فالمستند المرفوع ماكانش بيتحسب أبدًا،
// والعربية تفضل «ناقصة» للأبد حتى لو كل مستنداتها موجودة.
const H = require('./_evharness').boot('dskinds');
const DS = require('../docscore');

const u = H.user('qa-dsk', 'operations', { email_verified: 1 });
H.ins('trucks', { code: 'TRK-K1', plate: 'K-1', status: 'نشط' });
const att = (kind) => H.ins('attachments', { entity: 'trucks', ref_code: 'TRK-K1', kind, name: kind + '.pdf', stored: 'x', created_at: new Date().toISOString() });
const ok = (id, kind) => H.ins('docscore_approvals', { entity: 'trucks', ref_code: 'TRK-K1', kind, attachment_id: id, state: 'معتمد', by_user: 'qa', at: new Date().toISOString() });

const before = DS.compute('trucks', 'TRK-K1');
const ownBefore = (before.items || []).find((i) => i.k === 'ownership') || {};
const phoBefore = (before.items || []).find((i) => i.k === 'photos') || {};
H.ok('قبل الرفع: الملكية ناقصة', ownBefore.state === 'missing', JSON.stringify(ownBefore).slice(0, 90));
H.ok('قبل الرفع: الصور ناقصة', phoBefore.state === 'missing', JSON.stringify(phoBefore).slice(0, 90));

const a1 = att('التوكيل'); ok(a1, 'التوكيل');
const a2 = att('صورة العربية'); ok(a2, 'صورة العربية');
const after = DS.compute('trucks', 'TRK-K1');
const own = (after.items || []).find((i) => i.k === 'ownership') || {};
const pho = (after.items || []).find((i) => i.k === 'photos') || {};
H.ok('رفع «التوكيل» → بند الملكية ok (١٥٪)', own.state === 'ok' && Number(own.w) === 15, JSON.stringify(own).slice(0, 110));
H.ok('رفع «صورة العربية» → بند الصور ok (١٠٪)', pho.state === 'ok' && Number(pho.w) === 10, JSON.stringify(pho).slice(0, 110));
H.ok('والنسبة زادت', Number(after.score) > Number(before.score), before.score + ' → ' + after.score);
H.ok('ومافيش «توكيل» ولا «صورة العربية — أمامي» في الناقص', !(after.missing || []).some((m) => /توكيل|صور/.test(String(m))), JSON.stringify(after.missing || []).slice(0, 120));
H.done();
