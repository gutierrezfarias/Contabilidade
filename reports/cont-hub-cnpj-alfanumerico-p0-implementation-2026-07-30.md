# CONT HUB — Implementação P0 do CNPJ alfanumérico

**Data:** 2026-07-30  
**Escopo:** repositório local `sistema-web-pessoal`  
**Objetivo:** compatibilidade segura com CNPJ numérico e alfanumérico, sem implementar IBS, CBS ou Imposto Seletivo

## 1. Resumo executivo

Foi implementada a fundação P0 para preservar e validar CNPJs alfanuméricos no frontend, APIs TypeScript e backend .NET. As duas implementações usam a regra oficial da Receita Federal: doze caracteres alfanuméricos, dois DVs numéricos, conversão `ASCII - 48`, módulo 11 e pesos oficiais.

O exemplo oficial usado como massa principal foi `12.ABC.345/01DE-35`; o CNPJ numérico legado válido usado nos testes foi `48.013.461/0001-25`. CPF permanece separado e foi testado com `529.982.247-25`.

Cadastro, formatação, validação fiscal, importação, consulta pública com capability gate, comparação/deduplicação, busca DF-e, persistência de estado DF-e, SERPRO e emissão/readiness foram adaptados. CNPJ alfanumérico pode ser cadastrado e preservado, mas transmissão NF-e/DF-e fica bloqueada com mensagem explícita enquanto os XSDs locais continuarem numéricos.

Não houve implementação de tributos RTC, acesso remoto, execução de migration ou alteração de credenciais.

## 2. Estado inicial do Git

Antes da primeira alteração desta tarefa, `git status --short` registrou:

```text
?? reports/cont-hub-reforma-tributaria-readiness-analysis-2026-07-30.md
?? reports/supabase-schema-reconciliation-instructions-2026-07-14.md
?? supabase/diagnostics/20260714_remote_schema_reconciliation.sql
```

O branch era `main`, acompanhando `origin/main`.

## 3. Alterações anteriores preservadas

Foram preservados integralmente:

- `reports/supabase-schema-reconciliation-instructions-2026-07-14.md`;
- `supabase/diagnostics/20260714_remote_schema_reconciliation.sql`.

O relatório de readiness, criado na tarefa imediatamente anterior, também permaneceu intacto:

- `reports/cont-hub-reforma-tributaria-readiness-analysis-2026-07-30.md`.

Nenhum desses arquivos foi editado, movido, removido ou sobrescrito.

## 4. Referências oficiais

Fontes consultadas:

