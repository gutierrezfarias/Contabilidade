/*
  CONT HUB — reconciliação remota de schema (2026-07-14)

  SOMENTE LEITURA:
  - executa apenas SELECT/WITH dentro de transações READ ONLY;
  - consulta somente metadados de PostgreSQL/Supabase;
  - não lê linhas das tabelas de negócio;
  - não exibe corpos de funções (somente assinatura e atributos de segurança);
  - não depende de service_role.

  Cada SELECT começa com uma coluna section. O bloco 12, histórico do Supabase,
  foi isolado porque pode não existir ou não estar legível para o usuário atual.
*/

begin transaction read only;

-- 00. Contexto da sessão (não contém segredos).
select
  '00_session_context'::text as section,
  current_database() as database_name,
  current_user as database_user,
  current_setting('server_version') as server_version,
  current_setting('transaction_read_only') as transaction_read_only;

-- 01. Manifesto local das 44 migrations. É uma referência local, não histórico remoto.
with expected_migrations(
  ordinal, migration_file, classification, depends_on, expected_scope
) as (
  values
    (1,  '20260527_platform_foundation.sql', 'fundação', null, 'profiles; organizations; members; clients; payments; obligations; certificates; integrations; settings; employees; home; support; auth trigger; RLS/policies'),
    (2,  '20260528_account_profile_certificates_nfe.sql', 'incremental', '20260527; admin_client_profiles', 'certificate columns/check; nfe_documents; organization/admin-client policies'),
    (3,  '20260528_admin_clients.sql', 'incremental', '20260527', 'admin_client_profiles; organization_app_subscriptions; RLS/policies'),
    (4,  '20260528_admin_policy_bootstrap.sql', 'corretiva de segurança', 'home CMS tables; profiles; is_admin', 'is_platform_admin; replacement admin policies'),
    (5,  '20260528_admin_settings_company.sql', 'incremental', 'is_platform_admin', 'platform_company_settings; RLS/policies'),
    (6,  '20260528_auth_email_lookup.sql', 'complementar de autenticação', 'profiles; user_roles; organizations; members', 'profiles.email; auth_email_exists; replacement handle_new_user; EXECUTE grants'),
    (7,  '20260528_complete_database_user_roles.sql', 'consolidação/reparo', 'fundação e módulos de 20260528', 'user_roles plus consolidated recreation/alteration of platform, CMS, clients, NFe, policies, functions and triggers'),
    (8,  '20260528_financial_integrations_admin_clients.sql', 'incremental', 'admin_client_profiles; is_platform_admin', 'financial_api_integrations; admin profile cep; RLS/policy'),
    (9,  '20260528_home_cms.sql', 'incremental', 'home_settings; is_platform_admin', 'home slides/banners/footer groups/footer links; RLS/policies'),
    (10, '20260529_accounting_settings_partners_documents.sql', 'incremental', 'company_settings; admin_client_profiles', 'company document/logo columns; company_partners; admin address columns; RLS/policy'),
    (11, '20260529_clients_logo_monthly_masks.sql', 'incremental/corretiva', 'clients; admin_client_profiles', 'client photo/address/monthly columns; admin address columns; formatting functions; normalization trigger'),
    (12, '20260531_client_tax_classification.sql', 'incremental', 'clients; normalize_client_fields', 'tax_regime; company_size; main_cnae; legal_nature; replacement normalization trigger'),
    (13, '20260531_omnichannel_foundation.sql', 'fundação de módulo', 'organizations; is_admin/is_org_member', 'omnichannel channels/conversations/messages/agents/templates/document rules; indexes; RLS/policies'),
    (14, '20260601_app_exemptions_referrals.sql', 'incremental', 'admin profiles; app subscriptions; organizations', 'exemption/referral columns; referral_rewards; grant_referral_reward RPC; indexes; policies'),
    (15, '20260601_apps_pricing_mini_crm_website.sql', 'fundação de módulos', 'organizations; clients; admin helpers', 'app pricing; mini CRM; website templates/sites; indexes; RLS/policies'),
    (16, '20260602_accounting_core_repair.sql', 'reparo/consolidação', 'platform foundation and user_roles', 'core tables/FKs/indexes; client_documents; helper functions; replacement policies'),
    (17, '20260602_client_documents.sql', 'incremental parcialmente duplicada', 'organizations; clients', 'client_documents; indexes; RLS/policy'),
    (18, '20260602_digital_certificate_file.sql', 'incremental sensível', 'digital_certificates', 'certificate file metadata columns'),
    (19, '20260602_digital_certificate_password.sql', 'incremental sensível', 'digital_certificates', 'certificate password/reference metadata columns'),
    (20, '20260602_expand_certificate_services.sql', 'incremental', 'certificate_services', 'service capability/status columns and checks'),
    (21, '20260602_google_business_profile.sql', 'fundação de integração', 'company_settings; organizations', 'Google connection/location/sync metadata tables; indexes; RLS/policies'),
    (22, '20260603_accounting_settings_member_access.sql', 'corretiva de acesso', 'membership/admin/accounting settings tables', 'replacement membership and accounting settings policies/helper functions'),
    (23, '20260603_sefaz_dfe_center.sql', 'incremental DF-e legado', 'nfe_documents; clients', 'NFe DF-e columns; sefaz_sync_state; indexes; RLS/policies'),
    (24, '20260604_nfe_emission_backend.sql', 'incremental NF-e', 'clients; certificates; nfe_documents', 'emission columns; nfe_sefaz_logs; indexes; RLS/policies'),
    (25, '20260604_nfe_emission_flow_incremental.sql', 'complementar NF-e', '20260604_nfe_emission_backend', 'emission workflow columns; status/authorized indexes'),
    (26, '20260610_fiscal_module_foundation.sql', 'fundação fiscal', 'organizations; clients; nfe_documents; admin helpers', 'fiscal profiles/products/groups/operations/benefits/rules/versions/conflicts/simulations/imports/audit; NCM; indexes; RLS/policies'),
    (27, '20260611_fiscal_gate_audit_conflicts.sql', 'corretiva fiscal', '20260610_fiscal_module_foundation', 'review gates; conflict/audit columns and indexes; approval/rejection RPCs; audit/review triggers'),
    (28, '20260613_sefaz_dfe_distribution.sql', 'fundação DF-e oficial', 'organizations; clients; certificates; storage', 'nfe_dfe documents/events/states/logs/access logs; indexes; triggers; policies; nfe-dfe-xml bucket'),
    (29, '20260613_sefaz_dfe_distribution_compatibility.sql', 'compatibilidade/reparo DF-e', 'legacy nfe_dfe schema; run before distribution retry', 'same DF-e target structure plus compatibility helpers/checks/FKs/indexes/policies/bucket'),
    (30, '20260616_accounting_integrations.sql', 'fundação integrações contábeis', 'organizations; clients; auth helpers', 'integrations/clients/runs/errors/imports/documents/taxes/obligations/payroll/statements/audit; types; indexes; triggers; grants/RLS'),
    (31, '20260616_duplicate_prevention_serpro_revenue.sql', 'corretiva de duplicidade', 'serpro dual contract AND manual revenue import', 'SERPRO idempotency/hash columns; operation locks; unique indexes; policy'),
    (32, '20260616_manual_revenue_import.sql', 'complementar SERPRO/Receita', 'serpro dual contract base', 'manual batches/items/access events; serpro document/settings columns; bucket; triggers; policies'),
    (33, '20260616_serpro_dual_contract_mode.sql', 'fundação SERPRO', 'organizations; clients; certificates; admin helpers', 'SERPRO types/catalog/contracts/credentials/settings/services/requests/wallets/documents/audit; indexes; RLS/policies/grants'),
    (34, '20260616_serpro_least_privilege_grants.sql', 'hardening de grants', 'dual contract; duplicate prevention', 'least-privilege grants on requests/documents/wallet transactions/operation locks'),
    (35, '20260617_dfe_pagination_indexes.sql', 'otimização DF-e', 'nfe_dfe_documents', 'five partial pagination/filter indexes'),
    (36, '20260617_dfe_summary_full_xml_upsert.sql', 'corretiva DF-e', 'nfe_dfe_documents without logical duplicates', 'unique logical access-key index'),
    (37, '20260621_dfe_logical_identity_indexes.sql', 'corretiva DF-e', 'nfe_dfe_documents without logical duplicates', 'replacement logical identity/NSU/company indexes'),
    (38, '20260622_client_portal_access_management.sql', 'complementar portal', 'client portal base and accounting integrations', 'portal disable/remove columns/checks/index; management RPCs; privilege hardening'),
    (39, '20260622_client_portal_and_accounting_documents.sql', 'fundação portal', 'accounting integrations; nfe_documents; storage', 'portal users/invites/access logs; accounting document workflow columns; RPCs/triggers/policies/grants; bucket'),
    (40, '20260622_dfe_redundant_indexes_cleanup.sql', 'limpeza corretiva', 'DF-e logical identity migrations', 'absence of three redundant indexes'),
    (41, '20260622_obligations_taxes_alerts_regularidade.sql', 'incremental obrigações', 'accounting integrations', 'obligation/tax lifecycle columns/checks/indexes; alert settings/events; alert RPC; RLS/grants'),
    (42, '20260623_fiscal_audit_completion.sql', 'complementar/hardening fiscal', 'fiscal foundation and gate audit', 'audit sanitization/integrity functions; audit triggers; approval RPC replacements; read-only audit grants'),
    (43, '20260623_fiscal_readiness_ncm_enrichment.sql', 'enriquecimento fiscal', 'fiscal foundation; NCM tables; unaccent', 'NCM normalization/source columns/indexes/trigger; fiscal profile provenance; fiscal_field_sources; policies/grants'),
    (44, '20260629_revenue_federal_plan_experience.sql', 'complementar SERPRO', 'dual contract; manual import', 'contract plans/local agents; plan/service/document columns/checks; triggers/indexes; RLS/grants')
)
select
  '01_expected_migration_manifest'::text as section,
  expected_migrations.*
