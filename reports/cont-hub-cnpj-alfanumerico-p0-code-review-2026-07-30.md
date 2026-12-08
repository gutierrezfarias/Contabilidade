# CONT HUB — revisão técnica independente do P0 do CNPJ alfanumérico

**Data da revisão:** 2026-07-30  
**Escopo:** worktree local de `sistema-web-pessoal`  
**Natureza:** revisão estática, independente e sem execução de código, testes, SQL, migrations ou chamadas externas

## 1. Resumo executivo

**Classificação final: REPROVADO.**

A política central implementa corretamente a regra oficial do dígito verificador do CNPJ alfanumérico em TypeScript e C#: 12 posições `A-Z0-9`, dois DVs numéricos, valor `ASCII - 48`, pesos oficiais e módulo 11. Letras são preservadas, convertidas para maiúsculas e não são silenciosamente convertidas em números. Os gates principais de NF-e e DF-e impedem que o CNPJ alfanumérico da empresa seja transmitido usando os schemas locais ainda numéricos.

Entretanto, o P0 não está seguro para integração nem para aplicação futura da migration:

1. o cadastro central de clientes ainda rejeita CNPJ alfanumérico por usar `replace(/\D/g, '')` e exigir 14 números;
2. a migration substitui `format_br_cnpj`, usada por trigger de `clients`, por uma função que lança exceção para `''`, embora a coluna permita e tenha como padrão string vazia;
3. a validação SQL aceita `00000000000000`, enquanto TypeScript e C# rejeitam o mesmo valor;
4. o gate interno de CNPJ.ws pode ser contornado por chamada direta com letras minúsculas, valor formatado ou entrada inválida;
5. continuam ativas implementações numéricas concorrentes em importação de documento, configurações, pagamentos e `tax_id` genérico;
6. não há testes TypeScript nem testes de integração dos gates, persistência, migration e compatibilidade histórica.

Portanto, não se recomenda aplicar a migration nem considerar o cadastro, provedores e importações homologados antes das correções obrigatórias deste relatório.

## 2. Estado do worktree analisado

### 2.1 Comandos de inspeção

- `git status --short`: executado somente para leitura.
- `git diff --stat`: executado somente para leitura.
- `git diff --check`: executado somente para leitura; não encontrou erro de whitespace, apenas avisos de futura conversão LF/CRLF.
- O diff completo e todos os arquivos não rastreados foram lidos.

### 2.2 Estatística do diff rastreado

O `git diff --stat` registrou **23 arquivos modificados, 198 inserções e 119 remoções**. Arquivos não rastreados não entram nessa estatística.

### 2.3 Arquivos modificados pelo P0

- `api/clientes/importar-documento.ts`
- `backend/nfe-api.tests/AccountingImportParserTests.cs`
- `backend/nfe-api.tests/NfeXmlBuilderServiceTests.cs`
- `backend/nfe-api/Services/AccountingImportParser.cs`
- `backend/nfe-api/Services/DfeXmlProcessorService.cs`
- `backend/nfe-api/Services/FiscalRuleEngineService.cs`
- `backend/nfe-api/Services/NfeAuthorizationService.cs`
- `backend/nfe-api/Services/NfeXmlBuilderService.cs`
- `backend/nfe-api/Services/SefazDfeDistributionService.cs`
- `backend/nfe-api/Services/SupabaseAccountingRepository.cs`
- `backend/nfe-api/Services/SupabaseDfeRepository.cs`
- `backend/nfe-api/Services/SupabaseSerproRepository.cs`
- `src/components/cnpj/CnpjForm.tsx`
- `src/components/fiscal/FiscalSimulatorPanel.tsx`
- `src/pages/accounting/CnpjConsultation.tsx`
- `src/pages/accounting/gov/Sefaz.tsx`
- `src/services/cnpjService.ts`
- `src/services/fiscalClientEnrichmentService.ts`
- `src/services/fiscalReadinessService.ts`
- `src/services/nfeValidationService.ts`
- `src/services/sefazDocumentService.ts`
- `src/utils/fiscalValidators.ts`
- `src/utils/formatters.ts`

### 2.4 Arquivos novos do P0, não rastreados

- `backend/nfe-api.tests/FiscalIdentifierTests.cs`
- `backend/nfe-api/Services/FiscalIdentifier.cs`
- `reports/cont-hub-cnpj-alfanumerico-p0-implementation-2026-07-30.md`
- `src/utils/fiscalIdentifiers.ts`
- `supabase/diagnostics/20260730_cnpj_alphanumeric_compatibility_diagnostic.sql`
- `supabase/migrations/20260730_cnpj_alphanumeric_compatibility.sql`

### 2.5 Alterações anteriores preservadas

Conforme o estado inicial documentado no relatório de implementação, já existiam antes do P0:

- `reports/cont-hub-reforma-tributaria-readiness-analysis-2026-07-30.md`
- `reports/supabase-schema-reconciliation-instructions-2026-07-14.md`
- `supabase/diagnostics/20260714_remote_schema_reconciliation.sql`

Esses itens foram tratados como alterações anteriores e não como implementação do P0.

## 3. Achados por severidade

### 3.1 Críticos

#### C-01 — migration quebra inserts/updates de clientes com CNPJ vazio

- **Arquivo/função:** `supabase/migrations/20260730_cnpj_alphanumeric_compatibility.sql`, linhas 67–81, `public.format_br_cnpj`.
- **Dependência:** `supabase/migrations/20260531_client_tax_classification.sql`, linhas 19–41, `public.normalize_client_fields`; `clients.cnpj` mantém `text not null default ''`.
- **Efeito:** após aplicar a migration, o trigger `normalize_client_fields_trigger` chamará a nova função estrita. Para `new.cnpj = ''`, `normalize_br_cnpj` lança SQLSTATE `22023`. Operações atualmente aceitas com CNPJ vazio passam a falhar, inclusive updates que acionem o trigger sobre registros legados vazios.
- **Reprodução:** em DEV, depois da migration proposta, inserir ou atualizar um cliente com `cnpj = ''`.
- **Correção recomendada:** preservar explicitamente a semântica legada de `NULL`/vazio no formatter usado pelo trigger, ou tornar CNPJ obrigatório em mudança separada, diagnosticada e homologada. Adicionar teste SQL do trigger com vazio, nulo, numérico formatado e alfanumérico.
- **Bloqueia migration:** **sim**.

### 3.2 Altos

#### A-01 — cadastro central de clientes rejeita CNPJ alfanumérico

- **Arquivo/função:** `src/pages/accounting/ClientManagement.tsx`, `handleSaveClient`, linhas 635–652.
- **Efeito:** apesar da nova máscara preservar letras, o fluxo principal exige `form.cnpj.replace(/\D/g, '').length === 14`. O exemplo oficial possui menos de 14 dígitos e nunca chega ao repository.
- **Reprodução:** informar `12.ABC.345/01DE-35` e salvar um cliente.
- **Correção recomendada:** usar a política central para validação e canonicalização; manter a validação de DV e mensagem distinta de incompatibilidade de provedor.
- **Bloqueia migration:** não tecnicamente, mas **bloqueia a entrega funcional do P0**.

#### A-02 — `is_valid_br_cnpj` aceita CNPJ numérico repetido

- **Arquivo/função:** `supabase/migrations/20260730_cnpj_alphanumeric_compatibility.sql`, linhas 29–64.
- **Efeito:** `00000000000000` resulta em DVs `00` e retorna `true`; TypeScript e C# rejeitam identificadores repetidos. A mesma entrada tem respostas diferentes por camada.
- **Reprodução:** executar, somente em banco descartável autorizado, `select public.is_valid_br_cnpj('00000000000000');`.
- **Correção recomendada:** espelhar no SQL a rejeição de sequências numéricas repetidas e criar fixtures compartilhadas entre SQL, TypeScript e C#.
- **Bloqueia migration:** **sim**, pois a migration publica um contrato de validação inconsistente.

#### A-03 — gate de CNPJ.ws não valida nem normaliza sua própria entrada

- **Arquivo/função:** `src/services/cnpjService.ts`, `consultPublicCnpj`, linhas 3–10.
- **Efeito:** o bloqueio verifica apenas letras maiúsculas. Uma chamada direta com `12abc34501de35` passa pelo gate e é enviada ao provedor; um CNPJ formatado ou com DV inválido também pode ser incorporado à URL. O caller atual normaliza, mas a função pública não garante seu contrato.
- **Reprodução:** chamar `consultPublicCnpj('12abc34501de35')` ou `consultPublicCnpj('48.013.461/0001-25')`.
- **Correção recomendada:** normalizar e validar dentro da fronteira do provider; somente transmitir CNPJ canônico, numérico e válido. Testar que `fetch` não é chamado nos demais casos.
- **Bloqueia migration:** não; bloqueia homologação do provider.

#### A-04 — importação local de documento continua exclusivamente numérica

- **Arquivo/função:** `src/services/documentImportService.ts`, `onlyDigits`, `validateCnpj` e `findCnpjs`, linhas 63–90 e 152–186.
- **Efeito:** a API foi adaptada, mas o pré-processamento no navegador não reconhece o CNPJ alfanumérico e pode abortar antes de chamar a API. A implementação parcial contradiz a declaração de que importação foi adaptada.
- **Reprodução:** importar PDF/imagem cujo único identificador seja `12.ABC.345/01DE-35`.
- **Correção recomendada:** eliminar a política concorrente e usar a função central, com testes de extração de texto/OCR e garantia de que letras não sejam descartadas.
- **Bloqueia migration:** não; bloqueia o fluxo de importação do P0.

