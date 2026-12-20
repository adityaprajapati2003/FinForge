-- FinForge PostgreSQL schema snapshot synced from Alembic 0021_legal_document_vault (head).
-- Alembic migrations under backend/migrations/versions/ remain the single source of truth.

--
-- PostgreSQL database dump
--

\restrict 1Tc21LTVTqt8sgKEqAfcsx7geq2zQfHY96iOh2rWPJaj89tJOopufSe5fXOGzjT

-- Dumped from database version 16.16
-- Dumped by pg_dump version 16.16

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: account_notification_preferences; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.account_notification_preferences (
    user_id character varying(36) NOT NULL,
    category character varying(40) NOT NULL,
    in_app_enabled boolean DEFAULT true NOT NULL,
    email_enabled boolean DEFAULT false NOT NULL,
    updated_at timestamp with time zone NOT NULL
);


--
-- Name: alembic_version; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.alembic_version (
    version_num character varying(32) NOT NULL
);


--
-- Name: consents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.consents (
    id character varying(36) NOT NULL,
    user_id character varying(36) NOT NULL,
    purpose character varying(80) NOT NULL,
    granted boolean NOT NULL,
    recorded_at timestamp with time zone NOT NULL
);


--
-- Name: conversations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.conversations (
    id character varying(36) NOT NULL,
    founder_id character varying(36) NOT NULL,
    investor_id character varying(36) NOT NULL,
    startup_id character varying(36) NOT NULL,
    interest_id character varying(36),
    is_blocked boolean DEFAULT false NOT NULL,
    blocked_by character varying(36),
    is_reported boolean DEFAULT false NOT NULL,
    report_reason text,
    created_at timestamp with time zone NOT NULL,
    updated_at timestamp with time zone NOT NULL
);


--
-- Name: data_ingestion_jobs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.data_ingestion_jobs (
    id character varying(36) NOT NULL,
    user_id character varying(36) NOT NULL,
    filename character varying(255) NOT NULL,
    file_format character varying(24) NOT NULL,
    file_size_bytes bigint DEFAULT '0'::bigint NOT NULL,
    sha256_hash character varying(64) NOT NULL,
    storage_key character varying(255) NOT NULL,
    status character varying(32) NOT NULL,
    detected_dataset_type character varying(64),
    recommended_destination character varying(120),
    selected_dataset_type character varying(64),
    selected_destination character varying(120),
    sheet_names json NOT NULL,
    selected_sheet character varying(160),
    row_count integer DEFAULT 0 NOT NULL,
    valid_row_count integer DEFAULT 0 NOT NULL,
    invalid_row_count integer DEFAULT 0 NOT NULL,
    duplicate_row_count integer DEFAULT 0 NOT NULL,
    data_classification character varying(40) DEFAULT 'user_uploaded_unverified'::character varying NOT NULL,
    analysis_report json NOT NULL,
    mapping_override json NOT NULL,
    import_options json NOT NULL,
    progress_pct integer DEFAULT 0 NOT NULL,
    processed_rows integer DEFAULT 0 NOT NULL,
    error_message text,
    result_summary json NOT NULL,
    created_at timestamp with time zone NOT NULL,
    updated_at timestamp with time zone NOT NULL,
    completed_at timestamp with time zone
);


--
-- Name: email_verification_tokens; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.email_verification_tokens (
    id character varying(36) NOT NULL,
    user_id character varying(36) NOT NULL,
    token_hash character varying(64) NOT NULL,
    created_at timestamp with time zone NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    consumed_at timestamp with time zone
);


--
-- Name: external_datasets; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.external_datasets (
    id character varying(36) NOT NULL,
    source_id character varying(80) NOT NULL,
    source_name character varying(160) NOT NULL,
    source_url character varying(512) NOT NULL,
    licence character varying(120) NOT NULL,
    attribution text DEFAULT ''::text NOT NULL,
    dataset_version character varying(64) DEFAULT '1.0.0'::character varying NOT NULL,
    data_classification character varying(40) DEFAULT 'public_external'::character varying NOT NULL,
    status character varying(24) DEFAULT 'completed'::character varying NOT NULL,
    record_count integer DEFAULT 0 NOT NULL,
    failed_count integer DEFAULT 0 NOT NULL,
    quality_score numeric(5,2),
    error_summary text,
    imported_at timestamp with time zone NOT NULL
);


--
-- Name: external_records; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.external_records (
    id character varying(36) NOT NULL,
    dataset_id character varying(36) NOT NULL,
    source_id character varying(80) NOT NULL,
    source_name character varying(160) NOT NULL,
    source_url character varying(512) NOT NULL,
    external_record_id character varying(160) NOT NULL,
    licence character varying(120) NOT NULL,
    dataset_version character varying(64) DEFAULT '1.0.0'::character varying NOT NULL,
    record_type character varying(40) NOT NULL,
    data_classification character varying(40) DEFAULT 'public_external'::character varying NOT NULL,
    name character varying(200) DEFAULT ''::character varying NOT NULL,
    sector character varying(120) DEFAULT ''::character varying NOT NULL,
    stage character varying(60) DEFAULT ''::character varying NOT NULL,
    geography character varying(120) DEFAULT ''::character varying NOT NULL,
    amount_inr numeric(20,2),
    original_amount numeric(20,2),
    original_currency character varying(12),
    payload json NOT NULL,
    imported_at timestamp with time zone NOT NULL,
    last_updated_at timestamp with time zone NOT NULL
);


--
-- Name: founder_agent_runs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.founder_agent_runs (
    id character varying(36) NOT NULL,
    founder_id character varying(36) NOT NULL,
    agent_type character varying(48) NOT NULL,
    title character varying(160) NOT NULL,
    status character varying(24) NOT NULL,
    mode character varying(32) NOT NULL,
    summary text NOT NULL,
    structured_result json NOT NULL,
    citations json NOT NULL,
    warnings json NOT NULL,
    source_reference character varying(255),
    provider character varying(80),
    model character varying(120),
    created_at timestamp with time zone NOT NULL,
    completed_at timestamp with time zone
);


--
-- Name: founder_assistant_interactions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.founder_assistant_interactions (
    id character varying(36) NOT NULL,
    founder_id character varying(36) NOT NULL,
    question text NOT NULL,
    answer text NOT NULL,
    citations jsonb NOT NULL,
    grounding_status character varying(64) NOT NULL,
    provider character varying(80),
    model character varying(120),
    created_at timestamp with time zone NOT NULL,
    conversation_id character varying(64),
    agent_type character varying(48),
    mode character varying(32)
);


--
-- Name: founder_data_entities; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.founder_data_entities (
    id character varying(36) NOT NULL,
    founder_id character varying(36) NOT NULL,
    ingestion_job_id character varying(36) NOT NULL,
    entity_type character varying(48) NOT NULL,
    destination_module character varying(80) NOT NULL,
    source_row_number integer DEFAULT 0 NOT NULL,
    record_date character varying(32),
    period_month character varying(7),
    record_key character varying(160),
    amount_inr numeric(18,2),
    original_currency character varying(12),
    normalized_data json NOT NULL,
    original_data json NOT NULL,
    data_classification character varying(40) DEFAULT 'user_uploaded_unverified'::character varying NOT NULL,
    created_at timestamp with time zone NOT NULL
);


