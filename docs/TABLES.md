# الجداول — نظام ديزل

> الملف ده **آلي**: بيتولّد من قاعدة البيانات الحية (`~/domains/test.diziel.app/ops-data/app.db`) بـ`node docs/build.js`.

> ملاحظة: العلاقات في النظام **منطقية** (في الكود و`meta.js`) مش مفاتيح خارجية معلنة في SQLite، عشان كده عمود المفاتيح فاضي في أغلب الجداول. خريطة العلاقات الأساسية في [المعمارية](ARCHITECTURE.md).

| # | الجدول | الصفوف | الأعمدة | مفاتيح خارجية معلنة |
|---|---|---|---|---|
| 1 | `account_delete_requests` | 0 | 7: id, user_id, username, party, status, note, at | — |
| 2 | `activities` | 0 | 14: id, ref_e, ref_code, kind, note, remind_at, remind_to, done … | — |
| 3 | `admin_grants` | 0 | 8: id, username, section, granted_by, granted_at, expires_at, revoked_at, revoked_by | — |
| 4 | `advisor_deadlines` | 0 | 12: id, code, item_name, category, due_date, notes, status, notified_at … | — |
| 5 | `advisors` | 3 | 9: code, name, specialty, kind, contact, active, note, created_at … | — |
| 6 | `agent_alias` | 0 | 5: agent_key, layout_id, note, created_at, created_by | — |
| 7 | `agent_changes` | 6 | 13: id, truck, party, from_agent, to_agent, reason, status, created_at … | — |
| 8 | `agent_owner_links` | 6 | 9: id, agent, party, initiated_by, status, note, created_at, decided_at … | — |
| 9 | `agent_payouts` | 0 | 8: id, agent, amount, date, note, by, by_name, at | — |
| 10 | `agent_status` | 69 | 9: agent_key, name_ar, role, state, current_task, last_heartbeat, updated_by, updated_at … | — |
| 11 | `agent_todos` | 34 | 6: agent_key, todo_id, title, status, owner, updated_at | — |
| 12 | `agent_truck_requests` | 1 | 9: id, agent, party, data, status, truck, reason, created_at … | — |
| 13 | `agents` | 13 | 18: id, code, user_id, name, phone, area, track, status … | — |
| 14 | `alert_seen` | 0 | 3: user_id, key, seen_at | — |
| 15 | `api_audit` | 4 | 11: id, at, key_id, key_name, endpoint, method, status, latency_ms … | — |
| 16 | `api_hook_log` | 1 | 8: id, hook, event, at, status, attempts, error, duration_ms | — |
| 17 | `api_hooks` | 1 | 12: id, key_id, url, secret, events, active, created_at, created_by … | — |
| 18 | `api_idem` | 1 | 5: key_id, idem_key, endpoint, response, at | — |
| 19 | `api_keys` | 1 | 19: id, name, prefix, hash, side, party, scopes, rate_limit … | — |
| 20 | `app_items` | 41 | 7: id, app_key, src, ref, note, added_by, added_at | — |
| 21 | `app_stages` | 30 | 7: id, app, stage_no, stage_name, status, note, updated_at | — |
| 22 | `apps` | 5 | 8: key, name, owner_agent, owner_human, project_code, status, created_at, updated_at | — |
| 23 | `archived` | 0 | 4: ref_e, ref_code, at, by | — |
| 24 | `attachments` | 37 | 16: id, entity, ref_code, kind, name, mime, size, stored … | — |
| 25 | `audit` | 12965 | 8: id, at, user, action, entity, code, detail, ip | — |
| 26 | `auto_log` | 160 | 7: id, at, rule, ok, sent, detail, test | — |
| 27 | `auto_rules` | 6 | 6: key, cfg, last_slot, last_run, last_ok, last_msg | — |
| 28 | `auto_sent` | 160 | 3: rule, ref, at | — |
| 29 | `backup_auto` | 1 | 15: id, enabled, pw_enc, set_by, set_at, last_day, last_at, last_ok … | — |
| 30 | `backup_last_saved` | 1 | 8: id, name, folder, bytes, sha, verified, at, by | — |
| 31 | `backup_log` | 34 | 12: id, ts, user, dest, bytes, sha, ok, note … | — |
| 32 | `blocked_devices` | 0 | 5: user_id, did, label, blocked_at, blocked_by | — |
| 33 | `bol_confirms` | 0 | 8: id, bol_id, version, role, username, signer_name, action, confirmed_at | bol_id→bols.id |
| 34 | `bol_counters` | 2 | 2: key, val | — |
| 35 | `bol_decisions` | 0 | 9: id, bol_no, version, decision, reason, user_id, username, party … | — |
| 36 | `bol_pay_links` | 1 | 15: id, bol_id, bol_no, milestone, amount, cur, product_code, redirect_url … | — |
| 37 | `bol_payments` | 0 | 15: id, bol_id, operation, amount, cur, paid_at, ref, status … | out_channel_id→pay_channels.id · in_channel_id→pay_channels.id |
| 38 | `bol_signatures` | 0 | 7: id, bol_id, version, role, signer_name, method, signed_at | bol_id→bols.id |
| 39 | `bol_versions` | 7 | 6: id, bol_id, version, change_note, changed_by, changed_at | bol_id→bols.id |
| 40 | `bols` | 5 | 13: id, bol_no, seal_no, verify_code, op_code, wo_code, version, status … | — |
| 41 | `car_entries` | 6 | 14: id, truck, kind, category, amount, date, note, by_kind … | — |
| 42 | `cargo_safety` | 11 | 5: id, code, name_ar, active, sort | — |
| 43 | `cargo_trailers` | 37 | 2: cargo, trailer | — |
| 44 | `cargo_trucks` | 2 | 2: cargo, truck | — |
| 45 | `cargo_types` | 46 | 9: id, code, name_ar, name_en, descr, active, sort, created_at … | — |
| 46 | `cash_plan_items` | 0 | 17: id, kind, bucket, title, party, amount, cur, freq … | — |
| 47 | `chain_log` | 0 | 14: id, at, kind, truck, trailer, driver, agent, from_value … | — |
| 48 | `chat_history` | 0 | 4: id, role, text, at | — |
| 49 | `check_rules` | 5 | 9: rule_key, name, cond, tbl, field, reason, severity, active … | — |
| 50 | `chg_tmp` | 50 | 4: id, username, old_role, new_role | — |
| 51 | `client_cargo_types` | 2 | 4: id, party_code, name, created_at | — |
| 52 | `client_contracts` | 1 | 47: id, party_code, kind, trucks_count, truck_type, duration, from_place, to_place … | — |
| 53 | `client_credits` | 0 | 9: id, party_code, amount, cur, bol_id, bol_no, ref, source … | — |
| 54 | `client_places` | 6 | 11: id, party_code, label, name, addr, lat, lng, uses … | — |
| 55 | `comments` | 0 | 7: id, ref_e, ref_code, body, created_at, created_by_id, created_by | — |
| 56 | `company_docs` | 5 | 7: id, title, number, extra, expiry, state, sort | — |
| 57 | `contract_templates` | 3 | 10: id, name, terms_json, is_default, active, note, created_by, created_at … | — |
| 58 | `custody` | 6 | 24: id, code, date, operation, side, amount, method, received_by … | — |
| 59 | `dec_proofs` | 9 | 12: id, dec_code, kind, title, url, name, mime, size … | — |
| 60 | `dec_tasks` | 0 | 5: id, dec_code, task_code, at, by | — |
| 61 | `demo_hidden` | 0 | 5: entity, code, hidden, by, at | — |
| 62 | `demo_pref` | 2 | 3: username, on_, at | — |
| 63 | `dept_decisions` | 0 | 13: id, dept, subject, kind, title, details, status, decided_on … | — |
| 64 | `dept_staff` | 1 | 9: dept, username, level, p_add, p_edit, p_del, p_dec, set_by … | — |
| 65 | `dev_defects` | 32 | 15: id, title, details, severity, status, screen, plan_id, resolution … | — |
| 66 | `dev_doc_files` | 0 | 8: id, doc_id, name, mime, size, stored, by, at | — |
| 67 | `dev_docs` | 5 | 12: id, title, kind, status, link, note, role, updated_by … | — |
| 68 | `dev_plan` | 390 | 40: id, title, status, pct, pct_set, owner, owner_kind, note … | — |
| 69 | `dev_plan_hist` | 17 | 10: id, item_id, at, by, action, field, before, after … | — |
| 70 | `dev_plan_log` | 21 | 11: id, plan_id, at, by, action, ver, detail, reason … | — |
| 71 | `dev_plan_phases` | 26 | 3: plan_id, no, name | — |
| 72 | `dev_plan_proof` | 29 | 16: id, plan_id, kind, title, url, name, mime, size … | — |
| 73 | `dev_plans` | 9 | 13: id, name, kind, dept, note, created_by, created_at, frozen … | — |
| 74 | `device_locs` | 22 | 8: id, user_id, did, lat, lng, acc, ts, ip | — |
| 75 | `device_platforms` | 146 | 7: user_id, platform, did, ua, first_seen, last_seen, n | — |
| 76 | `docstore_tokens` | 0 | 11: id, name, prefix, hash, sections, created_by, created_at, last_used_at … | — |
| 77 | `document_access` | 13 | 9: id, doc_id, action, actor, actor_name, actor_kind, ip, detail … | — |
| 78 | `document_access_log` | 40 | 10: id, request_id, user_id, role, attachment_id, owner_ref, action, platform … | — |
| 79 | `document_access_requests` | 5 | 15: id, operation_id, attachment_id, doc_kind, requester_id, requester_role, reason, status … | attachment_id→attachments.id |
| 80 | `document_favorites` | 0 | 3: doc_id, username, at | — |
| 81 | `document_sections` | 10 | 5: key, title, roles, upload_roles, sort | — |
| 82 | `document_variants` | 0 | 11: id, doc_id, preset, stored, mime, ext, w, h … | — |
| 83 | `documents` | 0 | 27: id, code, name, mime, ext, kind, size, stored … | — |
| 84 | `driver_code_seq` | 6 | 2: n, at | — |
| 85 | `driver_contacts` | 0 | 11: id, at, operation, driver, driver_code, party, user_id, username … | — |
| 86 | `driver_invites` | 0 | 9: id, party, agent, driver, status, note, created_at, created_by … | — |
| 87 | `driver_links` | 11 | 13: id, driver, truck, party, status, note, requested_by, requested_at … | — |
| 88 | `driver_moves` | 0 | 11: id, code, date, driver, from_supplier, to_supplier, by, created_at … | — |
| 89 | `driver_unlinks` | 5 | 11: id, link, by_side, by_user, reason, status, admin_needed, decided_by … | — |
| 90 | `drivers` | 560 | 28: id, code, name, national_id, phone, phone2, license_no, license_class … | — |
| 91 | `dz_exec_tasks` | 0 | 10: id, title, status, task_date, request, plan, steps, source … | — |
| 92 | `dz_installment_intents` | 0 | 13: id, ref, party_id, party_label, request_ref, provider, rate_pct, note … | — |
| 93 | `dz_installment_lines` | 0 | 7: id, plan_id, seq, due_date, amount, status, paid_at | plan_id→dz_installments.id |
| 94 | `dz_installments` | 0 | 29: id, ref, party_id, party_label, total, down_payment, n, interval_days … | — |
| 95 | `dz_request_events` | 88 | 8: id, request_id, at, actor, kind, from_status, to_status, note | request_id→dz_requests.id |
| 96 | `dz_requests` | 88 | 12: id, ref, title, details, source, source_ref, status, owner_label … | — |
| 97 | `dz_social_links` | 0 | 13: id, user_key, platform, url, code, status, method, fail_reason … | — |
| 98 | `employees` | 101 | 11: id, code, name, role, phone, status, notes, created_at … | — |
| 99 | `expenses` | 0 | 23: id, code, date, category, amount, method, payee, truck … | — |
| 100 | `external_trips` | 0 | 8: id, truck, kind, by_party, start_date, price, status, created_at | — |
| 101 | `feature_advisor` | 0 | 8: id, feature_code, advisor_code, stance, opinion, source, at, by | — |
| 102 | `feature_proofs` | 100 | 12: id, feature_id, kind, title, url, note, name, mime … | — |
| 103 | `features` | 51 | 18: id, code, title, area, status, audience, pain, benefit … | — |
| 104 | `file_entries` | 12 | 9: id, group_id, name, kind, status, version, note, created_by … | — |
| 105 | `file_groups` | 3 | 8: id, key, label, descr, sort, auto, created_by, updated_at | — |
| 106 | `fin_permits` | 5 | 10: id, username, capability, granted_by, granted_at, reason, revoked_by, revoked_at … | — |
| 107 | `geo_cache` | 34 | 3: key, at, payload | — |
| 108 | `geo_places` | 39 | 7: id, name_ar, name_en, kind, lat, lng, region | — |
| 109 | `guide_events` | 598 | 6: id, user_id, event, step_id, role, ts | — |
| 110 | `guide_steps` | 50 | 9: id, role, stage, ord, title, body, media_id, action_url … | — |
| 111 | `hr_adjust` | 0 | 10: id, emp, month, date, kind, amount, note, payroll … | — |
| 112 | `hr_assign` | 0 | 3: emp, shift_id, site_ids | — |
| 113 | `hr_attendance` | 0 | 20: id, emp, username, day, in_at, in_lat, in_lng, in_acc … | — |
| 114 | `hr_leaves` | 0 | 13: id, emp, kind, from_date, to_date, days, reason, status … | — |
| 115 | `hr_pay` | 0 | 9: emp, salary, comm_basis, comm_pct, comm_fixed, leave_days, hire_date, updated_at … | — |
| 116 | `hr_payroll` | 0 | 19: id, emp, month, salary, commission, bonus, deductions, advances … | — |
| 117 | `hr_shifts` | 0 | 6: id, name, start_t, end_t, grace, active | — |
| 118 | `hr_sites` | 0 | 6: id, name, lat, lng, radius, active | — |
| 119 | `incidents` | 193 | 20: id, code, date, type, severity, status, title, operation … | — |
| 120 | `info_class` | 0 | 5: type_key, cls, roles, updated_at, updated_by | — |
| 121 | `installment_offers` | 1 | 16: id, code, provider, method, tenor_months, fee_pct, calc_method, late_fee_pct … | — |
| 122 | `installment_plans` | 1 | 33: id, code, customer, customer_name, offer, provider, method, tenor_months … | — |
| 123 | `installment_schedule` | 6 | 9: id, plan, seq, due_date, amount, paid_at, paid_amount, late_fee … | — |
| 124 | `interactions` | 0 | 17: id, code, date, party, lead, type, topic, outcome … | — |
| 125 | `landing_files` | 86 | 5: snap_id, name, size, sha, mtime | — |
| 126 | `landing_snaps` | 3 | 10: id, at, by, kind, files, bytes, sha, name … | — |
| 127 | `leads` | 1099 | 20: id, code, name, contact, phone, email, stage, source … | — |
| 128 | `ledger` | 447 | 33: id, code, date, type, party, operation, offer, doc_no … | — |
| 129 | `legal_docs` | 1 | 13: id, kind, audience, version, title, body, status, required … | — |
| 130 | `lic_services` | 11 | 10: id, code, name, category, fee, note, sort, active … | — |
| 131 | `lic_settings` | 1 | 9: id, enabled, margin_type, margin_value, finish_fees, confirmed, confirmed_note, updated_by … | — |
| 132 | `login_otp` | 22 | 5: user_id, hash, expires, attempts, sent_at | — |
| 133 | `nlog` | 3 | 8: id, code, kind, body, ref_kind, ref_no, actor, at | — |
| 134 | `notif_prefs` | 0 | 4: user_id, type, on_, updated_at | — |
| 135 | `notifications` | 12011 | 11: id, user_id, title, body, url, tag, at, read_at … | — |
| 136 | `offer_prices` | 556 | 10: id, offer, price, side, channel, reason, final, by … | — |
| 137 | `offers` | 581 | 107: id, code, date, client, lead, from_place, to_place, cargo … | — |
| 138 | `op_agent` | 4 | 10: id, operation, agent, party, pct, status, reason, created_at … | — |
| 139 | `op_stage_events` | 2420 | 12: id, op, stage, event_at, recorded_at, by_user, by_role, reason … | — |
| 140 | `operations` | 585 | 128: id, code, offer, start_date, driver, truck, broker, calc … | — |
| 141 | `owner_accounts` | 1 | 4: username, decision_txt, set_by, at | — |
| 142 | `owner_pay_accounts` | 0 | 13: id, owner_code, label, bank, account_no, iban, active, approved_by … | — |
| 143 | `owner_pay_accounts_log` | 0 | 7: id, account_id, owner_code, action, by_user, at, detail | — |
| 144 | `parties` | 69 | 37: id, code, name, type, phone, phone2, address, national_id … | — |
| 145 | `partner_grants` | 0 | 8: user_id, sections, sensitive, fin_manage, expires_at, suspended, granted_by, updated_at | — |
| 146 | `pay_channels` | 1 | 12: id, owner_user_id, kind, label, number, holder, active, created_by … | — |
| 147 | `person_links` | 712 | 6: id, person_code, entity_type, entity_code, role, created_at | — |
| 148 | `persons` | 712 | 14: code, kind, name, national_id, phone, email, address, commercial_reg … | — |
| 149 | `phone_verify` | 0 | 14: user_id, phone, hash, expires, attempts, status, req_count, req_window … | — |
| 150 | `place_docs` | 0 | 14: id, place, kind, number, issuer, issued_at, expires_at, name … | — |
| 151 | `places` | 2 | 19: id, code, name, kind, lat, lng, addr_desc, contact_name … | — |
| 152 | `plan_advisor` | 0 | 8: id, item_id, advisor_code, stance, opinion, source, at, by | — |
| 153 | `plan_feature` | 210 | 5: item_id, feature_code, link_state, created_at, created_by | — |
| 154 | `plan_reviews` | 0 | 7: id, item_id, stage, status, by, at, note | — |
| 155 | `plan_steps` | 0 | 11: id, item_id, no, text, owner_code, status, due, proof_id … | — |
| 156 | `plan_weights` | 5 | 5: k, w, label, updated_at, updated_by | — |
| 157 | `prayer_sent` | 0 | 4: user_id, day, ev, at | — |
| 158 | `price_log` | 682 | 22: id, at, side, kind, party, party_name, offer, ref … | — |
| 159 | `projects` | 10 | 13: id, code, name, manager, status, due, details, created_by_name … | — |
| 160 | `public_reports` | 4 | 17: id, code, date, name, phone, type, operation, place … | — |
| 161 | `push_keys` | 1 | 4: id, public, private, created_at | — |
| 162 | `push_subs` | 0 | 10: id, user_id, endpoint, p256dh, auth, ua, created_at, last_ok … | — |
| 163 | `push_tokens` | 0 | 9: id, user_id, token, platform, ua, created_at, last_ok, last_err … | — |
| 164 | `pw_reset` | 0 | 9: user_id, hash, expires, attempts, sent_at, req_count, req_window, verified … | — |
| 165 | `rec_requests` | 5 | 14: id, at, asked_by, client, cargo, tons, from_place, to_place … | — |
| 166 | `registered_devices` | 5 | 13: user_id, did, label, ua, ip, first_seen, last_seen, status … | — |
| 167 | `rent_bills` | 0 | 28: id, code, date, operation, from_date, to_date, qty, c_rate … | — |
| 168 | `repair_payments` | 4 | 11: id, truck, date, workshop, description, amount, status, by_kind … | — |
| 169 | `request_expenses` | 3 | 6: id, offer_code, kind, bearer, amount, created_at | — |
| 170 | `sales_places` | 0 | 5: id, kind, name, created_at, created_by | — |
| 171 | `sales_quotes` | 4 | 35: id, code, no, brand, status, client, client_name, client_en … | — |
| 172 | `saved_filters` | 0 | 6: id, user_id, entity, name, query, created_at | — |
| 173 | `sec_confirm` | 1 | 4: k, by, at, note | — |
| 174 | `sec_platforms` | 4 | 5: id, label, required, sort, hint | — |
| 175 | `secret_access_log` | 2 | 6: id, name, by, at, action, note | — |
| 176 | `secrets_registry` | 0 | 10: name, kind, present, where_stored, last_used_by, last_used_at, note, updated_at … | — |
| 177 | `sessions` | 201 | 8: token, user_id, expires, did, ua, ip, created, last_seen | — |
| 178 | `settings` | 84 | 2: k, v | — |
| 179 | `shortages` | 57 | 18: id, code, date, status, operation, qty, details, claim … | — |
| 180 | `signup_docs` | 91 | 15: id, signup_id, title, status, note, stored, name, mime … | — |
| 181 | `signup_requests` | 1 | 11: id, signup_id, from_place, to_place, cargo, tons, trucks_needed, notes … | — |
| 182 | `signups` | 31 | 28: id, user_id, kind, name, phone, contact, address, note … | — |
| 183 | `site_events` | 30 | 3: day, ev, n | — |
| 184 | `suggestions` | 1 | 15: id, code, date, party, party_name, kind, title, details … | — |
| 185 | `supplier_change_requests` | 0 | 14: id, code, truck, new_supplier, reason, old_supplier, status, decided_by … | — |
| 186 | `supplier_quotes` | 37 | 48: id, code, offer, supplier, status, note_out, deadline, requested_by … | — |
| 187 | `sys_decisions` | 157 | 19: id, decided_on, msg_no, source, title, details, area, patch … | — |
| 188 | `sys_flags` | 0 | 5: k, v, by_user, at, note | — |
| 189 | `tasks` | 80 | 32: id, code, title, project, assignee, due, priority, status … | — |
| 190 | `tax_payments` | 0 | 22: id, code, date, kind, period, amount, currency, method … | — |
| 191 | `test_creds` | 2 | 8: username, password, role, name, note, status, updated_by, updated_at | — |
| 192 | `track_links` | 541 | 9: id, token, operation, created_at, created_by, revoked, first_at, last_at … | — |
| 193 | `track_points` | 281 | 8: id, operation, lat, lng, acc, speed, ts, unverified | — |
| 194 | `trailer_types` | 9 | 9: id, code, name_ar, name_en, active, sort, created_at, updated_at … | — |
| 195 | `trailers` | 3 | 26: id, code, plate, type, status, supplier, owner, tons … | — |
| 196 | `truck_agents` | 7 | 7: id, truck, agent, party, status, created_at, decided_at | — |
| 197 | `trucks` | 580 | 54: id, code, head_plate, trailer, type, status, brand, model … | — |
| 198 | `trusted_devices` | 16 | 4: hash, user_id, fp, expires | — |
| 199 | `ui_lists` | 6 | 4: key, title, items, updated_at | — |
| 200 | `user_guide_state` | 14 | 5: user_id, role, step_id, status, updated_at | — |
| 201 | `users` | 185 | 33: id, username, name, role, salt, hash, active, employee … | — |

**201 جدول.** الجداول المشتقة (دفتر اليومية، ميزان المراجعة، المركز المالي) مش مخزّنة — بتتحسب من الحركة نفسها.