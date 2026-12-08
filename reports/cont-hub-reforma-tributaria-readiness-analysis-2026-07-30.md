# CONT HUB — Análise de preparação para a Reforma Tributária do Consumo e CNPJ alfanumérico

**Data-base da análise:** 2026-07-30  
**Escopo:** exclusivamente o repositório local `sistema-web-pessoal`  
**Natureza:** análise estática, somente leitura, sem consulta ao banco remoto e sem chamadas externas

## Resumo executivo

O CONT HUB possui uma base arquitetural útil para evoluir: cadastro fiscal de produtos e regras, vigência, versão, snapshots fiscais por NF-e, auditoria, armazenamento privado de XML DF-e, integrações Receita Federal/SERPRO com rastreabilidade, separação por organização/cliente e módulos de obrigações, alertas e portal do cliente. Esses componentes devem ser reaproveitados.

Entretanto, o sistema **não está pronto para operar integralmente a Reforma Tributária do Consumo nem o CNPJ alfanumérico**:

- O CNPJ está armazenado predominantemente como `text`, o que evita uma migração de tipo, mas frontend, APIs, backend, importadores, XML, consultas e testes normalizam para dígitos e/ou exigem exatamente 14 dígitos. A compatibilidade atual é **baixa**.
- O pacote XSD NF-e 4.00 contém estruturas RTC (`IBSCBS`, CST IBS/CBS, `cClassTrib`, IBS estadual/municipal, CBS, Imposto Seletivo, reduções, diferimentos, créditos presumidos, monofasia e totais). Porém os DTOs, o gerador, o motor, o formulário, a leitura estruturada e as tabelas de regras não representam nem geram esses campos. A compatibilidade operacional com a NT 2025.002 RTC é **parcial apenas no artefato XSD e ausente no fluxo funcional**.
- O emissor gera somente NF-e modelo 55. Não há fluxo próprio de emissão NFC-e modelo 65. A central DF-e distribui documentos NF-e/eventos, mas não constitui um parser tributário RTC completo.
- Há catálogo NCM com vigência, CFOP customizado e campos legados de ICMS/CSOSN/PIS/Cofins/IPI. Não foi localizado cadastro NBS, catálogo formal de CSTs, nem cadastro de CST IBS/CBS ou `cClassTrib`.
- O motor usa fórmulas locais simplificadas para ICMS, PIS, Cofins e IPI. Não existe integração com a Calculadora oficial, identidade/versionamento do cálculo oficial, referência normativa completa ou memória de cálculo granular.
- A estrutura SERPRO já diferencia credencial de plataforma e organização e armazena referência/fingerprint do segredo, mas recebe `consumerSecret` no DTO e não há domínio específico para apuração CBS, débitos, créditos e pagamentos.

**Classificação geral:** preparação arquitetural **intermediária**, prontidão funcional RTC **baixa**, risco de CNPJ alfanumérico **crítico**.

## Método, limites e confirmação de escopo

Foram inspecionados arquivos em `src/`, `api/`, `backend/`, `supabase/`, `docs/`, configuração e testes. PDFs locais foram apenas inventariados; não houve validação normativa externa. O estado real do Supabase remoto não foi consultado, portanto “estrutura de banco” neste relatório significa estrutura declarada nas migrations, SQLs e repositórios locais.

Não foram usados `.env.local`, credenciais, produção ou endpoints externos. Não foram executados build, testes que inicializem serviços, migrations, Supabase CLI, servidor, commit, push ou deploy.

## Situação atual

### Arquitetura relevante

- Frontend React/TypeScript: formulários fiscais, emissão NF-e, Central DF-e/SEFAZ, Receita Federal, obrigações, auditoria e portal.
- APIs serverless: proxy do backend NF-e/DF-e, consulta SEFAZ e importação de documentos de clientes.
- Backend .NET: emissão/assinatura/validação/transmissão NF-e, distribuição DF-e, motor fiscal, certificados e SERPRO.
- Supabase: tabelas operacionais, RLS, auditoria, snapshots, XML privado e catálogos/regras fiscais.
- Schemas: NF-e 4.00, com `DFeTiposBasicos_v1.00.xsd` incluído por `leiauteNFe_v4.00.xsd`.

## 1. Compatibilidade com CNPJ alfanumérico

### Diagnóstico

O tipo de banco é majoritariamente `text`, mas a aplicação trata CNPJ como número textual. Os bloqueios são:

- funções `onlyDigits`, `digits` e `NfeText.Digits`;
- máscara fixa `00.000.000/0000-00`;
- regex exclusivamente decimal;
- validação de comprimento `14`;
- cálculo de dígitos verificadores baseado em caracteres numéricos e `Number(...)`;
- seleção CPF/CNPJ pelo comprimento após remoção de não dígitos;
- construção da chave de acesso NF-e concatenando CNPJ “somente dígitos”;
- XML de emissão, distribuição DF-e e transportadora removendo caracteres alfabéticos;
- consultas a provedores construídas com o valor normalizado apenas em dígitos;
- testes e fixtures exclusivamente numéricos.

