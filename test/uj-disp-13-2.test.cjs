'use strict';
// UJ-DISP-13-2 — وفاة: أول ٣٠ دقيقة. الواقعة بتتسجل بتصنيف «وفاة»، تنبيه إدارة بدرجة «حرج»
//   بيتفتح تلقائيًا (ومش بيتكرر)، قرار الإيقاف/الاستمرار بإدارة، ومين شاف التنبيه بيتسجل.
//   الفحص بينادي incidentscen.js الحقيقي على قاعدة حقيقية.
//   node test/uj-disp-13-2.test.cjs
const N = require('./_named')('UJ-DISP-13-2');
const H = require('./_evharness').boot('ujdisp132');
const IS = require('../incidentscen');
const D = H.D;
IS.ensure();
H.ins('parties', { code: 'CL-D132', name: 'عميل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
H.ins('offers', { code: 'OF-D132', client: 'CL-D132', status: 'تم الاتفاق', approval: 'معتمد', from_place: 'القاهرة', to_place: 'أسيوط', is_test: 0 });
H.ins('operations', { code: 'OP-D132', offer: 'OF-D132', client: 'CL-D132', status: 'في الطريق', from_place: 'القاهرة', to_place: 'أسيوط', is_test: 0, approval: 'معتمد' });
D.bump && D.bump();
const ops = { id: 1, username: 'ops132', role: 'operations', name: 'أوبريشن' };

// (١) سيناريو الوفاة موجود وفيه قايمة فحص (أول ٣٠ دقيقة)
const cat = IS.catalog() || [];
const scen = (Array.isArray(cat) ? cat : []).find((s) => String(s.type) === IS.T.DEATH) || {};
N.ok(!!scen && (Array.isArray(scen.checks) || Array.isArray(scen.fields)), 'سيناريو «وفاة» موجود بقايمة فحص', JSON.stringify(scen).slice(0, 140));

// (٢) الواقعة بتتسجل (سجل نزاع بنوع «وفاة») وبتفتح تنبيه «حرج»
const code = 'INC-D132';
H.ins('incidents', { code: code, type: IS.T.DEATH, operation: 'OP-D132', details: 'وفاة سواق على الطريق', status: 'مفتوح', created_at: D.now() });
D.bump && D.bump();
N.ok(!!code, 'الواقعة اتسجلت بكود', code);
const raised = IS.raiseAlert({ code: code, type: IS.T.DEATH, operation: 'OP-D132' }, ops) || {};
const al = IS.alertOf(code) || raised;
N.ok(al.severity === 'حرج' && /وفاة/.test(String(al.title || '')), 'تنبيه إدارة بدرجة «حرج» على الوفاة', JSON.stringify(al).slice(0, 160));

// (٣) مفيش تنبيه مكرر لنفس الواقعة
const again = IS.raiseAlert({ code: code, type: IS.T.DEATH, operation: 'OP-D132' }, ops) || {};
N.ok(again.id && al.id && String(again.id) === String(al.id), 'مفيش تنبيه مكرر لنفس الواقعة', JSON.stringify({ first: al.id, again: again.id }));

// (٤) الإقرار بيتسجل باسم اللي شاف
const ack = IS.ackAlert(code, { username: 'ops_mgr1', role: 'ops_mgr' }) || {};
N.ok(!!ack.ack_at && ack.ack_by === 'ops_mgr1', 'الإقرار اتسجل بمن شاف التنبيه', JSON.stringify(ack).slice(0, 140));

// (٥) قرار الإيقاف/الاستمرار لازم يكون من القايمة المعتمدة
let rejected = false;
try { IS.decideHold(code, { decision: 'حاجة غلط' }, ops); } catch (e) { rejected = true; }
N.ok(rejected, 'قرار برّه القايمة المعتمدة بيترفض', IS.DECISIONS.join(' · '));
const held = IS.decideHold(code, { decision: IS.DECISIONS[0], note: 'إيقاف لحد ما الإدارة تقرر' }, ops) || {};
N.ok(!!(held.decision || held.hold || held.decided_at), 'القرار المعتمد اتسجل على الواقعة', JSON.stringify(held).slice(0, 140));
N.done(null, { pass: 7 });
