# Reconciliação somente leitura do schema Supabase — 2026-07-14

## Escopo e garantia

Este trabalho prepara a comparação entre as 44 migrations locais em `supabase/migrations` e o schema remoto. Nenhuma conexão remota foi aberta nesta etapa. O diagnóstico não usa `SUPABASE_SERVICE_ROLE_KEY`, não lê `.env.local`, não lê tabelas de negócio e não contém comandos de escrita.

O arquivo `supabase/diagnostics/20260714_remote_schema_reconciliation.sql` usa apenas `SELECT`/`WITH` em transações `READ ONLY`. Ele consulta catálogos de schema, segurança, grants, metadados dos três buckets esperados e, em bloco isolado, o histórico nominal do Supabase. Corpos de funções não são retornados. Defaults e literais de policies são redigidos como `<literal>` para reduzir o risco de expor valores embutidos.

## Como executar manualmente

1. Entre no projeto correto no painel do Supabase com uma conta humana autorizada. Não obtenha nem informe a service role key.
2. Abra **SQL Editor** e crie uma consulta nova.
3. Abra localmente `supabase/diagnostics/20260714_remote_schema_reconciliation.sql`, copie o conteúdo e cole no editor.
4. Execute primeiro apenas do início até o primeiro `commit;`, isto é, as seções `00` a `11b`.
5. Confirme na seção `00_session_context` que `transaction_read_only` é `on`.
6. Verifique a seção `02_migration_history_discovery`. Somente se ela listar `supabase_migrations.schema_migrations` com colunas `version` e `name`, execute separadamente a seção `12_supabase_migration_history`.
7. Se a seção 12 falhar por inexistência ou permissão, não tente elevar privilégio e não tente corrigir. Registre o erro textual e prossiga com os demais resultados.

O `BEGIN TRANSACTION READ ONLY` é uma proteção adicional do PostgreSQL: uma alteração acidental dentro do bloco seria rejeitada. O script entregue, porém, já contém somente consultas de metadados.

## Como exportar

O SQL Editor mostra uma grade para cada `SELECT`. Exporte cada grade em CSV, mantendo a coluna `section`. Use nomes como `00_session_context.csv`, `03_relations_and_rls.csv`, `04_columns.csv` e assim por diante. Se a interface mostrar apenas a última grade, selecione e execute cada bloco individualmente.

Não exporte o histórico de consultas do editor, variáveis, headers HTTP, configurações do projeto ou qualquer tela de API keys. Não inclua dados de tabelas comerciais, fiscais, XML, documentos, certificados ou clientes.

## Resultados que devem voltar para análise

- `00` e `01`: contexto e manifesto das 44 migrations;
- `02` e, quando legível, `12`: descoberta e histórico nominal;
- `03`, `03b`, `04` e `04b`: relações, RLS, extensões, colunas e tipos/enums;
- `05` e `06`: constraints e índices;
- `07`, `08` e `11b`: funções/RPCs, triggers e revisão de `SECURITY DEFINER`/`search_path`;
- `09`: policies de `public` e `storage`;
- `10a`, `10b` e `10c`: grants de tabelas, rotinas e colunas;
- `11a`: somente os metadados dos buckets esperados;
- qualquer mensagem de erro literal, associada à seção que falhou.

Com esses resultados, cada migration será classificada como **refletida**, **parcialmente refletida**, **supersedida por migration posterior**, **não refletida** ou **inconclusiva**. Um nome no histórico não basta para a classificação.

## Como identificar falhas sem corrigir

Marque uma divergência, sem executar correção, quando houver relação/coluna ausente ou estruturalmente diferente; constraint ausente/não validada; índice ausente, inválido ou com definição diferente; RLS desabilitado; policy/trigger/função divergente; função `SECURITY DEFINER` sem `search_path` explícito; grants excessivos ou ausentes; bucket divergente; ou discrepância entre histórico nominal e estrutura real.

Não rode uma migration para “testar”, não faça backfill e não altere policy/grant ao encontrar uma falha. Registre a evidência e devolva os resultados.

## Blocos para executar separadamente quando o resultado for grande

Execute, nesta ordem, um bloco por vez: `00–03b`, `04–04b`, `05`, `06`, `07`, `08`, `09`, `10a`, `10b`, `10c`, `11a–11b` e por fim `12`. As seções `04`, `06`, `09` e `10` tendem a ser as maiores. A seção 12 permanece isolada para que uma eventual falta de permissão não descarte os resultados anteriores.

## Dependências e precedência principais

- `20260527_platform_foundation` sustenta organizações, membros, clientes e helpers de acesso usados pelo restante.
- O conjunto de 20260528 é sobreposto em grande parte por `20260528_complete_database_user_roles`; funções, triggers e policies devem ser comparados pela definição final.
- `20260602_accounting_core_repair` recompõe FKs/índices/policies do núcleo e duplica `client_documents`.
- `20260604_nfe_emission_flow_incremental` depende do backend NF-e do mesmo dia.
- A fundação fiscal de 20260610 precede gate/auditoria (20260611), conclusão da auditoria e enriquecimento NCM (20260623).
- A distribuição DF-e de 20260613 recebe compatibilidade, índices de paginação/identidade e a limpeza de índices redundantes.
- `20260616_accounting_integrations` precede obrigações/alertas e o Portal do Cliente.
- No SERPRO, a ordem lógica é `serpro_dual_contract_mode` → `manual_revenue_import` → `duplicate_prevention` → `least_privilege_grants` → `revenue_federal_plan_experience`.
- A fundação do Portal (`client_portal_and_accounting_documents`) deve preceder `client_portal_access_management`, apesar da ordem lexical atual.

## Riscos encontrados no inventário local

1. **Versões não únicas.** Os nomes usam somente oito dígitos de data. Vários arquivos compartilham o mesmo prefixo de versão, podendo colidir no histórico do Supabase e sem ordenar de forma confiável migrations do mesmo dia.
2. **Ordem lexical incompatível com dependências.** Em 20260528, policies referenciam tabelas criadas mais tarde; em 20260616, a prevenção de duplicidade declara depender de duas migrations que aparecem depois dela; em 20260622, o gerenciamento do Portal aparece antes de sua fundação.
3. **Compatibilidade fora da ordem natural.** A migration DF-e de compatibilidade manda rodar antes de repetir a fundação, mas seu nome a posiciona depois.
4. **Sobreposição ampla.** A consolidação de 20260528, o reparo de 20260602 e a compatibilidade DF-e repetem tabelas, funções e policies. A última definição pode mascarar aplicação parcial anterior.
5. **Evidência negativa intencional.** A limpeza DF-e remove três índices; a ausência pode significar limpeza aplicada ou que os índices nunca existiram.
6. **Migrations condicionadas aos dados.** Índices únicos DF-e/SERPRO podem abortar diante de duplicidades. O diagnóstico detecta estado parcial, mas, por regra, não investiga as linhas causadoras.
7. **Efeitos não demonstráveis por schema.** Há seeds, backfills, updates administrativos e upserts. Sem consultar dados, esses efeitos permanecem inconclusivos.
8. **Grants e `SECURITY DEFINER`.** Há grants para `authenticated`, `service_role` e `postgres`; é necessário validar ACL, RLS e `search_path`, sem usar chave de service role.
9. **Objetos substituídos.** Funções e policies são recriadas com o mesmo nome. Existência nominal isolada é insuficiente.

## Inventário cronológico das 44 migrations

O manifesto detalhado de classificação, dependências e escopo também é emitido pela seção `01` do diagnóstico. Abaixo, “colunas” destaca alterações incrementais; para tabelas novas, a seção seguinte lista todas as colunas declaradas.

| # | Migration | Relações/colunas e objetos esperados | Natureza/dependência |
|---:|---|---|---|
| 1 | `20260527_platform_foundation.sql` | Núcleo: profiles, organizations/members, clients/payments, obligations, certificates/services, integrations, settings, employees, home, support; helpers, auth trigger, RLS/policies | Fundação |
| 2 | `20260528_account_profile_certificates_nfe.sql` | Certificado: serial_number, issuer, environment, state_uf, municipal_code + check; nfe_documents; policies | Depende de fundação e admin_client_profiles |
| 3 | `20260528_admin_clients.sql` | admin_client_profiles; organization_app_subscriptions; RLS/policies | Complementar |
| 4 | `20260528_admin_policy_bootstrap.sql` | is_platform_admin; substitui policies admin do CMS | Corretiva; depende das tabelas CMS |
| 5 | `20260528_admin_settings_company.sql` | platform_company_settings; RLS/policies | Complementar |
| 6 | `20260528_auth_email_lookup.sql` | profiles.email; auth_email_exists; substitui handle_new_user; EXECUTE grants | Depende de user_roles/núcleo |
| 7 | `20260528_complete_database_user_roles.sql` | user_roles e consolidação do núcleo, CMS, admin, NFe; funções, triggers, policies, índices | Consolidação/reparo; sobrepõe 1–6, 8–12 parcialmente |
| 8 | `20260528_financial_integrations_admin_clients.sql` | financial_api_integrations; admin_client_profiles.cep; RLS/policy | Complementar |
| 9 | `20260528_home_cms.sql` | slides, banners, footer groups/links; RLS/policies | Depende de home_settings/admin helper |
| 10 | `20260529_accounting_settings_partners_documents.sql` | company_settings: logo/document/address fields; company_partners; admin profile address fields | Complementar |
| 11 | `20260529_clients_logo_monthly_masks.sql` | clients: photo_data, neighborhood, city, state, is_monthly, monthly_fee; máscaras e trigger | Corretiva/complementar |
| 12 | `20260531_client_tax_classification.sql` | clients: tax_regime, company_size, main_cnae, legal_nature; substitui normalização | Complementar |
| 13 | `20260531_omnichannel_foundation.sql` | 6 tabelas omnichannel; índices; RLS/policies | Fundação de módulo |
| 14 | `20260601_app_exemptions_referrals.sql` | isenções/referral em perfis/assinaturas; referral_rewards; RPC; índices/policies | Complementar |
| 15 | `20260601_apps_pricing_mini_crm_website.sql` | app pricing, mini CRM, templates/sites; índices/RLS/policies | Fundação de módulos |
| 16 | `20260602_accounting_core_repair.sql` | Repara núcleo/FKs/índices/policies e cria client_documents | Reparo/consolidação |
| 17 | `20260602_client_documents.sql` | client_documents; índices; RLS/policy | Parcialmente duplicada por 16 |
| 18 | `20260602_digital_certificate_file.sql` | Metadados/referência de arquivo do certificado | Complementar sensível |
| 19 | `20260602_digital_certificate_password.sql` | Metadados/referência protegida de senha | Complementar sensível |
| 20 | `20260602_expand_certificate_services.sql` | Campos de capacidade/status e checks em certificate_services | Complementar |
| 21 | `20260602_google_business_profile.sql` | Google connections/locations/sync logs + company setting; índices/RLS/policies | Fundação de integração |
| 22 | `20260603_accounting_settings_member_access.sql` | Recria helpers/policies de membros e settings contábeis | Corretiva de acesso |
| 23 | `20260603_sefaz_dfe_center.sql` | Campos DF-e em nfe_documents; sefaz_sync_state; índices/RLS/policies | DF-e legado |
| 24 | `20260604_nfe_emission_backend.sql` | Campos emissão NF-e; nfe_sefaz_logs; índices/RLS/policies | Backend NF-e |
| 25 | `20260604_nfe_emission_flow_incremental.sql` | Campos de workflow; índices de status/autorização | Depende de 24 |
| 26 | `20260610_fiscal_module_foundation.sql` | Perfis/produtos/grupos/operações/benefícios/regras/versões/conflitos/simulações/imports/audit; NCM; índices/RLS | Fundação fiscal |
| 27 | `20260611_fiscal_gate_audit_conflicts.sql` | Review gates; conflitos/audit; RPCs aprovação/rejeição; triggers | Depende de 26 |
| 28 | `20260613_sefaz_dfe_distribution.sql` | 5 tabelas nfe_dfe; índices/triggers/policies; bucket nfe-dfe-xml | Fundação DF-e oficial |
| 29 | `20260613_sefaz_dfe_distribution_compatibility.sql` | Mesmo alvo DF-e com reparo de colunas/FKs/índices/policies/bucket | Compatibilidade; indicada antes de repetir 28 |
| 30 | `20260616_accounting_integrations.sql` | Integrações/clientes/runs/errors/imports/docs/taxes/obligations/payroll/statements/audit; tipos/índices/triggers/grants | Fundação contábil |
| 31 | `20260616_duplicate_prevention_serpro_revenue.sql` | Idempotency/hash/lock columns; operation locks; unique indexes; policy | Depende de 32 e 33 |
| 32 | `20260616_manual_revenue_import.sql` | Batches/items/access events; campos SERPRO; bucket revenue-documents; triggers/policies | Depende de 33 |
| 33 | `20260616_serpro_dual_contract_mode.sql` | Tipos, catálogo, contratos, credenciais, settings, services, requests, wallets, docs, audit; RLS/grants | Fundação SERPRO |
| 34 | `20260616_serpro_least_privilege_grants.sql` | Hardening de grants de requests/docs/wallet/locks | Depende de 31 e 33 |
| 35 | `20260617_dfe_pagination_indexes.sql` | 5 índices parciais de paginação/filtros | Depende de nfe_dfe_documents |
| 36 | `20260617_dfe_summary_full_xml_upsert.sql` | Índice único de chave lógica | Pode abortar com duplicidades |
| 37 | `20260621_dfe_logical_identity_indexes.sql` | Índices substitutos de identidade lógica/NSU/empresa | Corretiva; pode abortar com duplicidades |
| 38 | `20260622_client_portal_access_management.sql` | Campos disable/remove/checks; índice; RPCs; hardening | Depende de 39 e 30 |
| 39 | `20260622_client_portal_and_accounting_documents.sql` | Portal users/invites/logs; workflow de documentos; RPCs/triggers/policies/grants; bucket | Fundação Portal; depende de 30 |
| 40 | `20260622_dfe_redundant_indexes_cleanup.sql` | Remove 3 índices redundantes | Limpeza após 35–37 |
| 41 | `20260622_obligations_taxes_alerts_regularidade.sql` | Ciclo de obrigação/imposto; alert settings/events; RPC; índices/RLS/grants | Depende de 30 |
| 42 | `20260623_fiscal_audit_completion.sql` | Sanitização/integridade; triggers audit; RPCs; grant somente leitura do audit | Depende de 26–27 |
| 43 | `20260623_fiscal_readiness_ncm_enrichment.sql` | Enriquecimento NCM/proveniência; fiscal_field_sources; índices/trigger/policies | Depende de 26 |
| 44 | `20260629_revenue_federal_plan_experience.sql` | Contract plans/local agents; campos plan/service/document; checks/triggers/índices/RLS/grants | Depende de 32–33 |

## Inventário mecânico de objetos e colunas por migration

<!-- INVENTORY_APPENDIX -->
### 1. `20260527_platform_foundation.sql`

