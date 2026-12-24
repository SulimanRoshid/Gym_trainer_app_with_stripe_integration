-- Accounts, roles, and everything behind the two dashboards.
PRAGMA defer_foreign_keys = on;

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL DEFAULT '',
  weekly_goal INTEGER NOT NULL DEFAULT 3 CHECK (weekly_goal BETWEEN 1 AND 7),
  -- Set only on throwaway demo accounts. Everyone in one demo shares the same demo_id.
  demo_id TEXT,
  demo_until INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX users_demo ON users (demo_id) WHERE demo_id IS NOT NULL;

-- Being a trainer is a grant, not a property someone can set on themselves.
CREATE TABLE trainer_access (
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  trainer_id TEXT NOT NULL,
  granted_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, trainer_id)
);

DROP TABLE email_codes;
DROP TABLE sessions;
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  agent TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX sessions_by_user ON sessions (user_id);
CREATE TABLE email_codes (
  id TEXT PRIMARY KEY,
  -- What the code unlocks: "booking:<id>" or "login:<browser token>".
  subject TEXT NOT NULL,
  email TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  used_at INTEGER
);
CREATE INDEX codes_by_subject ON email_codes (subject, created_at);
CREATE INDEX codes_by_email ON email_codes (email, created_at);

-- A booking is a purchase. The sessions it pays for are appointments.
CREATE TABLE bookings_new (
  id TEXT PRIMARY KEY,
  trainer_id TEXT NOT NULL,
  user_id TEXT REFERENCES users (id) ON DELETE SET NULL,
  slot_start TEXT NOT NULL,
  pack INTEGER NOT NULL CHECK (pack IN (1, 5, 10)),
  amount INTEGER NOT NULL CHECK (amount > 0),
  email TEXT,
  status TEXT NOT NULL CHECK (status IN ('held', 'paid', 'expired', 'refunding', 'cancelled')),
  hold_until INTEGER NOT NULL,
  stripe_session TEXT UNIQUE,
  payment_intent TEXT,
  created_at INTEGER NOT NULL,
  paid_at INTEGER
);
INSERT INTO bookings_new (id, trainer_id, slot_start, pack, amount, email, status, hold_until, stripe_session, payment_intent, created_at, paid_at)
  SELECT id, trainer_id, slot_start, pack, amount, email, CASE status WHEN 'rebook' THEN 'paid' ELSE status END, hold_until, stripe_session, payment_intent, created_at, paid_at FROM bookings;
CREATE TABLE appointments (
  id TEXT PRIMARY KEY,
  booking_id TEXT,
  trainer_id TEXT NOT NULL,
  user_id TEXT REFERENCES users (id) ON DELETE CASCADE,
  starts_at TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('held', 'booked', 'completed', 'no_show', 'cancelled')),
  hold_until INTEGER NOT NULL DEFAULT 0,
  reminded_at INTEGER,
  created_at INTEGER NOT NULL
);
INSERT INTO appointments (id, booking_id, trainer_id, starts_at, status, hold_until, created_at)
  SELECT lower(hex(randomblob(16))), id, trainer_id, slot_start, CASE status WHEN 'paid' THEN 'booked' WHEN 'held' THEN 'held' ELSE 'cancelled' END, hold_until, created_at FROM bookings WHERE status <> 'rebook';
DROP TABLE bookings;
ALTER TABLE bookings_new RENAME TO bookings;
CREATE INDEX bookings_held ON bookings (hold_until) WHERE status = 'held';
CREATE INDEX bookings_by_user ON bookings (user_id);
CREATE INDEX bookings_by_trainer ON bookings (trainer_id, paid_at);
CREATE INDEX bookings_unclaimed ON bookings (email) WHERE user_id IS NULL;
-- One live session per trainer per time. This is what prevents double-booking.
CREATE UNIQUE INDEX one_session_per_slot ON appointments (trainer_id, starts_at) WHERE status <> 'cancelled';
CREATE INDEX appointments_by_user ON appointments (user_id, starts_at);
CREATE INDEX appointments_by_booking ON appointments (booking_id);

-- Links a client to a trainer. The trainer sees training data only while share = 1, which only the client can set.
CREATE TABLE coaching (
  trainer_id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  share INTEGER NOT NULL DEFAULT 0 CHECK (share IN (0, 1)),
  share_changed_at INTEGER,
  started_at INTEGER NOT NULL,
  PRIMARY KEY (trainer_id, user_id)
);
CREATE INDEX coaching_by_user ON coaching (user_id);

CREATE TABLE workouts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  day TEXT NOT NULL,
  title TEXT NOT NULL,
  -- [{ "exercise": "Back squat", "sets": [{ "reps": 5, "kg": 80 }] }]
  entries TEXT NOT NULL DEFAULT '[]',
  minutes INTEGER,
  effort INTEGER CHECK (effort BETWEEN 1 AND 10),
  note TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE INDEX workouts_by_user ON workouts (user_id, day);
CREATE TABLE weights (
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  day TEXT NOT NULL,
  kg REAL NOT NULL CHECK (kg BETWEEN 20 AND 400),
  PRIMARY KEY (user_id, day)
);
CREATE TABLE goals (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  due TEXT,
  done_at INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX goals_by_user ON goals (user_id);
CREATE TABLE reminders (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  -- Seven characters, Sunday first: "0101010" is Monday, Wednesday and Friday.
  days TEXT NOT NULL CHECK (length(days) = 7),
  at TEXT NOT NULL,
  email INTEGER NOT NULL DEFAULT 0,
  sent_on TEXT,
  done_on TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX reminders_by_user ON reminders (user_id);
CREATE INDEX reminders_by_time ON reminders (at) WHERE email = 1;

-- user_id NULL is a reusable template. Otherwise it is the plan set for that client.
CREATE TABLE plans (
  id TEXT PRIMARY KEY,
  trainer_id TEXT NOT NULL,
  user_id TEXT REFERENCES users (id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  -- [{ "exercise": "Back squat", "sets": 4, "reps": 6, "kg": 80 }]
  entries TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE INDEX plans_by_trainer ON plans (trainer_id, user_id);
CREATE INDEX plans_by_user ON plans (user_id);
CREATE TABLE messages (
  id TEXT PRIMARY KEY,
  trainer_id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  from_trainer INTEGER NOT NULL,
  body TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  read_at INTEGER
);
CREATE INDEX messages_thread ON messages (trainer_id, user_id, created_at);
-- Private to the trainer.
CREATE TABLE notes (
  id TEXT PRIMARY KEY,
  trainer_id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX notes_by_client ON notes (trainer_id, user_id);
CREATE TABLE trainer_hours (trainer_id TEXT PRIMARY KEY, week TEXT NOT NULL);
CREATE TABLE time_off (trainer_id TEXT NOT NULL, day TEXT NOT NULL, PRIMARY KEY (trainer_id, day));

-- Who did what, for the actions that matter: access changes, sharing, refunds, exports, deletions.
CREATE TABLE audit (
  id TEXT PRIMARY KEY,
  at INTEGER NOT NULL,
  user_id TEXT,
  action TEXT NOT NULL,
  subject TEXT NOT NULL DEFAULT ''
);
CREATE INDEX audit_by_time ON audit (at);