#### A-05 — formatter TypeScript lança durante digitação e trunca excesso silenciosamente

- **Arquivo/função:** `src/utils/fiscalIdentifiers.ts`, `formatCnpj`, linhas 67–82; consumidores via reexport de `src/utils/formatters.ts`.
- **Efeito:** caracteres não permitidos geram exceção em handlers `onChange` que não a capturam. Valores com mais de 14 posições são cortados por `.slice(0, 14)`, podendo esconder erro de entrada e apresentar um identificador diferente do digitado.
- **Reprodução:** digitar `@` em um campo que chama diretamente `formatCnpj`, ou colar 15 caracteres canônicos em campo com espaço suficiente.
- **Correção recomendada:** separar formatter tolerante de entrada parcial da normalização/validação estrita; nunca truncar silenciosamente no boundary de persistência.
- **Bloqueia migration:** não; bloqueia homologação dos formulários.

### 3.3 Médios

#### M-01 — outras telas ainda impõem “14 números”

- **Arquivos/funções:** `src/pages/settings/Payments.tsx`, `handleSaveAccount`, linhas 157–174; `src/pages/accounting/settings/AccountingSettings.tsx`, `applyCnpjDocumentExtraction`, linhas 257–269.
- **Efeito:** organização/conta com CNPJ alfanumérico pode ser rejeitada; extração do comprovante de CNPJ não encontra letras.
- **Reprodução:** salvar conta com o exemplo oficial ou extrair um documento que contenha somente CNPJ alfanumérico.
- **Correção recomendada:** aplicar a política central em todos os boundaries de CNPJ e cobrir extração.
- **Bloqueia migration:** não; impede declarar cadastro organizacional completo.

#### M-02 — referências de certificado descartam letras

- **Arquivo/função:** `src/pages/accounting/ClientManagement.tsx`, linhas 565–568 e 946–959.
- **Efeito:** `vault://certificados/...` usa apenas dígitos do CNPJ. Para CNPJs alfanuméricos pode gerar chave parcial, vazia ou colisão entre empresas diferentes.
- **Reprodução:** criar referências para dois CNPJs com os mesmos dígitos e letras diferentes.
- **Correção recomendada:** usar valor canônico completo e codificação segura para path; definir estratégia de compatibilidade para referências históricas.
- **Bloqueia migration:** não; bloqueia homologação do cadastro de certificado alfanumérico.

#### M-03 — `tax_id` de receita manual permanece ambíguo e numérico

- **Arquivo/função:** `backend/nfe-api/Services/ManualRevenueImportService.cs`, `MatchClient`, linhas 483–502.
- **Efeito:** letras do CNPJ são descartadas e o valor pode representar CPF, CNPJ ou outro identificador. Alterar automaticamente sem contrato poderia corromper reconciliação; deixar como está impede match alfanumérico.
- **Reprodução:** importar linha com `tax_id = 12ABC34501DE35`; a comparação usa somente os dígitos remanescentes.
- **Correção recomendada:** antes da mudança, definir `tax_id_type`, valor bruto, valor canônico, regras por origem e política para desconhecido; somente CNPJ deve usar normalização de CNPJ.
- **Bloqueia migration:** não.

#### M-04 — busca DF-e não é dual-read para valores históricos pontuados

- **Arquivo/função:** `src/services/sefazDocumentService.ts`, `applyDfeSearch`, linhas 159–184, e `getLatestSefazSyncState`, por volta da linha 350.
- **Efeito:** a busca transforma a entrada em canônico e consulta `ILIKE '%canônico%'`. Um registro armazenado como `48.013.461/0001-25` não contém a substring `48013461000125`. O lookup exato do sync state também não encontra estado histórico pontuado, com risco de estado paralelo se esse formato existir no banco.
- **Reprodução:** armazenar valor histórico pontuado e buscar usando o mesmo valor; a query enviada usa a forma sem pontuação.
- **Correção recomendada:** diagnosticar formatos reais e implementar dual-read temporário ou coluna canônica/indexada, sem reescrever histórico antes da análise de colisões.
- **Bloqueia migration:** **sim até o diagnóstico remoto autorizado confirmar que não existem estados/documentos pontuados**.

#### M-05 — `is_valid_br_cnpj(NULL)` não retorna explicitamente `false`