- Relações criadas/alteradas: public.certificate_services, public.client_payments, public.clients, public.company_settings, public.digital_certificates, public.employees, public.fiscal_obligations, public.home_settings, public.integration_connections, public.organization_members, public.organizations, public.profiles, public.support_sessions
- Colunas criadas: public.certificate_services.certificate_id, public.certificate_services.enabled, public.certificate_services.id, public.certificate_services.integration_status, public.certificate_services.service_code, public.client_payments.amount, public.client_payments.client_id, public.client_payments.competence_month, public.client_payments.competence_year, public.client_payments.created_at, public.client_payments.due_date, public.client_payments.id, public.client_payments.organization_id, public.client_payments.paid_at, public.client_payments.status, public.clients.active, public.clients.address, public.clients.cep, public.clients.cnpj, public.clients.company_name, public.clients.created_at, public.clients.email, public.clients.id, public.clients.organization_id, public.clients.phone, public.clients.photo_url, public.clients.updated_at, public.company_settings.address, public.company_settings.articles_of_association, public.company_settings.cep, public.company_settings.city, public.company_settings.cnpj, public.company_settings.commercial_address_proof, public.company_settings.company_name, public.company_settings.logo_url, public.company_settings.municipal_registration, public.company_settings.neighborhood, public.company_settings.organization_id, public.company_settings.partner_cnh, public.company_settings.partner_cpf, public.company_settings.partner_rg, public.company_settings.residence_proof, public.company_settings.state, public.company_settings.state_registration, public.company_settings.updated_at, public.digital_certificates.certificate_type, public.digital_certificates.client_id, public.digital_certificates.created_at, public.digital_certificates.holder_name, public.digital_certificates.id, public.digital_certificates.organization_id, public.digital_certificates.secure_reference, public.digital_certificates.status, public.digital_certificates.tax_id, public.digital_certificates.valid_from, public.digital_certificates.valid_until, public.employees.created_at, public.employees.email, public.employees.id, public.employees.name, public.employees.organization_id, public.employees.role, public.fiscal_obligations.client_count, public.fiscal_obligations.created_at, public.fiscal_obligations.due_date, public.fiscal_obligations.id, public.fiscal_obligations.name, public.fiscal_obligations.organization_id, public.fiscal_obligations.status, public.home_settings.footer_address, public.home_settings.footer_description, public.home_settings.footer_email, public.home_settings.footer_phone, public.home_settings.hero_description, public.home_settings.hero_title, public.home_settings.id, public.home_settings.updated_at, public.integration_connections.configuration, public.integration_connections.id, public.integration_connections.organization_id, public.integration_connections.provider, public.integration_connections.status, public.integration_connections.updated_at, public.organization_members.created_at, public.organization_members.member_role, public.organization_members.organization_id, public.organization_members.user_id, public.organizations.active, public.organizations.cnpj, public.organizations.created_at, public.organizations.created_by, public.organizations.id, public.organizations.name, public.profiles.created_at, public.profiles.full_name, public.profiles.id, public.profiles.role, public.support_sessions.admin_user_id, public.support_sessions.ended_at, public.support_sessions.id, public.support_sessions.organization_id, public.support_sessions.reason, public.support_sessions.started_at
- Colunas adicionadas: —
- Constraints nomeadas: —
- Funções/RPCs: public.handle_new_user, public.is_admin, public.is_org_member
- Triggers: on_auth_user_created
- Policies: Admins close support sessions, Admins create support sessions, Admins manage home settings, Admins manage memberships, Admins manage organizations, Admins manage profiles, Admins read support sessions, Authenticated users create organization, Creator enrolls self, Members or admins read organizations, Members read memberships, Organization access certificate services, Organization access certificates, Organization access clients, Organization access company settings, Organization access employees, Organization access integrations, Organization access obligations, Organization access payments, Profile owner can read, Public can read home settings
- Índices esperados: —
- Índices removidos: —
- Buckets: —
- Papéis citados em GRANT/REVOKE: —

### 2. `20260528_account_profile_certificates_nfe.sql`

- Relações criadas/alteradas: public.digital_certificates, public.nfe_documents
- Colunas criadas: public.nfe_documents.access_key, public.nfe_documents.amount, public.nfe_documents.certificate_id, public.nfe_documents.client_id, public.nfe_documents.created_at, public.nfe_documents.danfe_url, public.nfe_documents.description, public.nfe_documents.id, public.nfe_documents.issue_date, public.nfe_documents.number, public.nfe_documents.operation_type, public.nfe_documents.organization_id, public.nfe_documents.recipient_document, public.nfe_documents.recipient_name, public.nfe_documents.series, public.nfe_documents.status, public.nfe_documents.updated_at, public.nfe_documents.xml_url
- Colunas adicionadas: public.digital_certificates.environment, public.digital_certificates.issuer, public.digital_certificates.municipal_code, public.digital_certificates.serial_number, public.digital_certificates.state_uf
- Constraints nomeadas: digital_certificates_environment_check
- Funções/RPCs: —
- Triggers: —
- Policies: Members insert own admin client profile, Members update own admin client profile, Members update own organization, Organization access nfe documents
- Índices esperados: —
- Índices removidos: —
- Buckets: —
- Papéis citados em GRANT/REVOKE: —

### 3. `20260528_admin_clients.sql`

- Relações criadas/alteradas: public.admin_client_profiles, public.organization_app_subscriptions
- Colunas criadas: public.admin_client_profiles.address, public.admin_client_profiles.city, public.admin_client_profiles.contact_name, public.admin_client_profiles.discount_percent, public.admin_client_profiles.email, public.admin_client_profiles.notes, public.admin_client_profiles.organization_id, public.admin_client_profiles.phone, public.admin_client_profiles.state, public.admin_client_profiles.subscription_exempt, public.admin_client_profiles.updated_at, public.organization_app_subscriptions.application_id, public.organization_app_subscriptions.application_name, public.organization_app_subscriptions.created_at, public.organization_app_subscriptions.discount_percent, public.organization_app_subscriptions.id, public.organization_app_subscriptions.monthly_price, public.organization_app_subscriptions.next_billing_date, public.organization_app_subscriptions.organization_id, public.organization_app_subscriptions.started_at, public.organization_app_subscriptions.status, public.organization_app_subscriptions.subscription_exempt, public.organization_app_subscriptions.updated_at
- Colunas adicionadas: —
- Constraints nomeadas: —
- Funções/RPCs: —
- Triggers: —
- Policies: Admins manage admin client profiles, Admins manage organization app subscriptions, Members read own admin client profile, Members read own organization app subscriptions
- Índices esperados: —
- Índices removidos: —
- Buckets: —
- Papéis citados em GRANT/REVOKE: —

### 4. `20260528_admin_policy_bootstrap.sql`

- Relações criadas/alteradas: —
- Colunas criadas: —
- Colunas adicionadas: —
- Constraints nomeadas: —
- Funções/RPCs: public.is_platform_admin
- Triggers: —
- Policies: Admins manage footer groups, Admins manage footer links, Admins manage home banners, Admins manage home settings, Admins manage home slides
- Índices esperados: —
- Índices removidos: —
- Buckets: —
- Papéis citados em GRANT/REVOKE: —

### 5. `20260528_admin_settings_company.sql`

- Relações criadas/alteradas: public.platform_company_settings
- Colunas criadas: public.platform_company_settings.country_code, public.platform_company_settings.fields, public.platform_company_settings.id, public.platform_company_settings.updated_at
- Colunas adicionadas: —
- Constraints nomeadas: —
- Funções/RPCs: —
- Triggers: —
- Policies: Admins manage platform company settings, Admins read platform company settings
- Índices esperados: —
- Índices removidos: —
- Buckets: —
- Papéis citados em GRANT/REVOKE: —

### 6. `20260528_auth_email_lookup.sql`

- Relações criadas/alteradas: public.profiles
- Colunas criadas: —
- Colunas adicionadas: public.profiles.email
- Constraints nomeadas: —
- Funções/RPCs: public.auth_email_exists, public.handle_new_user
- Triggers: —
- Policies: —
- Índices esperados: —
- Índices removidos: —
- Buckets: —
- Papéis citados em GRANT/REVOKE: anon, authenticated

### 7. `20260528_complete_database_user_roles.sql`

- Relações criadas/alteradas: public.admin_client_profiles, public.certificate_services, public.client_payments, public.clients, public.company_partners, public.company_settings, public.digital_certificates, public.employees, public.financial_api_integrations, public.fiscal_obligations, public.home_banners, public.home_footer_groups, public.home_footer_links, public.home_settings, public.home_slides, public.integration_connections, public.nfe_documents, public.organization_app_subscriptions, public.organization_members, public.organizations, public.platform_company_settings, public.profiles, public.support_sessions, public.user_roles
- Colunas criadas: public.admin_client_profiles.address, public.admin_client_profiles.address_complement, public.admin_client_profiles.cep, public.admin_client_profiles.city, public.admin_client_profiles.contact_name, public.admin_client_profiles.discount_percent, public.admin_client_profiles.email, public.admin_client_profiles.neighborhood, public.admin_client_profiles.notes, public.admin_client_profiles.organization_id, public.admin_client_profiles.phone, public.admin_client_profiles.state, public.admin_client_profiles.subscription_exempt, public.admin_client_profiles.updated_at, public.certificate_services.certificate_id, public.certificate_services.enabled, public.certificate_services.id, public.certificate_services.integration_status, public.certificate_services.service_code, public.client_payments.amount, public.client_payments.client_id, public.client_payments.competence_month, public.client_payments.competence_year, public.client_payments.created_at, public.client_payments.due_date, public.client_payments.id, public.client_payments.organization_id, public.client_payments.paid_at, public.client_payments.status, public.clients.active, public.clients.address, public.clients.cep, public.clients.city, public.clients.cnpj, public.clients.company_name, public.clients.company_size, public.clients.created_at, public.clients.email, public.clients.id, public.clients.is_monthly, public.clients.legal_nature, public.clients.main_cnae, public.clients.monthly_fee, public.clients.neighborhood, public.clients.organization_id, public.clients.phone, public.clients.photo_data, public.clients.photo_url, public.clients.state, public.clients.tax_regime, public.clients.updated_at, public.company_partners.cnh, public.company_partners.cpf, public.company_partners.created_at, public.company_partners.id, public.company_partners.name, public.company_partners.notes, public.company_partners.organization_id, public.company_partners.residence_proof_data, public.company_partners.residence_proof_name, public.company_partners.rg, public.company_partners.updated_at, public.company_settings.address, public.company_settings.address_complement, public.company_settings.articles_of_association, public.company_settings.cep, public.company_settings.city, public.company_settings.cnpj, public.company_settings.cnpj_document_data, public.company_settings.cnpj_document_name, public.company_settings.cnpj_document_text, public.company_settings.commercial_address_proof, public.company_settings.company_name, public.company_settings.logo_data, public.company_settings.logo_url, public.company_settings.municipal_registration, public.company_settings.neighborhood, public.company_settings.organization_id, public.company_settings.partner_cnh, public.company_settings.partner_cpf, public.company_settings.partner_rg, public.company_settings.residence_proof, public.company_settings.state, public.company_settings.state_registration, public.company_settings.updated_at, public.digital_certificates.certificate_type, public.digital_certificates.client_id, public.digital_certificates.created_at, public.digital_certificates.environment, public.digital_certificates.holder_name, public.digital_certificates.id, public.digital_certificates.issuer, public.digital_certificates.municipal_code, public.digital_certificates.organization_id, public.digital_certificates.secure_reference, public.digital_certificates.serial_number, public.digital_certificates.state_uf, public.digital_certificates.status, public.digital_certificates.tax_id, public.digital_certificates.valid_from, public.digital_certificates.valid_until, public.employees.created_at, public.employees.email, public.employees.id, public.employees.name, public.employees.organization_id, public.employees.role, public.financial_api_integrations.active, public.financial_api_integrations.config, public.financial_api_integrations.created_at, public.financial_api_integrations.id, public.financial_api_integrations.name, public.financial_api_integrations.notes, public.financial_api_integrations.provider, public.financial_api_integrations.status, public.financial_api_integrations.updated_at, public.fiscal_obligations.client_count, public.fiscal_obligations.created_at, public.fiscal_obligations.due_date, public.fiscal_obligations.id, public.fiscal_obligations.name, public.fiscal_obligations.organization_id, public.fiscal_obligations.status, public.home_banners.active, public.home_banners.category, public.home_banners.created_at, public.home_banners.description, public.home_banners.id, public.home_banners.image_url, public.home_banners.sort_order, public.home_banners.title, public.home_banners.updated_at, public.home_footer_groups.created_at, public.home_footer_groups.id, public.home_footer_groups.sort_order, public.home_footer_groups.title, public.home_footer_groups.updated_at, public.home_footer_links.active, public.home_footer_links.created_at, public.home_footer_links.group_id, public.home_footer_links.id, public.home_footer_links.label, public.home_footer_links.sort_order, public.home_footer_links.updated_at, public.home_footer_links.url, public.home_settings.footer_address, public.home_settings.footer_description, public.home_settings.footer_email, public.home_settings.footer_phone, public.home_settings.hero_description, public.home_settings.hero_title, public.home_settings.id, public.home_settings.updated_at, public.home_slides.active, public.home_slides.button_label, public.home_slides.button_url, public.home_slides.created_at, public.home_slides.description, public.home_slides.eyebrow, public.home_slides.id, public.home_slides.image_url, public.home_slides.sort_order, public.home_slides.theme, public.home_slides.title, public.home_slides.updated_at, public.integration_connections.configuration, public.integration_connections.id, public.integration_connections.organization_id, public.integration_connections.provider, public.integration_connections.status, public.integration_connections.updated_at, public.nfe_documents.access_key, public.nfe_documents.amount, public.nfe_documents.certificate_id, public.nfe_documents.client_id, public.nfe_documents.created_at, public.nfe_documents.danfe_url, public.nfe_documents.description, public.nfe_documents.id, public.nfe_documents.issue_date, public.nfe_documents.number, public.nfe_documents.operation_type, public.nfe_documents.organization_id, public.nfe_documents.recipient_document, public.nfe_documents.recipient_name, public.nfe_documents.series, public.nfe_documents.status, public.nfe_documents.updated_at, public.nfe_documents.xml_url, public.organization_app_subscriptions.application_id, public.organization_app_subscriptions.application_name, public.organization_app_subscriptions.created_at, public.organization_app_subscriptions.discount_percent, public.organization_app_subscriptions.id, public.organization_app_subscriptions.monthly_price, public.organization_app_subscriptions.next_billing_date, public.organization_app_subscriptions.organization_id, public.organization_app_subscriptions.started_at, public.organization_app_subscriptions.status, public.organization_app_subscriptions.subscription_exempt, public.organization_app_subscriptions.updated_at, public.organization_members.created_at, public.organization_members.member_role, public.organization_members.organization_id, public.organization_members.user_id, public.organizations.active, public.organizations.cnpj, public.organizations.created_at, public.organizations.created_by, public.organizations.id, public.organizations.name, public.platform_company_settings.country_code, public.platform_company_settings.fields, public.platform_company_settings.id, public.platform_company_settings.updated_at, public.profiles.created_at, public.profiles.email, public.profiles.full_name, public.profiles.id, public.profiles.role, public.support_sessions.admin_user_id, public.support_sessions.ended_at, public.support_sessions.id, public.support_sessions.organization_id, public.support_sessions.reason, public.support_sessions.started_at, public.user_roles.created_at, public.user_roles.role, public.user_roles.updated_at, public.user_roles.user_id
- Colunas adicionadas: public.admin_client_profiles.address_complement, public.admin_client_profiles.cep, public.admin_client_profiles.neighborhood, public.clients.city, public.clients.company_size, public.clients.is_monthly, public.clients.legal_nature, public.clients.main_cnae, public.clients.monthly_fee, public.clients.neighborhood, public.clients.photo_data, public.clients.state, public.clients.tax_regime, public.company_settings.address_complement, public.company_settings.cnpj_document_data, public.company_settings.cnpj_document_name, public.company_settings.cnpj_document_text, public.company_settings.logo_data, public.digital_certificates.environment, public.digital_certificates.issuer, public.digital_certificates.municipal_code, public.digital_certificates.serial_number, public.digital_certificates.state_uf, public.organizations.active, public.organizations.cnpj, public.organizations.created_at, public.organizations.created_by, public.profiles.email, public.user_roles.created_at, public.user_roles.updated_at
- Constraints nomeadas: user_roles_role_check
- Funções/RPCs: public.auth_email_exists, public.format_br_cep, public.format_br_cnpj, public.format_br_phone, public.handle_new_user, public.is_admin, public.is_org_member, public.is_platform_admin, public.normalize_client_fields
- Triggers: normalize_client_fields_trigger, on_auth_user_created
- Policies: Admins close support sessions, Admins create support sessions, Admins manage admin client profiles, Admins manage financial api integrations, Admins manage footer groups, Admins manage footer links, Admins manage home banners, Admins manage home settings, Admins manage home slides, Admins manage memberships, Admins manage organization app subscriptions, Admins manage organizations, Admins manage platform company settings, Admins manage profiles, Admins manage roles, Admins read platform company settings, Admins read support sessions, Authenticated users create organization, Creator enrolls self, Members insert own admin client profile, Members or admins read organizations, Members read memberships, Members read own admin client profile, Members read own organization app subscriptions, Members update own admin client profile, Members update own organization, Organization access certificate services, Organization access certificates, Organization access clients, Organization access company partners, Organization access company settings, Organization access employees, Organization access integrations, Organization access nfe documents, Organization access obligations, Organization access payments, Profile owner can read, Public can read home settings, Public read active footer links, Public read active home banners, Public read active home slides, Public read footer groups, Users read own role or admins read roles
- Índices esperados: organization_app_subscriptions_org_app_idx, user_roles_user_id_idx
- Índices removidos: —
- Buckets: —
- Papéis citados em GRANT/REVOKE: anon, authenticated

