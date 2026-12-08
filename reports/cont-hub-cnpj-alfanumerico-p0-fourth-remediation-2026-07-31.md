# CONT HUB — quarta remediação local de testes e testabilidade do P0 CNPJ alfanumérico

**Data:** 2026-07-31  
**Escopo:** exclusivamente testes/testabilidade no worktree local  
**Classificação recomendada:** **pronto para quarta revisão**, sem declarar o P0 aprovado

## 1. Resumo executivo

Os blockers de testabilidade apontados na terceira revisão foram tratados sem executar SQL, migration, rollback ou chamada externa. O teste SQL passou a usar cópias literais das definições legada, nova e de rollback em `pg_temp`, com comparação por `pg_get_functiondef`. `saveAdminClient` é chamado com módulo Supabase falso e tem payload/zero chamadas observados. A decisão real de match fiscal foi extraída para componente usado pelo service. Repositories SERPRO e DF-e são exercitados com `HttpMessageHandler` falso, capturando filtros e payloads. O dual-read testa os adapters realmente usados pelo frontend. O gate pré-SEFAZ usado pelo fluxo aceita uma operação injetada, comprovando zero chamadas para CNPJ alfanumérico/inválido.

Resultados: TypeScript passou de 19 para **20 testes**; .NET passou de 216 para **235 testes**. Lint, builds, testes e `git diff --check` foram aprovados. O teste SQL não foi executado.

## 2. Estado inicial do worktree

Antes das alterações foi registrado `git status --short`. O worktree já continha as alterações e relatórios das implementações/revisões anteriores, todos preservados. Não houve reset, clean, restore, checkout ou descarte.

## 3. Correção do teste de migration e rollback

O bloco simplificado foi substituído por funções `pg_temp` equivalentes às definições reais:

- versão anterior de `format_br_cnpj`;
- nova `normalize_br_cnpj` com contratos/erros/shape reais;
- nova `is_valid_br_cnpj` com pesos, ASCII-48, módulo e repetição;
- nova `format_br_cnpj`, incluindo `STRICT` e apresentação;
- rollback na ordem real: restauração do formatter, drop validator, drop normalizer.

O teste guarda a definição anterior em tabela temporária e a compara após rollback com `pg_get_functiondef`.

## 4. Fidelidade entre migration, rollback e teste SQL

As únicas adaptações são nomes/schema (`public.*` para `pg_temp.rollback_*`). Algoritmo, ordem e flags funcionais foram copiados. Divergência na definição legada restaurada faz o assert de `pg_get_functiondef` falhar. As auxiliares precisam existir/funcionar antes do rollback e estar ausentes depois. Tudo permanece entre `BEGIN` e `ROLLBACK`, sem `COMMIT`.

Risco residual: fidelidade foi revisada estaticamente, pois PostgreSQL não foi executado nesta tarefa.

## 5. Teste real de saveAdminClient

`tests/adminClientService.test.ts` usa module mock de `src/services/supabase.ts`, importa e chama realmente `saveAdminClient`. A API pública de produção permanece inalterada.

São cobertos alfanumérico, numérico, minúsculo, formatado, canônico, vazio, DV inválido, parcial, excesso e caractere inválido. O fluxo Admin existente atualiza `organizations`; a criação/atualização do perfil é feita pelo `upsert` já existente e também é observada.

## 6. Teste de payload e zero chamadas Admin

O fake registra `from`, `update`, `upsert`, payload e `.eq`. Para todos os inválidos, a lista permanece vazia. Para válidos:

- `organizations` recebe CNPJ canônico;
- filtro é `id = org-1`;
- nome/demais dados principais permanecem;
- `admin_client_profiles` recebe upsert;
- vazio permanece permitido.

## 7. Teste de MatchClient

Foi criado `ManualRevenueClientMatcher`, efetivamente chamado por `ManualRevenueImportService.BuildPreviewItemAsync`. A decisão recebe organização, identidade fiscal e candidates tipados.

