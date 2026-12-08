# CONT HUB — terceira remediação local direcionada do P0 do CNPJ alfanumérico

**Data:** 2026-07-31  
**Escopo:** worktree local de `sistema-web-pessoal`  
**Classificação recomendada:** **pronto para terceira revisão**, sem declarar o P0 aprovado

## 1. Resumo executivo

Os blockers N-01 a N-06 da segunda revisão foram tratados localmente. O fluxo Admin valida e canonicaliza tanto no submit quanto na fronteira do service; o diagnóstico passou a descobrir tabelas e colunas pelo catálogo e executar apenas `SELECT` para objetos existentes; dependências PL/pgSQL agora são analisadas por catálogo, definição textual e cadeia de triggers; foi criado rollback operacional transacional; o teste SQL ganhou `ON_ERROR_STOP`, matriz de casos e ensaio real do DDL de rollback em `pg_temp`; e foram adicionados testes direcionados para Admin, BrasilAPI, identidade fiscal/`tax_id`, SERPRO e DF-e.

Validações locais: lint aprovado, build frontend aprovado, 19/19 testes TypeScript aprovados, build .NET aprovado sem avisos/erros e 216/216 testes .NET aprovados. Nenhum SQL foi executado.

## 2. Estado inicial do worktree

Antes das alterações foi executado `git status --short`. O worktree já continha 33 arquivos rastreados modificados e arquivos não rastreados das etapas anteriores, incluindo núcleo CNPJ, migration, diagnóstico, testes e relatórios. Nada foi descartado, restaurado ou sobrescrito por operação Git. O estado inicial integral permanece registrado na saída da tarefa e foi preservado.

## 3. Correção de N-01

- `AdminClients.handleSaveClient` normaliza com `normalizeCnpj`, valida com `isValidCnpj`, apresenta mensagens específicas e envia o CNPJ canônico.
- A digitação continua usando `formatCnpjInput`, permitindo valor parcial apenas enquanto o formulário está aberto.
- `saveAdminClient` chama `prepareAdminClientForSave` antes da primeira operação Supabase; caller incorreto não alcança o repository com valor inválido.
- A regra existente foi preservada: organização pode continuar sem CNPJ e vazio é persistido como `''`.
- O exemplo `12.ABC.345/01DE-35` resulta em `12ABC34501DE35`; o numérico válido também é canonicalizado.

## 4. Correção de N-02

O diagnóstico não contém mais `FROM public.<tabela-opcional>` estático. Ele:

1. inventaria colunas candidatas em `information_schema.columns`;
2. informa tabelas esperadas ausentes com `to_regclass`;
3. gera consultas `SELECT` por coluna realmente existente;
4. usa `psql \gexec` exclusivamente para executar esses `SELECT` gerados;
5. continua útil em schema parcialmente reconciliado.

Não há `CREATE`, tabela temporária, `DO`, `CALL`, DDL, DML ou chamada de função de negócio no diagnóstico.

## 5. Correção de N-03

O diagnóstico produz quatro resultados separados:

- A: dependências registradas em `pg_depend`;
- B: referências textuais obtidas com `pg_get_functiondef`;
- C: triggers, funções de trigger e definições obtidas com `pg_get_triggerdef`/`pg_get_functiondef`;
- D: referências textuais sem dependência catalogada confirmada.

O próprio script registra que correspondência textual é evidência estática e não prova absoluta de execução.

## 6. Correção de N-04

Foi criado `supabase/migrations/rollback/20260730_cnpj_alphanumeric_compatibility_rollback.sql`. O arquivo:

- habilita `ON_ERROR_STOP` e abre transação;
- restaura a definição anterior exata de `public.format_br_cnpj(text)` encontrada nas migrations de 2026-05-28 e 2026-05-29;
- remove o comentário introduzido pela migration, pois a versão anterior não tinha comentário;
- remove `public.is_valid_br_cnpj(text)` e `public.normalize_br_cnpj(text)` na ordem correta;
- usa `RESTRICT`, nunca `CASCADE`, para interromper diante de dependências novas;
- solicita reload do PostgREST, seguindo o padrão da migration original;
- termina com `COMMIT` e contém aviso explícito de não execução automática.

