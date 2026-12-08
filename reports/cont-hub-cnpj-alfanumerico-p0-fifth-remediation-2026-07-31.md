# CONT HUB — quinta remediação local de testes do P0 CNPJ alfanumérico

**Data do artefato solicitada:** 2026-07-31  
**Execução local:** 2026-08-04  
**Escopo:** exclusivamente testes e infraestrutura de isolamento do projeto de testes  
**Classificação recomendada:** **pronto para quinta revisão**, sem declarar o P0 aprovado

## 1. Resumo executivo

Os cinco blockers internos da quarta revisão foram tratados somente em testes. `ReleaseLockAsync` passou a ser chamado no repository real com transporte falso e inspeção de URL, filtro, payload e erro HTTP. A fixture concorrente agora representa exatamente o mesmo tenant/cliente/certificado/ambiente e valida a query antes de responder. Quatro escopos divergentes foram separados. Os testes SERPRO/DF-e agora usam ambiente temporário restaurável, coleção não paralela e descarte explícito de handler/`HttpClient`. O teste Admin observa payloads completos existentes no modelo, apps e fallback legado. O teste SERPRO comprova duas organizações com credenciais, leituras e documentos independentes.

Resultados finais: **20/20 testes TypeScript** e **242/242 testes .NET** aprovados; lint e builds aprovados; `git diff --check` aprovado, com apenas avisos informativos LF/CRLF. Nenhum SQL, migration, rollback, banco ou chamada externa foi executado.

## 2. Estado inicial do worktree

Antes de qualquer edição foi executado `git status --short`. O worktree já continha as implementações, remediações, testes, migration, rollback, diagnósticos e relatórios anteriores. Todos foram preservados. Não foi usado `git reset`, `clean`, `restore`, `checkout` ou qualquer descarte.

## 3. Testes de ReleaseLockAsync

Foram adicionados testes que chamam diretamente `SupabaseDfeRepository.ReleaseLockAsync` com `HttpClient` real ligado a `RecordingHandler` local:

- URL usa `id=eq.state-org-a&select=*`;
- método é `PATCH`;
- `lock_token` é limpo para string vazia;
- `locked_at` é removido do JSON porque o serializer omite valores nulos;
- status muda para `success`;
- `last_nsu`, `max_nsu` e status SEFAZ são preservados no payload;
- não há CNPJ nem `organization_id` no filtro de liberação: a identidade é o `stateId` adquirido;
- resposta HTTP 500 falsa é propagada como `InvalidOperationException`;
- somente uma request interceptada ocorre em cada cenário;
- nenhuma conexão real é possível.

O nome real do campo do modelo é `locked_at`, não `lock_acquired_at`. O teste segue o contrato existente sem inventar coluna.

## 4. Correção da fixture de concorrência

`AcquireLockAsync_blocks_other_running_sync_for_same_logical_scope` agora devolve:

- `organization_id = org-1`;
- `client_id = client-1`;
- `certificate_id = cert-1`;
- `environment = producao`.

Antes de retornar o estado ativo, o handler exige que a query contenha o filtro construído por `BuildSyncScopeFilter` para esse mesmo escopo. Uma resposta de cliente/certificado diferente já não pode fazer o caso passar. O nome do teste corresponde ao comportamento real.

## 5. Testes de escopos diferentes

Uma theory separada cobre, isoladamente:

- organização diferente;
- cliente diferente;
- certificado diferente;
- ambiente diferente.

Em cada linha, o fake valida a query própria do escopo, devolve ausência de lock concorrente e observa o PATCH de aquisição. A aquisição verifica o filtro completo `id=eq.state-1&select=*` e o `lock_token` do payload, não apenas a existência de PATCH. A identidade continua independente de CNPJ.

## 6. Restauração de variáveis de ambiente

Foi criado `TemporaryEnvironment`, que:

1. captura o valor anterior de cada variável;
2. define apenas valores temporários de teste;
3. restaura os valores anteriores em `Dispose`;
4. executa a restauração mesmo em exceção por uso com `using`/`finally`.

As classes novas/afetadas de SERPRO, sync state e lock usam esse escopo. Um teste de erro de transporte captura os valores externos ao escopo e confirma sua restauração no `finally`.

Nenhum `.env` ou configuração real da aplicação foi modificado. Os valores usados são exclusivamente `https://unit-test.supabase.co` e chaves literais de teste, sempre interceptados pelo handler.

## 7. Isolamento e paralelismo dos testes

Foi criada a coleção xUnit `Supabase test environment` com `DisableParallelization = true`, aplicada às três classes que manipulam as variáveis globais. Isso evita disputa entre elas e outras classes durante seu ciclo.

Todos os novos usos de `RecordingHandler` e `HttpClient` passaram a usar descarte explícito. Os repositories recebem somente o cliente com handler falso; não há fallback para rede. Module mocks TypeScript continuam vinculados ao `TestContext`. Os testes não iniciam browser, servidor, banco ou Supabase.

## 8. Payload completo Admin

`tests/adminClientService.test.ts` continua importando e chamando realmente `saveAdminClient`, com o módulo Supabase de produção substituído pelo fake.

Agora são validados:

- `organizations`: filtro por `org-1`, `name`, CNPJ canônico e `active`;
- `admin_client_profiles`: `organization_id`, contato, email, telefone, CEP, endereço, complemento, bairro, cidade, UF, desconto, isenção, notas e timestamp;
- `organization_app_subscriptions`: organização, aplicação, nome, status, preço, desconto, isenção, datas e `onConflict`;
- fallback legado: campos suportados preservados e campos novos incompatíveis omitidos;
- ausência de `org-2` em todos os calls do cenário;
- entradas inválidas continuam produzindo zero chamadas;
- vazio permanece permitido e persistido como vazio;
- formatos canônico, formatado, minúsculo e numérico permanecem cobertos.

