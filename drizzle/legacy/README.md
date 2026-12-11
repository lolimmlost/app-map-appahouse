# Legacy SQL (not applied)

These files were applied by hand or with `db:push` before the project had a
migration pipeline. Their history was never recorded, and some numbers were
used twice, so they can't be replayed safely.

`drizzle/0000_baseline.sql` replaces them: it is the whole schema as of
December 2026. They stay here for reference only. Nothing reads this folder.