Os testes cobrem CNPJ alfanumérico/numérico, formatado/canônico, caixa, CPF, unknown, DV inválido, zero/um/múltiplos matches, tenant divergente e colisão por letras distintas.

## 8. Testes de FiscalIdentity

Os testes existentes e novos comprovam preservação de `RawValue`, canonicalização somente depois da classificação, CPF independente, unknown sem match e letras preservadas. `ManualRevenueClientMatcher` utiliza diretamente `FiscalIdentifier.Identify`.

## 9. Testes de payload SERPRO

`SupabaseSerproRepositoryCnpjTests` instancia o repository real com `HttpClient`/handler falso. São capturados:

- `contract_cnpj` alfanumérico/minúsculo e numérico como canônico;
- `organization_id` e ambiente no payload;
- `on_conflict=organization_id,environment` no filtro;
- DV inválido com zero requests;
- `tax_id` bruto alfanumérico, `client_id` e tenant em documento manual.

## 10. Testes de segregação SERPRO

Filtros e payloads incluem organização e, quando aplicável, cliente. O builder real do repository é observado, não apenas `NormalizeContractCnpj`. A suíte de rules continua deixando explícito que configuração pronta não homologa capability externa.

## 11. Testes de criação e reutilização de sync state DF-e

`SupabaseDfeSyncStateCnpjTests` chama `GetOrCreateSyncStateAsync` real com transporte falso:

- estado existente é reutilizado para CNPJ formatado/canônico/caixa, sem POST;
- ausência gera POST com atributo CNPJ canônico;
- filtro contém organização, cliente, certificado e ambiente, sem CNPJ;
- cada dimensão lógica altera o scope.

## 12. Testes de lock DF-e

O nome legado foi corrigido para “same logical scope”. Permanecem testes de cooldown, lock concorrente e aquisição. Foi adicionado lock expirado recuperável. A identidade lógica ignora CNPJ e varia por organização/cliente; filtros reais incluem certificado/ambiente. Release continua pelo `stateId`, preservando a identidade do estado adquirido.

## 13. Testes de dual-read

`applyDfeTenantScope` e `applyDfeSearch` foram exportados e continuam sendo usados por `listNfeDocuments`. O teste aplica ambos sobre query fake e verifica:

- `organization_id`, `client_id` e ativo antes da busca;
- variantes canônica, formatada, maiúscula e minúscula;
- nenhum Supabase real.

## 14. Teste de bloqueio pré-SEFAZ

`RunAfterDistributionCnpjGate` é usado em `LoadContextAsync` e só executa a operação fornecida depois de `ValidateDistributionCnpj`.

Testes comprovam:

- alfanumérico maiúsculo/minúsculo: exceção e zero chamadas;
- DV inválido: zero chamadas;
- numérico válido: exatamente uma chamada ao fake e canônico inalterado.

NSU/chave não participam do gate nem foram alterados.

## 15. Arquivos criados

- `backend/nfe-api/Services/ManualRevenueClientMatcher.cs`
- `backend/nfe-api.tests/ManualRevenueClientMatcherTests.cs`
- `backend/nfe-api.tests/SupabaseSerproRepositoryCnpjTests.cs`
- `backend/nfe-api.tests/SupabaseDfeSyncStateCnpjTests.cs`
- `backend/nfe-api.tests/SefazDfeCnpjGateTests.cs`
- `tests/sefazDocumentQuery.test.ts`
- este relatório

## 16. Arquivos modificados nesta remediação

- `package.json`
- `tests/adminClientService.test.ts`
- `src/services/adminClientService.ts` (somente extensões explícitas para module mock Node)
- `src/services/sefazDocumentService.ts` (adapters de query exportados e usados pelo fluxo real)
- `backend/nfe-api/Services/ManualRevenueImportService.cs`
- `backend/nfe-api/Services/SupabaseSerproRepository.cs`
- `backend/nfe-api/Services/SefazDfeDistributionService.cs`
- `backend/nfe-api.tests/SupabaseDfeRepositoryLockTests.cs`
- `supabase/tests/20260730_cnpj_alphanumeric_compatibility_tests.sql`