from expected_migrations
order by ordinal;

-- 02. Descoberta do histórico de migrations (sem ler statements SQL).
select
  '02_migration_history_discovery'::text as section,
  t.table_schema,
  t.table_name,
  c.ordinal_position,
  c.column_name,
  c.data_type
from information_schema.tables t
left join information_schema.columns c
  on c.table_schema = t.table_schema
 and c.table_name = t.table_name
where t.table_schema = 'supabase_migrations'
order by t.table_name, c.ordinal_position;

-- 03. Tabelas/views e estado de RLS. Não lê conteúdo das relações.
select
  '03_relations_and_rls'::text as section,
  n.nspname as table_schema,
  c.relname as relation_name,
  case c.relkind
    when 'r' then 'table'
    when 'p' then 'partitioned table'
    when 'v' then 'view'
    when 'm' then 'materialized view'
    when 'f' then 'foreign table'
    else c.relkind::text
  end as relation_type,
  c.relrowsecurity as rls_enabled,
  c.relforcerowsecurity as rls_forced,
  pg_get_userbyid(c.relowner) as owner,
  c.relacl as acl
from pg_catalog.pg_class c
join pg_catalog.pg_namespace n on n.oid = c.relnamespace
where n.nspname in ('public', 'storage')
  and c.relkind in ('r', 'p', 'v', 'm', 'f')