- **Arquivo/função:** `supabase/migrations/20260730_cnpj_alphanumeric_compatibility.sql`, linhas 29–64.
- **Efeito:** como `normalize_br_cnpj` é `STRICT`, chamada nula retorna `NULL`; os cálculos e a comparação final também podem produzir `NULL`, divergindo das validações de aplicação, que retornam falso ou, no normalizador TS direto, lançam.
- **Reprodução:** `select public.is_valid_br_cnpj(null);` em banco descartável autorizado.
- **Correção recomendada:** declarar e testar contrato nulo explicitamente.
- **Bloqueia migration:** **sim**, junto com A-02 e C-01.

#### M-06 — diagnostic SQL não associa corretamente triggers indiretos

- **Arquivo/função:** `supabase/diagnostics/20260730_cnpj_alphanumeric_compatibility_diagnostic.sql`, linhas 31–41.
- **Efeito:** filtrar `information_schema.triggers.action_statement ilike '%cnpj%'` não encontra um trigger cuja ação seja apenas `EXECUTE FUNCTION normalize_client_fields()`, embora o corpo da função use CNPJ. O trigger crítico de `clients` pode não aparecer nessa seção.
- **Reprodução:** executar o diagnóstico contra schema com `normalize_client_fields_trigger`.
- **Correção recomendada:** correlacionar `pg_trigger`, `pg_proc`, `pg_class` e `pg_namespace`, exibindo a função do trigger e sua definição.
- **Bloqueia migration:** **sim**, pois o diagnóstico não cumpre a verificação prévia prometida.

#### M-07 — transportadora pode chegar ao builder com documento alfanumérico

- **Arquivo/função:** `backend/nfe-api/Services/NfeXmlBuilderService.cs`, `Transp`, linhas 334–352.
- **Efeito:** o gate de empresa/destinatário não cobre explicitamente `TransportadoraDocumento`. O builder pode montar `<CNPJ>` com letras; na autorização, a validação XSD ocorre antes do envio, evitando transmissão, mas geração/assinatura pode produzir documento intermediário inválido.
- **Reprodução:** empresa numérica válida, transportadora com CNPJ alfanumérico válido e geração do XML.
- **Correção recomendada:** aplicar gate claro na validação pré-build e testar que o XML não é gerado/assinado.
- **Bloqueia migration:** não; bloqueia homologação de NF-e.

#### M-08 — equivalência TypeScript/C# não é integral

- **Arquivos/funções:** `src/utils/fiscalIdentifiers.ts` e `backend/nfe-api/Services/FiscalIdentifier.cs`.
- **Efeito:** TS lança para `null`/`undefined` em normalização direta, enquanto C# converte `null` em vazio; TS trunca no formatter e formata progressivamente, C# não trunca e formata qualquer sequência de 14 caracteres; tipos de exceção também diferem. Contratos iguais podem produzir resultados diferentes.
- **Reprodução:** comparar `NormalizeCnpj(null)`, `FormatCnpj` com 15 caracteres e com 14 posições cuja parte final não seja numérica.
- **Correção recomendada:** especificar uma tabela de comportamento comum e executar testes parametrizados equivalentes nas três camadas.
- **Bloqueia migration:** não isoladamente.

### 3.4 Baixos

#### B-01 — igualdade canônica não implica validade

- **Arquivo/função:** `src/utils/fiscalIdentifiers.ts`, `taxIdentifiersEqual`, linhas 136–142; C# `EqualsCanonical`, linhas 106–116.
- **Efeito:** duas strings com shape válido, mas DV inválido, são consideradas iguais.
- **Reprodução:** comparar duas formas do mesmo CNPJ com DV incorreto.
- **Correção recomendada:** documentar “igualdade de representação” ou exigir validade nos contexts de negócio.
- **Bloqueia migration:** não.

#### B-02 — `isNumericCnpj` testa shape, não DV

- **Arquivo/função:** `src/utils/fiscalIdentifiers.ts`, linhas 144–150; C# `FiscalIdentifier.cs`, linhas 118–129.
- **Efeito:** um número de 14 posições inválido é classificado como numérico. Callers que usarem apenas esse predicado podem liberar valor inválido.
- **Reprodução:** `isNumericCnpj('12345678901234')`.
- **Correção recomendada:** documentar o predicado como capability/shape e sempre combiná-lo com `isValidCnpj` na fronteira externa.
- **Bloqueia migration:** não.

#### B-03 — relatório de implementação superestima cobertura

- **Arquivo/seção:** `reports/cont-hub-cnpj-alfanumerico-p0-implementation-2026-07-30.md`, seções 9 e 13.
- **Efeito:** declara cadastro, importação, busca e compatibilidade histórica como adaptados, embora persistam os achados A-01, A-04, M-01 e M-04.
- **Reprodução:** seguir os fluxos descritos com o exemplo oficial.
- **Correção recomendada:** após as correções, atualizar a documentação com matriz de capability por fluxo.
- **Bloqueia migration:** não.

