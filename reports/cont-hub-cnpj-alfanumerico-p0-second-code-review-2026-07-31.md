# CONT HUB — segunda revisão técnica independente do P0 do CNPJ alfanumérico

**Data:** 2026-07-31  
**Escopo:** worktree local de `sistema-web-pessoal`  
**Método:** revisão estática e somente leitura; nenhum teste, build, SQL, serviço ou chamada externa foi executado

## 1. Resumo executivo

**Classificação final: REPROVADO.**

A remediação corrigiu a maior parte dos defeitos centrais: algoritmo e gates estão coerentes; cadastro contábil principal aceita CNPJ alfanumérico válido; importação local preserva letras; CNPJ.ws valida sua própria fronteira; NF-e/DF-e permanecem bloqueados para schemas incompatíveis; `tax_id` manual deixou de remover letras antes da detecção; e a incompatibilidade do trigger com CNPJ vazio foi corrigida na migration proposta.

Contudo, o P0 ainda não atende aos critérios da segunda revisão:

1. a edição administrativa de organizações salva CNPJ sem validar DV e sem canonicalizar;
2. o diagnóstico pode falhar integralmente quando uma das tabelas listadas não existir no DEV e sua consulta de dependências não garante encontrar chamadas internas de PL/pgSQL;
3. o rollback da migration não é um bloco completo executável — somente a restauração de `format_br_cnpj` possui DDL, enquanto os `DROP FUNCTION` permanecem instruções textuais;
4. o teste SQL não testa DV inválido nem o rollback da migration e não habilita falha fatal do cliente (`ON_ERROR_STOP`), podendo produzir resultado operacional falso-positivo em execução via `psql`;
5. permanecem lacunas relevantes de testes para Admin, importação manual/`tax_id`, DF-e dual-read/lock e SERPRO;
6. B-01 não foi documentalmente corrigido e B-03 permaneceu aberto por determinação expressa de não editar relatórios anteriores.

Consequentemente:

- o P0 funcional local ainda não está pronto;
- o diagnóstico não está pronto para execução integral em DEV;
- o teste SQL não está pronto;
- a migration pode ser submetida a teste SQL descartável depois de corrigir o harness, mas não está pronta para aplicação em DEV;
- produção não está autorizada em hipótese alguma.

## 2. Classificação final

**REPROVADO.**

Há achado alto funcional e blockers conhecidos para diagnóstico, teste SQL e rollback da migration. Isso impede `APROVADO COM RESSALVAS` segundo os critérios fornecidos.

## 3. Estado do worktree

### 3.1 Comandos somente leitura executados

- `git status --short`
- `git diff --stat`
- `git diff --check`
- `git diff`
- `git ls-files --others --exclude-standard`
- buscas e leituras locais com `rg`/PowerShell

`git diff --check` não encontrou erro; apresentou somente avisos informativos de futura conversão LF/CRLF.

### 3.2 Diff rastreado

O diff rastreado contém **33 arquivos, 351 inserções e 193 remoções**. Arquivos não rastreados não entram nessa estatística.

### 3.3 Arquivos anteriores ao P0

- `reports/cont-hub-reforma-tributaria-readiness-analysis-2026-07-30.md`
- `reports/supabase-schema-reconciliation-instructions-2026-07-14.md`
- `supabase/diagnostics/20260714_remote_schema_reconciliation.sql`

### 3.4 Arquivos criados na implementação P0

- `backend/nfe-api/Services/FiscalIdentifier.cs`
- `backend/nfe-api.tests/FiscalIdentifierTests.cs`
- `src/utils/fiscalIdentifiers.ts`
- `supabase/migrations/20260730_cnpj_alphanumeric_compatibility.sql`
- `supabase/diagnostics/20260730_cnpj_alphanumeric_compatibility_diagnostic.sql`
- `reports/cont-hub-cnpj-alfanumerico-p0-implementation-2026-07-30.md`

### 3.5 Arquivos criados na remediação