### 8. `20260528_financial_integrations_admin_clients.sql`

- Relações criadas/alteradas: public.admin_client_profiles, public.financial_api_integrations
- Colunas criadas: public.financial_api_integrations.active, public.financial_api_integrations.config, public.financial_api_integrations.created_at, public.financial_api_integrations.id, public.financial_api_integrations.name, public.financial_api_integrations.notes, public.financial_api_integrations.provider, public.financial_api_integrations.status, public.financial_api_integrations.updated_at
- Colunas adicionadas: public.admin_client_profiles.cep
- Constraints nomeadas: —
- Funções/RPCs: —
- Triggers: —
- Policies: Admins manage financial api integrations
- Índices esperados: —
- Índices removidos: —
- Buckets: —
- Papéis citados em GRANT/REVOKE: —

### 9. `20260528_home_cms.sql`

- Relações criadas/alteradas: public.home_banners, public.home_footer_groups, public.home_footer_links, public.home_settings, public.home_slides
- Colunas criadas: public.home_banners.active, public.home_banners.category, public.home_banners.created_at, public.home_banners.description, public.home_banners.id, public.home_banners.image_url, public.home_banners.sort_order, public.home_banners.title, public.home_banners.updated_at, public.home_footer_groups.created_at, public.home_footer_groups.id, public.home_footer_groups.sort_order, public.home_footer_groups.title, public.home_footer_groups.updated_at, public.home_footer_links.active, public.home_footer_links.created_at, public.home_footer_links.group_id, public.home_footer_links.id, public.home_footer_links.label, public.home_footer_links.sort_order, public.home_footer_links.updated_at, public.home_footer_links.url, public.home_settings.footer_address, public.home_settings.footer_description, public.home_settings.footer_email, public.home_settings.footer_phone, public.home_settings.hero_description, public.home_settings.hero_title, public.home_settings.id, public.home_settings.updated_at, public.home_slides.active, public.home_slides.button_label, public.home_slides.button_url, public.home_slides.created_at, public.home_slides.description, public.home_slides.eyebrow, public.home_slides.id, public.home_slides.image_url, public.home_slides.sort_order, public.home_slides.theme, public.home_slides.title, public.home_slides.updated_at
- Colunas adicionadas: —
- Constraints nomeadas: —
- Funções/RPCs: —
- Triggers: —
- Policies: Admins manage footer groups, Admins manage footer links, Admins manage home banners, Admins manage home settings, Admins manage home slides, Public can read home settings, Public read active footer links, Public read active home banners, Public read active home slides, Public read footer groups
- Índices esperados: —
- Índices removidos: —
- Buckets: —
- Papéis citados em GRANT/REVOKE: —

### 10. `20260529_accounting_settings_partners_documents.sql`

- Relações criadas/alteradas: public.admin_client_profiles, public.company_partners, public.company_settings
- Colunas criadas: public.company_partners.cnh, public.company_partners.cpf, public.company_partners.created_at, public.company_partners.id, public.company_partners.name, public.company_partners.notes, public.company_partners.organization_id, public.company_partners.residence_proof_data, public.company_partners.residence_proof_name, public.company_partners.rg, public.company_partners.updated_at
- Colunas adicionadas: public.admin_client_profiles.address_complement, public.company_settings.address_complement, public.company_settings.cnpj_document_data, public.company_settings.cnpj_document_name, public.company_settings.cnpj_document_text, public.company_settings.logo_data
- Constraints nomeadas: —
- Funções/RPCs: —
- Triggers: —
- Policies: Organization access company partners
- Índices esperados: —
- Índices removidos: —
- Buckets: —
- Papéis citados em GRANT/REVOKE: —

### 11. `20260529_clients_logo_monthly_masks.sql`

- Relações criadas/alteradas: public.admin_client_profiles, public.clients
- Colunas criadas: —
- Colunas adicionadas: public.admin_client_profiles.neighborhood, public.clients.city, public.clients.is_monthly, public.clients.monthly_fee, public.clients.neighborhood, public.clients.photo_data, public.clients.state
- Constraints nomeadas: —
- Funções/RPCs: public.format_br_cep, public.format_br_cnpj, public.format_br_phone, public.normalize_client_fields
- Triggers: normalize_client_fields_trigger
- Policies: —
- Índices esperados: —
- Índices removidos: —
- Buckets: —
- Papéis citados em GRANT/REVOKE: —

### 12. `20260531_client_tax_classification.sql`

- Relações criadas/alteradas: public.clients
- Colunas criadas: —
- Colunas adicionadas: public.clients.company_size, public.clients.legal_nature, public.clients.main_cnae, public.clients.tax_regime
- Constraints nomeadas: —
- Funções/RPCs: public.normalize_client_fields
- Triggers: normalize_client_fields_trigger
- Policies: —
- Índices esperados: —
- Índices removidos: —
- Buckets: —
- Papéis citados em GRANT/REVOKE: —

### 13. `20260531_omnichannel_foundation.sql`

- Relações criadas/alteradas: public.omnichannel_ai_agents, public.omnichannel_channels, public.omnichannel_conversations, public.omnichannel_document_rules, public.omnichannel_message_templates, public.omnichannel_messages
- Colunas criadas: public.omnichannel_ai_agents.active, public.omnichannel_ai_agents.can_send_documents, public.omnichannel_ai_agents.created_at, public.omnichannel_ai_agents.id, public.omnichannel_ai_agents.instructions, public.omnichannel_ai_agents.name, public.omnichannel_ai_agents.organization_id, public.omnichannel_ai_agents.role_title, public.omnichannel_ai_agents.tone, public.omnichannel_ai_agents.updated_at, public.omnichannel_channels.config, public.omnichannel_channels.created_at, public.omnichannel_channels.display_name, public.omnichannel_channels.id, public.omnichannel_channels.notes, public.omnichannel_channels.organization_id, public.omnichannel_channels.provider, public.omnichannel_channels.secret_reference, public.omnichannel_channels.status, public.omnichannel_channels.updated_at, public.omnichannel_channels.webhook_url, public.omnichannel_conversations.assigned_agent_id, public.omnichannel_conversations.channel_id, public.omnichannel_conversations.contact_handle, public.omnichannel_conversations.contact_name, public.omnichannel_conversations.created_at, public.omnichannel_conversations.external_conversation_id, public.omnichannel_conversations.id, public.omnichannel_conversations.last_message_at, public.omnichannel_conversations.last_message_preview, public.omnichannel_conversations.organization_id, public.omnichannel_conversations.provider, public.omnichannel_conversations.status, public.omnichannel_document_rules.active, public.omnichannel_document_rules.created_at, public.omnichannel_document_rules.document_name, public.omnichannel_document_rules.id, public.omnichannel_document_rules.keywords, public.omnichannel_document_rules.organization_id, public.omnichannel_document_rules.source_hint, public.omnichannel_document_rules.updated_at, public.omnichannel_message_templates.active, public.omnichannel_message_templates.created_at, public.omnichannel_message_templates.id, public.omnichannel_message_templates.organization_id, public.omnichannel_message_templates.response_text, public.omnichannel_message_templates.sort_order, public.omnichannel_message_templates.title, public.omnichannel_message_templates.trigger_phrase, public.omnichannel_message_templates.updated_at, public.omnichannel_messages.attachment_name, public.omnichannel_messages.attachment_url, public.omnichannel_messages.body, public.omnichannel_messages.conversation_id, public.omnichannel_messages.created_at, public.omnichannel_messages.direction, public.omnichannel_messages.id, public.omnichannel_messages.metadata, public.omnichannel_messages.organization_id, public.omnichannel_messages.sender_name
- Colunas adicionadas: —
- Constraints nomeadas: —
- Funções/RPCs: —
- Triggers: —
- Policies: Organization access omnichannel agents, Organization access omnichannel channels, Organization access omnichannel conversations, Organization access omnichannel document rules, Organization access omnichannel messages, Organization access omnichannel templates
- Índices esperados: omnichannel_agents_org_idx, omnichannel_channels_org_idx, omnichannel_conversations_org_idx, omnichannel_document_rules_org_idx, omnichannel_messages_conversation_idx, omnichannel_templates_org_idx
- Índices removidos: —
- Buckets: —
- Papéis citados em GRANT/REVOKE: —

### 14. `20260601_app_exemptions_referrals.sql`

- Relações criadas/alteradas: public.admin_client_profiles, public.organization_app_subscriptions, public.referral_rewards
- Colunas criadas: public.referral_rewards.application_id, public.referral_rewards.created_at, public.referral_rewards.id, public.referral_rewards.referred_organization_id, public.referral_rewards.referrer_organization_id, public.referral_rewards.reward_amount, public.referral_rewards.reward_type, public.referral_rewards.status, public.referral_rewards.valid_until
- Colunas adicionadas: public.admin_client_profiles.referral_code, public.admin_client_profiles.referred_by_organization_id, public.admin_client_profiles.referred_by_referral_code, public.organization_app_subscriptions.exemption_reason, public.organization_app_subscriptions.exemption_until
- Constraints nomeadas: —
- Funções/RPCs: public.grant_referral_reward
- Triggers: —
- Policies: Admins manage referral rewards, Members manage own organization app subscriptions, Members read own referral rewards
- Índices esperados: admin_client_profiles_referral_code_idx, referral_rewards_referred_idx, referral_rewards_referrer_idx
- Índices removidos: —
- Buckets: —
- Papéis citados em GRANT/REVOKE: authenticated

### 15. `20260601_apps_pricing_mini_crm_website.sql`

- Relações criadas/alteradas: public.mini_crm_leads, public.platform_app_pricing, public.website_sites, public.website_templates
- Colunas criadas: public.mini_crm_leads.cnpj, public.mini_crm_leads.company_name, public.mini_crm_leads.contact_name, public.mini_crm_leads.converted_client_id, public.mini_crm_leads.created_at, public.mini_crm_leads.email, public.mini_crm_leads.estimated_value, public.mini_crm_leads.id, public.mini_crm_leads.next_action_date, public.mini_crm_leads.notes, public.mini_crm_leads.organization_id, public.mini_crm_leads.phone, public.mini_crm_leads.source, public.mini_crm_leads.stage, public.mini_crm_leads.updated_at, public.platform_app_pricing.active, public.platform_app_pricing.application_id, public.platform_app_pricing.description, public.platform_app_pricing.discount_percent, public.platform_app_pricing.included_application_ids, public.platform_app_pricing.is_bundle, public.platform_app_pricing.monthly_price, public.platform_app_pricing.name, public.platform_app_pricing.sort_order, public.platform_app_pricing.updated_at, public.website_sites.about_text, public.website_sites.domain, public.website_sites.headline, public.website_sites.hero_image_data, public.website_sites.logo_data, public.website_sites.organization_id, public.website_sites.primary_color, public.website_sites.published, public.website_sites.services_text, public.website_sites.site_name, public.website_sites.subtitle, public.website_sites.template_id, public.website_sites.updated_at, public.website_templates.active, public.website_templates.created_at, public.website_templates.description, public.website_templates.id, public.website_templates.layout_key, public.website_templates.name, public.website_templates.preview_image, public.website_templates.sort_order, public.website_templates.updated_at
- Colunas adicionadas: —
- Constraints nomeadas: —
- Funções/RPCs: —
- Triggers: —
- Policies: Admins manage app pricing, Admins manage website templates, Authenticated read app pricing, Authenticated read website templates, Organization access mini crm leads, Organization access website site
- Índices esperados: mini_crm_leads_org_stage_idx, website_templates_active_idx
- Índices removidos: —
- Buckets: —
- Papéis citados em GRANT/REVOKE: —

### 16. `20260602_accounting_core_repair.sql`

- Relações criadas/alteradas: public.certificate_services, public.client_documents, public.client_payments, public.clients, public.digital_certificates, public.fiscal_obligations, public.nfe_documents, public.organization_members, public.organizations, public.user_roles
- Colunas criadas: public.certificate_services.certificate_id, public.certificate_services.created_at, public.certificate_services.enabled, public.certificate_services.id, public.certificate_services.integration_status, public.certificate_services.service_code, public.client_documents.client_id, public.client_documents.created_at, public.client_documents.document_type, public.client_documents.extracted_cnpj, public.client_documents.file_data, public.client_documents.file_name, public.client_documents.file_size, public.client_documents.id, public.client_documents.mime_type, public.client_documents.organization_id, public.client_payments.amount, public.client_payments.client_id, public.client_payments.competence_month, public.client_payments.competence_year, public.client_payments.created_at, public.client_payments.due_date, public.client_payments.id, public.client_payments.organization_id, public.client_payments.paid_at, public.client_payments.status, public.clients.active, public.clients.address, public.clients.cep, public.clients.cnpj, public.clients.company_name, public.clients.created_at, public.clients.email, public.clients.id, public.clients.organization_id, public.clients.phone, public.clients.photo_url, public.clients.updated_at, public.digital_certificates.certificate_type, public.digital_certificates.client_id, public.digital_certificates.created_at, public.digital_certificates.holder_name, public.digital_certificates.id, public.digital_certificates.organization_id, public.digital_certificates.secure_reference, public.digital_certificates.status, public.digital_certificates.tax_id, public.digital_certificates.updated_at, public.digital_certificates.valid_from, public.digital_certificates.valid_until, public.fiscal_obligations.client_count, public.fiscal_obligations.created_at, public.fiscal_obligations.due_date, public.fiscal_obligations.id, public.fiscal_obligations.name, public.fiscal_obligations.organization_id, public.fiscal_obligations.status, public.nfe_documents.access_key, public.nfe_documents.amount, public.nfe_documents.certificate_id, public.nfe_documents.client_id, public.nfe_documents.created_at, public.nfe_documents.danfe_url, public.nfe_documents.description, public.nfe_documents.id, public.nfe_documents.issue_date, public.nfe_documents.number, public.nfe_documents.operation_type, public.nfe_documents.organization_id, public.nfe_documents.recipient_document, public.nfe_documents.recipient_name, public.nfe_documents.series, public.nfe_documents.status, public.nfe_documents.updated_at, public.nfe_documents.xml_url, public.organization_members.created_at, public.organization_members.member_role, public.organization_members.organization_id, public.organization_members.user_id, public.organizations.active, public.organizations.cnpj, public.organizations.created_at, public.organizations.created_by, public.organizations.id, public.organizations.name, public.user_roles.created_at, public.user_roles.role, public.user_roles.updated_at, public.user_roles.user_id
- Colunas adicionadas: public.clients.active, public.clients.address, public.clients.cep, public.clients.city, public.clients.cnpj, public.clients.company_size, public.clients.created_at, public.clients.email, public.clients.is_monthly, public.clients.legal_nature, public.clients.main_cnae, public.clients.monthly_fee, public.clients.neighborhood, public.clients.phone, public.clients.photo_data, public.clients.photo_url, public.clients.state, public.clients.tax_regime, public.clients.updated_at, public.digital_certificates.certificate_file_data, public.digital_certificates.certificate_file_name, public.digital_certificates.certificate_file_size, public.digital_certificates.certificate_password, public.digital_certificates.environment, public.digital_certificates.issuer, public.digital_certificates.municipal_code, public.digital_certificates.serial_number, public.digital_certificates.state_uf, public.digital_certificates.updated_at, public.nfe_documents.danfe_url, public.nfe_documents.updated_at, public.nfe_documents.xml_url, public.organizations.active, public.organizations.cnpj, public.organizations.created_at, public.organizations.created_by
- Constraints nomeadas: certificate_services_service_code_check, digital_certificates_environment_check, user_roles_role_check
- Funções/RPCs: public.is_admin, public.is_org_member
- Triggers: —
- Policies: Authenticated users create organization, Creator enrolls self, Members or admins read organizations, Members read memberships, Members update own organization, Organization access certificate services, Organization access certificates, Organization access client documents, Organization access clients, Organization access nfe documents, Organization access obligations, Organization access payments
- Índices esperados: certificate_services_certificate_id_idx, client_documents_client_id_idx, client_payments_organization_id_idx, clients_organization_id_idx, digital_certificates_client_id_idx, nfe_documents_organization_id_idx
- Índices removidos: —
- Buckets: —
- Papéis citados em GRANT/REVOKE: —