## 4. Política TypeScript

### 4.1 Pontos corretos

- O pattern `^[A-Z0-9]{12}\d{2}$` separa corretamente base e DVs.
- Pesos: `5,4,3,2,9,8,7,6,5,4,3,2` e `6,5,4,3,2,9,8,7,6,5,4,3,2`.
- A conversão usa `character.charCodeAt(0) - 48`.
- O módulo 11 retorna zero para resto menor que dois.
- A normalização preserva zeros e letras, converte letras para maiúsculas e remove `.`, `/`, `-` e whitespace.
- Caracteres fora de `A-Z0-9` são rejeitados.
- Não há `Number`, `parseInt` ou `onlyDigits` no cálculo/normalização central de CNPJ.
- CPF permanece em função e pattern próprios; letras são rejeitadas.
- `detectTaxIdentifierType` prioriza CNPJ quando há letras e não confunde 11 dígitos com CNPJ.
- Imports e reexport de `formatCnpj` são coerentes no diff analisado.

### 4.2 Contratos que exigem ajuste

| Entrada | TypeScript atual |
|---|---|
| `null`/`undefined` em `normalizeCnpj` | erro de runtime ao acessar `trim` |
| string vazia | normaliza para `''`; valida como `false` |
| símbolo/Unicode acentuado | normalizador lança; detector retorna `unknown`; validador retorna `false` |
| pontuação repetida ou fora de posição | é removida em qualquer posição; a forma pode acabar aceita |
| shape válido com DV inválido | detector retorna CNPJ; igualdade canônica pode retornar `true`; validador retorna `false` |
| mais de 14 caracteres em `formatCnpj` | truncamento silencioso |

`detectTaxIdentifierType` detecta forma, não validade. `taxIdentifiersEqual` compara representação canônica, não autenticidade do documento. Esses contratos precisam estar explícitos.

## 5. Política C#/.NET e divergências

O algoritmo de DV, pesos, módulo, maiúsculas, preservação de zeros, rejeição de caracteres e separação CPF/CNPJ é equivalente ao TypeScript para entradas válidas.

| Caso | TypeScript | C# |
|---|---|---|
| `null` no normalizador | erro de runtime | vira `""` |
| vazio | `""` | `""` |
| minúsculas | maiúsculas | maiúsculas |
| whitespace | removido | removido por `char.IsWhiteSpace` |
| formatter parcial | máscara progressiva | retorna canônico parcial |
| formatter >14 | trunca para 14 | não trunca |
| 14 posições com DVs não numéricos | regex do formatter TS pode deixar canônico sem máscara | C# aplica máscara mesmo assim |
| exceção | `Error` | `FormatException` |
| igualdade | shape canônico, sem validar DV | shape canônico, sem validar DV |

Não foi encontrada alteração do algoritmo de CPF. O cálculo permanece separado e as fixtures de CPF continuam independentes. O risco relacionado a CPF está nos campos genéricos `tax_id`, não no algoritmo central.

## 6. Cadastro, busca, persistência e deduplicação

- `CnpjConsultation.tsx` normaliza, valida e bloqueia provedor incompatível antes da chamada; a deduplicação por `taxIdentifiersEqual` compara formatado/canônico.
- `SupabaseAccountingRepository.cs` faz comparação canônica em memória e consegue conciliar clientes formatados e canônicos, embora o custo de carregar candidatos deva ser observado.
- `FiscalRuleEngineService.cs`, readiness e validação fiscal passaram a validar DV, melhoria sobre checagem apenas de tamanho.
- A persistência DF-e usa canônico nos novos writes.
- Não há estratégia completa de dual-read para valores históricos formatados em busca e sync state.
- Não foi adicionada unicidade canônica no banco, o que evita uma alteração arriscada imediata, mas também não impede duplicidade por caixa/pontuação. O diagnóstico deve preceder qualquer índice funcional.
- O trigger legado de `clients` armazena valor formatado. A migration proposta mantém formatação, não armazenamento canônico, enquanto repositories passam a operar frequentemente com canônico. A política de armazenamento permanece dividida.

## 7. NF-e e chave de acesso

### 7.1 Proteções confirmadas

- `NfeXmlBuilderService.Build` chama `ValidateForEmission` antes de montar a chave.
- A empresa precisa ter CNPJ válido e numérico; letras não são removidas.
- A chave de acesso anterior continua numérica e usa o CNPJ numérico canônico.
- A autorização valida `enviNFe_v4.00.xsd` antes de `AuthorizeAsync`.
- Cancelamento e inutilização usam `NumericCnpjForLegacyNfe`, que valida DV e bloqueia forma alfanumérica.
- O schema e os envelopes permanecem na versão 4.00; não houve tentativa de inventar chave alfanumérica.
- Fixtures numéricas inválidas foram substituídas por CNPJ numérico válido.