--
-- Name: founder_document_shares; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.founder_document_shares (
    id character varying(36) NOT NULL,
    founder_id character varying(36) NOT NULL,
    investor_id character varying(36) NOT NULL,
    document_type character varying(24) NOT NULL,
    document_id character varying(36) NOT NULL,
    storage_key character varying(512) NOT NULL,
    created_at timestamp with time zone NOT NULL,
    revoked_at timestamp with time zone
);


--
-- Name: founder_insights; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.founder_insights (
    id character varying(36) NOT NULL,
    founder_id character varying(36) NOT NULL,
    agent_type character varying(48) NOT NULL,
    insight_key character varying(120) NOT NULL,
    severity character varying(20) NOT NULL,
    title character varying(160) NOT NULL,
    detail text NOT NULL,
    evidence_source character varying(255) NOT NULL,
    metric_value character varying(64),
    action_url character varying(255),
    run_id character varying(36),
    updated_at timestamp with time zone NOT NULL
);


--
-- Name: founder_profiles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.founder_profiles (
    user_id character varying(36) NOT NULL,
    display_name character varying(120) DEFAULT ''::character varying NOT NULL,
    contact_data jsonb DEFAULT '{}'::jsonb NOT NULL
);


--
-- Name: founder_saved_investors; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.founder_saved_investors (
    founder_id character varying(36) NOT NULL,
    investor_id character varying(36) NOT NULL,
    created_at timestamp with time zone NOT NULL
);


--
-- Name: founder_transaction_aggregates; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.founder_transaction_aggregates (
    id character varying(36) NOT NULL,
    founder_id character varying(36) NOT NULL,
    ingestion_job_id character varying(36) NOT NULL,
    period_month character varying(7) NOT NULL,
    fiscal_year character varying(12) NOT NULL,
    transaction_count integer DEFAULT 0 NOT NULL,
    total_amount_inr numeric(18,2) NOT NULL,
    avg_amount_inr numeric(18,2),
    unique_customers integer DEFAULT 0 NOT NULL,
    data_classification character varying(40) DEFAULT 'user_uploaded_unverified'::character varying NOT NULL,
    updated_at timestamp with time zone NOT NULL
);


--
-- Name: founder_transactions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.founder_transactions (
    id character varying(36) NOT NULL,
    founder_id character varying(36) NOT NULL,
    ingestion_job_id character varying(36),
    source_row_number integer DEFAULT 0 NOT NULL,
    tx_ref character varying(160),
    tx_date timestamp with time zone NOT NULL,
    period_month character varying(7) NOT NULL,
    fiscal_year character varying(12) NOT NULL,
    amount_inr numeric(18,2) NOT NULL,
    original_amount numeric(18,4),
    original_currency character varying(12) DEFAULT 'INR'::character varying NOT NULL,
    customer_ref character varying(160),
    category character varying(80),
    tx_status character varying(40),
    data_classification character varying(40) DEFAULT 'user_uploaded_unverified'::character varying NOT NULL,
    source_metadata json,
    created_at timestamp with time zone NOT NULL
);


--
-- Name: funding_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.funding_events (
    id character varying(36) NOT NULL,
    startup_id character varying(36) NOT NULL,
    amount double precision,
    currency character varying(3) DEFAULT 'INR'::character varying NOT NULL,
    instrument character varying(40) NOT NULL,
    announced_at timestamp with time zone NOT NULL,
    source character varying(512) NOT NULL,
    verification_status character varying(24) DEFAULT 'unverified'::character varying NOT NULL
);


--
-- Name: investor_account_preferences; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.investor_account_preferences (
    user_id character varying(36) NOT NULL,
    theme character varying(16) DEFAULT 'Light'::character varying NOT NULL,
    language character varying(32) DEFAULT 'English'::character varying NOT NULL,
    currency character varying(8) DEFAULT 'INR'::character varying NOT NULL,
    updated_at timestamp with time zone NOT NULL
);


--
-- Name: investor_activity; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.investor_activity (
    id character varying(36) NOT NULL,
    investor_id character varying(36) NOT NULL,
    activity_type character varying(40) NOT NULL,
    title character varying(160) NOT NULL,
    detail text DEFAULT ''::text NOT NULL,
    startup_id character varying(36),
    created_at timestamp with time zone NOT NULL
);


--
-- Name: investor_assistant_interactions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.investor_assistant_interactions (
    id character varying(36) NOT NULL,
    investor_id character varying(36) NOT NULL,
    question text NOT NULL,
    answer text NOT NULL,
    citations jsonb NOT NULL,
    grounding_status character varying(64) NOT NULL,
    provider character varying(80),
    model character varying(120),
    created_at timestamp with time zone NOT NULL,
    conversation_id character varying(64)
);


--
-- Name: investor_company_data; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.investor_company_data (
    user_id character varying(36) NOT NULL,
    company_name character varying(160) NOT NULL,
    details_filename character varying(255) NOT NULL,
    storage_key character varying(512) NOT NULL,
    size_bytes integer NOT NULL,
    uploaded_at timestamp with time zone NOT NULL
);


--
-- Name: investor_diligence_notes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.investor_diligence_notes (
    id character varying(36) NOT NULL,
    investor_id character varying(36) NOT NULL,
    startup_id character varying(36) NOT NULL,
    content text NOT NULL,
    created_at timestamp with time zone NOT NULL,
    updated_at timestamp with time zone NOT NULL
);


--
-- Name: investor_document_analyses; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.investor_document_analyses (
    id character varying(36) NOT NULL,
    user_id character varying(36) NOT NULL,
    title character varying(200) NOT NULL,
    input_mode character varying(24) DEFAULT 'upload'::character varying NOT NULL,
    filename character varying(255),
    storage_key character varying(512),
    content_type character varying(120),
    size_bytes integer,
    status character varying(24) DEFAULT 'queued'::character varying NOT NULL,
    extracted_text text,
    result json,
    error_message text,
    provider character varying(80),
    model character varying(120),
    created_at timestamp with time zone NOT NULL,
    completed_at timestamp with time zone
);


--
-- Name: investor_interests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.investor_interests (
    id character varying(36) NOT NULL,
    investor_id character varying(36) NOT NULL,
    startup_id character varying(36) NOT NULL,
    status character varying(32) DEFAULT 'interested'::character varying NOT NULL,
    note text,
    shared_profile json NOT NULL,
    created_at timestamp with time zone NOT NULL,
    updated_at timestamp with time zone NOT NULL
);


--
-- Name: investor_investment_transactions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.investor_investment_transactions (
    id character varying(36) NOT NULL,
    investor_id character varying(36) NOT NULL,
    startup_id character varying(36) NOT NULL,
    transaction_type character varying(24) NOT NULL,
    amount numeric(20,2) NOT NULL,
    cost_basis numeric(20,2),
    currency character varying(3) DEFAULT 'INR'::character varying NOT NULL,
    transacted_at timestamp with time zone NOT NULL,
    source_note text DEFAULT ''::text NOT NULL,
    verification_status character varying(24) DEFAULT 'unverified'::character varying NOT NULL,
    created_at timestamp with time zone NOT NULL
);


--
-- Name: investor_matches; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.investor_matches (
    id character varying(36) NOT NULL,
    investor_id character varying(36) NOT NULL,
    startup_id character varying(36) NOT NULL,
    compatibility_score double precision NOT NULL,
    criteria jsonb DEFAULT '{}'::jsonb NOT NULL,
    reasons jsonb DEFAULT '[]'::jsonb NOT NULL,
    computed_at timestamp with time zone NOT NULL
);


