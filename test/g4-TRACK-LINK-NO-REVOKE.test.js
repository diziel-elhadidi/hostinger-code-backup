'use strict';
// test/g4-TRACK-LINK-NO-REVOKE.test.js — مشاركة تتبع الرحلة مش قابلة للإلغاء:
//   زرار «إيقاف» بيكدب واللينك بيفضل شغال. المطلوب: اللينك العام يتقفل فعلاً بعد الإيقاف.
const { src, ok, done } = require('./_g4');
const PT = src('pubtrack.js');
ok(/function byTrackNo/.test(PT), 'pubtrack.js فيه byTrackNo (قراءة اللينك العام)');
// ١) هل اللينك بيتقفل؟ لازم عمود/علامة إلغاء + فحصها قبل الرد
ok(/revoked/i.test(PT), 'TRACK-LINK-NO-REVOKE · اللينك العام عنده علامة إلغاء (revoked)');
const fn = PT.slice(PT.indexOf('function byTrackNo'), PT.indexOf('function payload'));
ok(/revoked/i.test(fn), 'TRACK-LINK-NO-REVOKE · byTrackNo بيفحص الإلغاء قبل ما يرد', fn.replace(/\s+/g, ' ').slice(0, 200));
// ٢) هل فيه مسار إيقاف للّينك العام؟ (track.js stop بيقفل لينك السواق بس)
const TR = src('track.js');
ok(/p\[2\] === 'stop'/.test(TR), 'track.js فيه stop — بس للسواق/الموظفين على track_links');
ok(/track_no[\s\S]{0,80}revoked|revoke[\s\S]{0,80}track_no/.test(PT + TR), 'TRACK-LINK-NO-REVOKE · فيه مسار بيقفل رقم التتبع العام (track_no)');
done('TRACK-LINK-NO-REVOKE');
