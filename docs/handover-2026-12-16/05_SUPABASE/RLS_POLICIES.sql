-- Nexora Tutors (repo: batchwise) — Row Level Security policies
-- Generated 2026-12-16 READ-ONLY from a schema-only dump of the local dev database, which is built from
-- prisma/migrations and was verified to match production (Supabase project lqhyqkhlwlsxoazousif,
-- schema `batchwise`): same 22 tables, 242 columns, 34 policies, functions app_user_id/app_platform.
-- `public.` was rewritten to `batchwise.` to match production. Contains NO data and NO secrets.
-- DO NOT run this against the existing production database — it is already in this state.
-- Use only to recreate the schema in a NEW, EMPTY database (see MIGRATION_RUNBOOK in DATABASE_SCHEMA.md).

--
-- Name: affiliates af_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY af_read ON batchwise.affiliates FOR SELECT USING ((batchwise.app_platform() OR ("userId" = batchwise.app_user_id())));

--
-- Name: affiliates af_write; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY af_write ON batchwise.affiliates USING (batchwise.app_platform()) WITH CHECK (batchwise.app_platform());

--
-- Name: affiliate_commissions afc_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY afc_read ON batchwise.affiliate_commissions FOR SELECT USING ((batchwise.app_platform() OR ("affiliateUserId" = batchwise.app_user_id())));

--
-- Name: affiliate_commissions afc_write; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY afc_write ON batchwise.affiliate_commissions USING (batchwise.app_platform()) WITH CHECK (batchwise.app_platform());

--
-- Name: affiliate_commissions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE batchwise.affiliate_commissions ENABLE ROW LEVEL SECURITY;

--
-- Name: affiliate_payouts; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE batchwise.affiliate_payouts ENABLE ROW LEVEL SECURITY;

--
-- Name: affiliates; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE batchwise.affiliates ENABLE ROW LEVEL SECURITY;

--
-- Name: affiliate_payouts afp_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY afp_read ON batchwise.affiliate_payouts FOR SELECT USING ((batchwise.app_platform() OR ("affiliateUserId" = batchwise.app_user_id())));

--
-- Name: affiliate_payouts afp_write; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY afp_write ON batchwise.affiliate_payouts USING (batchwise.app_platform()) WITH CHECK (batchwise.app_platform());

--
-- Name: audit_logs audit_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY audit_insert ON batchwise.audit_logs FOR INSERT WITH CHECK (true);

--
-- Name: audit_logs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE batchwise.audit_logs ENABLE ROW LEVEL SECURITY;

--
-- Name: audit_logs audit_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY audit_read ON batchwise.audit_logs FOR SELECT USING (batchwise.app_platform());

--
-- Name: class_sessions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE batchwise.class_sessions ENABLE ROW LEVEL SECURITY;

--
-- Name: class_sessions cs_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY cs_read ON batchwise.class_sessions FOR SELECT USING ((batchwise.app_platform() OR ("teacherUserId" = batchwise.app_user_id()) OR (EXISTS ( SELECT 1
   FROM batchwise.post_enrollments e
  WHERE ((e."postId" = class_sessions."postId") AND (e."studentUserId" = batchwise.app_user_id()) AND (e.status <> 'REFUNDED'::batchwise."ChargeStatus"))))));

--
-- Name: class_sessions cs_write; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY cs_write ON batchwise.class_sessions USING (batchwise.app_platform()) WITH CHECK (batchwise.app_platform());

--
-- Name: notifications inbox; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY inbox ON batchwise.notifications USING ((batchwise.app_platform() OR (("recipientUserId" IS NOT NULL) AND ("recipientUserId" = batchwise.app_user_id())))) WITH CHECK ((batchwise.app_platform() OR (("recipientUserId" IS NOT NULL) AND ("recipientUserId" = batchwise.app_user_id()))));

--
-- Name: market_posts; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE batchwise.market_posts ENABLE ROW LEVEL SECURITY;

--
-- Name: market_posts mp_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY mp_read ON batchwise.market_posts FOR SELECT USING ((batchwise.app_platform() OR (status = 'PUBLISHED'::batchwise."PostStatus") OR ("teacherUserId" = batchwise.app_user_id())));

--
-- Name: market_posts mp_write; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY mp_write ON batchwise.market_posts USING ((batchwise.app_platform() OR ("teacherUserId" = batchwise.app_user_id()))) WITH CHECK ((batchwise.app_platform() OR ("teacherUserId" = batchwise.app_user_id())));

--
-- Name: notifications; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE batchwise.notifications ENABLE ROW LEVEL SECURITY;

--
-- Name: post_chats pc_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY pc_read ON batchwise.post_chats FOR SELECT USING ((batchwise.app_platform() OR ("studentUserId" = batchwise.app_user_id()) OR ("teacherUserId" = batchwise.app_user_id())));

--
-- Name: post_chats pc_write; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY pc_write ON batchwise.post_chats USING (batchwise.app_platform()) WITH CHECK (batchwise.app_platform());

--
-- Name: post_chat_messages pcm_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY pcm_delete ON batchwise.post_chat_messages FOR DELETE USING (batchwise.app_platform());

