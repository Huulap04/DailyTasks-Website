ALTER TABLE todos ADD COLUMN IF NOT EXISTS client_id UUID;

CREATE UNIQUE INDEX IF NOT EXISTS todos_user_client_id_unique_idx
  ON todos ("userId", client_id)
  WHERE client_id IS NOT NULL;
