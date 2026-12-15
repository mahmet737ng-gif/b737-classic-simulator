-- Run on both source and restored destination while writes are quiesced.
-- Emits table identifiers, row counts, and deterministic SHA-256 only.
-- No raw rows, credentials, or navdata are printed.
\set ON_ERROR_STOP on
SET TIME ZONE 'UTC';
SET DateStyle TO 'ISO, YMD';
SET extra_float_digits TO 3;
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SELECT format('SELECT %L, count(*), encode(sha256(convert_to(coalesce(string_agg(h, %L ORDER BY h), %L), %L)), %L) FROM (SELECT encode(sha256(convert_to(to_jsonb(t)::text, %L)), %L) AS h FROM %I.%I t) r;',
 n.nspname||'.'||c.relname, '', '', 'UTF8', 'hex','UTF8','hex',n.nspname,c.relname)
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE c.relkind IN ('r','p') AND NOT c.relispartition AND n.nspname NOT IN ('pg_catalog','information_schema') AND n.nspname NOT LIKE 'pg_%'
ORDER BY n.nspname,c.relname
\gexec
COMMIT;
