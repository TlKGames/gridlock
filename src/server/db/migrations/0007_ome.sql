ALTER TABLE payments ADD COLUMN note text NOT NULL DEFAULT '' CHECK (char_length(note) <= 80);
CREATE INDEX payments_sent ON payments(sender, debit_version DESC);
CREATE INDEX payments_received ON payments(recipient, credit_version DESC);
CREATE TABLE payment_requests (
  seq bigserial PRIMARY KEY,
  id text UNIQUE NOT NULL,
  world_code text NOT NULL REFERENCES worlds(code),
  requester text NOT NULL REFERENCES characters(id),
  payer text NOT NULL REFERENCES characters(id),
  amount bigint NOT NULL CHECK (amount BETWEEN 1 AND 1000000000),
  note text NOT NULL CHECK (char_length(note) <= 80),
  created_at timestamptz NOT NULL DEFAULT now(),
  declined boolean NOT NULL DEFAULT false,
  payment uuid UNIQUE REFERENCES payments(id),
  CHECK (requester <> payer),
  CHECK (NOT declined OR payment IS NULL)
);
CREATE INDEX requests_outgoing ON payment_requests(world_code, requester, seq DESC);
CREATE INDEX requests_incoming ON payment_requests(world_code, payer, seq DESC);