--
-- Name: investor_pipeline_deals; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.investor_pipeline_deals (
    id character varying(36) NOT NULL,
    investor_id character varying(36) NOT NULL,
    startup_id character varying(36) NOT NULL,
    stage character varying(24) DEFAULT 'sourced'::character varying NOT NULL,
    note text DEFAULT ''::text NOT NULL,
    updated_at timestamp with time zone NOT NULL
);


--
-- Name: investor_preferences; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.investor_preferences (
    user_id character varying(36) NOT NULL,
    stages jsonb DEFAULT '[]'::jsonb NOT NULL,
    subsectors jsonb DEFAULT '[]'::jsonb NOT NULL,
    geographies jsonb DEFAULT '[]'::jsonb NOT NULL,
    thesis_terms jsonb DEFAULT '[]'::jsonb NOT NULL,
    ticket_min numeric(20,2),
    ticket_max numeric(20,2)
);


--
-- Name: investor_profiles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.investor_profiles (
    user_id character varying(36) NOT NULL,
    display_name character varying(120) DEFAULT ''::character varying NOT NULL,
    contact_data jsonb DEFAULT '{}'::jsonb NOT NULL
);


--
-- Name: investor_saved_reports; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.investor_saved_reports (
    id character varying(36) NOT NULL,
    user_id character varying(36) NOT NULL,
    analysis_id character varying(36),
    title character varying(200) NOT NULL,
    company_name character varying(160) DEFAULT 'Uploaded Startup'::character varying NOT NULL,
    report_data json NOT NULL,
    pdf_storage_key character varying(512) NOT NULL,
    size_bytes integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone NOT NULL
);


--
-- Name: investor_uploaded_documents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.investor_uploaded_documents (
    id character varying(36) NOT NULL,
    user_id character varying(36) NOT NULL,
    category character varying(40) DEFAULT 'company_details'::character varying NOT NULL,
    company_name character varying(160) DEFAULT ''::character varying NOT NULL,
    filename character varying(255) NOT NULL,
    storage_key character varying(512) NOT NULL,
    content_type character varying(120) NOT NULL,
    size_bytes integer NOT NULL,
    notes text DEFAULT ''::text NOT NULL,
    created_at timestamp with time zone NOT NULL
);


--
-- Name: investor_valuations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.investor_valuations (
    id character varying(36) NOT NULL,
    investor_id character varying(36) NOT NULL,
    startup_id character varying(36) NOT NULL,
    value numeric(20,2) NOT NULL,
    currency character varying(3) DEFAULT 'INR'::character varying NOT NULL,
    valued_at timestamp with time zone NOT NULL,
    source_note text DEFAULT ''::text NOT NULL,
    verification_status character varying(24) DEFAULT 'unverified'::character varying NOT NULL,
    created_at timestamp with time zone NOT NULL
);


--
-- Name: investor_watchlist_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.investor_watchlist_items (
    id character varying(36) NOT NULL,
    investor_id character varying(36) NOT NULL,
    startup_id character varying(36) NOT NULL,
    created_at timestamp with time zone NOT NULL
);


--
-- Name: legal_document_audit_logs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.legal_document_audit_logs (
    id character varying(36) NOT NULL,
    document_id character varying(36),
    actor_user_id character varying(36),
    action character varying(32) NOT NULL,
    target_user_id character varying(36),
    detail character varying(300),
    created_at timestamp with time zone NOT NULL
);


--
-- Name: legal_document_shares; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.legal_document_shares (
    id character varying(36) NOT NULL,
    document_id character varying(36) NOT NULL,
    founder_id character varying(36) NOT NULL,
    investor_id character varying(36) NOT NULL,
    created_at timestamp with time zone NOT NULL
);


--
-- Name: legal_documents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.legal_documents (
    id character varying(36) NOT NULL,
    founder_id character varying(36) NOT NULL,
    startup_id character varying(36),
    category character varying(48) NOT NULL,
    title character varying(160) NOT NULL,
    filename character varying(255) NOT NULL,
    storage_key character varying(255) NOT NULL,
    content_type character varying(120) NOT NULL,
    size_bytes integer DEFAULT 0 NOT NULL,
    sha256_hash character varying(64) NOT NULL,
    verification_status character varying(24) DEFAULT 'self_reported'::character varying NOT NULL,
    visibility character varying(24) DEFAULT 'private'::character varying NOT NULL,
    created_at timestamp with time zone NOT NULL,
    updated_at timestamp with time zone NOT NULL
);


--
-- Name: messages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.messages (
    id character varying(36) NOT NULL,
    conversation_id character varying(36) NOT NULL,
    sender_id character varying(36) NOT NULL,
    body text NOT NULL,
    created_at timestamp with time zone NOT NULL,
    read_at timestamp with time zone
);


--
-- Name: notifications; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.notifications (
    id character varying(36) NOT NULL,
    user_id character varying(36) NOT NULL,
    title character varying(160) NOT NULL,
    body text DEFAULT ''::text NOT NULL,
    read boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone NOT NULL,
    category character varying(40) DEFAULT 'system'::character varying NOT NULL,
    priority character varying(20) DEFAULT 'normal'::character varying NOT NULL,
    action_url character varying(255),
    event_key character varying(120)
);


--
-- Name: oauth_connections; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.oauth_connections (
    id character varying(36) NOT NULL,
    user_id character varying(36) NOT NULL,
    provider character varying(24) NOT NULL,
    provider_user_id character varying(160) NOT NULL,
    provider_email character varying(255),
    created_at timestamp with time zone NOT NULL
);


--
-- Name: pitch_decks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pitch_decks (
    id character varying(36) NOT NULL,
    user_id character varying(36) NOT NULL,
    filename character varying(255) NOT NULL,
    storage_key character varying(512) NOT NULL,
    content_type character varying(120) NOT NULL,
    size_bytes integer NOT NULL,
    status character varying(24) NOT NULL
);


--
-- Name: prediction_jobs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.prediction_jobs (
    id character varying(36) NOT NULL,
    user_id character varying(36) NOT NULL,
    startup_id character varying(36) NOT NULL,
    status character varying(20) NOT NULL,
    result jsonb,
    error_code character varying(80),
    created_at timestamp with time zone NOT NULL
);


--
-- Name: startup_idea_documents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.startup_idea_documents (
    user_id character varying(36) NOT NULL,
    filename character varying(255) NOT NULL,
    storage_key character varying(512) NOT NULL,
    content_type character varying(120) NOT NULL,
    size_bytes integer NOT NULL,
    uploaded_at timestamp with time zone NOT NULL
);


--
-- Name: startup_milestones; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.startup_milestones (
    id character varying(36) NOT NULL,
    startup_id character varying(36) NOT NULL,
    founder_id character varying(36) NOT NULL,
    category character varying(40) DEFAULT 'fundraising'::character varying NOT NULL,
    title character varying(160) NOT NULL,
    description text DEFAULT ''::text NOT NULL,
    due_date timestamp with time zone,
    status character varying(24) DEFAULT 'planned'::character varying NOT NULL,
    investor_visible boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone NOT NULL,
    updated_at timestamp with time zone NOT NULL
);