--
-- Name: post_chat_messages pcm_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY pcm_insert ON batchwise.post_chat_messages FOR INSERT WITH CHECK ((batchwise.app_platform() OR ((EXISTS ( SELECT 1
   FROM batchwise.post_chats c
  WHERE ((c.id = post_chat_messages."chatId") AND (c."studentUserId" = post_chat_messages."studentUserId") AND (c."teacherUserId" = post_chat_messages."teacherUserId")))) AND (((role = 'STUDENT'::batchwise."ChatRole") AND ("studentUserId" = batchwise.app_user_id())) OR ((role = 'TEACHER'::batchwise."ChatRole") AND ("teacherUserId" = batchwise.app_user_id()))))));

--
-- Name: post_chat_messages pcm_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY pcm_read ON batchwise.post_chat_messages FOR SELECT USING ((batchwise.app_platform() OR ("studentUserId" = batchwise.app_user_id()) OR ("teacherUserId" = batchwise.app_user_id())));

--
-- Name: post_enrollments pe_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY pe_delete ON batchwise.post_enrollments FOR DELETE USING (batchwise.app_platform());

--
-- Name: post_enrollments pe_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY pe_insert ON batchwise.post_enrollments FOR INSERT WITH CHECK ((batchwise.app_platform() OR (("studentUserId" = batchwise.app_user_id()) AND (status = 'DUE'::batchwise."ChargeStatus"))));

--
-- Name: post_enrollments pe_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY pe_read ON batchwise.post_enrollments FOR SELECT USING ((batchwise.app_platform() OR ("studentUserId" = batchwise.app_user_id()) OR ("teacherUserId" = batchwise.app_user_id())));

--
-- Name: post_enrollments pe_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY pe_update ON batchwise.post_enrollments FOR UPDATE USING (batchwise.app_platform()) WITH CHECK (batchwise.app_platform());

--
-- Name: post_chat_messages; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE batchwise.post_chat_messages ENABLE ROW LEVEL SECURITY;

--
-- Name: post_chats; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE batchwise.post_chats ENABLE ROW LEVEL SECURITY;

--
-- Name: post_enrollments; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE batchwise.post_enrollments ENABLE ROW LEVEL SECURITY;

--
-- Name: request_responses; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE batchwise.request_responses ENABLE ROW LEVEL SECURITY;

--
-- Name: request_responses rr_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY rr_read ON batchwise.request_responses FOR SELECT USING ((batchwise.app_platform() OR ("studentUserId" = batchwise.app_user_id()) OR ("teacherUserId" = batchwise.app_user_id())));

--
-- Name: request_responses rr_write; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY rr_write ON batchwise.request_responses USING (batchwise.app_platform()) WITH CHECK (batchwise.app_platform());

--
-- Name: student_requests sr_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY sr_read ON batchwise.student_requests FOR SELECT USING ((batchwise.app_platform() OR ("studentUserId" = batchwise.app_user_id()) OR ((status = 'OPEN'::batchwise."RequestStatus") AND (EXISTS ( SELECT 1
   FROM batchwise.teacher_profiles t
  WHERE ((t."userId" = batchwise.app_user_id()) AND (t.status = 'ACTIVE'::batchwise."TeacherStatus")))))));

--
-- Name: student_requests sr_write; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY sr_write ON batchwise.student_requests USING (batchwise.app_platform()) WITH CHECK (batchwise.app_platform());

--
-- Name: student_requests; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE batchwise.student_requests ENABLE ROW LEVEL SECURITY;

--
-- Name: teacher_payouts; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE batchwise.teacher_payouts ENABLE ROW LEVEL SECURITY;

--
-- Name: teacher_profiles; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE batchwise.teacher_profiles ENABLE ROW LEVEL SECURITY;

--
-- Name: teacher_subscriptions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE batchwise.teacher_subscriptions ENABLE ROW LEVEL SECURITY;

--
-- Name: teacher_profiles tp_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tp_delete ON batchwise.teacher_profiles FOR DELETE USING (batchwise.app_platform());

--
-- Name: teacher_profiles tp_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tp_insert ON batchwise.teacher_profiles FOR INSERT WITH CHECK ((batchwise.app_platform() OR ("userId" = batchwise.app_user_id())));

--
-- Name: teacher_profiles tp_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tp_read ON batchwise.teacher_profiles FOR SELECT USING (true);

--
-- Name: teacher_profiles tp_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tp_update ON batchwise.teacher_profiles FOR UPDATE USING ((batchwise.app_platform() OR ("userId" = batchwise.app_user_id()))) WITH CHECK ((batchwise.app_platform() OR ("userId" = batchwise.app_user_id())));

--
-- Name: teacher_payouts tpo_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tpo_read ON batchwise.teacher_payouts FOR SELECT USING ((batchwise.app_platform() OR ("teacherUserId" = batchwise.app_user_id())));

--
-- Name: teacher_payouts tpo_write; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tpo_write ON batchwise.teacher_payouts USING (batchwise.app_platform()) WITH CHECK (batchwise.app_platform());

--
-- Name: teacher_subscriptions ts_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ts_read ON batchwise.teacher_subscriptions FOR SELECT USING ((batchwise.app_platform() OR ("teacherUserId" = batchwise.app_user_id())));

--
-- Name: teacher_subscriptions ts_write; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ts_write ON batchwise.teacher_subscriptions USING (batchwise.app_platform()) WITH CHECK (batchwise.app_platform());
