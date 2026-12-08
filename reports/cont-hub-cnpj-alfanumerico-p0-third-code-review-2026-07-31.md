# CONT HUB — terceira revisão técnica independente do P0 do CNPJ alfanumérico

**Data:** 2026-07-31  
**Escopo:** worktree local de `sistema-web-pessoal` após a terceira remediação  
**Método:** revisão estática, somente leitura; nenhum teste, build, lint, SQL ou serviço foi executado

## 1. Resumo executivo

**Classificação final: REPROVADO.**

A terceira remediação corrigiu funcionalmente N-01, tornou o diagnóstico adequado para execução somente leitura via `psql` (N-02), ampliou corretamente a análise PL/pgSQL (N-03) e criou migration/rollback estaticamente coerentes para teste controlado (N-04). Não foi identificada regressão crítica ou alta no fluxo Admin, no gate BrasilAPI ou na segregação lógica DF-e.

Entretanto, N-05 e N-06 não foram integralmente corrigidos:

1. o ensaio de rollback SQL usa funções simplificadas que não reproduzem a migration real nem o rollback real; ele comprova apenas substituição e remoção de funções temporárias, não a compatibilidade do DDL operacional;
2. o teste Admin exercita somente o helper puro, não `saveAdminClient`, e não observa que nenhuma chamada Supabase ocorre;
3. os testes de importação não exercitam `ManualRevenueImportService.MatchClient`;
4. os testes SERPRO não observam payload, `tax_id` bruto nem segregação organizacional do repository;
5. os testes DF-e não exercitam criação/reutilização do sync state, dual-read no service real nem bloqueio alfanumérico anterior ao cliente SEFAZ.

Assim, o P0 funcional local está **aprovado com ressalvas pela inspeção estática**, mas o conjunto P0 solicitado permanece reprovado por harness SQL e cobertura obrigatória incompletos. Nenhuma autorização para DEV ou produção decorre desta revisão.

## 2. Classificação final

**REPROVADO.**

Não há achado crítico. Há um achado alto no teste de rollback, pois o relatório de remediação o apresenta como validação real sem reproduzir os artefatos operacionais, e achados médios de cobertura em fronteiras de persistência/integração. Isso impede concluir que N-01 a N-06 foram integralmente fechados.

## 3. Estado do worktree

Comandos somente leitura executados:

- `git status --short`
- `git diff --stat`
- `git diff --check`
- `git diff`
- `git ls-files --others --exclude-standard`
- leituras e buscas locais com PowerShell/`rg`

O diff rastreado contém **37 arquivos, 467 inserções e 202 remoções**. `git diff --check` não apontou erro de whitespace; exibiu somente avisos informativos de conversão futura LF/CRLF.

### 3.1 Anteriores ao P0

- `reports/cont-hub-reforma-tributaria-readiness-analysis-2026-07-30.md`
- `reports/supabase-schema-reconciliation-instructions-2026-07-14.md`
- `supabase/diagnostics/20260714_remote_schema_reconciliation.sql`

### 3.2 Implementação/remediações anteriores

- núcleo: `src/utils/fiscalIdentifiers.ts`, `backend/nfe-api/Services/FiscalIdentifier.cs`
- testes centrais: `tests/fiscalIdentifiers.test.ts`, `backend/nfe-api.tests/FiscalIdentifierTests.cs`
- extração/dual-read: `src/utils/cnpjExtraction.ts` e testes
- migration, diagnóstico e teste SQL de 2026-07-30
- relatórios de implementação, primeira revisão, remediação e segunda revisão

### 3.3 Terceira remediação

Criados:

- `src/utils/adminClientCnpj.ts`
- `tests/adminClientService.test.ts`
- `tests/brasilApiCapability.test.ts`
- `supabase/migrations/rollback/20260730_cnpj_alphanumeric_compatibility_rollback.sql`
- relatório da terceira remediação

Modificados especificamente nessa etapa: Admin, API BrasilAPI, contratos canônicos TS/C#, importação manual, repositories SERPRO/DF-e, testes correspondentes, diagnóstico, migration e teste SQL. O inventário não mostra descarte ou restauração de trabalho anterior.