A migration principal agora referencia esse rollback operacional e exige diagnóstico prévio de dependências.

## 7. Correção de N-05

O teste SQL agora possui `\set ON_ERROR_STOP on`, `BEGIN`, ausência de `COMMIT` e `ROLLBACK` obrigatório. Cobre exemplo oficial, CNPJ numérico, primeiro e segundo DV inválidos, tamanho, caractere, repetição, `NULL`, vazio, minúsculas, formatado/canônico, inserts/updates vazios, inserts/updates alfanuméricos, trigger e apresentação esperada.

O rollback DDL é ensaiado de verdade em funções de `pg_temp`: instala contrato anterior, substitui por contrato novo, executa restauração e `DROP ... RESTRICT`, e comprova comportamento anterior e ausência das auxiliares. Nenhum objeto público real é alterado por esse ensaio.

## 8. Correção de N-06

Foram adicionadas ou ampliadas suítes para:

- boundary Admin e payload canônico;
- capability/fetch fake da BrasilAPI;
- importação contábil alfanumérica e numérica;
- identidade fiscal, raw, CPF, unknown e DV inválido;
- chaves lógicas sem colisão por remoção de letras;
- boundary de CNPJ contratual SERPRO;
- escopo de sync state e identidade de lock DF-e;
- dual-read canônico/formatado/caixa, já exercitado pela suíte TypeScript.

## 9. Fluxo administrativo

`src/utils/adminClientCnpj.ts` concentra uma função pura testável. `src/services/adminClientService.ts` reexporta e aplica essa função antes de construir qualquer query. Valores inválidos causam exceção antes da primeira chamada ao Supabase. O formulário também valida para fornecer feedback imediato e claro.

## 10. Diagnóstico tolerante a schema

A abordagem é específica para `psql`, porque `\gexec` permite que o catálogo produza uma consulta separada para cada coluna existente sem criar função auxiliar nem usar SQL dinâmico PL/pgSQL. Todos os comandos gerados começam com `select` e apenas leem a relação identificada pelo catálogo.

## 11. Dependências PL/pgSQL

As buscas incluem `format_br_cnpj`, `normalize_br_cnpj`, `is_valid_br_cnpj`, `normalize_client_fields`, `cnpj` e `tax_id`, com namespace, nome da função, tabela/função do trigger e definição completa para revisão humana.

## 12. Migration e rollback

A migration continua aditiva, sem backfill, índice, constraint ou remoção de histórico. O rollback é arquivo separado para evitar execução acidental e é transacional. `DROP ... RESTRICT` pode falhar se consumidores tiverem sido criados depois da migration; isso é proteção deliberada e requer diagnóstico/revisão antes do rollback.

## 13. Teste SQL

**Não executado:** PostgreSQL local descartável não foi identificado/disponibilizado, e usar Supabase remoto é proibido.

Comandos futuros, exclusivamente em banco local descartável:

```powershell
psql -X -v ON_ERROR_STOP=1 -d <BANCO_LOCAL_DESCARTAVEL> -f supabase/migrations/20260730_cnpj_alphanumeric_compatibility.sql
psql -X -v ON_ERROR_STOP=1 -d <BANCO_LOCAL_DESCARTAVEL> -f supabase/tests/20260730_cnpj_alphanumeric_compatibility_tests.sql
```

Para ensaiar o arquivo operacional completo, usar outro banco local descartável e executar explicitamente o rollback após a migration; nunca apontar esses comandos para DEV remoto ou produção.

## 14. Testes Admin

`tests/adminClientService.test.ts` cobre alfanumérico, numérico, formatado, canônico, minúsculas, vazio, DV inválido, parcial, excesso e caractere inválido. A função testada é exatamente a fronteira aplicada por `saveAdminClient`; portanto entradas inválidas falham antes do acesso Supabase.