--
-- Name: startups; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.startups (
    id character varying(36) NOT NULL,
    founder_id character varying(36) NOT NULL,
    name character varying(160) NOT NULL,
    stage character varying(40) NOT NULL,
    subsector character varying(80) NOT NULL,
    geography character varying(80) DEFAULT 'India'::character varying NOT NULL,
    raise_amount numeric(20,2),
    thesis text DEFAULT ''::text NOT NULL,
    profile_visibility character varying(20) DEFAULT 'private'::character varying NOT NULL,
    evidence jsonb DEFAULT '{}'::jsonb NOT NULL,
    raise_amount_original numeric(20,8),
    raise_amount_original_unit character varying(20)
);


--
-- Name: support_ticket_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.support_ticket_events (
    id character varying(36) NOT NULL,
    ticket_id character varying(36) NOT NULL,
    actor_user_id character varying(36),
    event_type character varying(24) NOT NULL,
    body text,
    previous_status character varying(24),
    new_status character varying(24),
    created_at timestamp with time zone NOT NULL
);


--
-- Name: support_tickets; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.support_tickets (
    id character varying(36) NOT NULL,
    user_id character varying(36) NOT NULL,
    category character varying(60) NOT NULL,
    subject character varying(160) NOT NULL,
    description text NOT NULL,
    context_page character varying(120) DEFAULT ''::character varying NOT NULL,
    status character varying(24) DEFAULT 'open'::character varying NOT NULL,
    created_at timestamp with time zone NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.users (
    id character varying(36) NOT NULL,
    email character varying(320) NOT NULL,
    password_hash character varying(256) NOT NULL,
    role character varying(20) NOT NULL,
    created_at timestamp with time zone NOT NULL,
    email_verified boolean DEFAULT false NOT NULL,
    token_version integer DEFAULT 1 NOT NULL
);


--
-- Name: account_notification_preferences account_notification_preferences_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.account_notification_preferences
    ADD CONSTRAINT account_notification_preferences_pkey PRIMARY KEY (user_id, category);


--
-- Name: alembic_version alembic_version_pkc; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.alembic_version
    ADD CONSTRAINT alembic_version_pkc PRIMARY KEY (version_num);


--
-- Name: consents consents_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.consents
    ADD CONSTRAINT consents_pkey PRIMARY KEY (id);


--
-- Name: conversations conversations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.conversations
    ADD CONSTRAINT conversations_pkey PRIMARY KEY (id);


--
-- Name: data_ingestion_jobs data_ingestion_jobs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.data_ingestion_jobs
    ADD CONSTRAINT data_ingestion_jobs_pkey PRIMARY KEY (id);


--
-- Name: email_verification_tokens email_verification_tokens_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_verification_tokens
    ADD CONSTRAINT email_verification_tokens_pkey PRIMARY KEY (id);


--
-- Name: external_datasets external_datasets_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.external_datasets
    ADD CONSTRAINT external_datasets_pkey PRIMARY KEY (id);


--
-- Name: external_records external_records_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.external_records
    ADD CONSTRAINT external_records_pkey PRIMARY KEY (id);


--
-- Name: founder_agent_runs founder_agent_runs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.founder_agent_runs
    ADD CONSTRAINT founder_agent_runs_pkey PRIMARY KEY (id);


--
-- Name: founder_assistant_interactions founder_assistant_interactions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.founder_assistant_interactions
    ADD CONSTRAINT founder_assistant_interactions_pkey PRIMARY KEY (id);


--
-- Name: founder_data_entities founder_data_entities_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.founder_data_entities
    ADD CONSTRAINT founder_data_entities_pkey PRIMARY KEY (id);


--
-- Name: founder_document_shares founder_document_shares_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.founder_document_shares
    ADD CONSTRAINT founder_document_shares_pkey PRIMARY KEY (id);


--
-- Name: founder_insights founder_insights_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.founder_insights
    ADD CONSTRAINT founder_insights_pkey PRIMARY KEY (id);


--
-- Name: founder_profiles founder_profiles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.founder_profiles
    ADD CONSTRAINT founder_profiles_pkey PRIMARY KEY (user_id);


--
-- Name: founder_saved_investors founder_saved_investors_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.founder_saved_investors
    ADD CONSTRAINT founder_saved_investors_pkey PRIMARY KEY (founder_id, investor_id);


--
-- Name: founder_transaction_aggregates founder_transaction_aggregates_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.founder_transaction_aggregates
    ADD CONSTRAINT founder_transaction_aggregates_pkey PRIMARY KEY (id);


--
-- Name: founder_transactions founder_transactions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.founder_transactions
    ADD CONSTRAINT founder_transactions_pkey PRIMARY KEY (id);


--
-- Name: funding_events funding_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.funding_events
    ADD CONSTRAINT funding_events_pkey PRIMARY KEY (id);


--
-- Name: investor_account_preferences investor_account_preferences_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.investor_account_preferences
    ADD CONSTRAINT investor_account_preferences_pkey PRIMARY KEY (user_id);


--
-- Name: investor_activity investor_activity_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.investor_activity
    ADD CONSTRAINT investor_activity_pkey PRIMARY KEY (id);


--
-- Name: investor_assistant_interactions investor_assistant_interactions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.investor_assistant_interactions
    ADD CONSTRAINT investor_assistant_interactions_pkey PRIMARY KEY (id);


--
-- Name: investor_company_data investor_company_data_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.investor_company_data
    ADD CONSTRAINT investor_company_data_pkey PRIMARY KEY (user_id);


--
-- Name: investor_diligence_notes investor_diligence_notes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.investor_diligence_notes
    ADD CONSTRAINT investor_diligence_notes_pkey PRIMARY KEY (id);


--
-- Name: investor_document_analyses investor_document_analyses_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.investor_document_analyses
    ADD CONSTRAINT investor_document_analyses_pkey PRIMARY KEY (id);


--
-- Name: investor_interests investor_interests_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.investor_interests
    ADD CONSTRAINT investor_interests_pkey PRIMARY KEY (id);


--
-- Name: investor_investment_transactions investor_investment_transactions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.investor_investment_transactions
    ADD CONSTRAINT investor_investment_transactions_pkey PRIMARY KEY (id);


--
-- Name: investor_matches investor_matches_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.investor_matches
    ADD CONSTRAINT investor_matches_pkey PRIMARY KEY (id);


--
-- Name: investor_pipeline_deals investor_pipeline_deals_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.investor_pipeline_deals
    ADD CONSTRAINT investor_pipeline_deals_pkey PRIMARY KEY (id);


--
-- Name: investor_preferences investor_preferences_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.investor_preferences
    ADD CONSTRAINT investor_preferences_pkey PRIMARY KEY (user_id);


--
-- Name: investor_profiles investor_profiles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.investor_profiles
    ADD CONSTRAINT investor_profiles_pkey PRIMARY KEY (user_id);


--
-- Name: investor_saved_reports investor_saved_reports_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.investor_saved_reports
    ADD CONSTRAINT investor_saved_reports_pkey PRIMARY KEY (id);


--
-- Name: investor_uploaded_documents investor_uploaded_documents_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.investor_uploaded_documents
    ADD CONSTRAINT investor_uploaded_documents_pkey PRIMARY KEY (id);


--
-- Name: investor_valuations investor_valuations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.investor_valuations
    ADD CONSTRAINT investor_valuations_pkey PRIMARY KEY (id);


--
-- Name: investor_watchlist_items investor_watchlist_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.investor_watchlist_items
    ADD CONSTRAINT investor_watchlist_items_pkey PRIMARY KEY (id);


--
-- Name: legal_document_audit_logs legal_document_audit_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.legal_document_audit_logs
    ADD CONSTRAINT legal_document_audit_logs_pkey PRIMARY KEY (id);


--
-- Name: legal_document_shares legal_document_shares_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.legal_document_shares
    ADD CONSTRAINT legal_document_shares_pkey PRIMARY KEY (id);


--
-- Name: legal_documents legal_documents_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.legal_documents
    ADD CONSTRAINT legal_documents_pkey PRIMARY KEY (id);


--
-- Name: messages messages_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messages
    ADD CONSTRAINT messages_pkey PRIMARY KEY (id);


--
-- Name: notifications notifications_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_pkey PRIMARY KEY (id);


--
-- Name: oauth_connections oauth_connections_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.oauth_connections
    ADD CONSTRAINT oauth_connections_pkey PRIMARY KEY (id);


--
-- Name: pitch_decks pitch_decks_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pitch_decks
    ADD CONSTRAINT pitch_decks_pkey PRIMARY KEY (id);


--
-- Name: prediction_jobs prediction_jobs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.prediction_jobs
    ADD CONSTRAINT prediction_jobs_pkey PRIMARY KEY (id);


--
-- Name: startup_idea_documents startup_idea_documents_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.startup_idea_documents
    ADD CONSTRAINT startup_idea_documents_pkey PRIMARY KEY (user_id);


--
-- Name: startup_milestones startup_milestones_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.startup_milestones
    ADD CONSTRAINT startup_milestones_pkey PRIMARY KEY (id);


--
-- Name: startups startups_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.startups
    ADD CONSTRAINT startups_pkey PRIMARY KEY (id);


--
-- Name: support_ticket_events support_ticket_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.support_ticket_events
    ADD CONSTRAINT support_ticket_events_pkey PRIMARY KEY (id);


--
-- Name: support_tickets support_tickets_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.support_tickets
    ADD CONSTRAINT support_tickets_pkey PRIMARY KEY (id);


--
-- Name: conversations uq_conversation_pair; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.conversations
    ADD CONSTRAINT uq_conversation_pair UNIQUE (founder_id, investor_id);


--
-- Name: external_records uq_ext_record_ver; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.external_records
    ADD CONSTRAINT uq_ext_record_ver UNIQUE (source_id, external_record_id, dataset_version);


--
-- Name: founder_insights uq_founder_insights_user_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.founder_insights
    ADD CONSTRAINT uq_founder_insights_user_key UNIQUE (founder_id, insight_key);


--
-- Name: founder_transaction_aggregates uq_founder_tx_agg_job_period; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.founder_transaction_aggregates
    ADD CONSTRAINT uq_founder_tx_agg_job_period UNIQUE (founder_id, ingestion_job_id, period_month);


--
-- Name: investor_interests uq_investor_interest_pair; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.investor_interests
    ADD CONSTRAINT uq_investor_interest_pair UNIQUE (investor_id, startup_id);


--
-- Name: investor_pipeline_deals uq_investor_pipeline_startup; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.investor_pipeline_deals
    ADD CONSTRAINT uq_investor_pipeline_startup UNIQUE (investor_id, startup_id);


--
-- Name: investor_matches uq_investor_startup_match; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.investor_matches
    ADD CONSTRAINT uq_investor_startup_match UNIQUE (investor_id, startup_id);


--
-- Name: investor_watchlist_items uq_investor_watchlist_startup; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.investor_watchlist_items
    ADD CONSTRAINT uq_investor_watchlist_startup UNIQUE (investor_id, startup_id);


--
-- Name: legal_document_shares uq_legal_doc_share_pair; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.legal_document_shares
    ADD CONSTRAINT uq_legal_doc_share_pair UNIQUE (document_id, investor_id);


--
-- Name: notifications uq_notifications_user_event_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT uq_notifications_user_event_key UNIQUE (user_id, event_key);


--
-- Name: oauth_connections uq_oauth_provider_subject; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.oauth_connections
    ADD CONSTRAINT uq_oauth_provider_subject UNIQUE (provider, provider_user_id);


--
-- Name: oauth_connections uq_oauth_user_provider; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.oauth_connections
    ADD CONSTRAINT uq_oauth_user_provider UNIQUE (user_id, provider);


--
-- Name: users users_email_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_email_key UNIQUE (email);


--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);


