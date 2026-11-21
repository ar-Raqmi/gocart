-- Integration wave: requests of the role workers that needed schema (README "Decisions worth knowing").
-- nav_items.also: extra path prefixes (space separated) that light the same rail tab, e.g. /troli under the katalog tab.
ALTER TABLE nav_items ADD COLUMN also TEXT NOT NULL DEFAULT '';
-- Who took the goods and how the receipt was confirmed, on the `receive` event: 'qr' = token read at the counter,
-- 'digital' = confirmed by the applicant on their own request page. Empty on every other event.
ALTER TABLE request_events ADD COLUMN receiver_name TEXT NOT NULL DEFAULT '';
ALTER TABLE request_events ADD COLUMN receiver_title TEXT NOT NULL DEFAULT '';
ALTER TABLE request_events ADD COLUMN received_via TEXT NOT NULL DEFAULT '' CHECK (received_via IN ('', 'qr', 'digital'));
-- The two workflow actions a manual stage is measured between (NULL = no measured bar for that stage).
ALTER TABLE stage_baselines ADD COLUMN from_action TEXT;
ALTER TABLE stage_baselines ADD COLUMN to_action TEXT;
