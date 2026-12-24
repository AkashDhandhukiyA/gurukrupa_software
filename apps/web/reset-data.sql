-- Removes all dummy / sample data while keeping your Settings intact.
PRAGMA foreign_keys = OFF;

DELETE FROM bill_items;
DELETE FROM bills;
DELETE FROM stock_movements;
DELETE FROM whatsapp_alerts;
DELETE FROM products;
DELETE FROM customers;
DELETE FROM categories;

DELETE FROM sqlite_sequence WHERE name IN (
  'bill_items',
  'bills',
  'stock_movements',
  'whatsapp_alerts',
  'products',
  'customers',
  'categories'
);

INSERT OR IGNORE INTO settings (key, value) VALUES
  ('alert_connected_device', 'true'),
  ('alert_loop_enabled', 'true'),
  ('alert_loop_minutes', '5');

PRAGMA foreign_keys = ON;
