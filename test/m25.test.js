'use strict';
// M25: maySeeSubject — بيشتغل على شجرة التيست (drill DB) بس. بيقرا عربية وسواق وطرف موجودين ويجرّب أدوار مختلفة. مفيش كتابة.
const H = require('./_harness'); H.prepare('m25');
const D = require('../db'), L = require('../linking');
const fail = [], ok = [];
const chk = (n, c) => (c ? ok : fail).push(n);
const tr = D.db.prepare("SELECT code FROM trucks WHERE trim(COALESCE(owner1,''))<>'' LIMIT 1").get();
if (!tr) { console.error('SKIP: مفيش عربية بمالك'); process.exit(2); }
const owners = L.ownersOfTruck(tr.code); const ownerParty = owners[0];
chk('موظف (accountant) يقرا', L.maySeeSubject({ id: 1, role: 'accountant', party: '' }, 'truck', tr.code));
chk('مالك العربية يقرا', L.maySeeSubject({ id: 2, role: 'portal', party: ownerParty }, 'truck', tr.code));
chk('عميل غريب مايقراش', !L.maySeeSubject({ id: 3, role: 'portal', party: 'ZZ-NOT-MINE' }, 'truck', tr.code));
chk('من غير party مايقراش', !L.maySeeSubject({ id: 4, role: 'portal', party: '' }, 'truck', tr.code));
chk('كود فاضي مايقراش', !L.maySeeSubject({ id: 5, role: 'portal', party: ownerParty }, 'truck', ''));
chk('طرف: نفسه يقرا', L.maySeeSubject({ id: 6, role: 'portal', party: ownerParty }, 'party', ownerParty));
chk('طرف: غيره لأ', !L.maySeeSubject({ id: 7, role: 'portal', party: 'ZZ-NOT-MINE' }, 'party', ownerParty));
chk('نوع غير معروف لأ', !L.maySeeSubject({ id: 8, role: 'portal', party: ownerParty }, 'order', tr.code));
if (fail.length) { console.error('FAIL', fail.join(' | ')); process.exit(1); } console.log('OK m25', ok.length, 'checks');
