-- Adds image storage references for restaurants and menu items.
-- Target database: fooddelivery_restaurant_db   (Restaurant Service runs with ddl-auto=none)
-- Additive and idempotent: new nullable columns only, no existing row is modified.
--
-- Run:  & "D:\Postgres\bin\psql.exe" -h localhost -U postgres -d fooddelivery_restaurant_db -f scripts\sql\001_add_image_url.sql
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS image_url VARCHAR(500);
ALTER TABLE menu_items  ADD COLUMN IF NOT EXISTS image_url VARCHAR(500);
