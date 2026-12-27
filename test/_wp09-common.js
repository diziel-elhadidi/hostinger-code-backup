'use strict';
// test/_wp09-common.js — مساعد للتيستين الجداد بتوع عزل WP-09 (مش تيست بنفسه).
// بيحضّر البيئة في مجلد عشوائي ويعمل بوت للتطبيق ويرجّع مجموعة الجداول بالاسم.
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');

function stubEnvguard() {
  const egPath = require.resolve(path.join(ROOT, 'envguard'));
  require.cache[egPath] = { id: egPath, filename: egPath, loaded: true, children: [], paths: [], exports: {
    ROOTS: {}, assertBoot: () => ({ ok: true }), assertNotProdWrite: () => true, drillActive: () => false,
    isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }),
  } };
}

// بوت كامل في مجلد معيّن. بيرجّع { dir, count, tables, entries }.
function bootIn(dir) {
  fs.mkdirSync(dir, { recursive: true });
  process.env.DATA_DIR = dir;
  process.env.NODE_ENV = 'test';
  stubEnvguard();
  const D = require(path.join(ROOT, 'db'));
  const tables = D.db.prepare("select name from sqlite_master where type='table' and name not like 'sqlite_%' order by name").all().map((r) => r.name);
  return { dir, count: tables.length, tables, entries: fs.readdirSync(dir).sort() };
}

// الـ٦١ جدول اللي schemaboot بيعملها على قاعدة ناقصة (اتقاست من بوت نظيف على 4a60b4a7).
const SCHEMABOOT61 = [
  'debt_plans','debt_installments','debt_invoices','deposit_receipts','client_truck_asks','agent_quote_requests',
  'agent_targets','agent_referrals','contract_archive','owner_refresh','dz_payplan_warn','trip_calls','trip_call_signals',
  'agent_actions','backup_otp','bk_confirm_code','campaign_views','dz_coord','credit_notes','dz_customer_owner','idem_keys',
  'ka_tier_log','ka_credit_reviews','ka_manager_log','money_events','agent_nudges','knowledge_entries','ops_roles',
  'ops_role_runs','owner_incentive_rules','owner_incentive_awards','payment_demands','plan_proofs','plan_upload',
  'plan_decisions','offer_price_approvals','task_notes','task_edits','roadmap_imports','truck_plate_ops','seo_speed',
  'op_issue_alerts','terms_accept','owner_recovery_requests_v2','payment_receipts','payment_receipt_counters','credit_acks',
  'share_links','client_employees','comp_approvers','comp_caps','comp_policy','conflict_declarations','gov_meetings',
  'gov_meeting_decisions','investor_access','inv_prospects','docs_gate_approved','partner_share_history',
  'quote_price_approvals','profit_distributions',
];

module.exports = { ROOT, stubEnvguard, bootIn, SCHEMABOOT61 };