## 17. Quantidade de testes TypeScript

- anterior: **19**;
- final: **20**;
- resultado: 20 aprovados, 0 falhas.

O runner habilita module mocks experimentais do Node. Há aviso de estabilidade da API, mas os mocks são restaurados pelo `TestContext`, não dependem de ordem e não iniciam browser/servidor.

## 18. Quantidade de testes .NET

- anterior: **216**;
- final: **235**;
- resultado: 235 aprovados, 0 falhas/ignorados.

Os handlers HTTP usam somente `https://unit-test.supabase.co` como URI lógica interceptada localmente; nenhuma conexão é aberta.

## 19. Resultado de lint, builds e testes

| Comando | Resultado |
|---|---|
| `npm.cmd test` | aprovado, 20/20 |
| `npm.cmd run lint` | aprovado |
| `npm.cmd run build` | aprovado; aviso de chunk >500 kB |
| `dotnet build ... --no-restore` | aprovado, 0 avisos/erros |
| `dotnet test ... --no-restore` | aprovado, 235/235 |
| `git diff --check` | aprovado; apenas avisos informativos LF/CRLF |
| `git status --short` | executado no início e ao final |

Durante a iteração, um build TypeScript identificou instanciação genérica profunda no adapter DF-e; a tipagem foi limitada sem alterar o comportamento e o build final passou.

## 20. Teste SQL

**Não executado.** Nenhum PostgreSQL, Supabase ou banco remoto/local foi acessado. O arquivo foi apenas alterado/revisado estaticamente.

## 21. Ocorrências restantes

- Testes Admin agora chamam `saveAdminClient`: corrigido.
- Testes SERPRO ainda mantêm casos unitários de `NormalizeContractCnpj`, mas também exercitam repository/payload real: legítimo.
- Builders DF-e continuam testados, acompanhados de repository real, query adapter real e gate usado em produção: corrigido.
- `MatchClient` privado foi substituído pelo matcher usado pelo service: corrigido.
- Funções SQL simplificadas foram removidas: corrigido.
- Mocks sem assert de chamadas nos blockers: corrigido.
- CNPJ permanece fora da identidade do lock: legítimo.
- `tax_id` permanece bruto: legítimo.
- SQL não executado e capabilities externas: risco externo.

## 22. Riscos externos

- O teste SQL fiel ainda precisa ser executado em PostgreSQL local descartável numa etapa autorizada.
- Module mocking do Node é experimental e emite warning; o runner atual (Node 24) o suporta.
- Capability externa de SERPRO/BrasilAPI/SEFAZ e certificados permanece não homologada.
- Schemas NF-e/DF-e continuam numéricos e transmissão alfanumérica permanece bloqueada.
- Performance do dual-read requer medição futura.

## 23. Classificação recomendada

**Pronto para quarta revisão.**

Isso significa que os blockers internos de testes/testabilidade foram tratados e as validações locais passaram. Não significa P0 aprovado, migration autorizada, DEV autorizado ou produção autorizada.

## 24. Confirmação explícita

- Nenhuma migration foi executada.
- Nenhum rollback foi executado.
- Nenhum SQL foi executado.
- Nenhum banco local ou remoto foi acessado.
- Nenhuma chamada externa real foi realizada.
- Produção não foi acessada.
- Nenhum arquivo `.env` ou credencial foi alterado.
- Não houve commit.
- Não houve push.
- Não houve deploy.
- Não houve publicação.
- Nenhum schema NF-e/DF-e foi alterado.
- Nenhum trabalho IBS/CBS/Imposto Seletivo foi iniciado.
- `CertificateService.cs` não foi alterado.
- Todo o worktree anterior foi preservado.