order by n.nspname, c.relname;

-- 03B. Extensões esperadas pelas migrations (somente metadados).
select
  '03b_extensions'::text as section,
  e.extname as extension_name,
  e.extversion as extension_version,
  n.nspname as extension_schema,
  pg_get_userbyid(e.extowner) as owner
from pg_catalog.pg_extension e
join pg_catalog.pg_namespace n on n.oid = e.extnamespace
where e.extname in ('pgcrypto', 'unaccent')
order by e.extname;

-- 04. Colunas: nome, ordem, tipo, nulabilidade, default e identidade.
select
  '04_columns'::text as section,
  c.table_schema,
  c.table_name,
  c.ordinal_position,
  c.column_name,
  c.data_type,
  c.udt_schema,
  c.udt_name,
  c.character_maximum_length,
  c.numeric_precision,
  c.numeric_scale,
  c.is_nullable,
  regexp_replace(
    c.column_default,
    '''([^'']|'''')*''',
    '''<literal>''',
    'g'
  ) as column_default_redacted,
  c.is_identity,
  c.identity_generation,
  c.is_generated,
  c.generation_expression
from information_schema.columns c
where c.table_schema = 'public'
   or (c.table_schema = 'storage' and c.table_name in ('buckets', 'objects'))
order by c.table_schema, c.table_name, c.ordinal_position;