- Receita Federal, [Manual de Cálculo do DV do CNPJ](https://www.gov.br/receitafederal/pt-br/centrais-de-conteudo/publicacoes/documentos-tecnicos/cnpj/manual-dv-cnpj.pdf);
- Receita Federal, [Perguntas e Respostas — CNPJ Alfanumérico](https://www.gov.br/receitafederal/pt-br/centrais-de-conteudo/publicacoes/perguntas-e-respostas/cnpj/cnpj-alfanumerico.pdf);
- Receita Federal, [portal do projeto CNPJ Alfanumérico](https://www.gov.br/receitafederal/pt-br/acesso-a-informacao/acoes-e-programas/programas-e-atividades/cnpj-alfanumerico);
- Governo Federal/Receita, [Simular Inscrição Alfanumérica do CNPJ](https://www.gov.br/pt-br/servicos/simulador-cnpj-alfanumerico).

Regras implementadas:

- posições 1–12: `A-Z` ou `0-9`;
- posições 13–14: somente dígitos verificadores numéricos;
- letras convertidas para maiúsculas;
- remoção somente de `.`, `/`, `-` e espaços;
- valor de cálculo: código ASCII menos 48;
- primeiro DV: pesos `5,4,3,2,9,8,7,6,5,4,3,2`;
- segundo DV: pesos `6,5,4,3,2,9,8,7,6,5,4,3,2`;
- módulo 11, retornando zero para resto 0 ou 1.

Não foram feitas chamadas ao simulador. O exemplo publicado no manual foi usado diretamente como fixture estática.

## 5. Arquivos criados

- `src/utils/fiscalIdentifiers.ts`
- `backend/nfe-api/Services/FiscalIdentifier.cs`
- `backend/nfe-api.tests/FiscalIdentifierTests.cs`
- `supabase/migrations/20260730_cnpj_alphanumeric_compatibility.sql`
- `supabase/diagnostics/20260730_cnpj_alphanumeric_compatibility_diagnostic.sql`
- `reports/cont-hub-cnpj-alfanumerico-p0-implementation-2026-07-30.md`

## 6. Arquivos modificados

### TypeScript/frontend/APIs

- `src/utils/formatters.ts`
- `src/utils/fiscalValidators.ts`
- `src/components/cnpj/CnpjForm.tsx`
- `src/components/fiscal/FiscalSimulatorPanel.tsx`
- `src/pages/accounting/CnpjConsultation.tsx`
- `src/pages/accounting/gov/Sefaz.tsx`
- `src/services/cnpjService.ts`
- `src/services/fiscalClientEnrichmentService.ts`
- `src/services/fiscalReadinessService.ts`
- `src/services/nfeValidationService.ts`
- `src/services/sefazDocumentService.ts`
- `api/clientes/importar-documento.ts`

### Backend e testes

- `backend/nfe-api/Services/AccountingImportParser.cs`
- `backend/nfe-api/Services/DfeXmlProcessorService.cs`
- `backend/nfe-api/Services/FiscalRuleEngineService.cs`
- `backend/nfe-api/Services/NfeAuthorizationService.cs`
- `backend/nfe-api/Services/NfeXmlBuilderService.cs`
- `backend/nfe-api/Services/SefazDfeDistributionService.cs`
- `backend/nfe-api/Services/SupabaseAccountingRepository.cs`
- `backend/nfe-api/Services/SupabaseDfeRepository.cs`
- `backend/nfe-api/Services/SupabaseSerproRepository.cs`
- `backend/nfe-api.tests/AccountingImportParserTests.cs`
- `backend/nfe-api.tests/NfeXmlBuilderServiceTests.cs`

## 7. Funções centrais TypeScript

`src/utils/fiscalIdentifiers.ts` fornece:

- `normalizeCpf`
- `normalizeCnpj`
- `normalizeTaxIdentifier`
- `formatCpf`
- `formatCnpj`
- `isValidCpf`
- `isValidCnpj`
- `detectTaxIdentifierType`
- `taxIdentifiersEqual`
- `isNumericCnpj`

Características:

- não usa `onlyDigits` para CNPJ;
- rejeita caracteres desconhecidos;
- preserva letras e zeros iniciais;
- normaliza letras para maiúsculas;
- detecta CNPJ com letras antes de considerar CPF;
- mantém validação CPF independente;
- usa a mesma máscara visual para formato numérico e alfanumérico.

`formatCnpj` em `formatters.ts` agora é apenas reexportação dessa política central.

## 8. Funções centrais C#

`backend/nfe-api/Services/FiscalIdentifier.cs` fornece:

- `NormalizeCpf`
- `NormalizeCnpj`
- `NormalizeTaxIdentifier`
- `FormatCnpj`
- `IsValidCpf`
- `IsValidCnpj`
- `DetectType`
- `EqualsCanonical`
- `IsNumericCnpj`

A implementação usa os mesmos pesos, transformação de caracteres e regras da versão TypeScript.

## 9. Fluxos adaptados

- cadastro/formatação de organização e cliente pelos serviços existentes que usam `formatCnpj`;
- perfil fiscal e readiness;
- consulta CNPJ;
- importação de documentos e CSV tributário;
- deduplicação de cliente por valor canônico;
- configuração de contrato/credencial/requisição SERPRO;
- associação empresa–certificado nas validações de readiness e DF-e;
- emissão NF-e: validação central e bloqueio explícito para schema local incompatível;
- inutilização NF-e: gate numérico explícito;
- distribuição DF-e: normalização, comparação e gate numérico explícito;
- parser DF-e: leitura separada de `CNPJ` e `CPF`, sem concatenação seguida de `Digits`;
- emitente, destinatário e transportadora;
- busca DF-e por CNPJ alfanumérico;
- estado de sincronização e persistência DF-e;
- importação contábil e busca de cliente por CNPJ canônico;
- enriquecimento fiscal: provedor externo apenas para CNPJ numérico homologado.

## 10. Fluxos ainda pendentes

- `backend/nfe-api/Services/ManualRevenueImportService.cs` ainda usa normalização numérica ao reconciliar `tax_id`/CNPJ. O campo pode representar CPF ou CNPJ; deve ser migrado com discriminação explícita por tipo, sem substituição automática.
- `backend/nfe-api/Services/CertificateService.cs` ainda extrai CNPJ do Subject/Issuer procurando sequência numérica. O formato ASN.1/OID usado pelos novos certificados alfanuméricos precisa ser confirmado oficialmente antes de alterar a extração.
- Alguns formulários genéricos usam `formatCnpj` e passam a preservar letras, mas ainda não exibem validação inline completa de DV.
- Não existe suíte de testes TypeScript no projeto. A política TypeScript foi validada por lint/build, mas precisa de runner unitário em etapa própria.
- Importações manuais cujo `tax_id` pode ser CPF, CNPJ ou outro identificador precisam de contrato de dados explícito.
- Provedores CNPJ.ws, BrasilAPI e serviços SERPRO individuais precisam de homologação documentada antes de liberar envio alfanumérico.

## 11. Migration proposta

Arquivo: `supabase/migrations/20260730_cnpj_alphanumeric_compatibility.sql`.

Conteúdo:

- `public.normalize_br_cnpj(text)`;
- `public.is_valid_br_cnpj(text)`;
- nova implementação compatível de `public.format_br_cnpj(text)`;
- comentários de banco e rollback lógico.

Propriedades de segurança:

- não executada;
- não altera tipos `text`;
- não remove colunas;
- não faz backfill;
- não altera dados históricos;
- não cria/recria índices únicos;
- não valida constraint sobre dados existentes;
- não remove zeros ou letras;
- remove somente pontuação de apresentação;
- mantém CNPJs numéricos válidos.

## 12. Diagnóstico SQL criado

Arquivo: `supabase/diagnostics/20260730_cnpj_alphanumeric_compatibility_diagnostic.sql`.

O diagnóstico somente leitura lista:

- colunas candidatas de CNPJ/`tax_id`;
- funções com CNPJ/normalização;
- triggers legados;
- CNPJs de organizações e clientes, valor armazenado e canônico proposto;
- valores fora do shape esperado;
- possíveis duplicidades por organização após normalização;
- índices que incluem CNPJ.

Ele não foi executado local ou remotamente.

## 13. Compatibilidade com CNPJs antigos

- CNPJs numéricos continuam com 14 posições e o mesmo DV.
- A máscara continua `00.000.000/0000-00`.
- A comparação ignora apenas pontuação de apresentação.
- Não há backfill ou regravação do histórico.
- Busca/deduplicação comparam o valor canônico, permitindo comparar registros formatados e não formatados.
- Fixtures antigas inválidas que antes passavam apenas por comprimento foram substituídas por CNPJ numérico válido.

## 14. Estratégia para integrações ainda numéricas

- CNPJ alfanumérico nunca é convertido parcialmente para números.
- CNPJ.ws e BrasilAPI possuem capability gate local.
- Enriquecimento por provedor é executado somente para CNPJ numérico.
- SERPRO preserva o valor canônico em configuração e requests, mas cada serviço real ainda precisa de homologação.
- NF-e/DF-e usam gate explícito enquanto o schema local for numérico.

## 15. NF-e, DF-e e chave de acesso

Os schemas locais inspecionados são NF-e 4.00.

| Arquivo | SHA-256 |
|---|---|
| `tiposBasico_v4.00.xsd` | `63D393D69FB63568E39277D9794348FBE107E1C15D2DBCE32FB63B6E41472C6D` |
| `leiauteNFe_v4.00.xsd` | `7D8AF488538FE78809088F9C494CB7521AE856982210FD13A25496CCF429C8C1` |
| `DFeTiposBasicos_v1.00.xsd` | `C1C1F700DE03DA50C82F3FBF23DB7E98929B5D1EE1BDEDB4D546E33EFA498EE6` |

Evidência:

- `TCnpj`: pattern `[0-9]{14}`;
- `TChNFe`: pattern `[0-9]{44}`;
- a chave atual concatena o CNPJ nas posições tradicionais e calcula DV numérico.

Consequentemente, a construção da chave de acesso não foi convertida para alfanumérica. A emissão, inutilização e distribuição recebem mensagens explícitas de bloqueio quando o cadastro contém CNPJ alfanumérico.

Para liberar transmissão é necessário confirmar e incorporar o pacote oficial NF-e/DF-e que altere formalmente `TCnpj`, `TChNFe`, regras de formação da chave, assinatura, eventos e webservices.

## 16. Testes adicionados e massas

`FiscalIdentifierTests.cs` cobre:

- exemplo alfanumérico oficial formatado/canônico;
- minúsculas e maiúsculas;
- espaços e pontuação;
- CNPJ numérico legado;
- DV inválido;
- caracteres inválidos;
- comprimento inválido;
- máscara sem perda de letras;
- CPF válido/inválido;
- não confusão entre CPF e CNPJ.

Também foram atualizadas fixtures de importação e geração NF-e para usar CNPJ numérico válido.

## 17. Resultado de lint, builds e testes

| Validação | Resultado |
|---|---|
| `npm.cmd run lint` | aprovado, 0 erros |
| `npm.cmd run build` | aprovado |
| `dotnet build backend\nfe-api\ContHub.NfeApi.csproj --no-restore` | aprovado, 0 avisos e 0 erros |
| `dotnet test backend\nfe-api.tests\ContHub.NfeApi.Tests.csproj --no-restore` | aprovado: 183/183 |
| testes TypeScript | não executados; infraestrutura inexistente |
| `git diff --check` | aprovado |

O Vite emitiu apenas o aviso preexistente de chunks maiores que 500 kB.

## 18. Riscos e bloqueios

- XSDs NF-e locais incompatíveis com CNPJ/chave alfanuméricos.
- Especificação oficial de representação do CNPJ alfanumérico em certificados ainda não confirmada no repositório.
- Capability dos provedores externos não está documentada por endpoint.
- Falta runner unitário TypeScript.
- A migration precisa de diagnóstico remoto, revisão, homologação e plano de rollout antes de execução.
- Triggers existentes podem formatar futuros valores; a migration deve ser aplicada somente após confirmar todas as definições no schema remoto.

## 19. Próxima etapa recomendada

1. Adicionar runner unitário TypeScript e espelhar integralmente as fixtures C#.
2. Executar o diagnóstico em ambiente de homologação autorizado, sem escrita.
3. Confirmar documentação oficial de certificado digital com CNPJ alfanumérico.
4. Obter pacote oficial NF-e/DF-e compatível e comparar hashes/tipos/regras.
5. Homologar capability por provedor e endpoint.
6. Só então planejar dual-write/backfill e execução controlada da migration.

## 20. Confirmação explícita

- Nenhuma migration foi executada.
- Nenhum banco foi acessado.
- Nenhum ambiente externo foi alterado.
- Nenhuma chamada externa operacional foi realizada.
- As únicas consultas web foram leituras da documentação pública oficial da Receita Federal.
- Não houve alteração de `.env` ou credenciais.
- Não houve commit.
- Não houve push.
- Não houve deploy.
- Não houve publicação.
- Produção não foi acessada.
- IBS, CBS e Imposto Seletivo não foram implementados.
- As alterações anteriores do worktree foram preservadas.

