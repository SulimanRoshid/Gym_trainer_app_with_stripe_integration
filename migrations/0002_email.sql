-- One-time codes sent to prove an email address. Only a keyed hash of the code is kept.
CREATE TABLE email_codes (
  id TEXT PRIMARY KEY,
  booking_id TEXT NOT NULL REFERENCES bookings (id),
  email TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  used_at INTEGER
);
CREATE INDEX codes_by_booking ON email_codes (booking_id, created_at);
CREATE INDEX codes_by_email ON email_codes (email, created_at);
-- Remembers a proven email on one browser.
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