### 17. `20260602_client_documents.sql`

- Relações criadas/alteradas: public.client_documents
- Colunas criadas: public.client_documents.client_id, public.client_documents.created_at, public.client_documents.document_type, public.client_documents.extracted_cnpj, public.client_documents.file_data, public.client_documents.file_name, public.client_documents.file_size, public.client_documents.id, public.client_documents.mime_type, public.client_documents.organization_id
- Colunas adicionadas: —
- Constraints nomeadas: —
- Funções/RPCs: —
- Triggers: —
- Policies: Organization access client documents
- Índices esperados: client_documents_client_id_idx, client_documents_organization_id_idx
- Índices removidos: —
- Buckets: —
- Papéis citados em GRANT/REVOKE: —

### 18. `20260602_digital_certificate_file.sql`

- Relações criadas/alteradas: public.digital_certificates
- Colunas criadas: —
- Colunas adicionadas: public.digital_certificates.certificate_file_data, public.digital_certificates.certificate_file_name, public.digital_certificates.certificate_file_size
- Constraints nomeadas: —
- Funções/RPCs: —
- Triggers: —
- Policies: —
- Índices esperados: —
- Índices removidos: —
- Buckets: —
- Papéis citados em GRANT/REVOKE: —

### 19. `20260602_digital_certificate_password.sql`

- Relações criadas/alteradas: public.digital_certificates
- Colunas criadas: —
- Colunas adicionadas: public.digital_certificates.certificate_password
- Constraints nomeadas: —
- Funções/RPCs: —
- Triggers: —
- Policies: —
- Índices esperados: —
- Índices removidos: —
- Buckets: —
- Papéis citados em GRANT/REVOKE: —

### 20. `20260602_expand_certificate_services.sql`

- Relações criadas/alteradas: public.certificate_services
- Colunas criadas: —
- Colunas adicionadas: —
- Constraints nomeadas: certificate_services_service_code_check
- Funções/RPCs: —
- Triggers: —
- Policies: —
- Índices esperados: —
- Índices removidos: —
- Buckets: —
- Papéis citados em GRANT/REVOKE: —

### 21. `20260602_google_business_profile.sql`

- Relações criadas/alteradas: public.accountant_google_connections, public.accountant_google_locations, public.company_settings, public.google_sync_logs
- Colunas criadas: public.accountant_google_connections.access_token, public.accountant_google_connections.accountant_id, public.accountant_google_connections.connected_email, public.accountant_google_connections.created_at, public.accountant_google_connections.google_account_id, public.accountant_google_connections.id, public.accountant_google_connections.oauth_state, public.accountant_google_connections.refresh_token, public.accountant_google_connections.status, public.accountant_google_connections.token_expires_at, public.accountant_google_connections.updated_at, public.accountant_google_locations.accountant_id, public.accountant_google_locations.address, public.accountant_google_locations.business_name, public.accountant_google_locations.created_at, public.accountant_google_locations.google_connection_id, public.accountant_google_locations.google_location_id, public.accountant_google_locations.google_location_name, public.accountant_google_locations.google_payload, public.accountant_google_locations.id, public.accountant_google_locations.last_checked_at, public.accountant_google_locations.last_synced_at, public.accountant_google_locations.phone, public.accountant_google_locations.selected, public.accountant_google_locations.sync_status, public.accountant_google_locations.updated_at, public.accountant_google_locations.website, public.google_sync_logs.accountant_id, public.google_sync_logs.action, public.google_sync_logs.created_at, public.google_sync_logs.error_message, public.google_sync_logs.fields_sent, public.google_sync_logs.google_location_id, public.google_sync_logs.id, public.google_sync_logs.new_values, public.google_sync_logs.old_values, public.google_sync_logs.status, public.google_sync_logs.user_email, public.google_sync_logs.user_id
- Colunas adicionadas: public.company_settings.business_description, public.company_settings.opening_hours, public.company_settings.phone, public.company_settings.website, public.company_settings.whatsapp, public.google_sync_logs.user_email, public.google_sync_logs.user_id
- Constraints nomeadas: —
- Funções/RPCs: —
- Triggers: —
- Policies: Organization access google connections, Organization access google locations, Organization access google sync logs
- Índices esperados: accountant_google_locations_accountant_idx, google_sync_logs_accountant_idx
- Índices removidos: —
- Buckets: —
- Papéis citados em GRANT/REVOKE: —

### 22. `20260603_accounting_settings_member_access.sql`

- Relações criadas/alteradas: public.admin_client_profiles, public.company_partners, public.company_settings, public.employees, public.organization_members, public.organizations, public.user_roles
- Colunas criadas: public.admin_client_profiles.active, public.admin_client_profiles.address, public.admin_client_profiles.address_complement, public.admin_client_profiles.cep, public.admin_client_profiles.city, public.admin_client_profiles.contact_name, public.admin_client_profiles.created_at, public.admin_client_profiles.discount_percent, public.admin_client_profiles.email, public.admin_client_profiles.neighborhood, public.admin_client_profiles.notes, public.admin_client_profiles.organization_id, public.admin_client_profiles.phone, public.admin_client_profiles.state, public.admin_client_profiles.subscription_exempt, public.admin_client_profiles.updated_at, public.company_partners.cnh, public.company_partners.cpf, public.company_partners.created_at, public.company_partners.id, public.company_partners.name, public.company_partners.notes, public.company_partners.organization_id, public.company_partners.residence_proof_data, public.company_partners.residence_proof_name, public.company_partners.rg, public.company_partners.updated_at, public.company_settings.address, public.company_settings.address_complement, public.company_settings.articles_of_association, public.company_settings.business_description, public.company_settings.cep, public.company_settings.city, public.company_settings.cnpj, public.company_settings.cnpj_document_data, public.company_settings.cnpj_document_name, public.company_settings.cnpj_document_text, public.company_settings.commercial_address_proof, public.company_settings.company_name, public.company_settings.logo_data, public.company_settings.logo_url, public.company_settings.municipal_registration, public.company_settings.neighborhood, public.company_settings.opening_hours, public.company_settings.organization_id, public.company_settings.phone, public.company_settings.state, public.company_settings.state_registration, public.company_settings.updated_at, public.company_settings.website, public.company_settings.whatsapp, public.employees.created_at, public.employees.email, public.employees.id, public.employees.name, public.employees.organization_id, public.employees.role, public.organization_members.created_at, public.organization_members.member_role, public.organization_members.organization_id, public.organization_members.user_id, public.organizations.active, public.organizations.cnpj, public.organizations.created_at, public.organizations.created_by, public.organizations.id, public.organizations.name, public.user_roles.created_at, public.user_roles.role, public.user_roles.updated_at, public.user_roles.user_id
- Colunas adicionadas: public.admin_client_profiles.active, public.admin_client_profiles.address, public.admin_client_profiles.address_complement, public.admin_client_profiles.cep, public.admin_client_profiles.city, public.admin_client_profiles.contact_name, public.admin_client_profiles.discount_percent, public.admin_client_profiles.email, public.admin_client_profiles.neighborhood, public.admin_client_profiles.notes, public.admin_client_profiles.phone, public.admin_client_profiles.state, public.admin_client_profiles.subscription_exempt, public.admin_client_profiles.updated_at, public.company_settings.address_complement, public.company_settings.business_description, public.company_settings.cnpj_document_data, public.company_settings.cnpj_document_name, public.company_settings.cnpj_document_text, public.company_settings.logo_data, public.company_settings.logo_url, public.company_settings.opening_hours, public.company_settings.phone, public.company_settings.updated_at, public.company_settings.website, public.company_settings.whatsapp
- Constraints nomeadas: —
- Funções/RPCs: public.is_admin, public.is_org_member
- Triggers: —
- Policies: Admins manage memberships, Authenticated users create organization, Creator enrolls self, Members or admins read organizations, Members read memberships, Members update own organization, Organization access admin client profiles, Organization access company partners, Organization access company settings, Organization access employees
- Índices esperados: —
- Índices removidos: —
- Buckets: —
- Papéis citados em GRANT/REVOKE: —

### 23. `20260603_sefaz_dfe_center.sql`

- Relações criadas/alteradas: public.nfe_documents, public.sefaz_sync_state
- Colunas criadas: public.sefaz_sync_state.certificate_id, public.sefaz_sync_state.client_id, public.sefaz_sync_state.created_at, public.sefaz_sync_state.document_direction, public.sefaz_sync_state.environment, public.sefaz_sync_state.id, public.sefaz_sync_state.last_error_at, public.sefaz_sync_state.last_error_message, public.sefaz_sync_state.last_nsu, public.sefaz_sync_state.last_status_code, public.sefaz_sync_state.last_status_message, public.sefaz_sync_state.last_success_at, public.sefaz_sync_state.max_nsu, public.sefaz_sync_state.organization_id, public.sefaz_sync_state.state_uf, public.sefaz_sync_state.updated_at
- Colunas adicionadas: public.nfe_documents.destination_document, public.nfe_documents.destination_name, public.nfe_documents.document_direction, public.nfe_documents.document_model, public.nfe_documents.emitter_document, public.nfe_documents.emitter_name, public.nfe_documents.last_consulted_at, public.nfe_documents.manifestation_deadline, public.nfe_documents.manifestation_status, public.nfe_documents.nsu, public.nfe_documents.protocol_number, public.nfe_documents.raw_summary, public.nfe_documents.raw_xml, public.nfe_documents.sefaz_status_code
- Constraints nomeadas: nfe_documents_document_direction_check
- Funções/RPCs: —
- Triggers: —
- Policies: sefaz_sync_state insert org members, sefaz_sync_state select org members, sefaz_sync_state update org members
- Índices esperados: nfe_documents_access_key_idx, nfe_documents_org_client_idx, sefaz_sync_state_client_idx
- Índices removidos: —
- Buckets: —
- Papéis citados em GRANT/REVOKE: —

### 24. `20260604_nfe_emission_backend.sql`

- Relações criadas/alteradas: public.clients, public.digital_certificates, public.nfe_documents, public.nfe_sefaz_logs
- Colunas criadas: public.nfe_documents.access_key, public.nfe_documents.amount, public.nfe_documents.certificate_id, public.nfe_documents.client_id, public.nfe_documents.created_at, public.nfe_documents.danfe_url, public.nfe_documents.description, public.nfe_documents.id, public.nfe_documents.issue_date, public.nfe_documents.number, public.nfe_documents.operation_type, public.nfe_documents.organization_id, public.nfe_documents.recipient_document, public.nfe_documents.recipient_name, public.nfe_documents.series, public.nfe_documents.status, public.nfe_documents.updated_at, public.nfe_documents.xml_url, public.nfe_sefaz_logs.ambiente, public.nfe_sefaz_logs.chave_acesso, public.nfe_sefaz_logs.company_id, public.nfe_sefaz_logs.correlation_id, public.nfe_sefaz_logs.created_at, public.nfe_sefaz_logs.cstat, public.nfe_sefaz_logs.endpoint, public.nfe_sefaz_logs.erro_tecnico, public.nfe_sefaz_logs.id, public.nfe_sefaz_logs.nota_id, public.nfe_sefaz_logs.organization_id, public.nfe_sefaz_logs.sucesso, public.nfe_sefaz_logs.tipo_evento, public.nfe_sefaz_logs.uf, public.nfe_sefaz_logs.xmotivo
- Colunas adicionadas: public.clients.address_complement, public.clients.address_number, public.clients.city_ibge_code, public.clients.municipal_registration, public.clients.state_registration, public.clients.tax_regime, public.digital_certificates.certificate_file_data, public.digital_certificates.certificate_file_name, public.digital_certificates.certificate_password, public.digital_certificates.environment, public.digital_certificates.holder_name, public.digital_certificates.state_uf, public.digital_certificates.status, public.digital_certificates.tax_id, public.nfe_documents.authorized_xml, public.nfe_documents.danfe_pdf_data, public.nfe_documents.destination_document, public.nfe_documents.destination_name, public.nfe_documents.document_direction, public.nfe_documents.document_model, public.nfe_documents.emitter_document, public.nfe_documents.emitter_name, public.nfe_documents.generated_xml, public.nfe_documents.last_consulted_at, public.nfe_documents.last_xmotivo, public.nfe_documents.manifestation_deadline, public.nfe_documents.manifestation_status, public.nfe_documents.nsu, public.nfe_documents.protocol_number, public.nfe_documents.raw_summary, public.nfe_documents.raw_xml, public.nfe_documents.receipt_number, public.nfe_documents.request_xml_path, public.nfe_documents.response_xml_path, public.nfe_documents.sefaz_status_code, public.nfe_documents.signed_xml, public.nfe_documents.webservice_endpoint, public.nfe_sefaz_logs.correlation_id
- Constraints nomeadas: digital_certificates_environment_check, nfe_documents_document_direction_check, nfe_documents_status_check
- Funções/RPCs: —
- Triggers: —
- Policies: Organization access nfe documents, Organization access nfe sefaz logs, Organization insert nfe sefaz logs
- Índices esperados: nfe_documents_access_key_idx, nfe_documents_org_client_idx, nfe_sefaz_logs_org_created_idx
- Índices removidos: —
- Buckets: —
- Papéis citados em GRANT/REVOKE: —

### 25. `20260604_nfe_emission_flow_incremental.sql`

