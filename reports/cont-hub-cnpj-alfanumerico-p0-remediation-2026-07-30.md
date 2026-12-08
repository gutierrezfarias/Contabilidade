# CONT HUB — remediação local do P0 do CNPJ alfanumérico

**Execução:** 2026-07-31  
**Arquivo solicitado:** `cont-hub-cnpj-alfanumerico-p0-remediation-2026-07-30.md`  
**Escopo:** worktree local de `sistema-web-pessoal`

## 1. Resumo executivo

Os achados críticos, altos e médios do code review foram remediados localmente. A política de domínio foi alinhada entre TypeScript, C# e a migration SQL; a máscara progressiva foi separada do formatter estrito; cadastros e importações deixaram de remover letras; os capability gates foram fortalecidos; transportadora alfanumérica é bloqueada antes da geração do XML; DF-e ganhou dual-read; e `tax_id` genérico passou a ser discriminado antes de qualquer canonicalização.

Validações finais:

- TypeScript: **12/12 testes aprovados**;
- .NET: **201/201 testes aprovados** (antes: 183; acréscimo líquido: 18);
- lint: aprovado;
- build frontend: aprovado;
- build .NET: aprovado, zero avisos e zero erros;
- `git diff --check`: aprovado, somente avisos informativos LF/CRLF;
- SQL: teste transacional criado, **não executado**, pois não há PostgreSQL local e acesso remoto é proibido.

**Classificação recomendada: pronto para nova revisão.** Isso não significa aprovação do P0 nem autorização para executar a migration.

## 2. Estado inicial do worktree

Antes da remediação, `git status --short` registrou 23 arquivos modificados pelo P0 e os seguintes arquivos não rastreados relevantes:

- `backend/nfe-api.tests/FiscalIdentifierTests.cs`;
- `backend/nfe-api/Services/FiscalIdentifier.cs`;
- relatórios de readiness, implementação, code review e reconciliação;
- `src/utils/fiscalIdentifiers.ts`;
- diagnostics de reconciliação e CNPJ;
- migration proposta do CNPJ alfanumérico.

O estado inicial foi registrado antes de qualquer alteração. Nenhuma mudança preexistente foi descartada, restaurada ou sobrescrita.

## 3. Achados corrigidos por ID

| ID | Resultado da remediação |
|---|---|
| C-01 | `format_br_cnpj` preserva `NULL` e `''`; o teste SQL simula insert/update pelo trigger sem quebra. |
| A-01 | `ClientManagement` valida com `isValidCnpj`, salva canônico completo e aceita o exemplo oficial. |
| A-02 | SQL rejeita todas as sequências totalmente numéricas repetidas. |
| A-03 | `consultPublicCnpj` normaliza e valida sua própria entrada antes de construir URL/fetch. |
| A-04 | Extração local usa política central e preserva letras até a API. |
| A-05 | Criado `formatCnpjInput`; não lança no `onChange` e não trunca excesso canônico. |
| M-01 | Payments, AccountingSettings e demais campos editáveis migraram para política central. |
| M-02 | Novas referências de certificado usam CNPJ canônico completo com `encodeURIComponent`; referências existentes são preservadas. |
| M-03 | Criado contrato interno `FiscalIdentity`; desconhecido não faz match automático e valor bruto é preservado. |
| M-04 | Busca e sync state usam variantes canônica/formatada/caixa; lock backend usa identidade organizacional, não apresentação do CNPJ. |
| M-05 | `is_valid_br_cnpj(NULL)` retorna explicitamente `false`. |
| M-06 | Diagnostic usa `pg_trigger`, `pg_proc`, `pg_class`, `pg_namespace`, `pg_get_triggerdef` e `pg_get_functiondef`. |
| M-07 | Documento da transportadora é validado e CNPJ alfanumérico bloqueado antes de `Build`. |
| M-08 | Normalização/formatter estrito, nulo, vazio, repetição, caixa, pontuação e tamanho foram alinhados no domínio. |
| B-01 | Igualdade permanece intencionalmente representação canônica; contrato foi documentado e testado sem confundi-lo com DV. |
| B-02 | `isNumericCnpj` foi documentado/testado como shape/capability, não validação completa. |

### B-03

