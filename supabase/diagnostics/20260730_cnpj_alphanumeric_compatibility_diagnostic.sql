\set ON_ERROR_STOP on
-- CONT HUB - diagnostico SOMENTE LEITURA para CNPJ alfanumerico.
-- Executar com psql. \gexec executa exclusivamente SELECTs gerados pelo catalogo.
-- NAO cria objetos, nao chama funcoes de negocio e nao altera dados ou schema.

-- 1. Colunas candidatas existentes, incluindo tabelas nao previstas inicialmente.
select table_schema, table_name, column_name, data_type, is_nullable
from information_schema.columns
where table_schema = 'public'
  and (column_name in ('cnpj', 'tax_id', 'issuer_cnpj', 'recipient_cnpj',
       'contract_cnpj', 'external_cnpj', 'extracted_cnpj') or column_name like '%\_cnpj' escape '\')
order by table_name, ordinal_position;

-- 2. Tabelas esperadas ausentes. Ausencia nao aborta os blocos seguintes.
with expected(table_name) as (values
  ('organizations'), ('clients'), ('company_settings'), ('platform_company_settings'),
  ('fiscal_company_profiles'), ('digital_certificates'), ('client_documents'),
  ('nfe_dfe_sync_states'), ('nfe_dfe_documents'), ('serpro_platform_contracts'),
  ('serpro_requests'), ('accounting_external_company_links')
)
select expected.table_name, to_regclass(format('public.%I', expected.table_name)) is not null as exists
from expected order by expected.table_name;

-- 3. Perfil dos valores de cada coluna realmente existente. O SQL produzido
-- referencia somente relacoes/colunas encontradas no catalogo.
select format($query$
  select %L source, count(*) total_rows,
    count(*) filter (where %I is null) null_rows,
    count(*) filter (where btrim(coalesce(%I::text, '')) = '') empty_rows,
    count(*) filter (where btrim(coalesce(%I::text, '')) <> '' and
      upper(regexp_replace(btrim(%I::text), '[./[:space:]-]', '', 'g')) !~ '^[A-Z0-9]{12}[0-9]{2}$') invalid_shape_rows,
    count(*) filter (where %I::text ~ '[a-z]') lowercase_rows
  from %I.%I;
$query$, table_schema || '.' || table_name || '.' || column_name,
  column_name, column_name, column_name, column_name, column_name, table_schema, table_name)
from information_schema.columns
where table_schema = 'public'
  and (column_name in ('cnpj', 'tax_id', 'issuer_cnpj', 'recipient_cnpj',
       'contract_cnpj', 'external_cnpj', 'extracted_cnpj') or column_name like '%\_cnpj' escape '\')
order by table_name, ordinal_position
\gexec

-- 4. Amostra classificada, limitada por coluna para manter o diagnostico util.
select format($query$
  select %L source, %I::text stored_value,
    upper(regexp_replace(btrim(coalesce(%I::text, '')), '[./[:space:]-]', '', 'g')) proposed_canonical,
    case when %I is null then 'null' when btrim(%I::text) = '' then 'empty'
      when upper(regexp_replace(btrim(%I::text), '[./[:space:]-]', '', 'g')) ~ '^([0-9])\1{13}$' then 'repeated_numeric'
      when upper(regexp_replace(btrim(%I::text), '[./[:space:]-]', '', 'g')) !~ '^[A-Z0-9]{12}[0-9]{2}$' then 'invalid_shape'
      when %I::text ~ '[a-z]' then 'lowercase' else 'shape_candidate' end classification
  from %I.%I where %I is not null limit 100;
$query$, table_schema || '.' || table_name || '.' || column_name,
  column_name, column_name, column_name, column_name, column_name, column_name,
  column_name, table_schema, table_name, column_name)
from information_schema.columns
where table_schema = 'public'
  and (column_name in ('cnpj', 'tax_id', 'issuer_cnpj', 'recipient_cnpj',
       'contract_cnpj', 'external_cnpj', 'extracted_cnpj') or column_name like '%\_cnpj' escape '\')
order by table_name, ordinal_position
\gexec

-- A. Dependencias catalogadas. Podem ser incompletas para corpos PL/pgSQL.
select dependent_ns.nspname dependent_schema, dependent_proc.proname dependent_function,
  referenced_ns.nspname referenced_schema, referenced_proc.proname referenced_function
from pg_catalog.pg_depend dependency
join pg_catalog.pg_proc dependent_proc on dependent_proc.oid = dependency.objid
join pg_catalog.pg_namespace dependent_ns on dependent_ns.oid = dependent_proc.pronamespace
join pg_catalog.pg_proc referenced_proc on referenced_proc.oid = dependency.refobjid
join pg_catalog.pg_namespace referenced_ns on referenced_ns.oid = referenced_proc.pronamespace
where dependency.classid = 'pg_proc'::regclass and dependency.refclassid = 'pg_proc'::regclass
  and referenced_ns.nspname = 'public'
  and referenced_proc.proname in ('format_br_cnpj', 'normalize_br_cnpj', 'is_valid_br_cnpj')
order by dependent_function, referenced_function;

-- B. Referencias textuais no corpo. Evidencia estatica; nao prova execucao.
select n.nspname function_schema, p.proname function_name,
  regexp_matches(lower(pg_get_functiondef(p.oid)),
    '(format_br_cnpj|normalize_br_cnpj|is_valid_br_cnpj|normalize_client_fields|cnpj|tax_id)', 'g') references_found,
  pg_get_functiondef(p.oid) function_definition
from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and lower(pg_get_functiondef(p.oid)) ~
  '(format_br_cnpj|normalize_br_cnpj|is_valid_br_cnpj|normalize_client_fields|cnpj|tax_id)'
order by p.proname;

-- C. Triggers e suas funcoes que referenciam CNPJ direta ou indiretamente.
select tn.nspname table_schema, c.relname table_name, t.tgname trigger_name,
  fn.nspname function_schema, p.proname trigger_function,
  pg_get_triggerdef(t.oid, true) trigger_definition,
  pg_get_functiondef(p.oid) function_definition
from pg_catalog.pg_trigger t
join pg_catalog.pg_class c on c.oid = t.tgrelid
join pg_catalog.pg_namespace tn on tn.oid = c.relnamespace
join pg_catalog.pg_proc p on p.oid = t.tgfoid
join pg_catalog.pg_namespace fn on fn.oid = p.pronamespace
where not t.tgisinternal and tn.nspname = 'public'
  and (lower(pg_get_triggerdef(t.oid, true)) ~ '(cnpj|tax_id|normalize_client_fields)'
    or lower(pg_get_functiondef(p.oid)) ~ '(format_br_cnpj|normalize_br_cnpj|is_valid_br_cnpj|cnpj|tax_id)')
order by c.relname, t.tgname;

-- D. Referencias textuais sem dependencia catalogada confirmada.
-- Resultado ambiguo: exige revisao humana; ausencia/presenca nao prova execucao.
with textual as (
  select p.oid, n.nspname, p.proname, pg_get_functiondef(p.oid) definition
  from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and lower(pg_get_functiondef(p.oid)) ~
    '(format_br_cnpj|normalize_br_cnpj|is_valid_br_cnpj|normalize_client_fields|cnpj|tax_id)'
), catalogued as (
  select distinct d.objid from pg_catalog.pg_depend d
  join pg_catalog.pg_proc rp on rp.oid = d.refobjid
  where d.classid = 'pg_proc'::regclass and d.refclassid = 'pg_proc'::regclass
    and rp.proname in ('format_br_cnpj', 'normalize_br_cnpj', 'is_valid_br_cnpj')
)
select textual.nspname function_schema, textual.proname function_name,
  'textual_reference_without_catalogued_dependency' ambiguity, textual.definition
from textual left join catalogued on catalogued.objid = textual.oid
where catalogued.objid is null order by textual.proname;

select schemaname, tablename, indexname, indexdef
from pg_indexes where schemaname = 'public' and lower(indexdef) ~ '(cnpj|tax_id)'
order by tablename, indexname;