- Relações criadas/alteradas: public.nfe_documents, public.nfe_sefaz_logs
- Colunas criadas: —
- Colunas adicionadas: public.nfe_documents.authorized_at, public.nfe_documents.cancelled_at, public.nfe_documents.emission_payload, public.nfe_documents.environment, public.nfe_documents.issued_at, public.nfe_documents.state_uf, public.nfe_documents.validation_errors, public.nfe_documents.xsd_errors, public.nfe_sefaz_logs.request_digest, public.nfe_sefaz_logs.request_kind, public.nfe_sefaz_logs.response_digest
- Constraints nomeadas: —
- Funções/RPCs: —
- Triggers: —
- Policies: —
- Índices esperados: nfe_documents_authorized_idx, nfe_documents_emission_status_idx
- Índices removidos: —
- Buckets: —
- Papéis citados em GRANT/REVOKE: —

### 26. `20260610_fiscal_module_foundation.sql`

- Relações criadas/alteradas: public.custom_cfops, public.fiscal_audit_logs, public.fiscal_benefits, public.fiscal_company_profiles, public.fiscal_import_job_rows, public.fiscal_import_jobs, public.fiscal_import_mapping_templates, public.fiscal_operation_types, public.fiscal_product_group_items, public.fiscal_product_groups, public.fiscal_products, public.fiscal_rule_conflicts, public.fiscal_rule_versions, public.fiscal_rules, public.fiscal_simulations, public.ncm_catalog, public.ncm_sync_jobs, public.nfe_documents
- Colunas criadas: public.custom_cfops.active, public.custom_cfops.client_id, public.custom_cfops.code, public.custom_cfops.created_at, public.custom_cfops.created_by, public.custom_cfops.description, public.custom_cfops.direction, public.custom_cfops.id, public.custom_cfops.notes, public.custom_cfops.organization_id, public.custom_cfops.updated_at, public.custom_cfops.updated_by, public.fiscal_audit_logs.action, public.fiscal_audit_logs.client_id, public.fiscal_audit_logs.created_at, public.fiscal_audit_logs.created_by, public.fiscal_audit_logs.entity_id, public.fiscal_audit_logs.entity_type, public.fiscal_audit_logs.id, public.fiscal_audit_logs.new_data, public.fiscal_audit_logs.old_data, public.fiscal_audit_logs.organization_id, public.fiscal_audit_logs.reason, public.fiscal_benefits.active, public.fiscal_benefits.client_id, public.fiscal_benefits.code, public.fiscal_benefits.created_at, public.fiscal_benefits.created_by, public.fiscal_benefits.description, public.fiscal_benefits.end_date, public.fiscal_benefits.id, public.fiscal_benefits.legal_basis, public.fiscal_benefits.name, public.fiscal_benefits.organization_id, public.fiscal_benefits.start_date, public.fiscal_benefits.state_uf, public.fiscal_benefits.updated_at, public.fiscal_benefits.updated_by, public.fiscal_company_profiles.active, public.fiscal_company_profiles.approval_status, public.fiscal_company_profiles.approved_at, public.fiscal_company_profiles.approved_by, public.fiscal_company_profiles.city, public.fiscal_company_profiles.city_ibge_code, public.fiscal_company_profiles.client_id, public.fiscal_company_profiles.cnpj, public.fiscal_company_profiles.created_at, public.fiscal_company_profiles.created_by, public.fiscal_company_profiles.crt, public.fiscal_company_profiles.default_environment, public.fiscal_company_profiles.default_final_consumer, public.fiscal_company_profiles.default_nfe_series, public.fiscal_company_profiles.fiscal_notes, public.fiscal_company_profiles.icms_taxpayer_indicator, public.fiscal_company_profiles.id, public.fiscal_company_profiles.main_cnae, public.fiscal_company_profiles.municipal_registration, public.fiscal_company_profiles.organization_id, public.fiscal_company_profiles.pis_cofins_regime, public.fiscal_company_profiles.secondary_cnaes, public.fiscal_company_profiles.state_registration, public.fiscal_company_profiles.state_uf, public.fiscal_company_profiles.tax_regime, public.fiscal_company_profiles.updated_at, public.fiscal_company_profiles.updated_by, public.fiscal_import_job_rows.action, public.fiscal_import_job_rows.client_id, public.fiscal_import_job_rows.created_at, public.fiscal_import_job_rows.created_record_id, public.fiscal_import_job_rows.external_key, public.fiscal_import_job_rows.id, public.fiscal_import_job_rows.import_job_id, public.fiscal_import_job_rows.normalized_data, public.fiscal_import_job_rows.organization_id, public.fiscal_import_job_rows.original_data, public.fiscal_import_job_rows.row_number, public.fiscal_import_job_rows.status, public.fiscal_import_job_rows.validation_errors, public.fiscal_import_job_rows.validation_warnings, public.fiscal_import_jobs.client_id, public.fiscal_import_jobs.created_at, public.fiscal_import_jobs.created_by, public.fiscal_import_jobs.error_message, public.fiscal_import_jobs.error_rows, public.fiscal_import_jobs.file_hash, public.fiscal_import_jobs.file_name, public.fiscal_import_jobs.file_size, public.fiscal_import_jobs.file_type, public.fiscal_import_jobs.finished_at, public.fiscal_import_jobs.id, public.fiscal_import_jobs.ignored_rows, public.fiscal_import_jobs.import_mode, public.fiscal_import_jobs.inserted_rows, public.fiscal_import_jobs.metadata, public.fiscal_import_jobs.module, public.fiscal_import_jobs.organization_id, public.fiscal_import_jobs.started_at, public.fiscal_import_jobs.status, public.fiscal_import_jobs.template_version, public.fiscal_import_jobs.total_rows, public.fiscal_import_jobs.unchanged_rows, public.fiscal_import_jobs.updated_rows, public.fiscal_import_jobs.valid_rows, public.fiscal_import_jobs.warning_rows, public.fiscal_import_mapping_templates.active, public.fiscal_import_mapping_templates.client_id, public.fiscal_import_mapping_templates.column_mapping, public.fiscal_import_mapping_templates.created_at, public.fiscal_import_mapping_templates.created_by, public.fiscal_import_mapping_templates.default_values, public.fiscal_import_mapping_templates.header_row, public.fiscal_import_mapping_templates.id, public.fiscal_import_mapping_templates.module, public.fiscal_import_mapping_templates.organization_id, public.fiscal_import_mapping_templates.sheet_name, public.fiscal_import_mapping_templates.source_system, public.fiscal_import_mapping_templates.template_name, public.fiscal_import_mapping_templates.transformations, public.fiscal_import_mapping_templates.updated_at, public.fiscal_import_mapping_templates.updated_by, public.fiscal_operation_types.active, public.fiscal_operation_types.client_id, public.fiscal_operation_types.code, public.fiscal_operation_types.created_at, public.fiscal_operation_types.created_by, public.fiscal_operation_types.description, public.fiscal_operation_types.direction, public.fiscal_operation_types.id, public.fiscal_operation_types.name, public.fiscal_operation_types.nfe_purpose, public.fiscal_operation_types.organization_id, public.fiscal_operation_types.updated_at, public.fiscal_operation_types.updated_by, public.fiscal_product_group_items.client_id, public.fiscal_product_group_items.created_at, public.fiscal_product_group_items.created_by, public.fiscal_product_group_items.group_id, public.fiscal_product_group_items.id, public.fiscal_product_group_items.organization_id, public.fiscal_product_group_items.product_id, public.fiscal_product_groups.active, public.fiscal_product_groups.client_id, public.fiscal_product_groups.code, public.fiscal_product_groups.created_at, public.fiscal_product_groups.created_by, public.fiscal_product_groups.description, public.fiscal_product_groups.id, public.fiscal_product_groups.name, public.fiscal_product_groups.organization_id, public.fiscal_product_groups.updated_at, public.fiscal_product_groups.updated_by, public.fiscal_products.active, public.fiscal_products.cest, public.fiscal_products.client_id, public.fiscal_products.cofins_cst, public.fiscal_products.cofins_rate, public.fiscal_products.commercial_unit, public.fiscal_products.created_at, public.fiscal_products.created_by, public.fiscal_products.default_cfop_in, public.fiscal_products.default_cfop_out, public.fiscal_products.description…3441 tokens truncated…nt_name, public.nfe_dfe_documents.schema_name, public.nfe_dfe_documents.summary_data, public.nfe_dfe_documents.total_value, public.nfe_dfe_documents.updated_at, public.nfe_dfe_documents.xml_hash, public.nfe_dfe_documents.xml_storage_path, public.nfe_dfe_events.access_key, public.nfe_dfe_events.client_id, public.nfe_dfe_events.created_at, public.nfe_dfe_events.created_by, public.nfe_dfe_events.document_id, public.nfe_dfe_events.event_date, public.nfe_dfe_events.event_type, public.nfe_dfe_events.id, public.nfe_dfe_events.organization_id, public.nfe_dfe_events.private_xml_storage_path, public.nfe_dfe_events.protocol_number, public.nfe_dfe_events.request_xml_hash, public.nfe_dfe_events.response_xml_hash, public.nfe_dfe_events.sequence, public.nfe_dfe_events.status_code, public.nfe_dfe_events.status_message, public.nfe_dfe_sync_logs.certificate_id, public.nfe_dfe_sync_logs.client_id, public.nfe_dfe_sync_logs.duration_ms, public.nfe_dfe_sync_logs.end_nsu, public.nfe_dfe_sync_logs.environment, public.nfe_dfe_sync_logs.error_message, public.nfe_dfe_sync_logs.finished_at, public.nfe_dfe_sync_logs.id, public.nfe_dfe_sync_logs.ignored_count, public.nfe_dfe_sync_logs.inserted_count, public.nfe_dfe_sync_logs.max_nsu, public.nfe_dfe_sync_logs.organization_id, public.nfe_dfe_sync_logs.received_count, public.nfe_dfe_sync_logs.sefaz_status_code, public.nfe_dfe_sync_logs.sefaz_status_message, public.nfe_dfe_sync_logs.start_nsu, public.nfe_dfe_sync_logs.started_at, public.nfe_dfe_sync_logs.triggered_by, public.nfe_dfe_sync_logs.updated_count, public.nfe_dfe_sync_states.certificate_id, public.nfe_dfe_sync_states.client_id, public.nfe_dfe_sync_states.cnpj, public.nfe_dfe_sync_states.consecutive_errors, public.nfe_dfe_sync_states.created_at, public.nfe_dfe_sync_states.environment, public.nfe_dfe_sync_states.id, public.nfe_dfe_sync_states.last_nsu, public.nfe_dfe_sync_states.last_status_code, public.nfe_dfe_sync_states.last_status_message, public.nfe_dfe_sync_states.last_sync_at, public.nfe_dfe_sync_states.lock_token, public.nfe_dfe_sync_states.locked_at, public.nfe_dfe_sync_states.max_nsu, public.nfe_dfe_sync_states.next_allowed_sync_at, public.nfe_dfe_sync_states.organization_id, public.nfe_dfe_sync_states.status, public.nfe_dfe_sync_states.updated_at
- Colunas adicionadas: public.nfe_dfe_access_logs.access_key, public.nfe_dfe_access_logs.action, public.nfe_dfe_access_logs.client_id, public.nfe_dfe_access_logs.created_at, public.nfe_dfe_access_logs.created_by, public.nfe_dfe_access_logs.document_id, public.nfe_dfe_access_logs.organization_id, public.nfe_dfe_documents.access_key, public.nfe_dfe_documents.active, public.nfe_dfe_documents.authorization_date, public.nfe_dfe_documents.certificate_id, public.nfe_dfe_documents.client_id, public.nfe_dfe_documents.created_at, public.nfe_dfe_documents.direction, public.nfe_dfe_documents.document_type, public.nfe_dfe_documents.has_full_xml, public.nfe_dfe_documents.issue_date, public.nfe_dfe_documents.issuer_cnpj, public.nfe_dfe_documents.issuer_name, public.nfe_dfe_documents.manifestation_status, public.nfe_dfe_documents.nfe_status, public.nfe_dfe_documents.nsu, public.nfe_dfe_documents.organization_id, public.nfe_dfe_documents.recipient_cnpj, public.nfe_dfe_documents.recipient_name, public.nfe_dfe_documents.schema_name, public.nfe_dfe_documents.summary_data, public.nfe_dfe_documents.total_value, public.nfe_dfe_documents.updated_at, public.nfe_dfe_documents.xml_hash, public.nfe_dfe_documents.xml_storage_path, public.nfe_dfe_events.access_key, public.nfe_dfe_events.client_id, public.nfe_dfe_events.created_at, public.nfe_dfe_events.created_by, public.nfe_dfe_events.document_id, public.nfe_dfe_events.event_date, public.nfe_dfe_events.event_type, public.nfe_dfe_events.organization_id, public.nfe_dfe_events.private_xml_storage_path, public.nfe_dfe_events.protocol_number, public.nfe_dfe_events.request_xml_hash, public.nfe_dfe_events.response_xml_hash, public.nfe_dfe_events.sequence, public.nfe_dfe_events.status_code, public.nfe_dfe_events.status_message, public.nfe_dfe_sync_logs.certificate_id, public.nfe_dfe_sync_logs.client_id, public.nfe_dfe_sync_logs.duration_ms, public.nfe_dfe_sync_logs.end_nsu, public.nfe_dfe_sync_logs.environment, public.nfe_dfe_sync_logs.error_message, public.nfe_dfe_sync_logs.finished_at, public.nfe_dfe_sync_logs.ignored_count, public.nfe_dfe_sync_logs.inserted_count, public.nfe_dfe_sync_logs.max_nsu, public.nfe_dfe_sync_logs.organization_id, public.nfe_dfe_sync_logs.received_count, public.nfe_dfe_sync_logs.sefaz_status_code, public.nfe_dfe_sync_logs.sefaz_status_message, public.nfe_dfe_sync_logs.start_nsu, public.nfe_dfe_sync_logs.started_at, public.nfe_dfe_sync_logs.triggered_by, public.nfe_dfe_sync_logs.updated_count, public.nfe_dfe_sync_states.certificate_id, public.nfe_dfe_sync_states.client_id, public.nfe_dfe_sync_states.cnpj, public.nfe_dfe_sync_states.consecutive_errors, public.nfe_dfe_sync_states.created_at, public.nfe_dfe_sync_states.environment, public.nfe_dfe_sync_states.last_nsu, public.nfe_dfe_sync_states.last_status_code, public.nfe_dfe_sync_states.last_status_message, public.nfe_dfe_sync_states.last_sync_at, public.nfe_dfe_sync_states.lock_token, public.nfe_dfe_sync_states.locked_at, public.nfe_dfe_sync_states.max_nsu, public.nfe_dfe_sync_states.next_allowed_sync_at, public.nfe_dfe_sync_states.organization_id, public.nfe_dfe_sync_states.status, public.nfe_dfe_sync_states.updated_at
- Constraints nomeadas: nfe_dfe_documents_direction_check, nfe_dfe_sync_states_environment_check, nfe_dfe_sync_states_status_check
- Funções/RPCs: public.touch_nfe_dfe_updated_at
- Triggers: touch_nfe_dfe_documents_updated_at, touch_nfe_dfe_sync_states_updated_at
- Policies: nfe_dfe_access_logs insert org members, nfe_dfe_access_logs select org members, nfe_dfe_documents insert org members, nfe_dfe_documents select org members, nfe_dfe_documents update org members, nfe_dfe_events insert org members, nfe_dfe_events select org members, nfe_dfe_sync_logs insert org members, nfe_dfe_sync_logs select org members, nfe_dfe_sync_states insert org members, nfe_dfe_sync_states select org members, nfe_dfe_sync_states update org members
- Índices esperados: nfe_dfe_documents_filters_idx, nfe_dfe_documents_manifestation_idx, nfe_dfe_documents_unique_access_schema_idx, nfe_dfe_documents_unique_nsu_schema_idx, nfe_dfe_documents_xml_hash_idx, nfe_dfe_events_unique_idx, nfe_dfe_sync_logs_org_client_idx, nfe_dfe_sync_states_org_client_idx, nfe_dfe_sync_states_unique_scope_idx
- Índices removidos: —
- Buckets: nfe-dfe-xml
- Papéis citados em GRANT/REVOKE: —