-- 04B. Tipos enum/domínio persistentes usados pelos módulos.
select
  '04b_types_and_enums'::text as section,
  n.nspname as type_schema,
  t.typname as type_name,
  case t.typtype when 'e' then 'enum' when 'd' then 'domain' else t.typtype::text end as type_kind,
  e.enumsortorder,
  e.enumlabel,
  pg_catalog.format_type(t.typbasetype, t.typtypmod) as domain_base_type,
  t.typnotnull as domain_not_null,
  pg_get_userbyid(t.typowner) as owner,
  t.typacl as acl
from pg_catalog.pg_type t
join pg_catalog.pg_namespace n on n.oid = t.typnamespace
left join pg_catalog.pg_enum e on e.enumtypid = t.oid
where n.nspname = 'public'
  and t.typtype in ('e', 'd')
order by n.nspname, t.typname, e.enumsortorder;

-- 05. Constraints com definição estrutural completa.
select
  '05_constraints'::text as section,
  ns.nspname as table_schema,
  cls.relname as table_name,
  con.conname as constraint_name,
  case con.contype
    when 'p' then 'PRIMARY KEY'
    when 'u' then 'UNIQUE'
    when 'f' then 'FOREIGN KEY'
    when 'c' then 'CHECK'
    when 'x' then 'EXCLUDE'
    else con.contype::text
  end as constraint_type,
  con.convalidated as validated,
  con.condeferrable as deferrable,
  con.condeferred as initially_deferred,
  pg_get_constraintdef(con.oid, true) as definition
from pg_catalog.pg_constraint con
join pg_catalog.pg_class cls on cls.oid = con.conrelid
join pg_catalog.pg_namespace ns on ns.oid = cls.relnamespace
where ns.nspname in ('public', 'storage')
order by ns.nspname, cls.relname, con.conname;

-- 06. Índices, incluindo definição, unicidade, validade e predicado parcial.
select
  '06_indexes'::text as section,
  ns.nspname as table_schema,
  tbl.relname as table_name,
  idx.relname as index_name,
  i.indisunique as is_unique,
  i.indisprimary as is_primary,
  i.indisvalid as is_valid,
  i.indisready as is_ready,
  pg_get_expr(i.indpred, i.indrelid, true) as predicate,
  pg_get_indexdef(i.indexrelid, 0, true) as definition
from pg_catalog.pg_index i
join pg_catalog.pg_class tbl on tbl.oid = i.indrelid
join pg_catalog.pg_class idx on idx.oid = i.indexrelid
join pg_catalog.pg_namespace ns on ns.oid = tbl.relnamespace
where ns.nspname in ('public', 'storage')
order by ns.nspname, tbl.relname, idx.relname;

-- 07. Funções/RPCs: deliberadamente não retorna prosrc nem pg_get_functiondef.
select
  '07_functions_and_rpcs'::text as section,
  n.nspname as function_schema,
  p.proname as function_name,
  pg_get_function_identity_arguments(p.oid) as identity_arguments,
  pg_get_function_result(p.oid) as result_type,
  l.lanname as language,
  p.prokind as routine_kind,
  p.prosecdef as security_definer,
  p.proleakproof as leakproof,
  p.proisstrict as strict,
  p.provolatile as volatility,
  p.proparallel as parallel_safety,
  pg_get_userbyid(p.proowner) as owner,
  (
    select cfg
    from unnest(coalesce(p.proconfig, array[]::text[])) cfg
    where cfg like 'search_path=%'
    limit 1
  ) as search_path_configuration,
  p.proacl as acl
from pg_catalog.pg_proc p
join pg_catalog.pg_namespace n on n.oid = p.pronamespace
join pg_catalog.pg_language l on l.oid = p.prolang
where n.nspname = 'public'
order by p.proname, pg_get_function_identity_arguments(p.oid);

-- 08. Triggers não internos, com vínculo à função e definição.
select
  '08_triggers'::text as section,
  n.nspname as table_schema,
  c.relname as table_name,
  t.tgname as trigger_name,
  t.tgenabled as enabled_mode,
  pn.nspname as function_schema,
  p.proname as function_name,
  pg_get_triggerdef(t.oid, true) as definition
