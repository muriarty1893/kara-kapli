CREATE TABLE shops (
  id TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL,
  seq INTEGER NOT NULL DEFAULT 0,
  -- UTF-8 bytes of record data stored for this shop; push refuses past the quota.
  bytes INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE members (
  shop_id TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  google_sub TEXT NOT NULL,
  email TEXT NOT NULL,
  name TEXT NOT NULL,
  joined_at INTEGER NOT NULL,
  PRIMARY KEY (shop_id, google_sub)
);

CREATE TABLE devices (
  id TEXT PRIMARY KEY,
  shop_id TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  google_sub TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  label TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  last_seen INTEGER NOT NULL,
  revoked_at INTEGER
);

CREATE TABLE invites (
  code_hash TEXT PRIMARY KEY,
  shop_id TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  created_by_device TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  used_at INTEGER
);

CREATE TABLE records (
  shop_id TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  store TEXT NOT NULL,
  id TEXT NOT NULL,
  data TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  seq INTEGER NOT NULL,
  PRIMARY KEY (shop_id, store, id)
) WITHOUT ROWID; -- no separate primary-key index: fewer D1 rows written per record
CREATE INDEX records_pull ON records(shop_id, seq);

CREATE TABLE join_attempts (
  sub TEXT NOT NULL,
  at INTEGER NOT NULL
);
CREATE INDEX join_attempts_sub_at ON join_attempts(sub, at);