## 15. Testes BrasilAPI

`tests/brasilApiCapability.test.ts` cobre numérico compatível, alfanumérico maiúsculo/minúsculo incompatível sem perda de letras, DV/tamanho/caractere inválidos e fetch injetado. Apenas o numérico válido aciona o fake; nenhum fetch real é realizado.

## 16. Testes de importação e tax_id

As suítes .NET cobrem importação com CNPJ alfanumérico e numérico, rejeição de DV, preservação e classificação do raw, CPF e unknown. `FiscalIdentifier.Identify` tornou o contrato testável e o match do serviço continua restrito a CNPJ válido. Chaves lógicas preservam letras e identidades distintas não colidem.

## 17. Testes SERPRO

O boundary `NormalizeContractCnpj` é testado com CNPJ alfanumérico, numérico e DV inválido. `tax_id` permanece enviado bruto nos payloads existentes e não há `NormalizeDigits` nesse caminho. A suíte também documenta que credenciais locais prontas não equivalem a capability externa homologada. Nenhum Supabase foi acessado.

## 18. Testes DF-e

`BuildSyncScopeFilter` e `BuildLockIdentity` explicitam/testam organização, cliente, certificado e ambiente. CNPJ não participa da identidade do lock; organizações/clientes diferentes não compartilham identidade. A consulta de estado usa o mesmo builder. O dual-read permanece testado em `cnpjReadVariants`; NSU e chave de acesso não foram alterados. O gate de transmissão alfanumérica continua antes da chamada SEFAZ.

## 19. Contrato de igualdade canônica

Comentários em TypeScript e C# agora afirmam que `taxIdentifiersEqual`/`EqualsCanonical` comparam representação canônica, não substituem `isValidCnpj`/`IsValidCnpj` e não autorizam isoladamente persistência ou integração.

### Matriz de capability

| Fluxo | Cadastro/persistência local | Leitura histórica | Chamada externa alfanumérica |
|---|---|---|---|
| Admin | aceita válido e persiste canônico; vazio preservado | exibe valor existente | não aplicável |
| CNPJ.ws | aceita somente após validação; gate próprio | não aplicável | bloqueada quando capability incompatível |
| BrasilAPI | preserva fallback alfanumérico | não aplicável | bloqueada; somente numérico válido chama provider |
| SERPRO | contrato CNPJ canônico; `tax_id` bruto | segregação organizacional mantida | não considerada homologada pela configuração local |
| NF-e/NFC-e | cadastro aceita alfanumérico | histórico preservado | bloqueada para leiaute/chave atuais |
| DF-e | writes canônicos | variantes canônica/formatada/caixa | distribuição alfanumérica bloqueada |

## 20. Arquivos criados nesta terceira remediação

- `src/utils/adminClientCnpj.ts`
- `tests/adminClientService.test.ts`
- `tests/brasilApiCapability.test.ts`
- `supabase/migrations/rollback/20260730_cnpj_alphanumeric_compatibility_rollback.sql`
- este relatório

## 21. Arquivos modificados nesta terceira remediação

- `api/clientes/importar-documento.ts`
- `src/pages/admin/AdminClients.tsx`
- `src/services/adminClientService.ts`
- `src/utils/fiscalIdentifiers.ts`
- `backend/nfe-api/Services/FiscalIdentifier.cs`
- `backend/nfe-api/Services/ManualRevenueImportService.cs`
- `backend/nfe-api/Services/SupabaseSerproRepository.cs`
- `backend/nfe-api/Services/SupabaseDfeRepository.cs`
- `backend/nfe-api.tests/AccountingImportParserTests.cs`
- `backend/nfe-api.tests/FiscalIdentifierTests.cs`
- `backend/nfe-api.tests/ManualRevenueImportRulesTests.cs`
- `backend/nfe-api.tests/SerproDomainRulesTests.cs`
- `backend/nfe-api.tests/SupabaseDfeRepositoryLockTests.cs`
- `supabase/diagnostics/20260730_cnpj_alphanumeric_compatibility_diagnostic.sql`
- `supabase/migrations/20260730_cnpj_alphanumeric_compatibility.sql`
- `supabase/tests/20260730_cnpj_alphanumeric_compatibility_tests.sql`

