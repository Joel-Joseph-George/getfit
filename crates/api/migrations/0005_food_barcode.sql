-- The barcode of a packaged food (#49), so scanning it again finds the saved food.
ALTER TABLE custom_food ADD COLUMN barcode TEXT;