Assim, alterar apenas o banco seria insuficiente. É necessária uma política central de documento fiscal que:

1. preserve o valor canônico aceito pela especificação vigente;
2. diferencie valor canônico, valor exibido e chave de busca;
3. não use `digits()` para CNPJ;
4. mantenha CPF com sua regra própria;
5. permita rollout dual e reindexação sem perda do histórico.

### Banco: campos envolvidos

| Estrutura | Campo(s) |
|---|---|
| `organizations`, `clients` | `cnpj` |
| `company_settings`, `platform_company_settings` | `cnpj` e campos de arquivo/texto do cartão CNPJ |
| `digital_certificates` | `tax_id` |
| `client_documents` | `extracted_cnpj` |
| `fiscal_company_profiles` | `cnpj` |
| `nfe_dfe_sync_states` | `cnpj` |
| `nfe_dfe_documents` | `issuer_cnpj`, `recipient_cnpj` |
| estrutura de compatibilidade DF-e | `cnpj_emitente`, `cnpj_destinatario` |
| `accounting_external_company_links` | `external_cnpj` |
| lotes/documentos de importação Receita | `tax_id` |
| `serpro_platform_contracts`, credenciais | `contract_cnpj` |
| `serpro_requests` | `cnpj` |
| `mini_crm_contacts` | `cnpj` |

Todos são `text` nas migrations analisadas. Não foi localizado CNPJ declarado como `integer`, `bigint` ou `numeric`. O risco está nas funções, constraints implícitas da aplicação e índices/chaves lógicas.

### Funções, índices e estruturas que exigem revisão

- `public.format_br_cnpj(input_value text)` e triggers de normalização em:
  - `supabase/migrations/20260528_complete_database_user_roles.sql`
  - `supabase/migrations/20260529_clients_logo_monthly_masks.sql`
  - `supabase/migrations/20260531_client_tax_classification.sql`
- Identidades/índices lógicos de DF-e e sincronização que usam CNPJ:
  - `supabase/migrations/20260613_sefaz_dfe_distribution.sql`
  - `supabase/migrations/20260613_sefaz_dfe_distribution_compatibility.sql`
  - `supabase/migrations/20260617_dfe_duplicate_access_key_diagnostic.sql`
  - `supabase/migrations/20260621_dfe_logical_identity_indexes.sql`
- Índices e unicidade SERPRO por contrato/ambiente não validam conteúdo, mas todo código que preenche `contract_cnpj` deve aceitar o novo formato.

### Arquivos de aplicação que precisam ser alterados

**Normalização, máscara e validação centrais**

- `src/utils/formatters.ts`
- `src/utils/fiscalValidators.ts`
- `src/utils/validators.ts`
- `src/components/cnpj/CnpjForm.tsx`
- `src/services/cnpjService.ts`
- `api/clientes/importar-documento.ts`
- `backend/nfe-api/Services/AccountingImportParser.cs`
- `backend/nfe-api/Services/DfeXmlProcessorService.cs`
- `backend/nfe-api/Services/FiscalRuleEngineService.cs`
- `backend/nfe-api/Services/NfeXmlBuilderService.cs`
- `backend/nfe-api/Services/CertificateService.cs`

**Formulários, serviços e DTOs com CNPJ**

- `src/pages/accounting/ClientManagement.tsx`
- `src/pages/accounting/ClientWorkspace.tsx`
- `src/pages/accounting/CnpjConsultation.tsx`
- `src/pages/accounting/settings/AccountingSettings.tsx`
- `src/pages/accounting/settings/RevenueFederalSettings.tsx`
- `src/pages/admin/AdminClients.tsx`
- `src/pages/admin/AdminSerpro.tsx`
- `src/pages/admin/AdminSettings.tsx`
- `src/pages/miniCrm/MiniCrm.tsx`
- `src/components/clientes/ImportarDocumentoCliente.tsx`
- `src/components/revenue-federal/CredentialsPanel.tsx`
- `src/components/revenue-federal/ManualImportPanel.tsx`
- `src/components/sefaz/NfeEmissionForm.tsx`
- `src/services/accountingRepository.ts`
- `src/services/accountingSettingsService.ts`
- `src/services/accountProfileService.ts`
- `src/services/adminClientService.ts`
- `src/services/documentImportService.ts`
- `src/services/fiscalClientEnrichmentService.ts`
- `src/services/fiscalReadinessService.ts`
- `src/services/fiscalRepository.ts`
- `src/services/miniCrmService.ts`
- `src/services/nfeValidationService.ts`
- `src/services/platformService.ts`
- `src/services/sefazDocumentService.ts`
- `src/services/serproService.ts`
- `src/types/accounting.ts`
- `src/types/accountingIntegrations.ts`
- `src/types/accountingSettings.ts`
- `src/types/adminClients.ts`
- `src/types/dashboard.ts`
- `src/types/fiscal.ts`
- `src/types/miniCrm.ts`
- `src/types/nfeEmission.ts`
- `src/types/platform.ts`
- `src/types/serpro.ts`