- `src/utils/cnpjExtraction.ts`
- `tests/fiscalIdentifiers.test.ts`
- `tests/cnpjService.test.ts`
- `tests/cnpjExtraction.test.ts`
- `supabase/tests/20260730_cnpj_alphanumeric_compatibility_tests.sql`
- `reports/cont-hub-cnpj-alfanumerico-p0-remediation-2026-07-30.md`

### 3.6 Relatórios de revisão

- `reports/cont-hub-cnpj-alfanumerico-p0-code-review-2026-07-30.md`
- este relatório de segunda revisão

O inventário e o diff não mostram restauração, remoção ou sobrescrita do trabalho anterior. Todo o worktree preexistente foi preservado durante esta revisão.

## 4. Matriz dos achados anteriores

| ID | Situação | Evidência principal | Risco residual | Bloqueia diagnóstico DEV | Bloqueia teste SQL | Bloqueia migration DEV |
|---|---|---|---|---|---|---|
| C-01 | **CORRIGIDO** | `format_br_cnpj`, linhas 81–103, retorna `''` antes de normalizar; `NULL` é preservado por `STRICT`. | Não comprovado em PostgreSQL real. | Não | Não | Não, após teste real |
| A-01 | **CORRIGIDO** | `ClientManagement.handleSaveClient` usa `isValidCnpj` e `normalizeCnpj` antes de create/update. | Persistência downstream ainda formata por política legada/trigger. | Não | Não | Não |
| A-02 | **CORRIGIDO** | `is_valid_br_cnpj`, linhas 60–62, rejeita repetição numérica; TS/C# fazem o mesmo. | Falta execução SQL real. | Não | Não | Não, após teste |
| A-03 | **CORRIGIDO** | `consultPublicCnpj`, linhas 5–20, normaliza, valida, checa capability e só então faz `fetch`. | BrasilAPI possui gate privado menos autossuficiente, mas callers atuais validam. | Não | Não | Não |
| A-04 | **CORRIGIDO** | `documentImportService` delega para `findCnpjsInText`; regex aceita numérico/alfanumérico em ambas apresentações. | API mantém segunda regex/política, sujeita a drift futuro. | Não | Não | Não |
| A-05 | **CORRIGIDO** | `formatCnpjInput`, linhas 83–102, não lança e preserva excesso; `formatCnpj` é estrito. | Símbolos inválidos são silenciosamente ignorados, comportamento previsível mas sem mensagem inline. | Não | Não | Não |
| M-01 | **PARCIALMENTE CORRIGIDO** | Payments/AccountingSettings/MiniCRM migraram; `AdminClients` não valida/canonicaliza antes de `saveAdminClient`. | Organização pode receber CNPJ inválido/excedente. | Não | Não | **Sim, funcionalmente** |
| M-02 | **CORRIGIDO** | `certificateReferenceKey` usa canônico completo e `encodeURIComponent`; referências carregadas são mantidas. | Filename continua concatenado no path sem encoding nesse trecho, problema geral fora do CNPJ. | Não | Não | Não |
| M-03 | **CORRIGIDO** | `FiscalIdentity` discrimina CPF/CNPJ/Unknown; match só ocorre para CNPJ válido; raw é persistido. | Sem testes específicos da nova reconciliação. | Não | Não | Não |
| M-04 | **PARCIALMENTE CORRIGIDO** | `cnpjReadVariants`, `.in('cnpj', variants)` e lock por organização/cliente/certificado/ambiente. | Sem teste de repository/lock; busca usa múltiplos `ILIKE '%...%'`. | Não | Não | Não |
| M-05 | **CORRIGIDO** | `is_valid_br_cnpj` retorna `false` explicitamente para `NULL`/vazio. | Não executado. | Não | Não | Não, após teste |
| M-06 | **PARCIALMENTE CORRIGIDO** | Diagnostic consulta `pg_trigger`, `pg_proc`, `pg_class`, `pg_namespace` e definições. | Dependências internas de PL/pgSQL podem não existir em `pg_depend`; tabelas ausentes abortam a união estática. | **Sim** | Não | **Sim** |
| M-07 | **CORRIGIDO** | `ValidateForEmission` valida transportadora antes de `Build`; teste exige que `Build` lance. | Rotas de assinatura histórica dependem do payload/gate; XSD ainda é proteção final. | Não | Não | Não |
| M-08 | **PARCIALMENTE CORRIGIDO** | Algoritmo/normalização/formatter estrito estão alinhados; diferenças nulas do formatter SQL são compatibilidade deliberada. | Contratos C# não possuem comentários equivalentes; SQL não foi executado. | Não | Não | Não, após teste |
| B-01 | **PARCIALMENTE CORRIGIDO** | Há teste nomeado como igualdade de representação; `taxIdentifiersEqual` não possui comentário/documentação no código TS. | Callers podem interpretar igualdade como validade. | Não | Não | Não |
| B-02 | **CORRIGIDO** | `isNumericCnpj` possui comentário explícito de capability/shape e teste com DV inválido. | C# não possui comentário, mas teste expressa o contrato. | Não | Não | Não |
| B-03 | **NÃO CORRIGIDO** | Relatório de implementação continua superestimando cobertura; remediação explica que não o alterou. | Divergência documental. | Não | Não | Não |