Plano, limites e configurações genéricas não existem em `AdminClient` nem nos payloads de `saveAdminClient`; portanto não foram inventados. Os equivalentes reais cobertos são status ativo, status/preço/desconto dos apps e campos administrativos existentes.

## 9. Segregação SERPRO entre organizações

O novo cenário usa o repository real e um único handler observável para:

- organização A / cliente A / CNPJ contratual alfanumérico;
- organização B / cliente B / CNPJ contratual numérico;
- ambientes homologação e produção distintos;
- `tax_id` bruto diferente por tenant.

São verificadas oito requests: duas credenciais, duas auditorias, duas leituras e dois documentos. Cada payload contém somente seu `organization_id`; cada leitura contém somente o tenant/ambiente esperado; documentos mantêm `client_id` correto e `tax_id` bruto; `contract_cnpj` permanece canônico; `on_conflict` permanece `organization_id,environment`. Nenhuma request é reaproveitada entre tenants. O caso DV inválido continua exigindo zero requests.

## 10. Arquivos criados

- `backend/nfe-api.tests/SupabaseTestEnvironment.cs`;
- `reports/cont-hub-cnpj-alfanumerico-p0-fifth-remediation-2026-07-31.md`.

## 11. Arquivos modificados

- `backend/nfe-api.tests/SupabaseDfeRepositoryLockTests.cs`;
- `backend/nfe-api.tests/SupabaseDfeSyncStateCnpjTests.cs`;
- `backend/nfe-api.tests/SupabaseSerproRepositoryCnpjTests.cs`;
- `tests/adminClientService.test.ts`.

Nenhum arquivo de produção foi alterado nesta remediação.

## 12. Quantidade anterior e final de testes TypeScript

- Antes: **20**;
- Depois: **20**;
- Resultado final: **20 aprovados, 0 falhas**.

As asserções Admin foram ampliadas dentro do caso de fronteira real existente, por isso a contagem top-level não mudou.

## 13. Quantidade anterior e final de testes .NET

- Antes: **235**;
- Depois: **242**;
- Resultado final: **242 aprovados, 0 falhas, 0 ignorados**.

O crescimento considera dois casos de liberação, quatro linhas da matriz de escopo e um cenário SERPRO multitenant.

## 14. Resultado de lint, builds e testes

| Comando | Resultado final |
|---|---|
| `npm.cmd test` | aprovado, 20/20; warning esperado de module mocking experimental |
| `npm.cmd run lint` | aprovado |
| `npm.cmd run build` | aprovado; warning de chunk maior que 500 kB |
| `dotnet build backend/nfe-api.tests/ContHub.NfeApi.Tests.csproj --no-restore` | aprovado, 0 avisos, 0 erros |
| `dotnet test backend/nfe-api.tests/ContHub.NfeApi.Tests.csproj --no-restore` | aprovado, 242/242 |
| `git diff --check` | aprovado; somente avisos LF/CRLF |
| `git status --short` | executado antes das alterações e na conferência final |

Durante a iteração, a primeira execução .NET revelou que o repository adiciona `&select=*` ao PATCH; as expectativas foram alinhadas à URL real. A segunda revelou que nulos são omitidos pelo serializer; o teste passou a exigir ausência de `locked_at`. Após esses ajustes exclusivamente de teste, build e suite finais passaram.

## 15. SQL executado ou não executado

**Nenhum SQL foi executado.** O teste SQL também não foi executado. Nenhuma migration ou rollback foi executado. Nenhum PostgreSQL ou Supabase foi acessado.

## 16. Ocorrências restantes

- Module mocking do Node permanece experimental: ressalva externa/baixa já conhecida.
- Performance do dual-read continua não medida: fora do escopo desta remediação.
- Schemas NF-e/DF-e continuam numéricos: preservados deliberadamente.
- Testes antigos fora deste conjunto podem possuir padrões próprios de ambiente; as três classes P0 afetadas agora estão restauráveis e não paralelas.
- `locked_at` nulo é omitido no JSON, conforme configuração real do serializer, em vez de enviado explicitamente como `null`.

Não restou blocker interno dos cinco itens solicitados nesta remediação.

## 17. Riscos externos

- Teste SQL ainda depende de PostgreSQL local descartável em etapa autorizada.
- Diagnóstico SQL depende de `psql` e de autorização própria.
- Capabilities reais de SERPRO/SEFAZ e certificados continuam não homologadas.
- DEV e produção não foram acessados nem autorizados.
- Warning experimental do module mock e warning de tamanho de chunk permanecem não bloqueadores.

## 18. Classificação recomendada

**PRONTO PARA QUINTA REVISÃO.**

Essa classificação significa apenas que os cinco blockers internos de testes da quarta revisão foram tratados e as validações locais permitidas passaram. Não significa P0 aprovado, migration autorizada, DEV autorizado ou produção autorizada.

## 19. Confirmação explícita

- Nenhuma migration foi executada.
- Nenhum rollback foi executado.
- Nenhum SQL foi executado.
- O teste SQL não foi executado.
- Nenhum banco local ou remoto foi acessado.
- Nenhuma chamada externa real foi realizada.
- Nenhuma credencial real foi acessada.
- Nenhum arquivo `.env` foi acessado ou alterado.
- Produção não foi acessada.
- Não houve commit.
- Não houve push.
- Não houve deploy.
- Não houve publicação.
- IBS, CBS e Imposto Seletivo não foram iniciados.
- Schemas NF-e/DF-e não foram alterados.
- Todos os relatórios anteriores foram preservados.
- Todo o worktree anterior foi preservado.
