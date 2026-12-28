'use strict';
// test/g4-UI-013.test.js — UI-013: تطبيق العميل بيعمل POST portal/shipments/:code/share و share-stop
//   ومفيش handler للسيرفر لأي واحد فيهم ⇒ زرار مشاركة التتبع مابيعملش حاجة.
const { src, ok, done } = require('./_g4');
const P = src('portal.js');
const bundle = src('public/app/client/main.dart.js');
ok(/portal\/shipments\/" \+ a \+ "\/share"/.test(bundle) || /portal\/shipments\//.test(bundle), 'UI-013 · التطبيق بينادي portal/shipments/:code/share (من حزمة العميل في الريبو)');
ok(/share-stop/.test(bundle), 'UI-013 · التطبيق بينادي share-stop');
const shareHandler = /p\[1\] === 'shipments'[\s\S]{0,120}p\[3\] === 'share'/.test(P);
const stopHandler = /p\[1\] === 'shipments'[\s\S]{0,120}p\[3\] === 'share-stop'/.test(P);
ok(shareHandler, 'UI-013 · السيرفر عنده handler لـ POST portal/shipments/:code/share');
ok(stopHandler, 'UI-013 · السيرفر عنده handler لـ POST portal/shipments/:code/share-stop');
done('UI-013');