**Backend, integrações e persistência**

- `backend/nfe-api/Models/AccountingIntegrationModels.cs`
- `backend/nfe-api/Models/DfeModels.cs`
- `backend/nfe-api/Models/NfeModels.cs`
- `backend/nfe-api/Models/SerproModels.cs`
- `backend/nfe-api/Services/ManualRevenueImportService.cs`
- `backend/nfe-api/Services/NfeAuthorizationService.cs`
- `backend/nfe-api/Services/SefazDfeDistributionService.cs`
- `backend/nfe-api/Services/SupabaseAccountingRepository.cs`
- `backend/nfe-api/Services/SupabaseDfeRepository.cs`
- `backend/nfe-api/Services/SupabaseFiscalRepository.cs`
- `backend/nfe-api/Services/SupabaseNfeRepository.cs`
- `backend/nfe-api/Services/SupabaseSerproRepository.cs`
- `api/sefaz/consultar-dfe.ts`
- `api/sefaz/consultar-chave.ts`
- `api/sefaz/manifestar.ts`

### Integrações

- **Receita/BrasilAPI:** `api/clientes/importar-documento.ts` usa regex decimal, `onlyDigits`, DV numérico e URL por CNPJ decimal. Deve ser adaptado somente quando o provedor publicar contrato compatível; até lá, usar capability/version gate e mensagem explícita.
- **SERPRO:** modelos e tabelas já usam `string/text`, mas validações, reconciliação e payloads precisam de normalizador canônico compartilhado.
- **Certificados:** `CertificateService.cs` extrai CNPJ do certificado e associa a `tax_id`. A comparação deve normalizar conforme a especificação de certificados, sem assumir que todo identificador de titular continuará decimal.
- **Empresas/organizações/clientes:** triggers de formatação e máscaras são bloqueadores.
- **Fornecedores:** não foi localizado um agregado próprio de fornecedores; o equivalente aparece como emitente/destinatário/transportadora em DF-e/NF-e.
- **Usuários:** não foi localizado CNPJ no perfil de usuário individual; o vínculo relevante é organização/cliente.

## 2. NF-e, NFC-e e DF-e

### Versão e leiautes

- O emissor usa namespace NF-e e atributo `versao="4.00"`.
- Schemas principais: `nfe_v4.00.xsd`, `enviNFe_v4.00.xsd`, `leiauteNFe_v4.00.xsd`.
- `leiauteNFe_v4.00.xsd` inclui `DFeTiposBasicos_v1.00.xsd`.
- O gerador fixa modelo `55`; não há gerador de NFC-e modelo `65`.
- A distribuição DF-e usa `distDFeInt` versão `1.01` no backend.
- Eventos de cancelamento usam leiaute `1.00`.

Há referências no `RequiredSchemas` a arquivos que não aparecem no inventário local, como leiautes auxiliares de consulta/inutilização. Isso deve ser confirmado em empacotamento/teste antes de qualquer homologação.

### O que o XSD RTC já representa

Os XSDs locais contêm:

- CST IBS/CBS (`TCST`);
- `cClassTrib`;
- grupo `IBSCBS`/`gIBSCBS`;
- IBS por UF e município e CBS;
- Imposto Seletivo (`CSTIS`, `cClassTribIS`, base, alíquota e valor);
- reduções de alíquota;
- diferimento;
- devolução e estorno de crédito;
- créditos presumidos, inclusive estruturas específicas;
- monofasia;
- transferência de crédito e ajuste de competência;
- totais `IBSCBSTot`.

### Lacunas funcionais e incompatibilidades com a NT 2025.002 RTC

Apesar do XSD, estão ausentes no fluxo:

- campos RTC nos modelos `NfeItem`, payloads TypeScript e DTOs;
- geração de `IBSCBS`, Imposto Seletivo e `IBSCBSTot`;
- seleção/validação de CST IBS/CBS e `cClassTrib`;
- base, alíquotas estaduais/municipais/CBS, reduções e diferimentos;
- crédito presumido, estorno, devolução, monofasia e regimes específicos;
- totalização e conferência RTC;
- persistência relacional/estruturada dos valores RTC por item;
- memória de cálculo RTC;
- renderização em DANFE/telas;
- regras de validação e rejeições específicas da NT;
- testes de XML RTC contra os XSDs;
- eventos e cenários de transição relacionados à RTC.

