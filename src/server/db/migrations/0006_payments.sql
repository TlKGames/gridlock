-- Only a settlement can advance this fence. Old room/leave snapshots cannot
-- restore either pre-payment balance, even with equal wall-clock timestamps.
ALTER TABLE characters ADD COLUMN payment_version bigint NOT NULL DEFAULT 0;
CREATE TABLE payments (
  id uuid PRIMARY KEY,
  sender text NOT NULL REFERENCES characters(id),
  request text NOT NULL,
  recipient text NOT NULL REFERENCES characters(id),
  amount bigint NOT NULL CHECK (amount BETWEEN 1 AND 1000000000),
  world_code text NOT NULL REFERENCES worlds(code),
  debit_version bigint NOT NULL,
  credit_version bigint NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (sender, request),
  CHECK (sender <> recipient)
);