### 27. `20260611_fiscal_gate_audit_conflicts.sql`

- Relações/colunas: fiscal_rule_conflicts (conflict_key/status/resolução), fiscal_audit_logs (entity/action/snapshots/actor/correlation) e nfe_documents (gate/review fiscal).
- Funções/RPCs: fiscal_can_manage_org, fiscal_profile_requires_review, fiscal_rule_requires_review, log_fiscal_table_change, approve/reject_fiscal_profile e approve/reject_fiscal_rule.
- Triggers/índices: 2 review triggers, 4 audit triggers; fiscal_rule_conflicts_pending_key_idx, fiscal_rule_conflicts_status_idx e fiscal_audit_logs_entity_idx.

### 28. `20260613_sefaz_dfe_distribution.sql`

- Relações/colunas: nfe_dfe_sync_states (escopo, NSU, status/erro); nfe_dfe_documents (identidade NSU/access key/schema/direction, participantes, datas/valores/status, manifestação, XML/storage/hash); nfe_dfe_events (evento/protocolo/status/payload); nfe_dfe_sync_logs (operação/status/contadores/erro/duração); nfe_dfe_access_logs (documento/usuário/ação).
- Objetos: 9 índices; touch_nfe_dfe_updated_at e 2 triggers; 12 policies com RLS; bucket nfe-dfe-xml e policies de storage; grants para authenticated/service_role/postgres.

### 29. `20260613_sefaz_dfe_distribution_compatibility.sql`

- Alvo: as mesmas cinco tabelas e famílias de colunas da migration 28, com adições/normalização de colunas antigas, nulabilidade, checks de environment/status/direction, PKs/FKs e os mesmos índices quando seguros.
- Objetos: 4 helpers temporários de compatibilidade (não persistentes), touch_nfe_dfe_updated_at, 2 triggers, 12 policies, RLS, bucket nfe-dfe-xml, policies de storage e grants.

### 30. `20260616_accounting_integrations.sql`

- Relações criadas/alteradas: public.accounting_audit_logs, public.accounting_documents, public.accounting_import_batches, public.accounting_import_errors, public.accounting_import_templates, public.accounting_integration_clients, public.accounting_integrations, public.accounting_obligations, public.accounting_payroll_records, public.accounting_statements, public.accounting_sync_errors, public.accounting_sync_runs, public.accounting_tax_records
- Colunas criadas: public.accounting_audit_logs.action, public.accounting_audit_logs.client_id, public.accounting_audit_logs.correlation_id, public.accounting_audit_logs.created_at, public.accounting_audit_logs.created_by, public.accounting_audit_logs.entity_id, public.accounting_audit_logs.entity_type, public.accounting_audit_logs.id, public.accounting_audit_logs.integration_id, public.accounting_audit_logs.metadata, public.accounting_audit_logs.new_data, public.accounting_audit_logs.old_data, public.accounting_audit_logs.organization_id, public.accounting_audit_logs.origin, public.accounting_audit_logs.reason, public.accounting_documents.client_id, public.accounting_documents.competence, public.accounting_documents.created_at, public.accounting_documents.created_by, public.accounting_documents.deleted_at, public.accounting_documents.document_date, public.accounting_documents.document_type, public.accounting_documents.downloaded_at, public.accounting_documents.due_date, public.accounting_documents.external_id, public.accounting_documents.filename, public.accounting_documents.id, public.accounting_documents.idempotency_key, public.accounting_documents.imported_at, public.accounting_documents.integration_id, public.accounting_documents.metadata, public.accounting_documents.mime_type, public.accounting_documents.organization_id, public.accounting_documents.provider, public.accounting_documents.status, public.accounting_documents.storage_path, public.accounting_documents.updated_at, public.accounting_documents.updated_by, public.accounting_documents.viewed_at, public.accounting_import_batches.client_id, public.accounting_import_batches.column_mapping, public.accounting_import_batches.competence, public.accounting_import_batches.confirmed_at, public.accounting_import_batches.confirmed_by, public.accounting_import_batches.created_at, public.accounting_import_batches.created_by, public.accounting_import_batches.created_rows, public.accounting_import_batches.duplicate_rows, public.accounting_import_batches.file_format, public.accounting_import_batches.file_hash, public.accounting_import_batches.file_name, public.accounting_import_batches.id, public.accounting_import_batches.integration_id, public.accounting_import_batches.invalid_rows, public.accounting_import_batches.metadata, public.accounting_import_batches.organization_id, public.accounting_import_batches.preview_data, public.accounting_import_batches.provider, public.accounting_import_batches.record_type, public.accounting_import_batches.skipped_rows, public.accounting_import_batches.status, public.accounting_import_batches.template_id, public.accounting_import_batches.total_rows, public.accounting_import_batches.updated_at, public.accounting_import_batches.updated_rows, public.accounting_import_batches.valid_rows, public.accounting_import_errors.batch_id, public.accounting_import_errors.created_at, public.accounting_import_errors.expected_fix, public.accounting_import_errors.field_name, public.accounting_import_errors.field_value, public.accounting_import_errors.id, public.accounting_import_errors.organization_id, public.accounting_import_errors.reason, public.accounting_import_errors.row_number, public.accounting_import_errors.severity, public.accounting_import_templates.active, public.accounting_import_templates.column_mapping, public.accounting_import_templates.created_at, public.accounting_import_templates.created_by, public.accounting_import_templates.delimiter, public.accounting_import_templates.file_format, public.accounting_import_templates.id, public.accounting_import_templates.name, public.accounting_import_templates.organization_id, public.accounting_import_templates.provider, public.accounting_import_templates.record_type, public.accounting_import_templates.required_fields, public.accounting_import_templates.sample_file_path, public.accounting_import_templates.updated_at, public.accounting_import_templates.updated_by, public.accounting_integration_clients.client_id, public.accounting_integration_clients.created_at, public.accounting_integration_clients.deleted_at, public.accounting_integration_clients.external_cnpj, public.accounting_integration_clients.external_code, public.accounting_integration_clients.external_company_id, public.accounting_integration_clients.external_company_name, public.accounting_integration_clients.id, public.accounting_integration_clients.integration_id, public.accounting_integration_clients.linked_at, public.accounting_integration_clients.linked_by, public.accounting_integration_clients.metadata, public.accounting_integration_clients.organization_id, public.accounting_integration_clients.status, public.accounting_integration_clients.updated_at, public.accounting_integrations.active, public.accounting_integrations.automatic_sync, public.accounting_integrations.base_url, public.accounting_integrations.connection_type, public.accounting_integrations.created_at, public.accounting_integrations.created_by, public.accounting_integrations.credentials_reference, public.accounting_integrations.deleted_at, public.accounting_integrations.environment, public.accounting_integrations.id, public.accounting_integrations.last_sync_at, public.accounting_integrations.name, public.accounting_integrations.next_sync_at, public.accounting_integrations.organization_id, public.accounting_integrations.provider, public.accounting_integrations.settings, public.accounting_integrations.status, public.accounting_integrations.sync_frequency, public.accounting_integrations.updated_at, public.accounting_integrations.updated_by, public.accounting_obligations.client_id, public.accounting_obligations.competence, public.accounting_obligations.created_at, public.accounting_obligations.created_by, public.accounting_obligations.deleted_at, public.accounting_obligations.delivery_date, public.accounting_obligations.document_id, public.accounting_obligations.due_date, public.accounting_obligations.external_id, public.accounting_obligations.id, public.accounting_obligations.idempotency_key, public.accounting_obligations.integration_id, public.accounting_obligations.metadata, public.accounting_obligations.obligation_type, public.accounting_obligations.organization_id, public.accounting_obligations.protocol, public.accounting_obligations.provider, public.accounting_obligations.responsible_user_id, public.accounting_obligations.status, public.accounting_obligations.updated_at, public.accounting_obligations.updated_by, public.accounting_payroll_records.client_id, public.accounting_payroll_records.competence, public.accounting_payroll_records.created_at, public.accounting_payroll_records.created_by, public.accounting_payroll_records.deleted_at, public.accounting_payroll_records.document_id, public.accounting_payroll_records.employee_count, public.accounting_payroll_records.external_id, public.accounting_payroll_records.gross_amount, public.accounting_payroll_records.id, public.accounting_payroll_records.idempotency_key, public.accounting_payroll_records.integration_id, public.accounting_payroll_records.metadata, public.accounting_payroll_records.net_amount, public.accounting_payroll_records.organization_id, public.accounting_payroll_records.provider, public.accounting_payroll_records.status, public.accounting_payroll_records.taxes_amount, public.accounting_payroll_records.updated_at, public.accounting_payroll_records.updated_by, public.accounting_statements.client_id, public.accounting_statements.competence, public.accounting_statements.created_at, public.accounting_statements.created_by, public.accounting_statements.data, public.accounting_statements.deleted_at, public.accounting_statements.document_id, public.accounting_statements.end_date, public.accounting_statements.external_id, public.accounting_statements.id, public.accounting_statements.idempotency_key, public.accounting_statements.imported_at, public.accounting_statements.integration_id, public.accounting_statements.metadata, public.accounting_statements.organization_id, public.accounting_statements.provider, public.accounting_statements.start_date, public.accounting_statements.statement_type, public.accounting_statements.updated_at, public.accounting_statements.updated_by, public.accounting_sync_errors.attempt, public.accounting_sync_errors.client_id, public.accounting_sync_errors.correlation_id, public.accounting_sync_errors.created_at, public.accounting_sync_errors.endpoint, public.accounting_sync_errors.error_code, public.accounting_sync_errors.http_status, public.accounting_sync_errors.id, public.accounting_sync_errors.integration_id, public.accounting_sync_errors.message, public.accounting_sync_errors.metadata, public.accounting_sync_errors.operation, public.accounting_sync_errors.organization_id, public.accounting_sync_errors.retry_reason, public.accounting_sync_errors.sync_run_id, public.accounting_sync_runs.client_id, public.accounting_sync_runs.correlation_id, public.accounting_sync_runs.created_at, public.accounting_sync_runs.created_count, public.accounting_sync_runs.duplicate_count, public.accounting_sync_runs.error_count, public.accounting_sync_runs.finished_at, public.accounting_sync_runs.id, public.accounting_sync_runs.ignored_count, public.accounting_sync_runs.initiated_by, public.accounting_sync_runs.integration_id, public.accounting_sync_runs.message, public.accounting_sync_runs.metadata, public.accounting_sync_runs.organization_id, public.accounting_sync_runs.provider, public.accounting_sync_runs.received_count, public.accounting_sync_runs.started_at, public.accounting_sync_runs.status, public.accounting_sync_runs.sync_type, public.accounting_sync_runs.updated_count, public.accounting_tax_records.amount, public.accounting_tax_records.barcode, public.accounting_tax_records.calculation_date, public.accounting_tax_records.client_id, public.accounting_tax_records.competence, public.accounting_tax_records.created_at, public.accounting_tax_records.created_by, public.accounting_tax_records.deleted_at, public.accounting_tax_records.description, public.accounting_tax_records.document_url, public.accounting_tax_records.due_date, public.accounting_tax_records.external_id, public.accounting_tax_records.external_updated_at, public.accounting_tax_records.id, public.accounting_tax_records.idempotency_key, public.accounting_tax_records.imported_at, public.accounting_tax_records.integration_id, public.accounting_tax_records.metadata, public.accounting_tax_records.organization_id, public.accounting_tax_records.pix_code, public.accounting_tax_records.provider, public.accounting_tax_records.source, public.accounting_tax_records.status, public.accounting_tax_records.tax_type, public.accounting_tax_records.updated_at, public.accounting_tax_records.updated_by
- Colunas adicionadas: —
- Constraints nomeadas: accounting_documents_status_check, accounting_import_batches_record_type_check, accounting_import_batches_status_check, accounting_import_errors_severity_check, accounting_import_templates_format_check, accounting_import_templates_record_type_check, accounting_integration_clients_status_check, accounting_integrations_connection_type_check, accounting_integrations_environment_check, accounting_integrations_provider_check, accounting_integrations_status_check, accounting_obligations_status_check, accounting_sync_runs_status_check, accounting_tax_records_status_check
- Funções/RPCs: public.accounting_can_access_org, public.accounting_touch_updated_at, public.log_accounting_table_change
- Triggers: —
- Policies: accounting_import_templates org or global
- Índices esperados: accounting_audit_logs_entity_idx, accounting_audit_logs_org_idx, accounting_documents_external_idx, accounting_documents_idempotency_idx, accounting_documents_lookup_idx, accounting_import_batches_file_hash_idx, accounting_import_batches_org_idx, accounting_import_errors_batch_idx, accounting_import_templates_unique_idx, accounting_integration_clients_external_idx, accounting_integration_clients_org_client_idx, accounting_integration_clients_unique_client_idx, accounting_integrations_next_sync_idx, accounting_integrations_org_name_idx, accounting_integrations_org_provider_idx, accounting_obligations_due_idx, accounting_obligations_idempotency_idx, accounting_obligations_lookup_idx, accounting_payroll_records_idempotency_idx, accounting_payroll_records_lookup_idx, accounting_statements_idempotency_idx, accounting_statements_lookup_idx, accounting_sync_errors_org_idx, accounting_sync_errors_run_idx, accounting_sync_runs_client_idx, accounting_sync_runs_correlation_idx, accounting_sync_runs_integration_idx, accounting_sync_runs_org_idx, accounting_tax_records_due_idx, accounting_tax_records_external_idx, accounting_tax_records_idempotency_idx, accounting_tax_records_lookup_idx
- Índices removidos: —
- Buckets: —
- Papéis citados em GRANT/REVOKE: —

### 31. `20260616_duplicate_prevention_serpro_revenue.sql`

- Relações criadas/alteradas: public.serpro_documents, public.serpro_operation_locks, public.serpro_requests, public.serpro_wallet_transactions
- Colunas criadas: public.serpro_operation_locks.client_id, public.serpro_operation_locks.competence, public.serpro_operation_locks.created_at, public.serpro_operation_locks.environment, public.serpro_operation_locks.id, public.serpro_operation_locks.lock_key, public.serpro_operation_locks.locked_until, public.serpro_operation_locks.organization_id, public.serpro_operation_locks.request_id, public.serpro_operation_locks.request_payload_hash, public.serpro_operation_locks.service_id, public.serpro_operation_locks.status, public.serpro_operation_locks.updated_at
- Colunas adicionadas: public.serpro_documents.document_hash, public.serpro_documents.external_id, public.serpro_documents.external_updated_at, public.serpro_documents.logical_key, public.serpro_requests.idempotency_key, public.serpro_requests.locked_until, public.serpro_requests.request_payload_hash, public.serpro_requests.result_valid_until, public.serpro_requests.retry_of_request_id, public.serpro_wallet_transactions.captured_from_transaction_id, public.serpro_wallet_transactions.idempotency_key
- Constraints nomeadas: —
- Funções/RPCs: —
- Triggers: —
- Policies: serpro_operation_locks_access
- Índices esperados: serpro_documents_competency_idx, serpro_documents_document_hash_unique_idx, serpro_documents_external_id_unique_idx, serpro_documents_hash_lookup_idx, serpro_documents_logical_key_unique_idx, serpro_documents_protocol_unique_idx, serpro_operation_locks_active_key_unique_idx, serpro_operation_locks_scope_idx, serpro_requests_active_payload_unique_idx, serpro_requests_correlation_unique_idx, serpro_requests_idempotency_unique_idx, serpro_requests_lookup_idx, serpro_wallet_transactions_idempotency_unique_idx, serpro_wallet_transactions_once_per_request_type_idx
- Índices removidos: —
- Buckets: —
- Papéis citados em GRANT/REVOKE: —