## 4. Avaliação N-01 — Admin

**Classificação: CORRIGIDO funcionalmente; cobertura de teste parcial.**

Evidência:

- `AdminClients.tsx:173-179` aplica `formatCnpjInput` na digitação;
- `AdminClients.tsx:148-160` normaliza e valida no submit;
- `AdminClients.tsx:163` envia canônico ao service;
- `adminClientService.ts:183-191` chama `prepareAdminClientForSave` antes da primeira expressão Supabase e usa `client.cnpj` validado no payload;
- `adminClientCnpj.ts:4-17` preserva vazio, canonicaliza minúsculas/formatado, valida DV/shape/tamanho e rejeita caracteres não permitidos.

O exemplo oficial e o numérico válido são aceitos pela política central. Parcial, excesso e DV inválido são rejeitados. O vazio continua permitido, coerente com a UI que já exibia “CNPJ não informado”. Por ordem de avaliação do código, documento inválido lança antes de `.from('organizations')`.

Ressalva: `tests/adminClientService.test.ts` importa diretamente o helper de `src/utils`, não o export de `adminClientService`, não chama `saveAdminClient` e não injeta/observa um fake Supabase. Portanto o comportamento está comprovado pela inspeção, mas a alegação “nenhuma chamada Supabase” não está comprovada pelo teste automatizado.

## 5. Avaliação N-02 — diagnóstico/tabelas ausentes

**Classificação: PRONTO PARA EXECUÇÃO SOMENTE LEITURA VIA PSQL.**

O arquivo:

- descobre colunas em `information_schema.columns`;
- lista tabelas esperadas e usa `to_regclass` para existência;
- não referencia estaticamente tabelas opcionais em `FROM public.<nome>`;
- gera uma consulta por objeto existente;
- usa `%I` para schema/tabela/coluna e `%L` para o rótulo, evitando injeção por nomes de metadados;
- não interpola conteúdo de dados no SQL gerado;
- gera somente statements iniciados por `select`;
- não contém DDL, DML, `DO`, `CALL` ou invocação de função de negócio.

Ausência de módulos não aborta o script. Permissão insuficiente para uma relação descoberta ainda poderia interrompê-lo por `ON_ERROR_STOP`; isso é uma condição de privilégio, não de schema parcial.

## 6. Avaliação N-03 — dependências PL/pgSQL

**Classificação: CORRIGIDO COM RESSALVA BAIXA.**

As seções A/B/C/D estão separadas. `pg_depend` não é a única fonte; `pg_get_functiondef` e `pg_get_triggerdef` são usados. Namespace, tabela, trigger e função aparecem na seção C. A definição de `normalize_client_fields` pode mostrar `format_br_cnpj`, e a função de trigger é vinculada à tabela/trigger.

O script informa corretamente que referência textual é evidência estática, não prova de execução ou dependência semântica.

Ressalva: a CTE `catalogued` da seção D filtra `rp.proname`, mas não o namespace da função referenciada. Uma função homônima fora de `public` poderia suprimir indevidamente uma linha ambígua. Isso não torna `pg_depend` fonte única nem impede a seção B/C, mas pode gerar falso negativo pontual em D.

## 7. Avaliação N-04 — migration e rollback

**Migration: PRONTA PARA TESTE CONTROLADO.**  
**Rollback: PRONTO estaticamente, sujeito a teste real e execução manual.**

A migration contém as três funções, usa ASCII menos 48, pesos/módulo oficiais, rejeita repetição numérica, define contratos de `NULL`/vazio, não faz backfill/DML, não cria índices/constraints e preserva o formatter chamado por triggers. `CREATE OR REPLACE`, comentários e `NOTIFY` tornam a reaplicação previsível, embora ainda deva ser testada em banco descartável.

O rollback:

- possui `\set ON_ERROR_STOP on`, `BEGIN` e `COMMIT`;
- restaura literalmente a definição anterior encontrada nas migrations de 2026-05-28/29;
- remove o comentário novo;
- remove `is_valid_br_cnpj(text)` antes de `normalize_br_cnpj(text)`;
- usa assinaturas completas, `RESTRICT` e nenhum `CASCADE`;
- solicita reload conforme o padrão da migration;
- avisa que é operacional/manual.