O relatório de implementação original não foi atualizado porque a solicitação proíbe alterar relatórios anteriores. A divergência documental deverá ser tratada somente após a nova revisão, em documento novo ou atualização expressamente autorizada.

## 4. Achados não corrigidos e justificativa

- Extração ASN.1/OID em `CertificateService.cs`: não alterada, pois depende de especificação oficial e a tarefa proíbe inventar suporte.
- Schemas NF-e/DF-e locais: continuam numéricos; transmissão alfanumérica permanece bloqueada.
- Teste SQL: não executado por ausência de PostgreSQL local e proibição de banco remoto.
- Code review e relatórios anteriores: preservados por determinação expressa.

Esses itens não impedem nova revisão do código, mas continuam bloqueando liberação externa/migration sem homologação.

## 5. Arquivos criados

- `src/utils/cnpjExtraction.ts`
- `tests/fiscalIdentifiers.test.ts`
- `tests/cnpjService.test.ts`
- `tests/cnpjExtraction.test.ts`
- `supabase/tests/20260730_cnpj_alphanumeric_compatibility_tests.sql`
- `reports/cont-hub-cnpj-alfanumerico-p0-remediation-2026-07-30.md`

Os arquivos centrais `FiscalIdentifier.cs`, `FiscalIdentifierTests.cs`, `fiscalIdentifiers.ts`, migration e diagnostic já eram novos do P0 e foram aprimorados.

## 6. Arquivos modificados na remediação

- `package.json`
- `src/utils/fiscalIdentifiers.ts`
- `src/utils/formatters.ts`
- `src/components/cnpj/CnpjForm.tsx`
- `src/components/sefaz/NfeEmissionForm.tsx`
- `src/pages/accounting/ClientManagement.tsx`
- `src/pages/accounting/CnpjConsultation.tsx`
- `src/pages/accounting/settings/AccountingSettings.tsx`
- `src/pages/settings/Payments.tsx`
- `src/pages/admin/AdminClients.tsx`
- `src/pages/miniCrm/MiniCrm.tsx`
- `src/services/cnpjService.ts`
- `src/services/documentImportService.ts`
- `src/services/sefazDocumentService.ts`
- `backend/nfe-api/Services/FiscalIdentifier.cs`
- `backend/nfe-api/Services/NfeXmlBuilderService.cs`
- `backend/nfe-api/Services/SupabaseDfeRepository.cs`
- `backend/nfe-api/Services/ManualRevenueImportService.cs`
- `backend/nfe-api/Services/ManualRevenueImportRules.cs`
- `backend/nfe-api/Services/SupabaseSerproRepository.cs`
- `backend/nfe-api.tests/FiscalIdentifierTests.cs`
- `backend/nfe-api.tests/NfeXmlBuilderServiceTests.cs`
- `supabase/migrations/20260730_cnpj_alphanumeric_compatibility.sql`
- `supabase/diagnostics/20260730_cnpj_alphanumeric_compatibility_diagnostic.sql`

As demais alterações listadas no status final pertencem ao P0 anterior e foram preservadas.

## 7. Contrato final TypeScript/C#/SQL

| Caso | TypeScript/C# | SQL |
|---|---|---|
| nulo no normalizador estrito | erro explícito de domínio | SQLSTATE `22004` |
| nulo no validador | `false` | `false` |
| nulo no formatter de persistência | não aplicável ao tipo string/C# lança no normalizador | `NULL`, compatível com consumidores |
| vazio no normalizador | `''` | `''` |
| vazio no validador | `false` | `false` |
| vazio no formatter | `''` | `''` |
| minúsculas | convertidas para maiúsculas | convertidas para maiúsculas |
| `.`, `/`, `-`, whitespace | removidos na normalização | removidos na normalização |
| símbolo/Unicode não permitido | erro/`false` no validador | `22023`/`false` no validador |
| mais de 14 posições | nunca truncado pelo domínio | rejeitado |
| repetição numérica | rejeitada | rejeitada |
| formatter estrito | exige CNPJ válido | exige shape normalizável; validade disponível separadamente |
| formatter progressivo | somente frontend; tolerante e sem truncamento | não aplicável |

