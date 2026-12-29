-- Existing users may claim a username later. Store only canonical ASCII names.
ALTER TABLE public.users
  ADD COLUMN username text COLLATE "C",
  ADD COLUMN username_changed_at timestamptz,
  ADD CONSTRAINT users_username_key UNIQUE (username),
  ADD CONSTRAINT users_username_format CHECK (
    username IS NULL OR (
      username ~ '^[a-z0-9._]{3,30}$' AND username ~ '[a-z]'
      AND username NOT IN ('admin', 'administrator', 'support', 'root', 'system', 'security', 'help', 'api')
    )
  );