Conclusão: **o repositório possui um pacote de schema aparentemente atualizado para campos RTC, mas não implementa a NT 2025.002 de ponta a ponta**. A revisão oficial exata do pacote não está registrada em metadado próprio; o nome `DFeTiposBasicos_v1.00.xsd` não basta para rastrear release/nota técnica. Deve-se armazenar hash, origem, data e versão oficial de cada pacote.

### Geração, leitura, armazenamento, validação e exibição

- **Geração:** `backend/nfe-api/Services/NfeXmlBuilderService.cs`; somente ICMS, IPI, PIS e Cofins.
- **Validação:** `backend/nfe-api/Services/NfeSchemaValidationService.cs`; valida XML por XSD local.
- **Assinatura/transmissão:** `NfeSignatureService.cs`, `NfeAuthorizationService.cs`, `SefazSoapClientService.cs`, `NfeEndpointResolver.cs`.
- **Leitura:** `DfeXmlProcessorService.cs` extrai cabeçalho, emitente, destinatário, total, status e eventos; não extrai tributação por item nem RTC.
- **Armazenamento:** `nfe_documents` mantém XML de requisição/retorno e snapshots fiscais; `nfe_dfe_documents` mantém metadados, hash e caminho de XML completo em bucket privado; `nfe_dfe_events` mantém eventos/hashes.
- **Exibição:** `src/pages/accounting/gov/Sefaz.tsx` e componentes `src/components/sefaz/*`; apresentam status, busca, sincronização, emissão e alertas, mas não detalham IBS/CBS/IS.
- **DANFE:** `DanfePdfService.cs` é simples e não contempla RTC.

## 3. Cadastro tributário

### Inventário atual

| Domínio | Situação |
|---|---|
| NCM | `ncm_catalog`, sincronização, vigência inicial/final, enriquecimento e uso em produtos/regras |
| CFOP | `custom_cfops` e campos em produtos/regras; não é um catálogo nacional versionado completo |
| CST ICMS | campos livres em produto/regra/item |
| CSOSN | campos livres em produto/regra/item |
| PIS/Cofins | CST e alíquota em produto/regra/item |
| IPI | CST e alíquota em produto/regra/item |
| ICMS | CST/CSOSN, alíquota, redução de base, ST, MVA, FCP e benefício |
| ISS | não há motor/cadastro de ISS; formulário apenas alerta que serviço deve ir para NFS-e |
| NBS | não localizado |
| CST IBS/CBS | não localizado fora do XSD |
| `cClassTrib` | não localizado fora do XSD |
| Imposto Seletivo | não localizado fora do XSD |

### Modelo recomendado

Adicionar catálogos imutáveis/versionados:

- `tax_catalog_releases`: autoridade, artefato, versão, hash, publicação, vigência, URL/referência normativa;
- `tax_codes`: tipo (`NCM`, `NBS`, `CFOP`, `CST_IBSCBS`, `CCLASSTRIB`, `CST_IS`), código, descrição e release;
- `tax_code_validities`: início/fim, âmbito (federal/UF/município), regime e condições;
- `tax_rule_sets` e `tax_rule_set_versions`: regra imutável, status rascunho/aprovada/revogada, referência legal e justificativa;
- tabelas filhas para componentes IBS-UF, IBS-Município, CBS e IS;
- `tax_calculation_memories`: entrada canônica, resultado, etapas, versão da calculadora, regra aplicada, referências e hashes.

Não sobrescrever regras aprovadas. Criar nova versão, fechar a vigência anterior e manter snapshots nas operações.

## 4. Motor de cálculo

### Fórmulas localizadas

- `backend/nfe-api/Services/FiscalRuleEngineService.cs`
  - total do produto: quantidade × valor unitário;
  - base ICMS: total menos redução percentual;
  - ICMS/PIS/Cofins/IPI: base × alíquota ÷ 100.
- `backend/nfe-api/Services/NfeXmlBuilderService.cs`
  - repete fallback de cálculo para ICMS, PIS, Cofins e IPI;
  - total NF inclui produto, frete, seguro, outras despesas, IPI e desconto.
- `src/components/fiscal/FiscalSimulatorPanel.tsx`
  - repete cálculo simplificado no frontend.
- `src/components/sefaz/NfeEmissionForm.tsx`
  - calcula total de item/nota para montagem da entrada.

### Valores e códigos fixados

- NF-e modelo `55`, versão `4.00`, emissão normal, impressão DANFE `1`, país `1058`, `BRASIL`;
- CST ICMS padrão `00`; suporte XML apenas a `00`, `40`, `41`, `50` ou `CSOSN 102`;
- CST PIS/Cofins padrão `99`;
- modalidade da base ICMS `3`;
- diversos totais fixos em `0.00` (FCP, ST, desoneração, II, IPI devolvido);
- defaults da tela: alíquotas/base/valores zero;
- regra `RequiresRate` limitada a CST PIS/Cofins `01` e `02`.

### Integração futura com a Calculadora oficial