## 5. Novos achados

### 5.1 Alto — N-01: Admin permite persistir CNPJ inválido e não canônico

- **Arquivos/funções:** `src/pages/admin/AdminClients.tsx`, `handleSaveClient`, linhas 137–155; `src/services/adminClientService.ts`, `saveAdminClient`, linhas 181–189.
- **Evidência:** o `onChange` usa a máscara tolerante, mas o submit valida apenas e-mail. O service envia `client.cnpj` diretamente a `organizations.cnpj`.
- **Cenário:** digitar `12.ABC.345/01DE-34`, `12ABC34501DE359` ou conteúdo parcial e salvar.
- **Efeito:** DV inválido, tamanho excessivo ou apresentação inconsistente pode ser persistida. Não foi identificado trigger equivalente ao de `clients` para proteger `organizations`.
- **Risco adicional:** componentes que chamam `normalizeCnpj`/`formatCnpj` estritos sobre dados históricos inválidos podem lançar durante uso posterior.
- **Blockers:** não bloqueia a leitura do diagnóstico; bloqueia considerar o P0 funcional e a aplicação segura da migration em DEV.

### 5.2 Alto — N-02: diagnóstico não é robusto a schema incompleto/divergente

- **Arquivo:** `supabase/diagnostics/20260730_cnpj_alphanumeric_compatibility_diagnostic.sql`, linhas 149–162.
- **Evidência:** a CTE faz `UNION ALL` com referências estáticas a 13 tabelas. Se qualquer tabela ainda não existir no DEV, todo o bloco falha, embora o próprio repositório mantenha um relatório de reconciliação de schema remoto.
- **Efeito:** o diagnóstico que deveria preceder a migration pode não produzir inventário algum no ambiente que mais precisa dele.
- **Recomendação para etapa futura:** separar blocos por existência ou usar abordagem catalog-driven segura, sem DDL/DML.
- **Blockers:** bloqueia classificar o diagnóstico como pronto para DEV e, por consequência, a migration em DEV.

### 5.3 Médio — N-03: consulta de dependências pode não mostrar chamadas PL/pgSQL

- **Arquivo:** diagnostic, linhas 71–86.
- **Evidência:** `pg_depend` não é garantia de dependência semântica para chamadas resolvidas dentro do corpo PL/pgSQL. A consulta de trigger/definição ajuda, mas não prova a cadeia completa `normalize_client_fields -> format_br_cnpj` via dependência catalogada.
- **Efeito:** seção pode retornar vazia e sugerir falsa ausência de consumidores.
- **Blockers:** reforça o blocker do diagnóstico/migration DEV.

### 5.4 Médio — N-04: rollback da migration é incompleto como script executável