`taxIdentifiersEqual`/`EqualsCanonical` comparam representação, não DV. `isNumericCnpj`/`IsNumericCnpj` verificam capability de formato; callers externos combinam com validação completa.

## 8. Cadastro de clientes

- Salvamento normaliza e valida DV antes do repository.
- O exemplo `12.ABC.345/01DE-35` é aceito e salvo como `12ABC34501DE35`.
- CNPJ numérico válido continua aceito.
- Mensagem informa formato/DV inválido, sem confundir provider.
- Digitação usa `formatCnpjInput` e não lança para caractere inválido.
- Novas referências `vault://certificados/...` usam o canônico completo codificado; referências históricas carregadas não são reescritas automaticamente.

## 9. Importação de documentos

`findCnpjsInText` centraliza extração de:

- numérico formatado;
- numérico canônico;
- alfanumérico formatado;
- alfanumérico canônico.

O DV é validado, duplicidades textuais são canonicalizadas e letras chegam intactas à API. CPF, CEP, telefone e números genéricos não foram convertidos por essa política.

## 10. Providers e capability gates

`consultPublicCnpj` agora:

1. normaliza;
2. valida DV/shape;
3. bloqueia alfanumérico em qualquer caixa/apresentação;
4. permite somente CNPJ numérico válido;
5. constrói URL canônica somente depois dos gates.

Testes confirmam zero chamadas de `fetch` para alfanumérico, incompleto, caractere inválido e DV inválido. BrasilAPI/enriquecimento mantêm gates sem descarte de letras. SERPRO preserva `tax_id` em vez de aplicar `NormalizeDigits` indiscriminado.

## 11. NF-e e transportadora

- Empresa e destinatário continuam protegidos pelos gates numéricos.
- Transportadora agora diferencia CPF, CNPJ numérico e CNPJ alfanumérico.
- CNPJ alfanumérico da transportadora falha em `ValidateForEmission`; `Build` não cria XML intermediário.
- CPF válido e CNPJ numérico válido continuam gerando as tags adequadas.
- Chave permanece com 44 dígitos e algoritmo anterior.
- `TCnpj`, `TChNFe`, assinatura e transmissão não foram alterados/liberados.

## 12. DF-e e dual-read

`cnpjReadVariants` produz valores canônicos, formatados e variações de caixa. Busca documental e consulta de sync state usam essas variantes sem backfill. O backend já procura estado por organização/cliente/certificado/ambiente; o lock foi alinhado ao mesmo escopo, evitando paralelismo causado apenas pela apresentação do CNPJ. NSU e chave continuam numéricos.

## 13. `tax_id` genérico

O contrato interno contém:

- `RawValue`;
- `IdentifierType` (`Cpf`, `Cnpj`, `Unknown`; outros ficam desconhecidos);
- `CanonicalValue` opcional;
- `IsValid`;
- `ValidationReason`.

Somente CNPJ válido participa do match automático com cliente; CPF é reconhecido sem ser comparado a `clients.cnpj`; desconhecido preserva o bruto e não faz match. Chaves lógicas canonicalizam CPF/CNPJ válidos e preservam desconhecidos em caixa estável, evitando colisão por remoção de letras. Não foi criada migration de banco para novos campos.

## 14. Migration corrigida

- `normalize_br_cnpj`: contrato explícito para nulo/vazio e erro de entrada específico.
- `is_valid_br_cnpj`: `NULL`/vazio retornam `false`, repetição numérica é rejeitada e apenas SQLSTATE `22023` esperado é capturado.
- `format_br_cnpj`: preserva `NULL`/vazio e não quebra o trigger atual.
- Não há backfill, índice, constraint ou alteração física de dados.
- Rollback executável da implementação anterior de `format_br_cnpj` foi incluído em comentário.
- A migration não foi executada.

## 15. Diagnóstico SQL corrigido

O diagnostic permanece somente leitura. Ele agora:

- associa triggers e funções direta/indiretamente;
- mostra definição do trigger e função;
- lista dependências das funções substituídas;
- inventaria organizações, clientes, configurações, perfil fiscal, certificados, documentos, DF-e, SERPRO e integrações;
- classifica nulo, vazio, canônico/formatado numérico ou alfanumérico, minúsculas, shape/DV inválido e repetição;
- procura duplicidades após normalização;
- não depende das funções novas da migration.