from pg_catalog.pg_trigger t
join pg_catalog.pg_class c on c.oid = t.tgrelid
join pg_catalog.pg_namespace n on n.oid = c.relnamespace
join pg_catalog.pg_proc p on p.oid = t.tgfoid
join pg_catalog.pg_namespace pn on pn.oid = p.pronamespace
where not t.tgisinternal
  and n.nspname in ('public', 'storage')
order by n.nspname, c.relname, t.tgname;

-- 09. Policies RLS, incluindo papéis, comando e expressões USING/WITH CHECK.
select
  '09_rls_policies'::text as section,
  p.schemaname as table_schema,
  p.tablename as table_name,
  p.policyname as policy_name,
  p.permissive,
  p.roles,
  p.cmd,
  regexp_replace(p.qual, '''([^'']|'''')*''', '''<literal>''', 'g') as using_expression_redacted,
  regexp_replace(p.with_check, '''([^'']|'''')*''', '''<literal>''', 'g') as with_check_expression_redacted
from pg_catalog.pg_policies p
where p.schemaname in ('public', 'storage')
order by p.schemaname, p.tablename, p.policyname;

-- 10A. Grants de tabelas/views.
select
  '10a_table_grants'::text as section,
  g.table_schema,
  g.table_name,
  g.grantee,
  g.privilege_type,
  g.is_grantable
from information_schema.role_table_grants g
where g.table_schema in ('public', 'storage')
order by g.table_schema, g.table_name, g.grantee, g.privilege_type;

-- 10B. Grants em rotinas/RPCs.
select
  '10b_routine_grants'::text as section,
  g.routine_schema,
  g.routine_name,
  g.grantee,
  g.privilege_type,
  g.is_grantable
from information_schema.role_routine_grants g
where g.routine_schema = 'public'
order by g.routine_name, g.grantee, g.privilege_type;

-- 10C. Grants por coluna (útil para detectar exceções a grants de tabela).
select
  '10c_column_grants'::text as section,
  g.table_schema,
  g.table_name,
  g.column_name,
  g.grantee,
  g.privilege_type,
  g.is_grantable
from information_schema.column_privileges g
where g.table_schema in ('public', 'storage')
order by g.table_schema, g.table_name, g.column_name, g.grantee, g.privilege_type;

-- 11A. Metadados de buckets; não acessa storage.objects nem arquivos.
select
  '11a_storage_bucket_metadata'::text as section,
  b.id,
  b.name,
  to_jsonb(b) ->> 'public' as public_setting,
  to_jsonb(b) ->> 'file_size_limit' as file_size_limit,
  to_jsonb(b) -> 'allowed_mime_types' as allowed_mime_types,
  to_jsonb(b) ->> 'created_at' as created_at,
  to_jsonb(b) ->> 'updated_at' as updated_at
from storage.buckets b
where b.id in ('nfe-dfe-xml', 'revenue-documents', 'accounting-documents')
order by b.id;

-- 11B. Resumo explícito de SECURITY DEFINER e search_path.
select
  '11b_security_definer_review'::text as section,
  n.nspname as function_schema,
  p.proname as function_name,
  pg_get_function_identity_arguments(p.oid) as identity_arguments,
  pg_get_userbyid(p.proowner) as owner,
  (
    select cfg
    from unnest(coalesce(p.proconfig, array[]::text[])) cfg
    where cfg like 'search_path=%'
    limit 1
  ) as search_path_configuration,
  p.proacl as acl
from pg_catalog.pg_proc p
join pg_catalog.pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.prosecdef
order by p.proname, pg_get_function_identity_arguments(p.oid);

commit;

/*
  12. HISTÓRICO NOMINAL DO SUPABASE — EXECUTE COMO BLOCO SEPARADO.

  Esta consulta lê somente version/name. Se a seção 02 não listar
  supabase_migrations.schema_migrations, ou se houver erro de permissão,
  não execute este bloco e exporte apenas a seção 02.
*/
begin transaction read only;

select
  '12_supabase_migration_history'::text as section,
  version,
  name
from supabase_migrations.schema_migrations
order by version, name;

commit;