- **Arquivo:** migration, linhas 114–129.
- **Evidência:** há DDL executável comentado para restaurar `format_br_cnpj`, mas a remoção de `is_valid_br_cnpj` e `normalize_br_cnpj` é apenas instrução textual, sem `DROP FUNCTION IF EXISTS` completo nem bloco transacional/ordem executável.
- **Efeito:** rollback depende de intervenção manual e interpretação.
- **Blockers:** não impede testar as funções em banco descartável; bloqueia aplicação futura da migration em DEV.

### 5.5 Médio — N-05: teste SQL pode ocultar falha e não cobre itens obrigatórios

- **Arquivo:** `supabase/tests/20260730_cnpj_alphanumeric_compatibility_tests.sql`.
- **Evidência:** não existe assert de DV inválido; não se executa/testa o DDL de rollback da migration; não há `\set ON_ERROR_STOP on` ou contrato explícito com runner equivalente.
- **Efeito:** em `psql` padrão, erro SQL pode não produzir status de processo confiável; o `ROLLBACK` ao fim não equivale a testar restauração da versão anterior.
- **Blockers:** teste SQL classificado como não pronto; migration DEV também permanece bloqueada.

### 5.6 Médio — N-06: cobertura total de 201 testes não cobre os fluxos remediados mais arriscados

- **Arquivos:** suítes .NET e TypeScript.
- **Evidência:** não foram encontrados testes específicos para Admin/canonicalização, `FiscalIdentity`/match de `tax_id`, preservação raw no repository SERPRO, dual-read/lock do repository DF-e ou gate BrasilAPI.
- **Efeito:** o total agregado mascara lacunas de integração introduzidas pelo P0.
- **Blockers:** não bloqueia diagnóstico; contribui para reprovação funcional.

### 5.7 Baixo — N-07: persistência alterna entre canônico e formatado

- **Arquivos:** `ClientManagement` entrega canônico; `accountingRepository`, `accountingSettingsService`, `accountProfileService`, `miniCrmService` usam `formatCnpj` e persistem apresentação formatada; trigger de `clients` também formata.
- **Efeito:** a afirmação “canônico para persistência; formatado apenas para apresentação” não corresponde à implementação. Comparações centrais mitigam, mas índices/queries continuam dependentes da estratégia histórica.
- **Blockers:** não isoladamente.

### 5.8 Baixo — N-08: dual-read usa filtros redundantes e não indexáveis

- **Arquivo:** `src/services/sefazDocumentService.ts`, linhas 159–175.
- **Evidência:** `ILIKE` já ignora caixa, mas são emitidas variantes maiúsculas/minúsculas; os padrões têm wildcard inicial/final.
- **Efeito:** mais cláusulas e provável ausência de uso de índice para busca. O escopo organizacional/cliente é aplicado pela query-base, evitando vazamento entre tenants.
- **Blockers:** não; monitorar performance em DEV.

## 6. Análise TypeScript

### 6.1 Correto

- ASCII menos 48 em `cnpjCharacterValue`.
- Pesos oficiais dos dois DVs.
- Módulo 11 correto e zero para restos 0/1.
- Base `A-Z0-9` nas 12 primeiras posições e dois DVs numéricos.
- Rejeição de sequências numéricas repetidas.
- Maiúsculas, zeros e letras preservados.
- Normalizador remove apenas `.`, `/`, `-` e whitespace; demais caracteres lançam.
- `normalizeCnpj(null/undefined)` falha explicitamente; vazio vira `''`; validador retorna `false`.
- `formatCnpj` não trunca e exige DV válido.
- `formatCnpjInput` não lança e preserva excesso canônico para validação posterior.
- CPF e CNPJ permanecem separados; detector não confunde 11 dígitos com CNPJ.
- Nenhuma função central usa `Number`, `parseInt` ou `onlyDigits` para CNPJ.

### 6.2 Ressalvas