Criar uma porta de domínio, por exemplo `ITaxCalculationProvider`, entre `FiscalRuleEngineService` e os consumidores. O adaptador oficial deve:

- receber uma entrada canônica imutável;
- registrar versão/API/release da calculadora;
- armazenar request/response saneados, hashes e correlation ID;
- decompor cada etapa da memória de cálculo;
- preservar regra local e referência legal usada;
- operar com idempotência, timeout, retry controlado e circuit breaker;
- permitir replay offline de resultados já obtidos;
- comparar cálculo oficial versus cálculo local em modo sombra antes de bloquear emissão;
- nunca depender do frontend para resultado autoritativo.

Não implementar até confirmar contrato oficial, autenticação, limites, homologação e política de retenção.

## 5. Plataforma CBS e integrações Receita Federal/SERPRO

### Estrutura aproveitável

- modo gerenciado e direto;
- credenciais por plataforma/organização e ambiente;
- catálogo de serviços e preços com vigência;
- autorizações/procurações por cliente;
- requests, tentativas, uso, billing, documentos e auditoria;
- `SecretProvider` para variáveis/configuração;
- referência, flag e fingerprint de segredo;
- RLS e segregação por organização.

### Lacunas para CBS

Adicionar serviços e domínio explícitos para:

- consulta de débitos CBS;
- créditos e saldos;
- pagamentos/arrecadação;
- apuração por período;
- eventos/retificações;
- documentos comprobatórios;
- conciliação entre apuração, pagamento e escrituração;
- status assíncrono, paginação, competência e protocolo.

Proposta de estruturas: `cbs_accounts`, `cbs_assessment_periods`, `cbs_debits`, `cbs_credits`, `cbs_payments`, `cbs_offsets`, `cbs_reconciliations` e `cbs_api_events`, sempre com `organization_id`, `client_id`, competência, origem, external ID, status, payload hash, timestamps e auditoria.

### ClientId/ClientSecret e tokens

- Reutilizar a abstração de credencial, renomeando semanticamente `consumer_key`/`consumer_secret` ou suportando ambos conforme o contrato.
- Não armazenar `ClientSecret`, access token ou refresh token em texto claro em tabelas.
- Persistir apenas `secret_reference`, fingerprint, versão, expiração e estado.
- Guardar o segredo em cofre gerenciado/secret store do runtime; tokens em cache criptografado servidor-side com TTL mínimo.
- Nunca devolver segredo/tokens ao frontend, logs ou auditoria.
- Aplicar rotação, escopo mínimo, segregação homologação/produção e trilha de acesso.

Risco atual: `src/services/serproService.ts` aceita `consumerSecret` e o backend recebe esse valor para gerar referência/fingerprint. O fluxo precisa garantir que o valor seja gravado no cofre antes de considerar `configured=true`; referência gerada sem segredo material recuperável não é credencial operacional.

## 6. Telas e módulos

### Central da Reforma Tributária

Adicionar rota irmã de `/fiscal`, por exemplo `/reforma-tributaria`, no agrupamento Fiscal de `DashboardLayout.tsx` e `AppRoutes.tsx`.

Abas propostas:

1. Preparação e diagnóstico;
2. Cadastros RTC;
3. Regras e vigências;
4. Simulação/memória de cálculo;
5. Documentos DF-e RTC;
6. Apuração CBS;
7. Obrigações e alertas;
8. Auditoria e referências normativas.

### Reaproveitamento sem duplicação

- **Fiscal:** reutilizar seleção de cliente, produtos, regras, conflitos, simulação e readiness.
- **Auditoria:** usar `fiscal_audit_logs`, snapshots e logs SERPRO; criar timeline unificada por operação.
- **Obrigações/alertas:** estender `ObligationsTaxes`, `accountingComplianceService` e dashboard, adicionando tipos RTC e competências.
- **DF-e/SEFAZ:** estender Central DF-e para filtros e detalhes RTC, sem criar segundo repositório de XML.
- **Portal do cliente:** publicar status, pendências e documentos autorizados por política, sem replicar dados.
- **Receita Federal:** adicionar serviços CBS às abas e catálogo SERPRO existentes.
- **Dashboard:** consolidar KPIs de prontidão, falhas de classificação, documentos RTC e apurações pendentes.

## 7. Transição e preservação

### O que deve ser mantido

Durante a convivência, não remover:

- ICMS, ICMS-ST, FCP, ISS, PIS, Cofins, IPI, CSOSN e respectivos históricos;
- NCM, CFOP, CEST, CRT, CNAE, benefícios e perfis fiscais;
- XMLs originais, protocolos, eventos, hashes e DANFEs;
- regras, versões, conflitos, aprovações, snapshots e memória de cálculo;
- apurações, guias, obrigações, pagamentos e documentos legados;
- cadastros e autorizações SERPRO/Receita;
- campos legados nos contratos de API enquanto consumidores coexistirem.