### 32. `20260616_manual_revenue_import.sql`

- Relações criadas/alteradas: public.manual_revenue_import_batches, public.manual_revenue_import_items, public.serpro_document_access_events, public.serpro_documents, public.serpro_organization_settings
- Colunas criadas: public.manual_revenue_import_batches.access_mode, public.manual_revenue_import_batches.confirmed_at, public.manual_revenue_import_batches.confirmed_by, public.manual_revenue_import_batches.created_at, public.manual_revenue_import_batches.created_by, public.manual_revenue_import_batches.duplicate_count, public.manual_revenue_import_batches.error_count, public.manual_revenue_import_batches.extracted_file_count, public.manual_revenue_import_batches.id, public.manual_revenue_import_batches.ignored_count, public.manual_revenue_import_batches.imported_count, public.manual_revenue_import_batches.organization_id, public.manual_revenue_import_batches.original_file_count, public.manual_revenue_import_batches.provider, public.manual_revenue_import_batches.source, public.manual_revenue_import_batches.status, public.manual_revenue_import_batches.updated_at, public.manual_revenue_import_items.action_required, public.manual_revenue_import_items.amount, public.manual_revenue_import_items.batch_id, public.manual_revenue_import_items.certificate_valid_until, public.manual_revenue_import_items.client_id, public.manual_revenue_import_items.company_name, public.manual_revenue_import_items.competency, public.manual_revenue_import_items.created_at, public.manual_revenue_import_items.document_id, public.manual_revenue_import_items.document_status, public.manual_revenue_import_items.document_type, public.manual_revenue_import_items.due_date, public.manual_revenue_import_items.duplicate_of_document_id, public.manual_revenue_import_items.error_message, public.manual_revenue_import_items.file_hash, public.manual_revenue_import_items.file_size, public.manual_revenue_import_items.id, public.manual_revenue_import_items.import_status, public.manual_revenue_import_items.issued_at, public.manual_revenue_import_items.match_status, public.manual_revenue_import_items.metadata, public.manual_revenue_import_items.mime_type, public.manual_revenue_import_items.organization_id, public.manual_revenue_import_items.original_file_name, public.manual_revenue_import_items.period_label, public.manual_revenue_import_items.protocol_number, public.manual_revenue_import_items.receipt_number, public.manual_revenue_import_items.revenue_code, public.manual_revenue_import_items.safe_file_name, public.manual_revenue_import_items.service_name, public.manual_revenue_import_items.storage_bucket, public.manual_revenue_import_items.storage_path, public.manual_revenue_import_items.tax_id, public.manual_revenue_import_items.updated_at, public.serpro_document_access_events.actor_user_id, public.serpro_document_access_events.client_id, public.serpro_document_access_events.created_at, public.serpro_document_access_events.document_id, public.serpro_document_access_events.event_type, public.serpro_document_access_events.id, public.serpro_document_access_events.metadata, public.serpro_document_access_events.organization_id
- Colunas adicionadas: public.serpro_documents.access_mode, public.serpro_documents.amount, public.serpro_documents.certificate_valid_until, public.serpro_documents.company_name, public.serpro_documents.competency, public.serpro_documents.document_status, public.serpro_documents.due_date, public.serpro_documents.file_hash, public.serpro_documents.import_batch_id, public.serpro_documents.issued_at, public.serpro_documents.original_file_name, public.serpro_documents.period_label, public.serpro_documents.protocol_number, public.serpro_documents.provider, public.serpro_documents.receipt_number, public.serpro_documents.revenue_code, public.serpro_documents.safe_file_name, public.serpro_documents.source, public.serpro_documents.storage_bucket, public.serpro_documents.storage_path, public.serpro_documents.tax_id, public.serpro_documents.uploaded_by, public.serpro_organization_settings.access_mode
- Constraints nomeadas: serpro_documents_access_mode_check, serpro_documents_import_batch_fk, serpro_organization_settings_access_mode_check
- Funções/RPCs: public.manual_revenue_touch_updated_at
- Triggers: manual_revenue_import_batches_touch_updated_at, manual_revenue_import_items_touch_updated_at
- Policies: manual_revenue_batches_access, manual_revenue_items_access, revenue_documents_storage_read, serpro_document_access_events_access
- Índices esperados: serpro_documents_org_hash_unique
- Índices removidos: —
- Buckets: revenue-documents
- Papéis citados em GRANT/REVOKE: —

### 33. `20260616_serpro_dual_contract_mode.sql`

- Relações criadas/alteradas: public.serpro_audit_logs, public.serpro_client_authorizations, public.serpro_documents, public.serpro_organization_credentials, public.serpro_organization_services, public.serpro_organization_settings, public.serpro_platform_contracts, public.serpro_platform_credentials, public.serpro_request_attempts, public.serpro_requests, public.serpro_service_catalog, public.serpro_service_pricing, public.serpro_usage_records, public.serpro_wallet_transactions, public.serpro_wallets
- Colunas criadas: public.serpro_audit_logs.actor_user_id, public.serpro_audit_logs.billing_mode, public.serpro_audit_logs.client_id, public.serpro_audit_logs.created_at, public.serpro_audit_logs.entity_id, public.serpro_audit_logs.entity_type, public.serpro_audit_logs.event_type, public.serpro_audit_logs.id, public.serpro_audit_logs.metadata, public.serpro_audit_logs.organization_id, public.serpro_audit_logs.service_id, public.serpro_client_authorizations.authorization_type, public.serpro_client_authorizations.client_id, public.serpro_client_authorizations.created_at, public.serpro_client_authorizations.created_by, public.serpro_client_authorizations.evidence_document_id, public.serpro_client_authorizations.id, public.serpro_client_authorizations.notes, public.serpro_client_authorizations.organization_id, public.serpro_client_authorizations.reference_number, public.serpro_client_authorizations.service_id, public.serpro_client_authorizations.status, public.serpro_client_authorizations.updated_at, public.serpro_client_authorizations.updated_by, public.serpro_client_authorizations.valid_from, public.serpro_client_authorizations.valid_until, public.serpro_documents.client_id, public.serpro_documents.created_at, public.serpro_documents.document_key, public.serpro_documents.document_type, public.serpro_documents.file_data, public.serpro_documents.file_name, public.serpro_documents.id, public.serpro_documents.metadata, public.serpro_documents.mime_type, public.serpro_documents.organization_id, public.serpro_documents.request_id, public.serpro_documents.service_id, public.serpro_organization_credentials.certificate_id, public.serpro_organization_credentials.consumer_key, public.serpro_organization_credentials.consumer_secret_configured, public.serpro_organization_credentials.consumer_secret_fingerprint, public.serpro_organization_credentials.consumer_secret_reference, public.serpro_organization_credentials.contract_cnpj, public.serpro_organization_credentials.created_at, public.serpro_organization_credentials.created_by, public.serpro_organization_credentials.environment, public.serpro_organization_credentials.id, public.serpro_organization_credentials.last_test_message, public.serpro_organization_credentials.last_test_status, public.serpro_organization_credentials.last_tested_at, public.serpro_organization_credentials.organization_id, public.serpro_organization_credentials.status, public.serpro_organization_credentials.updated_at, public.serpro_organization_credentials.updated_by, public.serpro_organization_services.billing_mode_override, public.serpro_organization_services.created_at, public.serpro_organization_services.created_by, public.serpro_organization_services.custom_sale_price, public.serpro_organization_services.enabled, public.serpro_organization_services.exempt, public.serpro_organization_services.monthly_limit, public.serpro_organization_services.organization_id, public.serpro_organization_services.service_id, public.serpro_organization_services.updated_at, public.serpro_organization_services.updated_by, public.serpro_organization_settings.allow_managed_fallback, public.serpro_organization_settings.billing_mode, public.serpro_organization_settings.created_at, public.serpro_organization_settings.created_by, public.serpro_organization_settings.daily_request_limit, public.serpro_organization_settings.direct_mode_enabled, public.serpro_organization_settings.environment, public.serpro_organization_settings.managed_mode_enabled, public.serpro_organization_settings.monthly_credit_limit, public.serpro_organization_settings.notes, public.serpro_organization_settings.notification_email, public.serpro_organization_settings.organization_id, public.serpro_organization_settings.status, public.serpro_organization_settings.updated_at, public.serpro_organization_settings.updated_by, public.serpro_platform_contracts.allow_managed_mode, public.serpro_platform_contracts.contract_cnpj, public.serpro_platform_contracts.created_at, public.serpro_platform_contracts.created_by, public.serpro_platform_contracts.environment, public.serpro_platform_contracts.id, public.serpro_platform_contracts.name, public.serpro_platform_contracts.notes, public.serpro_platform_contracts.status, public.serpro_platform_contracts.updated_at, public.serpro_platform_contracts.updated_by, public.serpro_platform_credentials.certificate_id, public.serpro_platform_credentials.consumer_key, public.serpro_platform_credentials.consumer_secret_configured, public.serpro_platform_credentials.consumer_secret_fingerprint, public.serpro_platform_credentials.consumer_secret_reference, public.serpro_platform_credentials.contract_id, public.serpro_platform_credentials.created_at, public.serpro_platform_credentials.created_by, public.serpro_platform_credentials.environment, public.serpro_platform_credentials.id, public.serpro_platform_credentials.last_test_message, public.serpro_platform_credentials.last_test_status, public.serpro_platform_credentials.last_tested_at, public.serpro_platform_credentials.status, public.serpro_platform_credentials.updated_at, public.serpro_platform_credentials.updated_by, public.serpro_request_attempts.attempt_number, public.serpro_request_attempts.created_at, public.serpro_request_attempts.duration_ms, public.serpro_request_attempts.endpoint, public.serpro_request_attempts.http_status, public.serpro_request_attempts.id, public.serpro_request_attempts.provider_message, public.serpro_request_attempts.provider_status, public.serpro_request_attempts.request_id, public.serpro_requests.authorization_id, public.serpro_requests.billing_mode, public.serpro_requests.certificate_id, public.serpro_requests.client_id, public.serpro_requests.cnpj, public.serpro_requests.correlation_id, public.serpro_requests.cost_amount, public.serpro_requests.created_at, public.serpro_requests.created_by, public.serpro_requests.endpoint, public.serpro_requests.environment, public.serpro_requests.finished_at, public.serpro_requests.http_status, public.serpro_requests.id, public.serpro_requests.margin_amount, public.serpro_requests.method, public.serpro_requests.organization_id, public.serpro_requests.provider_message, public.serpro_requests.provider_status, public.serpro_requests.request_reference, public.serpro_requests.sale_amount, public.serpro_requests.service_id, public.serpro_requests.started_at, public.serpro_requests.status, public.serpro_service_catalog.category, public.serpro_service_catalog.created_at, public.serpro_service_catalog.description, public.serpro_service_catalog.id, public.serpro_service_catalog.metadata, public.serpro_service_catalog.name, public.serpro_service_catalog.official_product, public.serpro_service_catalog.requires_authorization, public.serpro_service_catalog.requires_certificate, public.serpro_service_catalog.status, public.serpro_service_catalog.supports_direct_mode, public.serpro_service_catalog.supports_managed_mode, public.serpro_service_catalog.updated_at, public.serpro_service_pricing.active, public.serpro_service_pricing.created_at, public.serpro_service_pricing.created_by, public.serpro_service_pricing.currency, public.serpro_service_pricing.effective_from, public.serpro_service_pricing.effective_to, public.serpro_service_pricing.environment, public.serpro_service_pricing.id, public.serpro_service_pricing.margin_amount, public.serpro_service_pricing.provider_cost, public.serpro_service_pricing.sale_price, public.serpro_service_pricing.service_id, public.serpro_service_pricing.updated_at, public.serpro_service_pricing.updated_by, public.serpro_usage_records.billing_mode, public.serpro_usage_records.client_id, public.serpro_usage_records.created_at, public.serpro_usage_records.environment, public.serpro_usage_records.id, public.serpro_usage_records.margin_amount, public.serpro_usage_records.organization_id, public.serpro_usage_records.provider_cost, public.serpro_usage_records.quantity, public.serpro_usage_records.request_id, public.serpro_usage_records.sale_amount, public.serpro_usage_records.service_id, public.serpro_usage_records.usage_date, public.serpro_wallet_transactions.amount, public.serpro_wallet_transactions.balance_after, public.serpro_wallet_transactions.created_at, public.serpro_wallet_transactions.created_by, public.serpro_wallet_transactions.description, public.serpro_wallet_transactions.id, public.serpro_wallet_transactions.metadata, public.serpro_wallet_transactions.organization_id, public.serpro_wallet_transactions.request_id, public.serpro_wallet_transactions.transaction_type, public.serpro_wallets.auto_recharge_amount, public.serpro_wallets.auto_recharge_enabled, public.serpro_wallets.auto_recharge_threshold, public.serpro_wallets.balance, public.serpro_wallets.currency, public.serpro_wallets.organization_id, public.serpro_wallets.reserved_balance, public.serpro_wallets.status, public.serpro_wallets.updated_at
- Colunas adicionadas: —
- Constraints nomeadas: serpro_wallet_transactions_request_fk
- Funções/RPCs: public.serpro_can_access_org, public.serpro_is_admin, public.serpro_touch_updated_at
- Triggers: —
- Policies: serpro_audit_logs_access, serpro_audit_logs_insert, serpro_client_authorizations_access, serpro_documents_access, serpro_org_credentials_access, serpro_org_services_access, serpro_org_settings_access, serpro_org_settings_admin_write, serpro_platform_contracts_admin_all, serpro_platform_credentials_admin_all, serpro_request_attempts_access, serpro_requests_access, serpro_service_catalog_admin_write, serpro_service_catalog_read_authenticated, serpro_service_pricing_admin_write, serpro_service_pricing_read_authenticated, serpro_usage_records_access, serpro_wallet_transactions_access, serpro_wallet_transactions_admin_write, serpro_wallets_access, serpro_wallets_admin_write
- Índices esperados: serpro_org_credentials_unique_env, serpro_platform_credentials_unique_contract_env, serpro_service_pricing_unique_active
- Índices removidos: —
- Buckets: —
- Papéis citados em GRANT/REVOKE: —

### 34. `20260616_serpro_least_privilege_grants.sql`

- Relações criadas/alteradas: public.serpro_documents, public.serpro_operation_locks, public.serpro_requests, public.serpro_wallet_transactions
- Colunas criadas: —
- Colunas adicionadas: —
- Constraints nomeadas: —
- Funções/RPCs: —
- Triggers: —
- Policies: —
- Índices esperados: —
- Índices removidos: —
- Buckets: —
- Papéis citados em GRANT/REVOKE: anon, authenticated

### 35. `20260617_dfe_pagination_indexes.sql`

- Relações criadas/alteradas: —
- Colunas criadas: —
- Colunas adicionadas: —
- Constraints nomeadas: —
- Funções/RPCs: —
- Triggers: —
- Policies: —
- Índices esperados: nfe_dfe_documents_active_direction_issue_page_idx, nfe_dfe_documents_active_issuer_page_idx, nfe_dfe_documents_active_manifestation_page_idx, nfe_dfe_documents_active_value_page_idx, nfe_dfe_documents_active_xml_issue_page_idx
- Índices removidos: —
- Buckets: —
- Papéis citados em GRANT/REVOKE: —

### 36. `20260617_dfe_summary_full_xml_upsert.sql`