## 22. Resultado de lint, builds e testes

| Comando | Resultado |
|---|---|
| `npm test` | primeira tentativa não iniciou: PowerShell bloqueou `npm.ps1` |
| `npm.cmd test` | aprovado, 19/19 |
| `npm.cmd run lint` | aprovado |
| `npm.cmd run build` | aprovado; apenas aviso de chunk acima de 500 kB |
| `dotnet build backend/nfe-api.tests/ContHub.NfeApi.Tests.csproj --no-restore` | aprovado, 0 avisos, 0 erros |
| `dotnet test backend/nfe-api.tests/ContHub.NfeApi.Tests.csproj --no-restore` | aprovado, 216/216 |
| `git diff --check` | aprovado; somente avisos informativos LF/CRLF |

## 23. Teste SQL executado ou não executado

Não executado. Foi somente revisado estaticamente. Nenhum PostgreSQL/Supabase local ou remoto foi acessado.

## 24. Ocorrências restantes

- `onlyDigits`/`replace(/\D/g, '')` em `api/clientes/importar-documento.ts` serve exclusivamente a CEP; não processa CNPJ.
- Demais ocorrências TypeScript localizadas tratam telefone, CEP, NCM, CEST, CFOP, chave NF-e, NSU ou outros campos ainda numericamente definidos.
- Não foi encontrada chamada `NormalizeDigits` aplicada a CNPJ ou `tax_id` nos caminhos revisados.
- O diagnóstico ainda usa `pg_depend`, mas apenas como fonte A; definições textuais e triggers são fontes independentes B/C/D.
- Não restam referências estáticas do diagnóstico a tabelas opcionais.
- Rollback não está mais descrito apenas em comentário.
- Teste SQL possui `ON_ERROR_STOP`.
- Fetch BrasilAPI está atrás de validação e capability explícitas.
- Admin service valida antes do primeiro acesso ao repository.
- Dual-read/lock possuem testes; o dual-read com `ILIKE` e wildcards pode exigir avaliação de performance futura, sem risco de segregação identificado.

## 25. Riscos externos

- Capability efetiva de Receita Federal, SERPRO, BrasilAPI, NF-e/NFC-e, DF-e e certificados depende de especificações/homologações externas não exercitadas nesta etapa.
- O diagnóstico e os scripts de migration/rollback/teste ainda precisam ser executados em PostgreSQL local descartável antes de qualquer consideração sobre DEV.
- `DROP ... RESTRICT` interromperá corretamente o rollback se surgirem dependências novas.
- O build mantém aviso preexistente de bundle grande, fora do P0 de CNPJ.

## 26. Classificação recomendada

**Pronto para terceira revisão.** Isso significa apenas que os blockers internos conhecidos foram remediados e as validações locais disponíveis passaram. Não significa P0 aprovado, autorização de migration, homologação externa ou prontidão para produção.

## 27. Confirmação explícita

- Nenhuma migration foi executada.
- Nenhum SQL remoto foi executado.
- Nenhum banco remoto foi acessado.
- Nenhuma chamada externa real foi realizada.
- Produção não foi acessada.
- Nenhuma credencial ou arquivo `.env` foi alterado.
- Não houve commit.
- Não houve push.
- Não houve deploy.
- Não houve publicação.
- Nenhum schema NF-e/DF-e foi alterado.
- Transmissão para CNPJ alfanumérico não foi liberada.
- `CertificateService.cs` não foi alterado.
- O worktree anterior, seus relatórios e suas alterações foram preservados.