### Arquitetura de regras

Resolver regra por uma chave temporal e contextual:

`data do fato gerador + regime + operação + direção + origem/destino + UF + município + contribuinte/final + NCM/NBS + CFOP + produto/grupo`.

Características:

- bitemporalidade recomendada: vigência legal e período de validade no sistema;
- versões imutáveis e aprovadas;
- prioridade explícita e detecção de sobreposição;
- fallback controlado, nunca silencioso;
- snapshots completos na emissão/apuração;
- feature flags por organização/cliente/ambiente;
- coexistência de componentes legados e RTC no mesmo resultado;
- nenhuma exclusão física de históricos; usar encerramento de vigência/status.

## 8. Testes

### Testes existentes relevantes

- `AccountingImportParserTests.cs`: importação tributária com CNPJ.
- `DfeXmlProcessorServiceTests.cs`: XML de distribuição/processamento e CNPJ.
- `NfeXmlBuilderServiceTests.cs`: geração de NF-e e tributos legados.
- `CertificateServiceTests.cs`: certificado.
- `FiscalReadinessNcmEnrichmentTests.cs`: readiness/NCM.
- `AccountingObligationsTaxesPhase2Tests.cs`: obrigações e impostos.
- `DfeSyncPolicyTests.cs`: política de sincronização.
- `SupabaseDfeRepositoryLockTests.cs`: lock por CNPJ/ambiente.
- `SupabaseDfeRepositoryStorageTests.cs`: armazenamento XML e duplicidade.
- `SerproDomainRulesTests.cs`, `SerproLeastPrivilegeGrantTests.cs`, `SecretProviderTests.cs`: integração/segredos.
- `NfeReturnParserServiceTests.cs`, `NfeEndpointResolverTests.cs`: retorno/endpoints.
- `DuplicatePreventionRulesTests.cs`: hashes e duplicidade de documentos.
- SQL: `supabase/tests/20260611_fiscal_rls_isolation_tests.sql` e `20260621_cont_hub_security_isolation_checks.sql`.

Não foi localizado framework de testes frontend no `package.json`, nem testes TypeScript/React.

### Checklist de testes ausentes

#### CNPJ alfanumérico

- [ ] normalização canônica com letras, caixa, pontuação e espaços;
- [ ] DV conforme especificação oficial e casos inválidos;
- [ ] máscara/exibição sem perda de letras;
- [ ] CPF permanece compatível e não é confundido com CNPJ;
- [ ] CRUD de organização, cliente, perfil fiscal e SERPRO;
- [ ] importação CSV/PDF/OCR e deduplicação;
- [ ] certificado versus cadastro;
- [ ] busca, filtros, índices e unicidade;
- [ ] DF-e: emitente, destinatário, transportadora e sync state;
- [ ] compatibilidade temporária com CNPJs numéricos existentes;
- [ ] contratos API e serialização.

#### NF-e/NFC-e/DF-e RTC

- [ ] golden files para CST IBS/CBS e `cClassTrib`;
- [ ] IBS UF, IBS município, CBS e IS;
- [ ] reduções, diferimentos e devolução;
- [ ] créditos presumidos/estorno;
- [ ] monofasia e regimes específicos;
- [ ] totais por item versus `IBSCBSTot`;
- [ ] validação XSD positiva e rejeições negativas;
- [ ] assinatura sem alteração do XML;
- [ ] leitura de XML completo e resumo;
- [ ] armazenamento/replay com hash e versão do schema;
- [ ] visualização e exportação;
- [ ] NF-e 55 e, quando implementada, NFC-e 65;
- [ ] documentos mistos durante transição.

#### Motor e cadastros

- [ ] NBS, CFOP, CST, CST IBS/CBS, `cClassTrib` e vigências;
- [ ] fronteiras de data e timezone;
- [ ] conflitos/sobreposição de regra;
- [ ] regra por regime, operação, UF e município;
- [ ] arredondamento, precisão e totais;
- [ ] memória de cálculo imutável e replay;
- [ ] comparação com calculadora oficial;
- [ ] indisponibilidade/timeout/idempotência da calculadora.

#### CBS/SERPRO

- [ ] rotação/expiração de segredo e token;
- [ ] token não aparece em logs/responses;
- [ ] escopos e RLS;
- [ ] débitos, créditos, pagamentos, apuração e retificação;
- [ ] paginação, rate limit, retry e idempotência;
- [ ] reconciliação e auditoria.

## Riscos críticos