- Relações criadas/alteradas: —
- Colunas criadas: —
- Colunas adicionadas: —
- Constraints nomeadas: —
- Funções/RPCs: —
- Triggers: —
- Policies: —
- Índices esperados: nfe_dfe_documents_unique_logical_access_key_idx
- Índices removidos: —
- Buckets: —
- Papéis citados em GRANT/REVOKE: —

### 37. `20260621_dfe_logical_identity_indexes.sql`

- Relações criadas/alteradas: —
- Colunas criadas: —
- Colunas adicionadas: —
- Constraints nomeadas: —
- Funções/RPCs: —
- Triggers: —
- Policies: —
- Índices esperados: nfe_dfe_documents_org_client_direction_issue_idx, nfe_dfe_documents_org_client_nsu_idx, nfe_dfe_documents_unique_org_client_access_key_idx
- Índices removidos: public.idx_nfe_dfe_documents_company_chave, public.idx_nfe_dfe_documents_company_nsu, public.nfe_dfe_documents_unique_nsu_schema_idx, public.nfe_dfe_documents_unique_schema_access_key_idx
- Buckets: —
- Papéis citados em GRANT/REVOKE: —

### 38. `20260622_client_portal_access_management.sql`

- Relações criadas/alteradas: public.client_portal_invites, public.client_portal_users
- Colunas criadas: —
- Colunas adicionadas: public.client_portal_users.disabled_at, public.client_portal_users.disabled_by, public.client_portal_users.disabled_reason, public.client_portal_users.removal_reason, public.client_portal_users.removed_at, public.client_portal_users.removed_by
- Constraints nomeadas: client_portal_invites_role_check, client_portal_users_role_check, client_portal_users_status_check
- Funções/RPCs: public.client_portal_role_is_valid, public.client_portal_status_is_valid, public.log_client_portal_management_event, public.record_client_portal_password_reset_request, public.remove_client_portal_user_link, public.set_client_portal_user_status, public.update_client_portal_user_access, public.upsert_client_portal_user
- Triggers: —
- Policies: —
- Índices esperados: client_portal_users_management_idx
- Índices removidos: —
- Buckets: —
- Papéis citados em GRANT/REVOKE: anon, authenticated, service_role, postgres

### 39. `20260622_client_portal_and_accounting_documents.sql`

- Relações criadas/alteradas: public.accounting_documents, public.client_portal_access_logs, public.client_portal_invites, public.client_portal_users
- Colunas criadas: public.client_portal_access_logs.action, public.client_portal_access_logs.client_id, public.client_portal_access_logs.created_at, public.client_portal_access_logs.id, public.client_portal_access_logs.ip_address, public.client_portal_access_logs.metadata, public.client_portal_access_logs.organization_id, public.client_portal_access_logs.portal_user_id, public.client_portal_access_logs.resource_id, public.client_portal_access_logs.resource_type, public.client_portal_access_logs.user_agent, public.client_portal_access_logs.user_id, public.client_portal_invites.accepted_at, public.client_portal_invites.client_id, public.client_portal_invites.created_at, public.client_portal_invites.created_by, public.client_portal_invites.email, public.client_portal_invites.email_normalized, public.client_portal_invites.expires_at, public.client_portal_invites.id, public.client_portal_invites.organization_id, public.client_portal_invites.portal_user_id, public.client_portal_invites.role, public.client_portal_invites.status, public.client_portal_invites.token_hash, public.client_portal_invites.updated_at, public.client_portal_users.activated_at, public.client_portal_users.client_id, public.client_portal_users.created_at, public.client_portal_users.created_by, public.client_portal_users.deleted_at, public.client_portal_users.email, public.client_portal_users.email_normalized, public.client_portal_users.full_name, public.client_portal_users.id, public.client_portal_users.invited_at, public.client_portal_users.last_access_at, public.client_portal_users.organization_id, public.client_portal_users.recovery_requested_at, public.client_portal_users.role, public.client_portal_users.status, public.client_portal_users.updated_at, public.client_portal_users.updated_by, public.client_portal_users.user_id
- Colunas adicionadas: public.accounting_documents.approval_status, public.accounting_documents.approved_at, public.accounting_documents.approved_by, public.accounting_documents.category, public.accounting_documents.checksum_sha256, public.accounting_documents.deleted_by, public.accounting_documents.delivered_at, public.accounting_documents.description, public.accounting_documents.original_file_name, public.accounting_documents.replaced_by_document_id, public.accounting_documents.responsible_user_id, public.accounting_documents.storage_bucket, public.accounting_documents.version_number
- Constraints nomeadas: accounting_documents_approval_status_check, accounting_documents_status_check, client_portal_invites_role_check, client_portal_invites_status_check, client_portal_users_role_check, client_portal_users_status_check
- Funções/RPCs: public.claim_client_portal_access, public.client_portal_can_access, public.client_portal_touch_updated_at, public.log_client_portal_access, public.upsert_client_portal_user
- Triggers: client_portal_invites_updated_at_trigger, client_portal_users_updated_at_trigger
- Policies: accounting documents portal read own client, accounting obligations portal read own client, accounting tax records portal read own client, accounting_documents_storage_delete, accounting_documents_storage_insert, accounting_documents_storage_read, accounting_documents_storage_update, client portal access logs org members read, client portal access logs portal insert, client portal invites org members manage, client portal users org members manage, client portal users own read, nfe documents portal read own client
- Índices esperados: accounting_documents_checksum_idx, accounting_documents_portal_lookup_idx, client_portal_access_logs_client_idx, client_portal_access_logs_user_idx, client_portal_invites_lookup_idx, client_portal_users_client_idx, client_portal_users_email_idx, client_portal_users_user_idx
- Índices removidos: —
- Buckets: accounting-documents
- Papéis citados em GRANT/REVOKE: authenticated, service_role, postgres

### 40. `20260622_dfe_redundant_indexes_cleanup.sql`

- Relações criadas/alteradas: —
- Colunas criadas: —
- Colunas adicionadas: —
- Constraints nomeadas: —
- Funções/RPCs: —
- Triggers: —
- Policies: —
- Índices esperados: —
- Índices removidos: public.nfe_dfe_documents_filters_idx, public.nfe_dfe_documents_unique_access_schema_idx, public.nfe_dfe_documents_unique_logical_access_key_idx
- Buckets: —
- Papéis citados em GRANT/REVOKE: —

### 41. `20260622_obligations_taxes_alerts_regularidade.sql`

- Relações criadas/alteradas: public.accounting_alert_events, public.accounting_alert_settings, public.accounting_obligations, public.accounting_tax_records
- Colunas criadas: public.accounting_alert_events.acknowledged_at, public.accounting_alert_events.acknowledged_by, public.accounting_alert_events.alert_type, public.accounting_alert_events.client_id, public.accounting_alert_events.created_at, public.accounting_alert_events.created_by, public.accounting_alert_events.deleted_at, public.accounting_alert_events.due_date, public.accounting_alert_events.entity_id, public.accounting_alert_events.entity_type, public.accounting_alert_events.id, public.accounting_alert_events.idempotency_key, public.accounting_alert_events.message, public.accounting_alert_events.organization_id, public.accounting_alert_events.severity, public.accounting_alert_events.status, public.accounting_alert_events.title, public.accounting_alert_events.updated_at, public.accounting_alert_settings.active, public.accounting_alert_settings.alert_type, public.accounting_alert_settings.channels, public.accounting_alert_settings.client_id, public.accounting_alert_settings.created_at, public.accounting_alert_settings.created_by, public.accounting_alert_settings.days_before, public.accounting_alert_settings.deleted_at, public.accounting_alert_settings.id, public.accounting_alert_settings.organization_id, public.accounting_alert_settings.updated_at, public.accounting_alert_settings.updated_by
- Colunas adicionadas: public.accounting_obligations.alert_days_before, public.accounting_obligations.cancelled_at, public.accounting_obligations.completed_at, public.accounting_obligations.deleted_by, public.accounting_obligations.guide_document_id, public.accounting_obligations.notes, public.accounting_obligations.period_end, public.accounting_obligations.period_start, public.accounting_obligations.receipt_document_id, public.accounting_obligations.recurrence_type, public.accounting_obligations.recurrence_until, public.accounting_tax_records.alert_days_before, public.accounting_tax_records.deleted_by, public.accounting_tax_records.guide_document_id, public.accounting_tax_records.installment_number, public.accounting_tax_records.installment_total, public.accounting_tax_records.interest_amount, public.accounting_tax_records.notes, public.accounting_tax_records.paid_at, public.accounting_tax_records.penalty_amount, public.accounting_tax_records.principal_amount, public.accounting_tax_records.receipt_document_id, public.accounting_tax_records.total_amount
- Constraints nomeadas: accounting_alert_events_entity_check, accounting_alert_events_severity_check, accounting_alert_events_status_check, accounting_alert_events_type_check, accounting_alert_settings_type_check, accounting_obligations_recurrence_check, accounting_obligations_status_check, accounting_tax_records_status_check
- Funções/RPCs: public.upsert_accounting_alert_event
- Triggers: —
- Policies: —
- Índices esperados: accounting_alert_events_client_idx, accounting_alert_events_idempotency_idx, accounting_alert_settings_unique_idx, accounting_obligations_calendar_idx, accounting_obligations_docs_idx, accounting_obligations_natural_unique_idx, accounting_tax_records_calendar_idx, accounting_tax_records_docs_idx
- Índices removidos: —
- Buckets: —
- Papéis citados em GRANT/REVOKE: authenticated, service_role, postgres

### 42. `20260623_fiscal_audit_completion.sql`

- Relações criadas/alteradas: public.fiscal_audit_logs
- Colunas criadas: —
- Colunas adicionadas: public.fiscal_audit_logs.changed_fields, public.fiscal_audit_logs.correlation_id
- Constraints nomeadas: —
- Funções/RPCs: public.approve_fiscal_profile, public.approve_fiscal_rule, public.cont_hub_jsonb_changed_fields, public.cont_hub_sanitize_fiscal_audit_data, public.cont_hub_validate_fiscal_audit_log, public.log_fiscal_table_change, public.reject_fiscal_profile, public.reject_fiscal_rule
- Triggers: custom_cfop_audit_trigger, fiscal_audit_logs_integrity_trigger, fiscal_benefit_audit_trigger, fiscal_conflict_audit_trigger, fiscal_operation_type_audit_trigger, fiscal_product_audit_trigger, fiscal_product_group_audit_trigger, fiscal_profile_audit_trigger, fiscal_rule_audit_trigger, fiscal_rule_version_audit_trigger, fiscal_simulation_audit_trigger
- Policies: Organization read fiscal audit logs
- Índices esperados: fiscal_audit_logs_action_idx, fiscal_audit_logs_correlation_idx
- Índices removidos: —
- Buckets: —
- Papéis citados em GRANT/REVOKE: anon, authenticated, service_role, postgres

### 43. `20260623_fiscal_readiness_ncm_enrichment.sql`

- Relações criadas/alteradas: public.fiscal_company_profiles, public.fiscal_field_sources, public.ncm_catalog, public.ncm_sync_jobs
- Colunas criadas: public.fiscal_field_sources.client_id, public.fiscal_field_sources.confirmed_at, public.fiscal_field_sources.confirmed_by, public.fiscal_field_sources.created_at, public.fiscal_field_sources.field_name, public.fiscal_field_sources.id, public.fiscal_field_sources.metadata, public.fiscal_field_sources.obtained_at, public.fiscal_field_sources.organization_id, public.fiscal_field_sources.previous_value, public.fiscal_field_sources.profile_id, public.fiscal_field_sources.source, public.fiscal_field_sources.status, public.fiscal_field_sources.updated_at, public.fiscal_field_sources.value
- Colunas adicionadas: public.fiscal_company_profiles.confirmed_at, public.fiscal_company_profiles.confirmed_by, public.fiscal_company_profiles.data_origin, public.fiscal_company_profiles.ibge_resolved_at, public.fiscal_company_profiles.ibge_source, public.fiscal_company_profiles.last_verified_at, public.ncm_catalog.description_search, public.ncm_catalog.hierarchy_level, public.ncm_catalog.imported_at, public.ncm_catalog.legal_act, public.ncm_catalog.legal_act_number, public.ncm_catalog.legal_act_year, public.ncm_catalog.normalized_code, public.ncm_catalog.source_version, public.ncm_sync_jobs.duration_ms, public.ncm_sync_jobs.rejected_codes, public.ncm_sync_jobs.source, public.ncm_sync_jobs.source_version
- Constraints nomeadas: —
- Funções/RPCs: public.cont_hub_digits, public.cont_hub_format_ncm, public.cont_hub_search_text, public.normalize_ncm_catalog_fields
- Triggers: normalize_ncm_catalog_fields_trigger
- Policies: Organization read fiscal field sources, Organization write fiscal field sources
- Índices esperados: fiscal_field_sources_org_client_idx, fiscal_field_sources_profile_idx, ncm_catalog_active_normalized_idx, ncm_catalog_description_search_idx, ncm_catalog_normalized_code_uidx, ncm_sync_jobs_single_running_idx
- Índices removidos: —
- Buckets: —
- Papéis citados em GRANT/REVOKE: authenticated, service_role, postgres

### 44. `20260629_revenue_federal_plan_experience.sql`

- Relações criadas/alteradas: public.serpro_client_authorizations, public.serpro_contract_plans, public.serpro_documents, public.serpro_local_agents, public.serpro_organization_settings, public.serpro_service_catalog
- Colunas criadas: public.serpro_contract_plans.active, public.serpro_contract_plans.allowed_service_ids, public.serpro_contract_plans.allows_fallback, public.serpro_contract_plans.allows_homologation, public.serpro_contract_plans.allows_production, public.serpro_contract_plans.code, public.serpro_contract_plans.commercial_name, public.serpro_contract_plans.created_at, public.serpro_contract_plans.created_by, public.serpro_contract_plans.default_daily_limit, public.serpro_contract_plans.description, public.serpro_contract_plans.display_order, public.serpro_contract_plans.installer_url, public.serpro_contract_plans.monthly_price, public.serpro_contract_plans.updated_at, public.serpro_contract_plans.updated_by, public.serpro_local_agents.created_at, public.serpro_local_agents.created_by, public.serpro_local_agents.id, public.serpro_local_agents.installed_version, public.serpro_local_agents.last_error, public.serpro_local_agents.last_seen_at, public.serpro_local_agents.last_sync_at, public.serpro_local_agents.metadata, public.serpro_local_agents.organization_id, public.serpro_local_agents.pairing_key_created_at, public.serpro_local_agents.pairing_key_expires_at, public.serpro_local_agents.pairing_key_hash, public.serpro_local_agents.pairing_key_prefix, public.serpro_local_agents.status, public.serpro_local_agents.updated_at, public.serpro_local_agents.updated_by
- Colunas adicionadas: public.serpro_client_authorizations.certificate_id, public.serpro_client_authorizations.last_validated_at, public.serpro_client_authorizations.pending_reason, public.serpro_organization_settings.plan_code, public.serpro_service_catalog.consumes_credit, public.serpro_service_catalog.supports_local_agent, public.serpro_service_catalog.supports_manual_import
- Constraints nomeadas: serpro_documents_access_mode_check, serpro_organization_settings_access_mode_check
- Funções/RPCs: —
- Triggers: serpro_contract_plans_touch_updated_at, serpro_local_agents_touch_updated_at
- Policies: serpro_contract_plans_admin_all, serpro_contract_plans_authenticated_read, serpro_local_agents_admin_all, serpro_local_agents_org_read
- Índices esperados: serpro_contract_plans_active_order_idx, serpro_local_agents_status_idx
- Índices removidos: —
- Buckets: —
- Papéis citados em GRANT/REVOKE: anon, authenticated, service_role, postgres