### 7.2 Riscos

- Falta gate explícito para CNPJ da transportadora antes da construção/assinatura.
- Não há teste abrangente demonstrando que todos os endpoints/rotas de gerar, assinar, autorizar, cancelar e inutilizar bloqueiam antes da operação incompatível.
- A mudança de “14 posições” para DV válido pode revelar cadastros/fixtures numéricos antigos inválidos. É uma validação correta, mas deve ser diagnosticada e comunicada.

Não foi identificada rota principal que transmita CNPJ alfanumérico da empresa: os gates observados ocorrem antes da chamada SEFAZ. A conclusão não abrange código futuro nem integrações fora do repositório.

## 8. DF-e

- O parser passou a ler elementos `CNPJ` e `CPF` separadamente, eliminando a concatenação seguida de remoção de não dígitos.
- O CNPJ recebido é preservado/canonicalizado sem descartar letras.
- `SefazDfeDistributionService.GetContextAsync` bloqueia CNPJ alfanumérico antes de construir/enviar consultas de distribuição ou manifestação.
- NSU e chave de acesso continuam numéricos e não foram convertidos para a nova política.
- Novos sync states e documentos usam CNPJ canônico.
- O lock continua no escopo existente; a mudança não altera NSU.
- Persistem o risco de dual-read de histórico pontuado (M-04) e a ausência de teste de não duplicação do sync state.
- O parser mais estrito pode lançar para identificador XML malformado onde o código antigo apenas descartava caracteres; isso é aceitável como rejeição, mas precisa de teste e tratamento de erro de documento.

## 9. SERPRO e provedores

- `fiscalClientEnrichmentService.ts` normaliza e só chama o provedor para shape numérico; não descarta letras.
- `api/clientes/importar-documento.ts` preserva CNPJ alfanumérico e evita BrasilAPI, retornando aviso.
- `SupabaseSerproRepository.cs` valida e preserva o canônico em contratos e requisições; não foi observada conversão parcial para números.
- O P0 não comprova capability por endpoint SERPRO. Preservar em configuração não significa que cada serviço aceite transmissão.
- O gate de CNPJ.ws é insuficiente quando a função é chamada fora do caller atual (A-03).
- Mensagens no fluxo principal distinguem DV inválido de provedor incompatível; em caminhos de fallback/importação alguns erros ainda podem virar “não encontrado”.
- Nenhuma chamada externa foi feita nesta revisão.

## 10. Importações e `tax_id` genérico

- `AccountingImportParser.cs` agora valida e canonicaliza CNPJ explicitamente. Não trata o campo como CPF.
- `SupabaseAccountingRepository.cs` compara CNPJ canônico sem remover letras.
- `documentImportService.ts` ainda usa implementação numérica concorrente e interrompe o fluxo alfanumérico antes da API.
- `ManualRevenueImportService.cs` mantém `NormalizeDigits` para `tax_id`, que é semanticamente ambíguo.

Contrato mínimo recomendado antes de alterar receita manual:

1. `tax_id_raw`: conteúdo original imutável;
2. `tax_id_type`: `cpf`, `cnpj`, `other` ou `unknown`;
3. `tax_id_canonical`: opcional e derivado conforme o tipo;
4. origem e versão do parser;
5. status/motivo de validação;
6. regras explícitas de match por tipo;
7. proibição de match automático quando o tipo for desconhecido;
8. trilha de decisão e possibilidade de reconciliação manual.

## 11. Certificados

`backend/nfe-api/Services/CertificateService.cs` não foi alterado pelo P0. A extração continua procurando sequência numérica no Subject/Issuer, portanto não comprova suporte a certificado com CNPJ alfanumérico.

Consequências:

- um certificado futuro pode não fornecer `taxId` reconhecível;
- comparação cadastro–certificado pode produzir ausência ou falso negativo;
- o readiness pode informar incompatibilidade mesmo quando o certificado for legítimo;
- referências de vault no frontend ainda descartam letras.

Antes de corrigir, são necessárias especificações oficiais sobre representação ASN.1/OID, cadeia ICP-Brasil, conteúdo do certificado e cronograma de emissão. Esta revisão não presume nem inventa formato.

## 12. Migration proposta

### 12.1 Compatibilidade e algoritmo

A sintaxe é compatível com PostgreSQL/PLpgSQL em princípio. Arrays são acessados corretamente a partir de 1. As funções puras podem ser `IMMUTABLE`. `normalize_br_cnpj`:

- converte para maiúsculas;
- remove somente `.`, `/`, `-` e classe de espaços;
- exige 12 posições alfanuméricas e dois DVs numéricos;
- preserva zeros e letras;
- lança `22023` para entrada não nula inválida.

