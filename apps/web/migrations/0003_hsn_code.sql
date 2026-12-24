-- Adds real GST HSN code support to products & bill items
ALTER TABLE products ADD COLUMN hsn_code TEXT DEFAULT '';
ALTER TABLE bill_items ADD COLUMN hsn_code TEXT DEFAULT '';
