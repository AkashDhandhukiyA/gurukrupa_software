-- Adds admin per-product alert mute switch (0 = alert ON, 1 = turned OFF by admin)
ALTER TABLE products ADD COLUMN alert_muted INTEGER NOT NULL DEFAULT 0;
