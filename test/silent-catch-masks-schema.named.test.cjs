'use strict';
// SILENT-CATCH-MASKS-SCHEMA: إقلاع db.js على قاعدة نضيفة لازم يبني جداول الكود اللي كانت ناقصة وبتتبلع أخطاؤها
const N = require('./_named')('SILENT-CATCH-MASKS-SCHEMA');
const D = N.req('db');
const have = new Set(D.db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((r) => r.name));
const miss = ['agent_targets', 'agent_referrals', 'contract_archive', 'owner_refresh', 'trip_calls'].filter((t) => !have.has(t));
N.ok(miss.length === 0, 'الجداول موجودة بعد الإقلاع', 'ناقص=' + miss.join(','));
N.done();