| Risco | Severidade | Evidência/efeito |
|---|---:|---|
| Remoção de letras do CNPJ | Crítica | `onlyDigits`/`NfeText.Digits` transforma identificador e pode associar entidade errada |
| Emissão sem RTC | Crítica | gerador e modelos não criam IBS/CBS/IS apesar do XSD |
| Motor simplificado e duplicado | Crítica | fórmulas repetidas no frontend e backend, sem memória RTC |
| Ausência de catálogos RTC/NBS | Alta | classificação não é governada nem versionada |
| XSD sem metadado de release oficial | Alta | difícil provar qual revisão da NT está ativa |
| NFC-e não implementada | Alta | emissor fixa modelo 55 |
| Parser DF-e superficial para tributos | Alta | RTC não é extraída por item |
| Segredo “configurado” por referência | Alta | exige cofre material e verificação de recuperação |
| Falta de testes frontend | Média/alta | máscaras, formulários e transição ficam sem regressão automatizada |
| Estado remoto não verificado | Indeterminada | migrations locais podem divergir do Supabase real |

## Arquivos envolvidos por frente

### Ponto focal CNPJ

`src/utils/formatters.ts`, `src/utils/fiscalValidators.ts`, `src/components/cnpj/CnpjForm.tsx`, `src/services/cnpjService.ts`, `api/clientes/importar-documento.ts`, `backend/nfe-api/Services/AccountingImportParser.cs`, `CertificateService.cs`, `DfeXmlProcessorService.cs`, `NfeXmlBuilderService.cs`, `FiscalRuleEngineService.cs`, modelos C#/TS e migrations listadas na seção 1.

### Ponto focal NF-e/RTC

`backend/nfe-api/Schemas/NFe/v4.00/*`, `Models/NfeModels.cs`, `Services/NfeXmlBuilderService.cs`, `NfeSchemaValidationService.cs`, `FiscalRuleEngineService.cs`, `DfeXmlProcessorService.cs`, `DanfePdfService.cs`, `src/types/nfeEmission.ts`, `src/components/sefaz/NfeEmissionForm.tsx`, `src/components/fiscal/*`, `src/services/nfeEmissionService.ts`, `nfeValidationService.ts`, `sefazDocumentService.ts`, migrations NF-e/DF-e/fiscais.

### Ponto focal Central/integrações

`src/routes/AppRoutes.tsx`, `src/components/layout/DashboardLayout.tsx`, `src/pages/accounting/FiscalModule.tsx`, `ObligationsTaxes.tsx`, `gov/Sefaz.tsx`, `settings/RevenueFederalSettings.tsx`, `src/pages/portal/ClientPortal.tsx`, serviços de compliance/dashboard/SERPRO e backend/repositórios SERPRO.

## Estruturas de banco envolvidas

Principais estruturas existentes:

- identidade/cadastro: `organizations`, `clients`, `company_settings`, `digital_certificates`, `client_documents`;
- fiscal: `fiscal_company_profiles`, `fiscal_products`, `fiscal_product_groups`, `fiscal_operation_types`, `fiscal_benefits`, `custom_cfops`, `fiscal_rules`, `fiscal_rule_versions`, `fiscal_rule_conflicts`, `fiscal_simulations`, `fiscal_audit_logs`, imports, `ncm_catalog`, `ncm_sync_jobs`;
- NF-e/DF-e: `nfe_documents`, `nfe_dfe_sync_states`, `nfe_dfe_documents`, `nfe_dfe_events`, `nfe_dfe_sync_logs`;
- obrigações: `fiscal_obligations`, tabelas de impostos/obrigações da integração contábil;
- Receita/SERPRO: contratos, credenciais, catálogo, pricing, serviços, autorizações, wallets, requests, attempts, usage, documents e audit logs.

## O que deve ser adicionado

1. Biblioteca central de identificadores fiscais compatível com CNPJ alfanumérico.
2. Coluna canônica e estratégia de busca/índice com rollout dual.
3. DTOs e domínio RTC completos.
4. Catálogos NBS, CST IBS/CBS, `cClassTrib` e CST IS versionados.
5. Regra RTC por data/regime/operação/UF/município.
6. Memória de cálculo e adaptador para Calculadora oficial.
7. Extração/persistência estruturada RTC de XML DF-e.
8. Apuração CBS e conciliação.
9. Central da Reforma Tributária.
10. Suíte de testes frontend, contratos e golden XMLs.

## O que poderá ser descontinuado futuramente

Somente após o fim legal da transição, encerramento de todos os períodos, retenção/auditoria e ausência de consumidores:

- defaults de emissão exclusivamente legados;
- formulários que apresentem apenas PIS/Cofins/ICMS/IPI;
- integrações/provedores que não aceitem o identificador vigente;
- caminhos de cálculo simplificados duplicados no frontend;
- aliases antigos de campos/API, por versionamento e depreciação formal.

Os dados, XMLs, regras, memórias e apurações históricas **não devem ser excluídos fisicamente**. Mesmo componentes descontinuados devem permanecer legíveis para replay e auditoria.

## Proposta de migrations — não executada

Sequência sugerida, sempre aditiva:

1. `*_tax_identifier_canonicalization.sql`
   - adicionar colunas `cnpj_canonical` e opcional `cnpj_search_key`;
   - backfill determinístico dos CNPJs numéricos;
   - índices concorrentes/únicos por escopo;
   - função versionada de normalização, sem alterar histórico;
   - dual-write e validação inicialmente `NOT VALID`.
2. `*_rtc_reference_catalogs.sql`
   - releases, códigos NBS/CST IBS-CBS/`cClassTrib`/CST IS, vigência e referência normativa.
3. `*_rtc_rule_versions.sql`
   - conjunto/versão imutável, escopo UF/município/operação/regime, aprovação e sobreposição.
4. `*_rtc_nfe_tax_details.sql`
   - detalhes RTC por documento/item, totais, redução, diferimento, crédito e IS;
   - manter XML como fonte original e snapshot.
5. `*_tax_calculation_memories.sql`
   - input/result hashes, provider/version, etapas, regras, referências e correlation ID.
6. `*_cbs_platform.sql`
   - contas, competências, débitos, créditos, pagamentos, compensações, conciliação e eventos.
7. `*_rtc_obligations_alerts.sql`
   - tipos RTC sem remover tipos legados.
8. `*_rtc_rls_indexes_constraints.sql`
   - RLS, índices, constraints validadas após backfill e testes.

Antes de executar qualquer migration futura: snapshot de schema remoto, backup, diagnóstico de duplicidades, plano de rollback lógico, homologação, métricas e janela controlada.

## Plano priorizado, dependências e estimativa técnica

Estimativas em **dias úteis de engenharia (pessoa-dia)**, sem incluir espera por credenciais/homologação externa ou parecer jurídico.

### P0 — bloqueadores (25–40 pessoa-dias)

- Especificação e biblioteca CNPJ alfanumérico: 6–9.
- Inventário/backfill/dual-read de CNPJ e contratos: 6–10.
- Metadados e validação do pacote XSD oficial RTC: 3–5.
- Modelo de domínio RTC e catálogos mínimos: 6–10.
- Golden tests e CI de CNPJ/XML: 4–6.

**Dependências:** confirmação oficial do algoritmo/formato CNPJ, pacote de schemas/regras vigente e owner fiscal.

### P1 — emissão, leitura e cálculo (35–55 pessoa-dias)

- DTOs, UI e geração XML IBS/CBS/IS: 12–18.
- Parser/persistência/exibição DF-e RTC: 8–12.
- Motor versionado e memória de cálculo: 8–12.
- Adaptador em modo sombra para calculadora oficial: 5–9.
- DANFE, rejeições e testes ponta a ponta: 5–8.

**Depende de P0** e do contrato oficial da calculadora/SEFAZ.

### P2 — Plataforma CBS e Central (28–45 pessoa-dias)

- domínio/apuração CBS e migrations: 8–12.
- credenciais/tokens/cofre e adaptadores: 6–10.
- débitos/créditos/pagamentos/conciliação: 8–12.
- Central RTC e integração com alertas/portal: 6–11.

**Depende de P0**; partes de visualização dependem de P1. Integração real depende de sandbox/credenciais oficiais.

### P3 — transição, escala e governança (20–35 pessoa-dias)

- regras avançadas por município/regime e regimes específicos: 8–12.
- observabilidade, replay, reconciliação e performance: 5–9.
- automação normativa/catalog releases: 4–7.
- depreciação versionada e documentação operacional: 3–7.

**Depende de P1/P2** e de dados reais de homologação.

### Dependências resumidas

`CNPJ canônico + pacote normativo oficial + catálogos` → `domínio/regras RTC` → `cálculo` → `XML/emissão e leitura` → `apuração CBS` → `Central/portal/alertas` → `governança e depreciação`.

Trilhas CNPJ e RTC podem iniciar em paralelo, mas emissão/DF-e/SERPRO dependem da normalização CNPJ definida.

## Critérios mínimos de aceite

- Nenhuma camada remove letras de um CNPJ válido.
- CNPJs numéricos históricos continuam localizáveis.
- Todo XML RTC é validado contra pacote oficial identificado por hash/release.
- Resultado fiscal registra regra, versão, vigência, memória e referência.
- Tributos legados e RTC coexistem por data sem perda.
- Segredos/tokens não aparecem no banco de negócio, frontend ou logs.
- Testes cobrem transição, bordas de vigência, arredondamento, RLS e replay.

## Confirmação explícita

Nesta análise:

- nenhum arquivo existente foi alterado;
- nenhuma migration foi criada ou executada;
- nenhum comando foi executado no Supabase;
- nenhum banco ou ambiente foi acessado ou alterado;
- nenhuma chamada externa foi feita;
- produção não foi acessada;
- nenhum commit, push, deploy ou publicação foi realizado;
- o único arquivo criado foi este relatório solicitado:
  `reports/cont-hub-reforma-tributaria-readiness-analysis-2026-07-30.md`.