- `formatCnpjInput` ignora silenciosamente todo símbolo/Unicode não permitido; é previsível, porém não há estado para mensagem inline.
- `taxIdentifiersEqual` não está documentado por comentário, embora o teste declare a intenção.
- `formatCpf` ainda trunca progressivamente, mas isso não foi alterado pelo P0 e é separado do domínio CNPJ.
- `cnpjReadVariants` inclui caixa redundante para consultas `ILIKE`.

## 7. Análise C#/.NET

O algoritmo C# é equivalente ao TypeScript para normalização, DV, repetição, caixa, whitespace, pontuação, Unicode, tamanho, detecção e capability numérica. Nulo lança `FormatException`; validadores convertem essa condição em `false`; vazio normaliza para vazio e valida como falso. O formatter estrito não trunca nem formata DV inválido.

Diferenças intencionais:

- não existe formatter progressivo em C#;
- exceções são `FormatException`, enquanto TS usa `Error`;
- SQL `format_br_cnpj(NULL)` retorna `NULL` por compatibilidade com consumers, diferente dos formatters de domínio.

As diferenças são tecnicamente aceitáveis, mas não estão formalmente documentadas em uma única fonte de contrato. A suíte central tem boa cobertura algorítmica, porém não substitui testes de integração dos repositories/serviços.

## 8. Cadastros e formulários

- `ClientManagement`: aceita o exemplo oficial, valida DV, canonicaliza antes do service e preserva referência histórica de certificado. Corrigido.
- `CnpjForm`/consulta: digitação progressiva segura, mensagens diferenciam inválido de provider incompatível. Corrigido.
- `Payments`: valida DV e envia canônico. Corrigido.
- `AccountingSettings`: máscara progressiva e formatter estrito no service; inválido gera erro capturado. Persiste formato de apresentação, não canônico.
- `MiniCRM`: máscara progressiva; service estrito rejeita inválido, mas persiste formatado.
- `AdminClients`: **não valida nem canonicaliza**, achado alto N-01.
- `NfeEmissionForm`: documento não é mutilado durante digitação; CPF/CNPJ de destinatário e transportadora são validados e capability é comunicada.

Não foi encontrado truncamento silencioso nos campos CNPJ remediados. Não há `maxLength` no formulário principal que esconda excesso.

## 9. Importações e `tax_id`

### 9.1 Extração frontend/API

Suporta numérico/alfanumérico, canônico/formatado, minúsculas e múltiplos documentos; canonicaliza e deduplica; DV inválido e CPF não entram como CNPJ. O valor alfanumérico chega à API sem remoção de letras.

Há duas implementações de regex (`cnpjExtraction.ts` e API), atualmente equivalentes, mas sem compartilhamento direto no frontend/API boundary.

### 9.2 Importação contábil

`AccountingImportParser` valida e grava CNPJ canônico. As fixtures atuais cobrem somente CNPJ numérico; falta fixture alfanumérica.

### 9.3 Receita manual

`FirstMatch` usa `RegexOptions.IgnoreCase`, portanto minúsculas são reconhecidas. `FiscalIdentity` preserva raw, distingue CPF/CNPJ/Unknown e só faz match automático de CNPJ válido com `clients.cnpj`. CPF não é comparado com cliente. Chaves lógicas canonicalizam documentos válidos e preservam letras de desconhecidos, evitando colisões por remoção.

O comportamento correto não possui testes dedicados.

## 10. Providers e SERPRO

- CNPJ.ws: boundary autossuficiente; mocks verificam que `fetch` não ocorre para alfanumérico em ambas caixas/apresentações, DV/tamanho/caractere inválidos e vazio. URL válida é canônica.
- Enriquecimento fiscal: faz shape gate e delega ao boundary, que valida DV.
- BrasilAPI: função privada faz apenas `isNumericCnpj`, mas todos os callers do módulo passam por `isValidCnpj`; não foi encontrado caminho externo direto. Falta teste.
- SERPRO: contratos/requisições validam e armazenam canônico; `tax_id` manual é preservado raw; não resta `NormalizeDigits` indiscriminado nesse fluxo.
- `pending-official-serpro-provider` deixa explícito que configuração local não equivale a capability operacional.