`is_valid_br_cnpj` usa ASCII menos 48, pesos e módulo corretos, mas falha nos contratos de repetição e nulo. O `exception when others` é amplo e pode esconder erro de programação como simples “inválido”.

### 12.2 Dados, índices e rollback

- A migration não contém backfill nem DML sobre dados históricos.
- Não cria/remove índice ou constraint.
- `CREATE OR REPLACE FUNCTION` muda imediatamente o comportamento de triggers consumidores.
- O comentário de rollback é lógico, mas não fornece o DDL exato da função anterior nem script transacional testado.
- O `NOTIFY` apenas solicita reload de schema, mas ainda é efeito sobre sessão/serviço; não foi executado.

### 12.3 Blockers para aplicação em DEV

1. corrigir C-01;
2. corrigir A-02 e M-05;
3. ampliar o diagnóstico de triggers (M-06);
4. executar o diagnóstico somente em DEV/homologação autorizada;
5. confirmar formatos históricos e duplicidades;
6. criar testes SQL transacionais para funções e trigger;
7. definir rollback executável e testado;
8. corrigir os fluxos de cadastro que ainda rejeitam alfanumérico.

## 13. Diagnóstico SQL

O arquivo contém somente `SELECT`, CTEs e consultas a catálogos/tabelas. Não foram encontrados `INSERT`, `UPDATE`, `DELETE`, `ALTER`, `DROP`, `CREATE`, `TRUNCATE`, lock explícito ou execução dinâmica. `pg_get_functiondef` é leitura de metadados. O diagnóstico não foi executado.

Cobertura:

| Item | Situação |
|---|---|
| colunas candidatas e `tax_id` | inventaria nomes |
| funções antigas | lista por nome/uso de `regexp_replace` |
| triggers antigos | **incompleto** para chamadas indiretas |
| formato inválido | identifica shape inválido em `organizations` e `clients` |
| pontuação | mostra valor e canônico, mas não classifica separadamente |
| letras minúsculas | pode ser inferido pela diferença, mas não classifica |
| duplicidades | apenas `clients`, por organização |
| índices | lista definições que mencionam CNPJ |
| `tax_id` ambíguo | inventaria coluna, mas não inspeciona/classifica valores |
| outras tabelas com CNPJ | inventaria colunas, mas não diagnostica seus dados |

Ele é somente leitura, porém insuficiente como único gate pré-migration.

## 14. Cobertura de testes

O relatório de implementação registra 183 testes .NET aprovados. Esta revisão não os reexecutou, por determinação de somente leitura e de não alterar o ambiente. A inspeção constatou que a nova suíte central cobre exemplo oficial, caixa, espaços, CNPJ numérico válido, DV/símbolo/tamanho inválidos, máscara, CPF e detecção básica.

Testes ausentes ou insuficientes:

- zeros iniciais na base e nos DVs;
- primeiro DV zero e segundo DV zero;
- restos 0 e 1 para cada DV;
- sequência numérica repetida, especialmente `00000000000000`;
- `null`, `undefined` e vazio;
- Unicode, acentos, whitespace Unicode, tab e quebra de linha;
- pontuação repetida e em posições erradas;
- todos os tamanhos menores e maiores que 14;
- truncamento do formatter;
- CPF e CNPJ com prefixo coincidente;
- igualdade formatado/canônico e igualdade de DV inválido;
- matriz idêntica TypeScript/C#/SQL;
- testes unitários TypeScript;
- evento de digitação inválida nos formulários;
- cadastro real de cliente/organização alfanumérico;
- extração/importação PDF/OCR alfanumérica;
- garantia de `fetch` não chamado em provider incompatível;
- gates de gerar/assinar/autorizar/cancelar/inutilizar NF-e;
- CNPJ de transportadora;
- gates de distribuição/consulta/manifestação DF-e;
- leitura separada de CPF/CNPJ em todas as formas de XML;
- persistência, serialização, busca dual-read e não duplicação de sync state;
- contratos/requisições SERPRO numéricos e alfanuméricos;
- funções SQL, trigger com vazio/nulo e rollback;
- colisões de canonicalização e índices.

A ausência isolada de runner TypeScript não determinaria reprovação, mas aqui agrava defeitos funcionais já demonstrados.

## 15. Busca global por padrões antigos

### 15.1 CNPJ ainda pendente ou de alto risco

