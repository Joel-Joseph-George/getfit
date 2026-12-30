-- Reminders (#48). The server only knows when to nudge a device, not what about: the
-- notification has no content, and the device writes the text itself.
CREATE TABLE push_device (
  -- The address the browser gave us, at Apple, Google, Mozilla or Microsoft.
  endpoint TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES user (id) ON DELETE CASCADE,
  -- When to nudge: JSON list of minutes since Monday 00:00 UTC.
  minutes TEXT NOT NULL,
  -- The next of those, in Unix seconds.
  next_at INTEGER NOT NULL
) STRICT;
CREATE INDEX push_device_user ON push_device (user_id);
CREATE INDEX push_device_next ON push_device (next_at);

-- Our signed pass for each push service. Apple asks for a new one at most once an hour.
CREATE TABLE push_pass (
  audience TEXT PRIMARY KEY NOT NULL,
  pass TEXT NOT NULL,
  expires_at INTEGER NOT NULL
) STRICT;