## 16. Testes TypeScript

Foi adotado o runner nativo `node:test`, disponível localmente no Node 24, em vez de Vitest. O motivo é objetivo: Vitest não estava instalado nem presente no cache local, e a tarefa proíbe downloads/chamadas externas.

O script `npm test` não inicia navegador nem faz rede real. Foram cobertos algoritmo, exemplos oficial/legado, zeros iniciais, DVs/restos zero e um, repetição, caixa, whitespace, Unicode, símbolos, tamanhos, nulo/vazio, CPF, igualdade, formatter progressivo, extração, dual-read e mocks de `fetch`.

Resultado: **12 aprovados, 0 falhas**.

## 17. Testes C#

Foram ampliadas as suítes de identificadores e XML para cobrir:

- nulo, vazio, Unicode, pontuação e tamanho;
- repetição numérica;
- zeros iniciais, DVs zero e restos zero/um;
- igualdade e formatter estrito;
- transportadora alfanumérica bloqueada antes do XML;
- transportadora CPF/CNPJ numérico aceitos;
- chave numérica de 44 dígitos sem regressão.

Resultado: **201 aprovados, 0 falhas**, ante **183** registrados antes.

## 18. Testes SQL

Criado `supabase/tests/20260730_cnpj_alphanumeric_compatibility_tests.sql` com `BEGIN`, asserts, tabela/trigger/função temporários e `ROLLBACK`. Ele testa normalização, validação, formatação, nulo, vazio, exemplos numérico/alfanumérico, repetição e insert/update vazio pelo trigger.

**Não executado:** `psql`/PostgreSQL local não está disponível. Nenhum Supabase remoto foi acessado.

## 19. Resultado de lint, builds e testes

| Validação | Resultado |
|---|---|
| `npm run lint` | aprovado |
| `npm run build` | aprovado; somente aviso de chunk >500 kB |
| `npm test` | 12/12 aprovados |
| `dotnet build ... --no-restore` | aprovado; 0 avisos, 0 erros |
| `dotnet test ... --no-restore` | 201/201 aprovados |
| teste SQL | criado, não executado |
| `git diff --check` | aprovado; avisos LF/CRLF sem erro de diff |

## 20. Ocorrências legadas restantes

- `onlyDigits`/`replace(/\D/g)` em CEP, telefone, NCM, CEST, CFOP, série, número, chave de acesso e NSU: **legítimos, campos numéricos**.
- `NfeText.Digits` na chave NF-e, NSU, códigos fiscais e campos XSD numéricos: **legítimo e protegido por gates**.
- `CertificateService.cs`: extração numérica de certificado **bloqueada por especificação externa**.
- `tax_id` no fluxo manual: não usa mais remoção indiscriminada de letras; discriminação aplicada.
- Não restou fluxo principal de cadastro, importação ou provider que remova letras do CNPJ para tentar prosseguir.

## 21. Riscos e bloqueios externos

- pacote oficial/homologado de schemas NF-e/DF-e compatível;
- especificação oficial de certificado ICP-Brasil/ASN.1/OID;
- capability formal por endpoint de provider/SERPRO;
- execução do diagnostic e testes SQL em DEV autorizado;
- revisão independente do diff atual;
- plano de rollout e rollback antes de qualquer migration.

## 22. Classificação recomendada

**Pronto para nova revisão.**

Não se declara o P0 aprovado. A migration continua não autorizada para execução até revisão independente, testes SQL em ambiente controlado e diagnóstico autorizado.

## 23. Confirmação explícita

- Nenhuma migration foi executada.
- Nenhum SQL foi executado em Supabase remoto.
- Nenhum banco remoto foi acessado.
- Nenhuma chamada externa foi realizada.
- Produção não foi acessada ou alterada.
- Nenhum arquivo `.env` ou credencial foi alterado.
- Não houve commit.
- Não houve push.
- Não houve deploy.
- Não houve publicação.
- Não houve implementação de IBS, CBS ou Imposto Seletivo.
- Não houve alteração da chave NF-e para formato alfanumérico.
- Transmissão NF-e/DF-e alfanumérica permanece bloqueada.
- Alterações e relatórios anteriores foram preservados.