Dependência nova provoca falha deliberada em `DROP ... RESTRICT`; com `ON_ERROR_STOP`, o cliente encerra e a transação fica sem `COMMIT`, comportamento seguro para revisão.

Não existe automação local encontrada que percorra recursivamente `supabase/migrations/rollback`. O arquivo está em subdiretório e não corresponde ao conjunto plano atual de migrations. Ainda assim, um pipeline externo genérico que use busca recursiva poderia incluí-lo; essa hipótese deve ser excluída antes de qualquer automação de migration.

## 8. Avaliação N-05 — teste SQL

**Classificação: NÃO PRONTO.**

O harness principal possui `ON_ERROR_STOP`, `BEGIN`, nenhum `COMMIT`, `ROLLBACK`, temp table, trigger temporário e asserts para todos os casos funcionais solicitados. `ASSERT` falso dentro de `DO` causa erro e `psql` encerra por `ON_ERROR_STOP`. Não depende de dados reais e a transação evita objetos permanentes.

O blocker está no ensaio de rollback:

- a “nova” `pg_temp.rollback_normalize` apenas aplica `upper(regexp_replace(...))`; não reproduz validação, erros ou contrato de `normalize_br_cnpj`;
- `pg_temp.rollback_validate` retorna apenas `input_value is not null`; não reproduz o algoritmo de `is_valid_br_cnpj` nem depende de `rollback_normalize`;
- a “nova” `rollback_format` apenas chama o normalizador; não reproduz formatação, `STRICT`, vazio ou validação da função real;
- o DDL de rollback é copiado parcialmente, mas não executa nem compara o arquivo operacional real;
- a ordem de remoção é pouco exercitada porque `rollback_validate` não depende do normalizador;
- não há comparação da definição restaurada (`pg_get_functiondef`) com a definição legada/migration real.

Logo, o ensaio instala comportamentos chamados “anterior” e “novo”, restaura e remove helpers temporários, mas não valida compatibilidade entre migration real, rollback real e simulação. Ele pode passar mesmo que esses artefatos reais divirjam.

## 9. Avaliação N-06 — cobertura

**Classificação: PARCIALMENTE CORRIGIDO.**

Pontos cobertos adequadamente:

- algoritmo/política CNPJ TS/C#;
- helper Admin para canonicalização e rejeições;
- gate BrasilAPI com fetch injetado e ausência de fetch para alfanumérico/inválido;
- parser contábil com CNPJ alfanumérico, numérico e DV inválido;
- identificação raw/CPF/unknown;
- diferenciação de chaves lógicas;
- helper de CNPJ contratual SERPRO;
- builder de escopo/identidade de lock DF-e;
- variantes de leitura canônica/formatada/caixa.

Lacunas obrigatórias:

- Admin: não testa `saveAdminClient` nem spy/fake Supabase;
- importação: não testa o `MatchClient` real, CPF/unknown sem auto-match ou CNPJ válido auto-linked;
- SERPRO: não captura payload de repository para `contract_cnpj`, `tax_id` bruto e `organization_id`;
- DF-e: não testa `GetOrCreateSyncStateAsync` para reutilização/não duplicação, estado entre clientes, nem query real completa;
- DF-e frontend: testa `cnpjReadVariants`, não `applyDfeSearch`/query Supabase real;
- distribuição: não há teste de `SefazDfeDistributionService` demonstrando bloqueio alfanumérico antes do SOAP/SEFAZ;
- NSU/chave: não há teste novo associado à mudança de lock provando invariância ponta a ponta.

## 10. Novos achados

### Alto — R-01: ensaio de rollback não representa os artefatos reais

Arquivo: `supabase/tests/20260730_cnpj_alphanumeric_compatibility_tests.sql:54-80`. Pode produzir falsa confiança no rollback operacional. Bloqueia teste SQL pronto e aprovação global.

### Médio — R-02: teste Admin não observa a fronteira real

Arquivo: `tests/adminClientService.test.ts`. Testa helper correto, mas não `saveAdminClient`, payload query-builder ou ausência de chamada. A implementação está correta por leitura; a garantia automatizada solicitada está ausente.