Capability real por endpoint permanece pendência externa permitida.

## 11. NF-e

### 11.1 Gates confirmados

- gerar: `NfeXmlBuilderService.Build` chama `ValidateForEmission` antes da chave/XML;
- emitir completo: fiscal gate e `Build` antes de assinatura/transmissão;
- assinar XML existente: exige payload fiscal e reexecuta fiscal gate;
- autorizar: reexecuta fiscal gate e valida XSD antes da chamada SEFAZ;
- empresa alfanumérica: bloqueada pelo engine/builder;
- destinatário alfanumérico: bloqueado enquanto schema local for numérico;
- transportadora alfanumérica: bloqueada em `ValidateForEmission` antes do XML;
- CPF/CNPJ numérico válido de transportadora: tags próprias e testes;
- cancelamento/inutilização: `NumericCnpjForLegacyNfe` valida DV e capability antes de montar os eventos;
- chave: continua numérica com 44 posições; testes verificam regex e tamanho;
- `TCnpj`, `TChNFe` e algoritmo da chave não foram alterados.

Não foi encontrado caminho normal de transmissão que remova letras para contornar o gate. XML histórico incompatível ainda seria barrado pelo XSD antes de autorizar.

## 12. DF-e

- parser lê `CNPJ` e `CPF` separadamente;
- letras não são descartadas na leitura;
- `GetContextAsync` exige CNPJ válido e numérico antes de qualquer consulta/manifestação;
- NSU e chave permanecem numéricos;
- `cnpjReadVariants` cobre canônico, formatado e caixa;
- frontend restringe sync state por organização, cliente, certificado e ambiente antes do `.in`;
- backend encontra/cria estado por organização/cliente/certificado/ambiente, não por apresentação do CNPJ;
- lock usa o mesmo escopo e status/TTL;
- não há backfill, índice ou escrita oculta de histórico na remediação.

Riscos residuais: ausência de testes do repository/lock e custo das múltiplas buscas `ILIKE` com wildcard. Não foi identificado risco de cruzar organizações/clientes no código analisado.

## 13. Migration

### 13.1 Avaliação estática

- Sintaxe PL/pgSQL parece compatível com PostgreSQL.
- Funções puras estão adequadamente `IMMUTABLE`.
- `normalize_br_cnpj`: preserva letras/zeros; nulo gera `22004`; vazio retorna vazio.
- `is_valid_br_cnpj`: nulo/vazio/repetição/shape inválido retornam falso; captura somente `22023`; algoritmo oficial correto.
- `format_br_cnpj`: `STRICT` garante nulo sem executar corpo; vazio é preservado; trigger não deve quebrar.
- Não há DML, backfill, índice, constraint ou alteração de dados.
- Reaplicação usa `CREATE OR REPLACE` e comentários; comportamento é previsível.
- `NOTIFY pgrst` é efeito esperado de reload de schema, não alteração de dados.

### 13.2 Problema

Rollback não está completo como script executável (N-04). Também não houve execução PostgreSQL real.

### 13.3 Classificação

- **PRONTA PARA TESTE SQL CONTROLADO:** sim, após corrigir o próprio arquivo de teste/harness.
- **NÃO PRONTA PARA APLICAÇÃO EM DEV.**
- Não pronta/autorizada para produção.

## 14. Diagnóstico SQL

### 14.1 Somente leitura

Os comandos executáveis são `SELECT`/CTEs. Não foram encontrados `INSERT`, `UPDATE`, `DELETE`, `MERGE`, `ALTER`, `DROP`, `CREATE`, `TRUNCATE`, `LOCK`, `CALL`, `DO` ou `EXECUTE` dinâmico. `pg_get_functiondef`, `pg_get_triggerdef`, `regexp_replace`, `ascii` e `generate_series` são leituras/cálculos.

### 14.2 Cobertura

