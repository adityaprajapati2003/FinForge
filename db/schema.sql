-- PostgreSQL source of truth for transactional records. Alembic migrations mirror this schema.
CREATE TABLE users (
  id VARCHAR(36) PRIMARY KEY,
  email VARCHAR(320) NOT NULL UNIQUE,
  password_hash VARCHAR(256) NOT NULL,
  role VARCHAR(20) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL
);
CREATE UNIQUE INDEX ix_users_email ON users(email);
CREATE INDEX ix_users_role ON users(role);
CREATE TABLE founder_profiles (
  user_id VARCHAR(36) PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  display_name VARCHAR(120) NOT NULL DEFAULT '',
  contact_data JSONB NOT NULL DEFAULT '{}'::jsonb
);
CREATE TABLE investor_profiles (
  user_id VARCHAR(36) PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  display_name VARCHAR(120) NOT NULL DEFAULT '',
  contact_data JSONB NOT NULL DEFAULT '{}'::jsonb
);
CREATE TABLE investor_company_data (
  user_id VARCHAR(36) PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  company_name VARCHAR(160) NOT NULL,
  details_filename VARCHAR(255) NOT NULL,
  storage_key VARCHAR(512) NOT NULL,
  size_bytes INTEGER NOT NULL,
  uploaded_at TIMESTAMPTZ NOT NULL
);
CREATE TABLE startups (
  id VARCHAR(36) PRIMARY KEY,
  founder_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name VARCHAR(160) NOT NULL,
  stage VARCHAR(40) NOT NULL,
  subsector VARCHAR(80) NOT NULL,
  geography VARCHAR(80) NOT NULL DEFAULT 'India',
  raise_amount DOUBLE PRECISION,
  thesis TEXT NOT NULL DEFAULT '',
  profile_visibility VARCHAR(20) NOT NULL DEFAULT 'private',
  evidence JSONB NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX ix_startups_founder_id ON startups(founder_id);
CREATE TABLE funding_events (
  id VARCHAR(36) PRIMARY KEY,
  startup_id VARCHAR(36) NOT NULL REFERENCES startups(id) ON DELETE CASCADE,
  amount DOUBLE PRECISION,
  currency VARCHAR(3) NOT NULL DEFAULT 'INR',
  instrument VARCHAR(40) NOT NULL,
  announced_at TIMESTAMPTZ NOT NULL,
  source VARCHAR(512) NOT NULL,
  verification_status VARCHAR(24) NOT NULL DEFAULT 'unverified'
);
CREATE INDEX ix_funding_events_startup_id ON funding_events(startup_id);
CREATE TABLE investor_preferences (
  user_id VARCHAR(36) PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  stages JSONB NOT NULL DEFAULT '[]'::jsonb,
  subsectors JSONB NOT NULL DEFAULT '[]'::jsonb,
  geographies JSONB NOT NULL DEFAULT '[]'::jsonb,
  ticket_min DOUBLE PRECISION,
  ticket_max DOUBLE PRECISION,
  thesis_terms JSONB NOT NULL DEFAULT '[]'::jsonb
);
CREATE TABLE investor_matches (
  id VARCHAR(36) PRIMARY KEY,
  investor_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  startup_id VARCHAR(36) NOT NULL REFERENCES startups(id) ON DELETE CASCADE,
  compatibility_score DOUBLE PRECISION NOT NULL,
  criteria JSONB NOT NULL DEFAULT '{}'::jsonb,
  reasons JSONB NOT NULL DEFAULT '[]'::jsonb,
  computed_at TIMESTAMPTZ NOT NULL,
  CONSTRAINT uq_investor_startup_match UNIQUE (investor_id, startup_id)
);
CREATE INDEX ix_investor_matches_investor_id ON investor_matches(investor_id);
CREATE INDEX ix_investor_matches_startup_id ON investor_matches(startup_id);
CREATE TABLE consents (
  id VARCHAR(36) PRIMARY KEY,
  user_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose VARCHAR(80) NOT NULL,
  granted BOOLEAN NOT NULL,
  recorded_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX ix_consents_user_id ON consents(user_id);
CREATE TABLE prediction_jobs (
  id VARCHAR(36) PRIMARY KEY,
  user_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  startup_id VARCHAR(36) NOT NULL REFERENCES startups(id) ON DELETE CASCADE,
  status VARCHAR(20) NOT NULL,
  result JSONB,
  error_code VARCHAR(80),
  created_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX ix_prediction_jobs_user_id ON prediction_jobs(user_id);
CREATE INDEX ix_prediction_jobs_startup_id ON prediction_jobs(startup_id);
CREATE TABLE pitch_decks (
  id VARCHAR(36) PRIMARY KEY,
  user_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  filename VARCHAR(255) NOT NULL,
  storage_key VARCHAR(512) NOT NULL,
  content_type VARCHAR(120) NOT NULL,
  size_bytes INTEGER NOT NULL,
  status VARCHAR(24) NOT NULL
);
CREATE INDEX ix_pitch_decks_user_id ON pitch_decks(user_id);
CREATE TABLE notifications (
  id VARCHAR(36) PRIMARY KEY,
  user_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title VARCHAR(160) NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX ix_notifications_user_id ON notifications(user_id);
CREATE TABLE support_tickets (
  id VARCHAR(36) PRIMARY KEY,
  user_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category VARCHAR(60) NOT NULL,
  subject VARCHAR(160) NOT NULL,
  description TEXT NOT NULL,
  context_page VARCHAR(120) NOT NULL DEFAULT '',
  status VARCHAR(24) NOT NULL DEFAULT 'open',
  created_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX ix_support_tickets_user_id ON support_tickets(user_id);