--
-- Name: ix_consents_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_consents_user_id ON public.consents USING btree (user_id);


--
-- Name: ix_conversations_founder_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_conversations_founder_id ON public.conversations USING btree (founder_id);


--
-- Name: ix_conversations_investor_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_conversations_investor_id ON public.conversations USING btree (investor_id);


--
-- Name: ix_data_ingestion_jobs_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_data_ingestion_jobs_status ON public.data_ingestion_jobs USING btree (status);


--
-- Name: ix_data_ingestion_jobs_user_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_data_ingestion_jobs_user_created ON public.data_ingestion_jobs USING btree (user_id, created_at);


--
-- Name: ix_data_ingestion_jobs_user_hash; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_data_ingestion_jobs_user_hash ON public.data_ingestion_jobs USING btree (user_id, sha256_hash);


--
-- Name: ix_email_verification_tokens_token_hash; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ix_email_verification_tokens_token_hash ON public.email_verification_tokens USING btree (token_hash);


--
-- Name: ix_email_verification_tokens_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_email_verification_tokens_user_id ON public.email_verification_tokens USING btree (user_id);


--
-- Name: ix_external_datasets_data_classification; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_external_datasets_data_classification ON public.external_datasets USING btree (data_classification);


--
-- Name: ix_external_datasets_source_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_external_datasets_source_id ON public.external_datasets USING btree (source_id);


--
-- Name: ix_external_records_data_classification; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_external_records_data_classification ON public.external_records USING btree (data_classification);


--
-- Name: ix_external_records_dataset_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_external_records_dataset_id ON public.external_records USING btree (dataset_id);


--
-- Name: ix_external_records_external_record_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_external_records_external_record_id ON public.external_records USING btree (external_record_id);


--
-- Name: ix_external_records_record_type; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_external_records_record_type ON public.external_records USING btree (record_type);


--
-- Name: ix_external_records_source_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_external_records_source_id ON public.external_records USING btree (source_id);


--
-- Name: ix_founder_agent_runs_agent_type; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_founder_agent_runs_agent_type ON public.founder_agent_runs USING btree (agent_type);


--
-- Name: ix_founder_agent_runs_founder_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_founder_agent_runs_founder_created ON public.founder_agent_runs USING btree (founder_id, created_at);


--
-- Name: ix_founder_agent_runs_founder_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_founder_agent_runs_founder_id ON public.founder_agent_runs USING btree (founder_id);


--
-- Name: ix_founder_agent_runs_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_founder_agent_runs_status ON public.founder_agent_runs USING btree (status);


--
-- Name: ix_founder_assistant_interactions_agent_type; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_founder_assistant_interactions_agent_type ON public.founder_assistant_interactions USING btree (agent_type);


