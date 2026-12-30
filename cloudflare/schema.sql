-- Pneumorest requests storage (Cloudflare D1 / SQLite)
-- Security model:
--   * The public Worker endpoint POST /api/orders may ONLY insert a new
--     request. Visitors can never read orders through the Worker.
--   * Admin endpoints (/api/admin/*) require team auth: a valid
--     TEAM_ACCESS_TOKEN bearer token, or a Cloudflare Access email
--     (Cf-Access-Authenticated-User-Email) listed in TEAM_EMAILS.
--     Adding a team member later = add their email to TEAM_EMAILS
--     (and to the Access policy / team_members table). No passwords
--     are stored here and none should be sent in chat.
--   * No server secret is ever exposed to the front-end. The
--     front-end only knows the public Worker URL.

CREATE TABLE IF NOT EXISTS requests (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('service', 'device')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new'
    CHECK (status IN ('new', 'contacted', 'in_progress', 'waiting', 'done', 'cancelled')),
  followup_notes TEXT,
  updated_by TEXT,
  contact_name TEXT,
  phone TEXT NOT NULL,
  email TEXT,
  area TEXT,
  address TEXT,
  notes TEXT,
  source_page TEXT,
  services TEXT NOT NULL DEFAULT '[]',
  problems TEXT NOT NULL DEFAULT '[]',
  patient_name TEXT,
  age INTEGER,
  medical_history TEXT,
  timing TEXT,
  specific_date TEXT,
  timing_notes TEXT,
  whatsapp_same INTEGER NOT NULL DEFAULT 0,
  purpose TEXT,
  device_types TEXT NOT NULL DEFAULT '[]',
  model TEXT,
  duration TEXT,
  prescription TEXT,
  needed_date TEXT,
  details TEXT NOT NULL DEFAULT '{}'
);

CREATE INDEX IF NOT EXISTS requests_created_at_idx ON requests (created_at DESC);
CREATE INDEX IF NOT EXISTS requests_status_idx ON requests (status);
CREATE INDEX IF NOT EXISTS requests_kind_idx ON requests (kind);

-- Team allowlist for future per-email Access login. The account
-- owner's own address is the initial row; add real team emails here
-- (and in the TEAM_EMAILS Worker variable) when Osama supplies them.
CREATE TABLE IF NOT EXISTS team_members (
  email TEXT PRIMARY KEY,
  display_name TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

INSERT OR IGNORE INTO team_members (email, display_name, active, created_at)
VALUES ('sis.support.eg@gmail.com', 'SIS Support', 1, datetime('now'));