### Médio — R-03: match fiscal não é testado

Arquivos: `ManualRevenueImportService.cs:483-507` e testes. A lógica real parece correta, porém CPF/unknown/número de matches não são exercitados pela suíte.

### Médio — R-04: testes SERPRO não comprovam payload/tenant

`SerproDomainRulesTests` chama apenas `NormalizeContractCnpj` e rules. Não confirma `tax_id` bruto, payload sem perda de letras ou segregação do repository.

### Médio — R-05: testes DF-e cobrem builders, não ciclo de estado/distribuição

Não há teste do repository para reutilização do sync state por escopo nem do bloqueio alfanumérico antes do cliente externo. O nome legado `blocks_other_running_sync_for_same_cnpj_and_environment` também não descreve mais a identidade real, que não usa CNPJ.

### Baixo — R-06: namespace ausente na seção D do diagnóstico

Função homônima fora de `public` pode classificar equivocadamente uma referência como catalogada.

### Baixo — R-07: rollback em subpasta depende de convenção da ferramenta

Nenhum script local recursivo foi encontrado. O risco residual existe apenas se automação externa futura coletar `supabase/migrations/**/*.sql`.

### Baixo — R-08: dual-read pode ser caro

As variantes com `ILIKE` e wildcard inicial/final podem impedir uso de índice. A query-base mantém organização/cliente, reduzindo risco de tenant e volume, mas requer medição futura.

## 11. Admin

O fluxo real está protegido em duas camadas. O service valida antes de criar o query-builder e persiste canônico. Não há regressão funcional identificada. A UI de digitação descarta símbolos inválidos por design do formatter progressivo; o service ainda rejeita símbolos se receber input bruto de outro caller.

## 12. Diagnóstico SQL

O diagnóstico é somente leitura e tolerante à ausência de tabelas. Os statements gerados são construídos exclusivamente a partir do catálogo, com quoting de identificadores/literais. Conteúdo das colunas não participa da construção do SQL. RLS/permissões continuam valendo e podem limitar resultados.

## 13. Compatibilidade psql versus Supabase SQL Editor

O script **depende obrigatoriamente de `psql`** por usar `\set` e `\gexec`. Esses são metacomandos do cliente, não SQL PostgreSQL. Ele **não está pronto para colagem direta no SQL Editor do Supabase**: o editor não interpreta `\gexec`. Isso não é defeito para o modo declarado, mas precisa constar nas instruções operacionais.

## 14. Dependências PL/pgSQL

A cadeia trigger → função e as referências internas podem ser analisadas por B/C. A seção A mostra dependências catalogadas e D destaca ambiguidades. A ausência de uma linha em A nunca é apresentada como prova de inexistência.

## 15. Migration

Pronta apenas para teste em PostgreSQL local descartável/controlado. Não está autorizada para DEV ou produção. Nenhum dado histórico é alterado pela proposta.

## 16. Rollback

O arquivo operacional é completo e transacional por inspeção. Deve ser chamado manualmente com `psql`; seu `\set` também não é SQL Editor puro. `RESTRICT` é a escolha segura. A prontidão operacional final depende de teste contra a migration real, atualmente ausente.

## 17. Teste SQL

O bloco funcional principal está bem formado, mas o bloco denominado teste real de rollback é uma aproximação estrutural insuficiente. Classificação: não pronto até reproduzir as definições reais ou comparar/usar os mesmos artefatos DDL de forma isolada e verificável.

## 18. Testes Admin

Cobrem massas de entrada e helper efetivamente usado pelo service. Não cobrem o próprio service nem fazem assert de zero chamadas/payload Supabase. Qualidade parcial.

## 19. Testes BrasilAPI

Boa cobertura da fronteira extraída: numérico válido chama fetch fake com canônico; alfanumérico (inclusive minúsculo), DV/tamanho/caractere inválidos não chamam; letras são preservadas e a mensagem de capability é verificada. Nenhum fetch real é necessário.

## 20. Testes de importação/tax_id