--
-- Name: ix_founder_assistant_interactions_conversation_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_founder_assistant_interactions_conversation_id ON public.founder_assistant_interactions USING btree (conversation_id);


--
-- Name: ix_founder_assistant_interactions_founder_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_founder_assistant_interactions_founder_id ON public.founder_assistant_interactions USING btree (founder_id);


--
-- Name: ix_founder_data_entities_founder_type; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_founder_data_entities_founder_type ON public.founder_data_entities USING btree (founder_id, entity_type);


--
-- Name: ix_founder_data_entities_job_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_founder_data_entities_job_id ON public.founder_data_entities USING btree (ingestion_job_id);


--
-- Name: ix_founder_data_entities_period; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_founder_data_entities_period ON public.founder_data_entities USING btree (founder_id, period_month);


--
-- Name: ix_founder_document_shares_document_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_founder_document_shares_document_id ON public.founder_document_shares USING btree (document_id);


--
-- Name: ix_founder_document_shares_founder_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_founder_document_shares_founder_id ON public.founder_document_shares USING btree (founder_id);


--
-- Name: ix_founder_document_shares_investor_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_founder_document_shares_investor_id ON public.founder_document_shares USING btree (investor_id);


--
-- Name: ix_founder_insights_agent_type; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_founder_insights_agent_type ON public.founder_insights USING btree (agent_type);


--
-- Name: ix_founder_insights_founder_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_founder_insights_founder_id ON public.founder_insights USING btree (founder_id);


--
-- Name: ix_founder_insights_run_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_founder_insights_run_id ON public.founder_insights USING btree (run_id);


--
-- Name: ix_founder_saved_investors_investor_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_founder_saved_investors_investor_id ON public.founder_saved_investors USING btree (investor_id);


--
-- Name: ix_founder_tx_agg_founder_fy; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_founder_tx_agg_founder_fy ON public.founder_transaction_aggregates USING btree (founder_id, fiscal_year);


--
-- Name: ix_founder_tx_agg_founder_period; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_founder_tx_agg_founder_period ON public.founder_transaction_aggregates USING btree (founder_id, period_month);


--
-- Name: ix_founder_tx_founder_fy; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_founder_tx_founder_fy ON public.founder_transactions USING btree (founder_id, fiscal_year);


--
-- Name: ix_founder_tx_founder_period; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_founder_tx_founder_period ON public.founder_transactions USING btree (founder_id, period_month);


--
-- Name: ix_founder_tx_job_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_founder_tx_job_id ON public.founder_transactions USING btree (ingestion_job_id);


--
-- Name: ix_funding_events_startup_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_funding_events_startup_id ON public.funding_events USING btree (startup_id);


--
-- Name: ix_investor_activity_investor_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_investor_activity_investor_id ON public.investor_activity USING btree (investor_id);


--
-- Name: ix_investor_activity_startup_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_investor_activity_startup_id ON public.investor_activity USING btree (startup_id);


--
-- Name: ix_investor_assistant_interactions_conversation_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_investor_assistant_interactions_conversation_id ON public.investor_assistant_interactions USING btree (conversation_id);


--
-- Name: ix_investor_assistant_interactions_investor_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_investor_assistant_interactions_investor_id ON public.investor_assistant_interactions USING btree (investor_id);


--
-- Name: ix_investor_diligence_notes_investor_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_investor_diligence_notes_investor_id ON public.investor_diligence_notes USING btree (investor_id);


--
-- Name: ix_investor_diligence_notes_startup_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_investor_diligence_notes_startup_id ON public.investor_diligence_notes USING btree (startup_id);


--
-- Name: ix_investor_document_analyses_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_investor_document_analyses_status ON public.investor_document_analyses USING btree (status);


--
-- Name: ix_investor_document_analyses_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_investor_document_analyses_user_id ON public.investor_document_analyses USING btree (user_id);


--
-- Name: ix_investor_interests_investor_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_investor_interests_investor_id ON public.investor_interests USING btree (investor_id);


--
-- Name: ix_investor_interests_startup_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_investor_interests_startup_id ON public.investor_interests USING btree (startup_id);


--
-- Name: ix_investor_investment_transactions_investor_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_investor_investment_transactions_investor_id ON public.investor_investment_transactions USING btree (investor_id);


--
-- Name: ix_investor_investment_transactions_startup_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_investor_investment_transactions_startup_id ON public.investor_investment_transactions USING btree (startup_id);


--
-- Name: ix_investor_matches_investor_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_investor_matches_investor_id ON public.investor_matches USING btree (investor_id);


--
-- Name: ix_investor_matches_startup_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_investor_matches_startup_id ON public.investor_matches USING btree (startup_id);


--
-- Name: ix_investor_pipeline_deals_investor_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_investor_pipeline_deals_investor_id ON public.investor_pipeline_deals USING btree (investor_id);


--
-- Name: ix_investor_pipeline_deals_startup_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_investor_pipeline_deals_startup_id ON public.investor_pipeline_deals USING btree (startup_id);


--
-- Name: ix_investor_saved_reports_analysis_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_investor_saved_reports_analysis_id ON public.investor_saved_reports USING btree (analysis_id);


--
-- Name: ix_investor_saved_reports_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_investor_saved_reports_user_id ON public.investor_saved_reports USING btree (user_id);


--
-- Name: ix_investor_uploaded_documents_category; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_investor_uploaded_documents_category ON public.investor_uploaded_documents USING btree (category);


--
-- Name: ix_investor_uploaded_documents_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_investor_uploaded_documents_user_id ON public.investor_uploaded_documents USING btree (user_id);


--
-- Name: ix_investor_valuations_investor_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_investor_valuations_investor_id ON public.investor_valuations USING btree (investor_id);


--
-- Name: ix_investor_valuations_startup_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_investor_valuations_startup_id ON public.investor_valuations USING btree (startup_id);


--
-- Name: ix_investor_watchlist_items_investor_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_investor_watchlist_items_investor_id ON public.investor_watchlist_items USING btree (investor_id);


--
-- Name: ix_investor_watchlist_items_startup_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_investor_watchlist_items_startup_id ON public.investor_watchlist_items USING btree (startup_id);


--
-- Name: ix_legal_doc_audit_doc_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_legal_doc_audit_doc_created ON public.legal_document_audit_logs USING btree (document_id, created_at);


--
-- Name: ix_legal_doc_shares_investor_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_legal_doc_shares_investor_id ON public.legal_document_shares USING btree (investor_id);


--
-- Name: ix_legal_documents_category; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_legal_documents_category ON public.legal_documents USING btree (founder_id, category);


--
-- Name: ix_legal_documents_founder_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_legal_documents_founder_id ON public.legal_documents USING btree (founder_id);


--
-- Name: ix_messages_conversation_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_messages_conversation_created ON public.messages USING btree (conversation_id, created_at);


--
-- Name: ix_notifications_user_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_notifications_user_created ON public.notifications USING btree (user_id, created_at);


--
-- Name: ix_notifications_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_notifications_user_id ON public.notifications USING btree (user_id);


--
-- Name: ix_oauth_connections_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_oauth_connections_user_id ON public.oauth_connections USING btree (user_id);


--
-- Name: ix_pitch_decks_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_pitch_decks_user_id ON public.pitch_decks USING btree (user_id);


--
-- Name: ix_prediction_jobs_startup_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_prediction_jobs_startup_id ON public.prediction_jobs USING btree (startup_id);


