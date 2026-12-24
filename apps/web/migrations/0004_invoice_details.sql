-- Adds GST Tax Invoice & Vehicle Number fields to bills
ALTER TABLE bills ADD COLUMN vehicle_number TEXT DEFAULT '';
ALTER TABLE bills ADD COLUMN place_of_supply TEXT DEFAULT '';
ALTER TABLE bills ADD COLUMN state_code TEXT DEFAULT '';
ALTER TABLE bills ADD COLUMN customer_address TEXT DEFAULT '';
ALTER TABLE bills ADD COLUMN customer_gstin TEXT DEFAULT '';
ALTER TABLE bills ADD COLUMN customer_pan TEXT DEFAULT '';
ALTER TABLE bills ADD COLUMN ship_to_name TEXT DEFAULT '';
ALTER TABLE bills ADD COLUMN ship_to_address TEXT DEFAULT '';
ALTER TABLE bills ADD COLUMN ship_to_phone TEXT DEFAULT '';
ALTER TABLE bills ADD COLUMN ship_to_gstin TEXT DEFAULT '';