Inclui catálogos, triggers, funções, índices, organizações, clientes, settings, perfil fiscal, certificados, documentos, DF-e, SERPRO, `tax_id`, `issuer_cnpj`, `recipient_cnpj`, `contract_cnpj`, `external_cnpj`, classificações de nulo/vazio/apresentações/caixa/shape/DV/repetição e duplicidades limitadas.

Limitações:

- referências estáticas podem abortar o bloco em schema incompleto;
- dependências PL/pgSQL não são garantidas por `pg_depend`;
- duplicidades ampliadas são verificadas apenas em organizações, clientes e sync states, não em todas as fontes da união;
- os cálculos de DV em valores de shape inválido são realizados antes do `CASE`, embora a classificação posterior descarte seu resultado; isso aumenta complexidade/custo.

### 14.3 Classificação

**NÃO PRONTO PARA EXECUÇÃO EM DEV.**

## 15. Teste SQL

### 15.1 Pontos positivos

- possui `BEGIN` e `ROLLBACK`, sem `COMMIT`;
- tabela é temporária e função usa `pg_temp`;
- simula trigger de insert/update;
- testa nulo, vazio, numérico, alfanumérico e repetição;
- asserts abortam a transação PostgreSQL quando falham;
- em sucesso, rollback remove efeitos transacionais.

### 15.2 Problemas

- não testa DV inválido;
- não testa o rollback DDL da migration;
- não define `ON_ERROR_STOP`/runner obrigatório, então o processo cliente pode não sinalizar falha corretamente;
- o comentário chama `ROLLBACK` da transação de “rollback lógico”, mas isso não demonstra restauração das funções públicas;
- se o cliente continuar a sessão após erro sem executar o restante do script, a transação fica abortada até rollback/desconexão — não há objeto permanente confirmado, mas o harness deve controlar isso.

### 15.3 Classificação

**NÃO PRONTO PARA POSTGRESQL LOCAL/DESCARTÁVEL.**

## 16. Testes TypeScript

O runner nativo do Node não inicia servidor ou navegador. `fetch` é mockado por contexto do `node:test`, que restaura o método ao terminar cada teste. Não há rede real nos testes. As entradas são determinísticas.

Os 12 testes são 12 casos top-level, mas vários agregam matrizes/loops amplos. A cobertura algorítmica é boa para:

- exemplo oficial/número legado;
- nulo/undefined/vazio;
- Unicode/símbolos/tamanhos;
- formatter progressivo/excesso;
- repetição/DV/capability/igualdade;
- CPF;
- whitespace/pontuação/zeros;
- DVs/restos 0/1;
- provider sem fetch e URL válida;
- extração e dual-read.

Lacunas:

- teste direto do wrapper `documentImportService` e payload enviado à API;
- BrasilAPI;
- formulários Admin/ClientManagement;
- integração Supabase de dual-read;
- performance/encoding do filtro PostgREST.

## 17. Testes .NET

O relatório de remediação registra crescimento de 183 para 201 testes. A leitura mostra que os novos casos se concentram em `FiscalIdentifierTests` e `NfeXmlBuilderServiceTests`.

Boa cobertura:

- algoritmo, repetição, nulo/vazio, Unicode, pontuação, tamanho, igualdade e massas com DVs/restos 0/1;
- transportadora alfanumérica bloqueada antes do XML;
- CPF/CNPJ numérico da transportadora;
- chave numérica de 44 posições;
- importação contábil numérica existente;
- parser DF-e numérico existente.

Cobertura insuficiente do P0:

- importação contábil alfanumérica;
- `FiscalIdentity` e `MatchClient` com CPF/CNPJ/Unknown;
- chaves lógicas com letras e colisões;
- persistência raw em SERPRO;
- parser DF-e com elemento CNPJ alfanumérico;
- gate de distribuição alfanumérico;
- repository dual-read/lock e ausência de estado paralelo;
- todas as rotas NF-e de assinatura/autorização/cancelamento/inutilização sob CNPJ alfanumérico.

O total 201 não deve ser usado como prova de cobertura dessas integrações.

## 18. Ocorrências legadas