--
-- Name: ix_prediction_jobs_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_prediction_jobs_user_id ON public.prediction_jobs USING btree (user_id);


--
-- Name: ix_startup_milestones_founder_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_startup_milestones_founder_id ON public.startup_milestones USING btree (founder_id);


--
-- Name: ix_startup_milestones_startup_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_startup_milestones_startup_id ON public.startup_milestones USING btree (startup_id);


--
-- Name: ix_startups_founder_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_startups_founder_id ON public.startups USING btree (founder_id);


--
-- Name: ix_support_ticket_events_actor_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_support_ticket_events_actor_user_id ON public.support_ticket_events USING btree (actor_user_id);


--
-- Name: ix_support_ticket_events_ticket_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_support_ticket_events_ticket_id ON public.support_ticket_events USING btree (ticket_id);


--
-- Name: ix_support_tickets_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_support_tickets_user_id ON public.support_tickets USING btree (user_id);


--
-- Name: ix_users_email; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ix_users_email ON public.users USING btree (email);


--
-- Name: ix_users_role; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_users_role ON public.users USING btree (role);


--
-- Name: account_notification_preferences account_notification_preferences_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.account_notification_preferences
    ADD CONSTRAINT account_notification_preferences_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: consents consents_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.consents
    ADD CONSTRAINT consents_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: conversations conversations_founder_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.conversations
    ADD CONSTRAINT conversations_founder_id_fkey FOREIGN KEY (founder_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: conversations conversations_interest_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.conversations
    ADD CONSTRAINT conversations_interest_id_fkey FOREIGN KEY (interest_id) REFERENCES public.investor_interests(id) ON DELETE SET NULL;


--
-- Name: conversations conversations_investor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.conversations
    ADD CONSTRAINT conversations_investor_id_fkey FOREIGN KEY (investor_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: conversations conversations_startup_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.conversations
    ADD CONSTRAINT conversations_startup_id_fkey FOREIGN KEY (startup_id) REFERENCES public.startups(id) ON DELETE CASCADE;


--
-- Name: data_ingestion_jobs data_ingestion_jobs_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.data_ingestion_jobs
    ADD CONSTRAINT data_ingestion_jobs_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: email_verification_tokens email_verification_tokens_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_verification_tokens
    ADD CONSTRAINT email_verification_tokens_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: external_records external_records_dataset_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.external_records
    ADD CONSTRAINT external_records_dataset_id_fkey FOREIGN KEY (dataset_id) REFERENCES public.external_datasets(id) ON DELETE CASCADE;


--
-- Name: founder_agent_runs founder_agent_runs_founder_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.founder_agent_runs
    ADD CONSTRAINT founder_agent_runs_founder_id_fkey FOREIGN KEY (founder_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: founder_assistant_interactions founder_assistant_interactions_founder_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.founder_assistant_interactions
    ADD CONSTRAINT founder_assistant_interactions_founder_id_fkey FOREIGN KEY (founder_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: founder_data_entities founder_data_entities_founder_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.founder_data_entities
    ADD CONSTRAINT founder_data_entities_founder_id_fkey FOREIGN KEY (founder_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: founder_data_entities founder_data_entities_ingestion_job_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.founder_data_entities
    ADD CONSTRAINT founder_data_entities_ingestion_job_id_fkey FOREIGN KEY (ingestion_job_id) REFERENCES public.data_ingestion_jobs(id) ON DELETE CASCADE;


--
-- Name: founder_document_shares founder_document_shares_founder_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.founder_document_shares
    ADD CONSTRAINT founder_document_shares_founder_id_fkey FOREIGN KEY (founder_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: founder_document_shares founder_document_shares_investor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.founder_document_shares
    ADD CONSTRAINT founder_document_shares_investor_id_fkey FOREIGN KEY (investor_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: founder_insights founder_insights_founder_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.founder_insights
    ADD CONSTRAINT founder_insights_founder_id_fkey FOREIGN KEY (founder_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: founder_insights founder_insights_run_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.founder_insights
    ADD CONSTRAINT founder_insights_run_id_fkey FOREIGN KEY (run_id) REFERENCES public.founder_agent_runs(id) ON DELETE SET NULL;


--
-- Name: founder_profiles founder_profiles_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.founder_profiles
    ADD CONSTRAINT founder_profiles_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: founder_saved_investors founder_saved_investors_founder_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.founder_saved_investors
    ADD CONSTRAINT founder_saved_investors_founder_id_fkey FOREIGN KEY (founder_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: founder_saved_investors founder_saved_investors_investor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.founder_saved_investors
    ADD CONSTRAINT founder_saved_investors_investor_id_fkey FOREIGN KEY (investor_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: founder_transaction_aggregates founder_transaction_aggregates_founder_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.founder_transaction_aggregates
    ADD CONSTRAINT founder_transaction_aggregates_founder_id_fkey FOREIGN KEY (founder_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: founder_transaction_aggregates founder_transaction_aggregates_ingestion_job_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.founder_transaction_aggregates
    ADD CONSTRAINT founder_transaction_aggregates_ingestion_job_id_fkey FOREIGN KEY (ingestion_job_id) REFERENCES public.data_ingestion_jobs(id) ON DELETE CASCADE;


--
-- Name: founder_transactions founder_transactions_founder_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.founder_transactions
    ADD CONSTRAINT founder_transactions_founder_id_fkey FOREIGN KEY (founder_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: founder_transactions founder_transactions_ingestion_job_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.founder_transactions
    ADD CONSTRAINT founder_transactions_ingestion_job_id_fkey FOREIGN KEY (ingestion_job_id) REFERENCES public.data_ingestion_jobs(id) ON DELETE SET NULL;


--
-- Name: funding_events funding_events_startup_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.funding_events
    ADD CONSTRAINT funding_events_startup_id_fkey FOREIGN KEY (startup_id) REFERENCES public.startups(id) ON DELETE CASCADE;


--
-- Name: investor_account_preferences investor_account_preferences_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.investor_account_preferences
    ADD CONSTRAINT investor_account_preferences_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: investor_activity investor_activity_investor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.investor_activity
    ADD CONSTRAINT investor_activity_investor_id_fkey FOREIGN KEY (investor_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: investor_activity investor_activity_startup_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.investor_activity
    ADD CONSTRAINT investor_activity_startup_id_fkey FOREIGN KEY (startup_id) REFERENCES public.startups(id) ON DELETE SET NULL;


--
-- Name: investor_assistant_interactions investor_assistant_interactions_investor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.investor_assistant_interactions
    ADD CONSTRAINT investor_assistant_interactions_investor_id_fkey FOREIGN KEY (investor_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: investor_company_data investor_company_data_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.investor_company_data
    ADD CONSTRAINT investor_company_data_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: investor_diligence_notes investor_diligence_notes_investor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.investor_diligence_notes
    ADD CONSTRAINT investor_diligence_notes_investor_id_fkey FOREIGN KEY (investor_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: investor_diligence_notes investor_diligence_notes_startup_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.investor_diligence_notes
    ADD CONSTRAINT investor_diligence_notes_startup_id_fkey FOREIGN KEY (startup_id) REFERENCES public.startups(id) ON DELETE CASCADE;


--
-- Name: investor_document_analyses investor_document_analyses_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.investor_document_analyses
    ADD CONSTRAINT investor_document_analyses_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: investor_interests investor_interests_investor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.investor_interests
    ADD CONSTRAINT investor_interests_investor_id_fkey FOREIGN KEY (investor_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: investor_interests investor_interests_startup_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.investor_interests
    ADD CONSTRAINT investor_interests_startup_id_fkey FOREIGN KEY (startup_id) REFERENCES public.startups(id) ON DELETE CASCADE;


--
-- Name: investor_investment_transactions investor_investment_transactions_investor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.investor_investment_transactions
    ADD CONSTRAINT investor_investment_transactions_investor_id_fkey FOREIGN KEY (investor_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: investor_investment_transactions investor_investment_transactions_startup_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.investor_investment_transactions
    ADD CONSTRAINT investor_investment_transactions_startup_id_fkey FOREIGN KEY (startup_id) REFERENCES public.startups(id) ON DELETE CASCADE;


--
-- Name: investor_matches investor_matches_investor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.investor_matches
    ADD CONSTRAINT investor_matches_investor_id_fkey FOREIGN KEY (investor_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: investor_matches investor_matches_startup_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.investor_matches
    ADD CONSTRAINT investor_matches_startup_id_fkey FOREIGN KEY (startup_id) REFERENCES public.startups(id) ON DELETE CASCADE;


--
-- Name: investor_pipeline_deals investor_pipeline_deals_investor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.investor_pipeline_deals
    ADD CONSTRAINT investor_pipeline_deals_investor_id_fkey FOREIGN KEY (investor_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: investor_pipeline_deals investor_pipeline_deals_startup_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.investor_pipeline_deals
    ADD CONSTRAINT investor_pipeline_deals_startup_id_fkey FOREIGN KEY (startup_id) REFERENCES public.startups(id) ON DELETE CASCADE;


--
-- Name: investor_preferences investor_preferences_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.investor_preferences
    ADD CONSTRAINT investor_preferences_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: investor_profiles investor_profiles_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.investor_profiles
    ADD CONSTRAINT investor_profiles_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: investor_saved_reports investor_saved_reports_analysis_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.investor_saved_reports
    ADD CONSTRAINT investor_saved_reports_analysis_id_fkey FOREIGN KEY (analysis_id) REFERENCES public.investor_document_analyses(id) ON DELETE SET NULL;


--
-- Name: investor_saved_reports investor_saved_reports_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.investor_saved_reports
    ADD CONSTRAINT investor_saved_reports_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: investor_uploaded_documents investor_uploaded_documents_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.investor_uploaded_documents
    ADD CONSTRAINT investor_uploaded_documents_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: investor_valuations investor_valuations_investor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.investor_valuations
    ADD CONSTRAINT investor_valuations_investor_id_fkey FOREIGN KEY (investor_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: investor_valuations investor_valuations_startup_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.investor_valuations
    ADD CONSTRAINT investor_valuations_startup_id_fkey FOREIGN KEY (startup_id) REFERENCES public.startups(id) ON DELETE CASCADE;


--
-- Name: investor_watchlist_items investor_watchlist_items_investor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.investor_watchlist_items
    ADD CONSTRAINT investor_watchlist_items_investor_id_fkey FOREIGN KEY (investor_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: investor_watchlist_items investor_watchlist_items_startup_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.investor_watchlist_items
    ADD CONSTRAINT investor_watchlist_items_startup_id_fkey FOREIGN KEY (startup_id) REFERENCES public.startups(id) ON DELETE CASCADE;


--
-- Name: legal_document_audit_logs legal_document_audit_logs_actor_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.legal_document_audit_logs
    ADD CONSTRAINT legal_document_audit_logs_actor_user_id_fkey FOREIGN KEY (actor_user_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: legal_document_audit_logs legal_document_audit_logs_document_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.legal_document_audit_logs
    ADD CONSTRAINT legal_document_audit_logs_document_id_fkey FOREIGN KEY (document_id) REFERENCES public.legal_documents(id) ON DELETE SET NULL;


--
-- Name: legal_document_shares legal_document_shares_document_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.legal_document_shares
    ADD CONSTRAINT legal_document_shares_document_id_fkey FOREIGN KEY (document_id) REFERENCES public.legal_documents(id) ON DELETE CASCADE;


--
-- Name: legal_document_shares legal_document_shares_founder_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.legal_document_shares
    ADD CONSTRAINT legal_document_shares_founder_id_fkey FOREIGN KEY (founder_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: legal_document_shares legal_document_shares_investor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.legal_document_shares
    ADD CONSTRAINT legal_document_shares_investor_id_fkey FOREIGN KEY (investor_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: legal_documents legal_documents_founder_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.legal_documents
    ADD CONSTRAINT legal_documents_founder_id_fkey FOREIGN KEY (founder_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: legal_documents legal_documents_startup_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.legal_documents
    ADD CONSTRAINT legal_documents_startup_id_fkey FOREIGN KEY (startup_id) REFERENCES public.startups(id) ON DELETE SET NULL;


--
-- Name: messages messages_conversation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messages
    ADD CONSTRAINT messages_conversation_id_fkey FOREIGN KEY (conversation_id) REFERENCES public.conversations(id) ON DELETE CASCADE;


--
-- Name: messages messages_sender_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messages
    ADD CONSTRAINT messages_sender_id_fkey FOREIGN KEY (sender_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: notifications notifications_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: oauth_connections oauth_connections_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.oauth_connections
    ADD CONSTRAINT oauth_connections_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: pitch_decks pitch_decks_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pitch_decks
    ADD CONSTRAINT pitch_decks_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: prediction_jobs prediction_jobs_startup_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.prediction_jobs
    ADD CONSTRAINT prediction_jobs_startup_id_fkey FOREIGN KEY (startup_id) REFERENCES public.startups(id) ON DELETE CASCADE;


--
-- Name: prediction_jobs prediction_jobs_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.prediction_jobs
    ADD CONSTRAINT prediction_jobs_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: startup_idea_documents startup_idea_documents_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.startup_idea_documents
    ADD CONSTRAINT startup_idea_documents_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: startup_milestones startup_milestones_founder_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.startup_milestones
    ADD CONSTRAINT startup_milestones_founder_id_fkey FOREIGN KEY (founder_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: startup_milestones startup_milestones_startup_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.startup_milestones
    ADD CONSTRAINT startup_milestones_startup_id_fkey FOREIGN KEY (startup_id) REFERENCES public.startups(id) ON DELETE CASCADE;


--
-- Name: startups startups_founder_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.startups
    ADD CONSTRAINT startups_founder_id_fkey FOREIGN KEY (founder_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: support_ticket_events support_ticket_events_actor_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.support_ticket_events
    ADD CONSTRAINT support_ticket_events_actor_user_id_fkey FOREIGN KEY (actor_user_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: support_ticket_events support_ticket_events_ticket_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.support_ticket_events
    ADD CONSTRAINT support_ticket_events_ticket_id_fkey FOREIGN KEY (ticket_id) REFERENCES public.support_tickets(id) ON DELETE CASCADE;


--
-- Name: support_tickets support_tickets_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.support_tickets
    ADD CONSTRAINT support_tickets_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- PostgreSQL database dump complete
--

\unrestrict 1Tc21LTVTqt8sgKEqAfcsx7geq2zQfHY96iOh2rWPJaj89tJOopufSe5fXOGzjT

