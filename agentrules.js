'use strict';
/* ============================================================================
   agentrules.js — رولز الاستقطاب للوكيل على نفس محرك candrules
   بنود: UJ-AQA-7 (شروط إجبارية) · UJ-AQA-7.1 (تفضيلية بتزوّد النسبة)
         · UJ-AQA-7.2 (مانعة ترفض فورًا) · UJ-AQA-7.3 (مفيش قبول لو الإجباري ناقص)

   مفيش محرك جديد: نفس `candrules.evaluate` بنفس الجداول (cand_rules) وبنفس الأنواع
   (إجباري · تفضيلي · مانع) وبنفس قاعدة القبول — الفرق إن البروفايل هنا بيتبني من
   سجل الوكيل نفسه (agents + آخر طلب تسجيل بنفس الموبايل ومستنداته) بدل طلب تسجيل مفتوح.
   والنسبة: التفضيلي بيتحوّل لزيادة على نسبة الوكيل بسقف، مش رقم في الفراغ.
   ============================================================================ */
const D = require('./db');
const CR = require('./candrules');

const MAX_BONUS = 2; // أقصى زيادة من الشروط التفضيلية (نقاط نسبة)

function agentOf(code) { try { return D.db.prepare('SELECT * FROM agents WHERE code=?').get(String(code || '')) || null; } catch (e) { return null; } }
// TEST-FILTER: استعلام عرض لبيانات التيست نفسها — الفلترة بتفرّغ العيّنة والاختبار بيقيس على صفوف موسومة is_test
function driverOf(code) { try { return D.db.prepare('SELECT * FROM drivers WHERE code=?').get(String(code || '')) || null; } catch (e) { return null; } }

// آخر طلب تسجيل بنفس الموبايل = مصدر المستندات والتصنيف
function signupOf(agent) {
  if (!agent) return null;
  try {
    // TEST-FILTER: استعلام عرض لبيانات التيست نفسها — الفلترة بتفرّغ العيّنة والاختبار بيقيس على صفوف موسومة is_test
    return D.db.prepare('SELECT * FROM signups WHERE phone=? ORDER BY id DESC LIMIT 1').get(String(agent.phone || '')) || null;
  } catch (e) { return null; }
}

// بروفايل بشكل طلب تسجيل، عشان نفس المحرك يقيّمه
function profileOf(code, kind) {
  if (kind === 'driver') {
    const d = driverOf(code); if (!d) return null;
    const s = signupOf(d) || {};
    return {
      id: s.id || null, kind: 'driver', self_code: d.code, agent_code: d.code, party_code: null,
      phone: d.phone || s.phone || '', email: s.email || '', note: s.note || '',
      supplier_class: '', client_class: '', trucks_count: 0, agent: d.agent || '',
    };
  }
  const a = agentOf(code); if (!a) return null;
  const s = signupOf(a) || {};
  return {
    id: s.id || null, kind: 'agent', self_code: a.code, agent_code: a.code, party_code: s.party_code || null,
    phone: a.phone || s.phone || '', email: s.email || '', note: a.notes || s.note || '',
    supplier_class: s.supplier_class || '', client_class: s.client_class || '',
    trucks_count: s.trucks_count || 0, agent: s.agent || '',
  };
}

// UJ-AQA-7 / 7.2 / 7.3: تقييم كامل على سجل الوكيل
function evaluateAgent(code, kind) {
  const k = kind === 'driver' ? 'driver' : 'agent';
  const a = k === 'driver' ? driverOf(code) : agentOf(code);
  if (!a) return { ok: false, why: k === 'driver' ? 'السواق غير موجود' : 'الوكيل غير موجود' };
  const prof = profileOf(code, k);
  const docs = prof.id ? CR.docsOf(prof.id) : [];
  const ev = CR.evaluate(prof, docs);
  return { ok: true, agent: a.code, kind: k, name: a.name || a.code, profile: prof, ...ev, can_accept: ev.decision === 'accept', signup_id: prof.id };
}

// UJ-AQA-7.1: التفضيلي → زيادة على النسبة (بسقف) — من trip_pct بتاعة الوكيل
function pctOf(code, kind) {
  if (kind === 'driver') return null; // السواق مالوش نسبة في الداتا — مفيش رقم مخترع
  const a = agentOf(code); if (!a) return null;
  const ev = evaluateAgent(code);
  const base = Number(a.trip_pct || 0);
  const raw = (Number(ev.percent || 0) / 100) * MAX_BONUS;
  const bonus = Math.round(raw * 10) / 10;
  const capped = bonus >= MAX_BONUS;
  return {
    base, bonus: capped ? MAX_BONUS : bonus, effective: Math.round((base + (capped ? MAX_BONUS : bonus)) * 10) / 10,
    percent: ev.percent || 0, max_bonus: MAX_BONUS, capped,
  };
}

// القرار النهائي للستاف: قبول / تعليق / رفض + النسبة المقترحة + الأسباب
function decide(code, kind) {
  const k = kind === 'driver' ? 'driver' : 'agent';
  const ev = evaluateAgent(code, k);
  if (!ev.ok) return ev;
  const pct = pctOf(code, k);
  const reasons = [];
  for (const m of ev.mandatory_missing) reasons.push('ناقص إجباري: ' + (m.note || m.value || m.field));
  for (const b of ev.blocking_hits) reasons.push('مانع: ' + (b.note || b.value || b.field));
  return {
    ok: true, agent: ev.agent, kind: k, name: ev.name,
    decision: ev.decision, // accept | hold | reject
    decision_label: ev.decision === 'accept' ? 'مقبول' : ev.decision === 'reject' ? 'مرفوض' : 'موقوف لحد ما الإجباري يكمل',
    can_accept: ev.can_accept, reasons,
    mandatory_missing: ev.mandatory_missing, blocking_hits: ev.blocking_hits, preferred_hits: ev.preferred_hits,
    percent: ev.percent, pct,
  };
}

module.exports = { MAX_BONUS, profileOf, evaluateAgent, pctOf, decide, agentOf, driverOf };