Parser e identidade fiscal têm cobertura útil. Raw é comprovado no objeto `FiscalIdentity`; chaves distintas não colidem. Falta provar a reconciliação real de clientes e persistência do raw no fluxo/repository.

## 21. Testes SERPRO

O código persiste `tax_id = item.TaxId ?? ""` e filtra diversas operações por `organization_id`; não há `NormalizeDigits` nesses trechos. Contudo, os testes novos não capturam as requests/payloads correspondentes. A capability externa não é presumida no código/comentário, mas o teste apenas comprova rules locais.

## 22. Testes DF-e

O código usa organização, cliente, certificado e ambiente para estado/lock; CNPJ é atributo, não identidade. Variantes de leitura preservam letras/caixa/apresentação. A cobertura não prova o comportamento dos services/repositories ponta a ponta nem o gate pré-SEFAZ.

## 23. Ocorrências legadas

- `onlyDigits` em `api/clientes/importar-documento.ts` atende apenas CEP.
- Demais `replace(/\D/g, '')` encontrados atendem CEP, telefone, NCM, CEST, CFOP, série/número, chave NF-e ou NSU.
- Não foi encontrada `NormalizeDigits` aplicada a CNPJ/`tax_id` nos caminhos revisados.
- Há persistência formatada em services legados fora do Admin; `formatCnpj` é estrito e preserva letras, mas a política global continua dividida entre canônico e apresentação.
- Usos de igualdade canônica em consulta/direção não autorizam persistência ou integração; fronteiras sensíveis observadas validam separadamente.
- Não há `CASCADE` operacional no rollback.

## 24. Blockers

1. Substituir o ensaio simplificado por teste fiel da migration/rollback real em isolamento descartável.
2. Testar `saveAdminClient` com fake/spy Supabase, incluindo zero chamadas para inválido e payload canônico.
3. Testar `MatchClient`/fluxo manual para CNPJ, CPF e unknown.
4. Capturar payloads SERPRO para raw, canônico e tenant.
5. Testar criação/reuso do sync state, filtros reais e bloqueio pré-SEFAZ.

## 25. Ressalvas externas

- SQL ainda não foi executado.
- NF-e/DF-e externos e chave permanecem numéricos.
- Certificado ASN.1/OID permanece dependente de especificação oficial.
- BrasilAPI/SERPRO e outros providers não estão homologados para transmissão alfanumérica.
- Performance do dual-read requer avaliação futura.
- Nenhum acesso DEV foi autorizado.

## 26. Classificação individual

| Item | Classificação |
|---|---|
| P0 funcional local | **APROVADO COM RESSALVAS** por inspeção estática |
| Diagnóstico SQL | **PRONTO para execução somente leitura via psql**; não para SQL Editor |
| Teste SQL | **NÃO PRONTO** |
| Migration | **PRONTA PARA TESTE CONTROLADO**, não para aplicação DEV |
| Rollback | **PRONTO estaticamente**, pendente de teste fiel |
| DEV | **NÃO AUTORIZADO / não pronto para aplicação** |
| Produção | **PROIBIDA / não autorizada** |

## 27. Próximo passo recomendado

Executar uma remediação exclusivamente de testes, sem migration: tornar repositories/services injetáveis ou extrair gateways observáveis; cobrir as fronteiras reais listadas; corrigir o teste de rollback para usar definições equivalentes/literalmente compartilhadas; e então realizar quarta revisão estática. Só depois, em etapa separada e expressamente autorizada, executar migration + teste + rollback em PostgreSQL local descartável.

## 28. Confirmação explícita

- Nenhum arquivo existente foi alterado.
- O único arquivo criado foi este relatório.
- Nenhuma migration foi executada.
- Nenhum rollback foi executado.
- Nenhum SQL foi executado.
- Nenhum banco local ou remoto foi acessado.
- Nenhuma chamada externa foi realizada.
- Nenhum teste, lint ou build foi executado.
- Nenhum arquivo `.env`, credencial ou configuração foi alterado.
- Produção não foi acessada.
- Não houve commit.
- Não houve push.
- Não houve deploy.
- Não houve publicação.
- Todo o worktree anterior foi preservado integralmente.
