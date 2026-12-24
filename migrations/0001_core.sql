CREATE TABLE bookings (
  id TEXT PRIMARY KEY,
  trainer_id TEXT NOT NULL,
  slot_start TEXT NOT NULL,
  pack INTEGER NOT NULL CHECK (pack IN (1, 5, 10)),
  amount INTEGER NOT NULL CHECK (amount > 0),
  email TEXT,
  -- held: slot reserved while paying. rebook: paid, but the slot had already gone. cancelled: refunded.
  status TEXT NOT NULL CHECK (status IN ('held', 'paid', 'expired', 'rebook', 'cancelled')),
  hold_until INTEGER NOT NULL,
  stripe_session TEXT UNIQUE,
  payment_intent TEXT,
  created_at INTEGER NOT NULL,
  paid_at INTEGER
);
-- One live booking per trainer per slot. This is what prevents double-booking.
CREATE UNIQUE INDEX one_booking_per_slot ON bookings (trainer_id, slot_start) WHERE status IN ('held', 'paid');
CREATE INDEX bookings_held ON bookings (hold_until) WHERE status = 'held';