| Local | Padrão | Classificação |
|---|---|---|
| `src/pages/accounting/ClientManagement.tsx:567,649,958` | `replace(/\D/g, '')`, 14 números | CNPJ pendente; A-01/M-02 |
| `src/pages/settings/Payments.tsx:171` | `replace(/\D/g, '').length !== 14` | CNPJ pendente |
| `src/pages/accounting/settings/AccountingSettings.tsx:258` | regex somente numérica | CNPJ pendente |
| `src/services/documentImportService.ts:63-90` | `onlyDigits`, `Number`, regex numérica | implementação concorrente; A-04 |
| `backend/nfe-api/Services/ManualRevenueImportService.cs:483-493` | `NormalizeDigits(taxId/cnpj)` | ambíguo; M-03 |
| `backend/nfe-api/Services/CertificateService.cs` | extração de sequência numérica | pendente de especificação oficial |
| migrations legadas `20260528`, `20260529` | `format_br_cnpj` por `\D` | função antiga substituída, com dependência de trigger |

### 15.2 Uso correto ou não relacionado a CNPJ

- `NfeText.Digits` em chave, série, número, IE, NSU e campos que o schema atual exige numéricos: correto enquanto protegido por capability gate.
- Remoção de não dígitos em CEP, telefone, NCM, CEST, CFOP, valores monetários e chave de acesso: não relacionada à normalização de CNPJ.
- `src/pages/accounting/gov/Sefaz.tsx` ao extrair posições 6–20 da chave NF-e numérica: correto para schema atual.
- `src/components/sefaz/NfeAccessKeySearch.tsx`: chave de acesso continua numérica.
- `src/services/nfeValidationService.ts` mantém helper numérico para campos fiscais não-CNPJ; o CNPJ modificado usa a política central.

### 15.3 CNPJ já migrado no diff

- consulta e deduplicação em `CnpjConsultation.tsx`;
- readiness e perfil fiscal;
- importação contábil explícita;
- repositories contábil, DF-e e SERPRO;
- parser DF-e;
- gates da empresa na NF-e/DF-e;
- enriquecimento fiscal e API server-side de importação.

Não foram encontradas conversões explícitas `Number(cnpj)`, `parseInt(cnpj)`, `long.Parse(cnpj)` ou `Convert.ToInt64(cnpj)` no núcleo migrado.

## 16. Correções obrigatórias antes de nova revisão

1. Corrigir cadastro de clientes e demais telas que exigem 14 números.
2. Corrigir a compatibilidade de vazio/nulo do formatter SQL chamado por trigger.
3. Unificar rejeição de sequências repetidas e contrato nulo entre SQL, TS e C#.
4. Fortalecer o boundary de `consultPublicCnpj`.
5. Migrar a extração local de documentos para a política central.
6. Evitar exceção durante digitação e truncamento silencioso no formatter.
7. Adicionar gate explícito para transportadora antes de gerar/assinar XML.
8. Ampliar o diagnóstico para triggers indiretos e dados de todas as colunas candidatas.
9. Criar testes TypeScript, SQL e de integração dos gates/persistência.
10. Validar dual-read e colisões em DEV autorizado antes de qualquer migration.

## 17. Correções recomendadas

- Definir uma política única: valor bruto para auditoria, canônico para comparação e formatado apenas para apresentação.
- Documentar a diferença entre detecção de shape, validação de DV e igualdade canônica.
- Criar fixtures compartilhadas ou geradas a partir da mesma tabela de casos para TS, C# e SQL.
- Criar matriz de capability por provedor, endpoint, ambiente e versão.
- Definir contrato tipado para `tax_id` genérico.
- Tornar referências de certificado seguras para letras e compatíveis com histórico.
- Planejar coluna canônica/index funcional somente após diagnóstico de colisões; não apagar nem regravar histórico sem estratégia.
- Atualizar o relatório de implementação depois que os fluxos forem realmente homologados.

## 18. Próxima etapa

Executar uma etapa de correção local sem aplicar migration, seguida por:

1. testes unitários TS/C#/SQL;
2. testes de integração locais dos formulários, imports e gates;
3. nova revisão independente do diff;
4. somente depois, diagnóstico read-only em DEV/homologação expressamente autorizado;
5. plano de rollout/rollback;
6. aplicação controlada em DEV, jamais diretamente em produção.

## 19. Confirmação explícita

- Nenhum arquivo existente foi alterado por esta revisão.
- O único arquivo criado foi este relatório: `reports/cont-hub-cnpj-alfanumerico-p0-code-review-2026-07-30.md`.
- Nenhum código foi corrigido.
- Nenhuma migration foi executada.
- Nenhum SQL foi executado em Supabase.
- Nenhum banco local ou remoto foi acessado.
- Nenhuma chamada externa foi realizada.
- Nenhuma credencial ou arquivo `.env` foi lido ou alterado.
- Nenhum ambiente, inclusive produção, foi acessado ou alterado.
- Nenhum teste, build, lint ou aplicação foi executado nesta revisão.
- Nenhum commit, push, deploy, publicação, branch, stage ou operação remota de Git foi realizado.
- Todo o worktree preexistente foi preservado.