### Legítimas

- `replace(/\D/g)`, `onlyDigits` e `NfeText.Digits` em CEP, telefone, NCM, CEST, CFOP, série, número, inscrição estadual, chave NF-e e NSU.
- `NfeText.Digits` na extração atual de certificado: bloqueio externo até especificação ASN.1/OID.
- regex `[0-9]{14}` somente no predicado explícito de capability numérica e schemas históricos.

### CNPJ corrigido

- núcleo TS/C#;
- cadastro contábil principal;
- consulta CNPJ.ws;
- importação local/API;
- readiness/perfil fiscal;
- repositories contábil/DF-e/SERPRO;
- gates NF-e/DF-e.

### CNPJ pendente/risco

- `AdminClients/saveAdminClient`: CNPJ raw sem validação/canonicalização.
- persistência alterna entre canônico e formatado.
- certificado continua numérico por especificação externa.

### `tax_id` ambíguo

- receita manual foi discriminada e preserva raw;
- outros `tax_id` de certificados permanecem semanticamente próprios e não devem ser normalizados indiscriminadamente.

Não foram encontrados `Number(cnpj)`, `parseInt(cnpj)`, `Convert.ToInt64(cnpj)` ou `long.Parse(cnpj)` no escopo relevante.

## 19. Blockers

1. Validar/canonicalizar CNPJ no fluxo Admin.
2. Tornar o diagnóstico robusto a tabelas ausentes e confiável para dependências PL/pgSQL.
3. Completar rollback executável da migration.
4. Corrigir o teste SQL: DV inválido, rollback real e falha fatal do runner.
5. Adicionar testes de integração para tax_id, DF-e dual-read/lock, SERPRO e Admin.

## 20. Ressalvas externas permitidas

- schemas NF-e/DF-e locais continuam numéricos;
- representação de certificado ASN.1/OID aguarda especificação oficial;
- capability formal por provider/endpoint permanece pendente;
- nenhum ambiente PostgreSQL/DEV foi autorizado ou usado nesta revisão.

Essas ressalvas seriam aceitáveis isoladamente, mas não eliminam os blockers internos acima.

## 21. Classificação individual

| Componente | Classificação |
|---|---|
| P0 funcional local | **REPROVADO / não pronto** |
| Diagnóstico SQL | **NÃO PRONTO PARA EXECUÇÃO EM DEV** |
| Teste SQL | **NÃO PRONTO PARA POSTGRESQL LOCAL/DESCARTÁVEL** |
| Migration | **PRONTA APENAS PARA TESTE CONTROLADO após corrigir harness; NÃO PRONTA PARA APLICAÇÃO EM DEV** |
| Produção | **NÃO AUTORIZADA E NÃO AVALIADA PARA LIBERAÇÃO** |

## 22. Próximo passo recomendado

Executar uma remediação curta e local, sem banco remoto:

1. corrigir o boundary Admin;
2. tornar o diagnóstico tolerante ao schema real;
3. criar rollback transacional completo;
4. fortalecer o teste SQL e seu modo de execução;
5. adicionar testes focados nos quatro fluxos sem cobertura;
6. realizar uma terceira revisão estática;
7. somente então executar diagnóstico read-only e teste SQL em DEV/descartável expressamente autorizado.

## 23. Confirmação explícita

- Nenhum arquivo existente foi alterado nesta revisão.
- O único arquivo criado foi este relatório.
- Nenhuma correção de código foi realizada.
- Nenhuma migration foi executada.
- Nenhum SQL foi executado.
- Nenhum banco local ou remoto foi acessado.
- Nenhuma chamada externa foi realizada.
- Produção não foi acessada.
- Nenhum arquivo `.env`, credencial ou configuração foi alterado.
- Nenhum teste, lint ou build foi executado nesta segunda revisão.
- Não houve commit.
- Não houve push.
- Não houve deploy.
- Não houve publicação.
- Nenhum comando destrutivo de Git foi usado.
- Todo o worktree anterior foi preservado integralmente.
