# OR — MISSION_0026 / WP26.4 — Etapa estrutural (recuperação)

**Data da verificação:** 2026-12-12  
**Missão:** MISSION_0026 — Avaliação Estratégica e Técnica de Reaproveitamento da Stack Ethereum no Ecossistema MeshWave  
**Tarefa de origem:** SCP-TASK-000029 — Análise Estrutural  
**Tarefa-raiz:** SCP-TASK-000027 (registro Supabase: task id 28)  
**TR de referência:** versão 0.1.0 — VALIDATED, versão documental id 3  
**Blueprint de referência:** versão 1.0.0 — READY, versão documental id 4  
**Estado deste relatório:** PUBLISHED — recuperação documental da etapa estrutural  
**Método:** inspeção read-only dos repositórios e do banco operacional MeshWave65.

## 1. Objetivo e limite

Este relatório recupera a entrega estrutural da SCP-TASK-000029, cuja execução anterior terminou em FAIL e não deixou documento vinculado à tarefa. O escopo é exclusivamente a primeira etapa do WP26.4: inventariar a arquitetura MeshWave efetivamente existente, identificar responsabilidades próprias e localizar equivalências ou lacunas em relação ao ecossistema Ethereum/EVM.

Não reexecuta os WPs 26.1–26.3, não escolhe entre as arquiteturas A–F (WP26.5), não implementa contratos ou infraestrutura e não altera código, dados, schema, políticas, saldos, carteiras, configurações ou ambientes.

Os relatórios anteriores da própria MISSION_0026 foram consultados como histórico de trabalho válido. Os arquivos da auditoria geral da missão 155 não foram usados como evidência nem como substitutos dos entregáveis desta missão.

## 2. Fontes verificadas

### Repositórios e revisões consultados

| Repositório | Revisão consultada | Evidência estrutural |
|---|---|---|
| SofiaControlPanel | e631e0939e005282d0ba919d794c0505455fc924 | TR, Blueprint, tarefas e relatórios operacionais da MISSION_0026 |
| newsite | 2a64df7b9a1303bdab04e847f6f0472e0057a587 | Aplicação MW-Ex, RPCs, migrations e interface de ordens |
| meshwave-blockchain | f6785f54bdbd7d8c016f21f2989797beed207ac2 | Primitivas Python, API, SQLite, ledger piloto e documentação de arquitetura |
| Foundation_MeshWave | d12c01dbe1d7f30ab72bf7d90178e40b5c001db7 | BCE econômica, PoUW conceitual e diretórios de preparação blockchain |
| network | 22acd11ac265a7a5e5d5c220666e7e4f174dc197 | Validação e documentação de ledger/UMS; não identificado como runtime de consenso |

### Banco operacional

Projeto Supabase MeshWave65: `ufylccbdjfzydbwhpmpp`. Consultas read-only no schema public, com inspeção adicional das funções PostgreSQL relevantes.

Foram verificados: metadados da cadeia, blocos, transações, ledger de contas, wallets, ativos MW-Ex, transações e ledger MW-Ex, ordens, fills, configurações de matching e funções de append/validação UMS.

## 3. Estado estrutural live da cadeia MeshWave

<badge>Fato verificado</badge>

- Chain ID: `meshwave-genesis-v1`.
- Nome: MeshWave Genesis Ledger.
- Ambiente: `pilot`.
- Metadado `canonical=false`.
- Metadado `consensus=single-operator`.
- 87 blocos, numerados continuamente de 0 a 86.
- 87 transações, uma por bloco no estado consultado.
- Nenhuma lacuna na sequência de blocos.
- Nenhuma divergência de parent hash na verificação relacional executada.
- Nenhuma transação órfã; as 87 transações referenciam blocos existentes.
- Último hash registrado: `91d4545d0b5b136d70644e7ed9c8bd2af0a0fee5d6b36219bf4e9dc096c35be4`.

A função live `public.mw_append_event(text,jsonb)` bloqueia a linha de metadados da cadeia com `FOR UPDATE`, verifica unicidade de `event_id`, calcula hashes SHA-256 sobre JSON canônico, grava bloco e transação e atualiza o ponteiro da cadeia. Esse mecanismo serializa a escrita no operador/banco atual; não constitui consenso distribuído.

**Limite da verificação:** a consulta confirmou continuidade dos índices, vínculos entre blocos e referências das transações. Não foi realizada uma recomputação criptográfica independente dos 87 payloads nem auditoria externa da cadeia. A integridade estrutural observada não altera a classificação `canonical=false` e `single-operator`.

## 4. Componentes MeshWave e maturidade observada

### 4.1 Cadeia, API e persistência

O repositório `meshwave-blockchain` contém primitivas Python para serialização determinística, SHA-256, criação/verificação de blocos, lógica de ledger piloto, API FastAPI e persistência SQLite.

O próprio README e a documentação de arquitetura estabelecem que:

- o SQLite é armazenamento de desenvolvimento local;
- a implementação Python não está conectada à cadeia Supabase live;
- o banco Supabase é o registro do piloto operacional atual;
- o pacote `consensus` não implementa protocolo de consenso distribuído;
- o pacote `validators` não apresenta implementação de nós validadores;
- a API declara explicitamente `distributed_consensus=false`;
- cópias de banco ou réplicas de API não equivalem a consenso.

**Classificação:** piloto operacional centralizado no Supabase, acompanhado por scaffold Python local. Não é uma blockchain distribuída de produção e não há evidência de rede de validadores independente.

### 4.2 Carteiras e identidade

A tabela `mw_wallets` contém 27 carteiras. Todas as 27 endereços consultados seguem o padrão interno `mww_...`; nenhum corresponde ao formato hexadecimal EVM `0x...`.

A tabela separada `mwex_wallets` contém 11 carteiras ativas. O modelo operacional atual é custodial e associado à identidade MeshWalker da aplicação.

Nos arquivos e tabelas examinados não foi localizado ciclo de vida EVM de chaves: geração e custódia de chave privada, assinatura de transação, rotação/revogação, recuperação, smart accounts ou integração de carteira Ethereum.

**Classificação:** identidade e carteira próprias da aplicação; não há wallet Ethereum implementada comprovada.

### 4.3 UMS e ledger interno

O ledger de contas `mw_account_ledger` contém 147 lançamentos no momento da consulta. As funções live vinculam os lançamentos a eventos da cadeia e preservam os registros por lançamentos contábeis.

A regra operacional observada é:

- UMS permanece unidade de contabilização interna;
- transferências diretas entre MeshWalkers são bloqueadas por padrão;
- a exceção de aquisição Genesis é delimitada: exige evento `UMS_ACQUISITION_CREDIT`, carteira emissora, aquisição identificada e tipo de recompensa autorizado; o trigger valida também o débito da origem e o crédito do destinatário;
- conversões UMS↔MWN são operações distintas, registradas por eventos próprios;
- a transferência entre participantes ocorre em MWN, não por transferência P2P ordinária de UMS.

Essa exceção Genesis não é uma autorização genérica para transferir UMS. Ela não altera a regra de bloqueio das transferências ordinárias entre carteiras.

**Classificação:** regra econômica e ledger são responsabilidades próprias da MeshWave. Um contrato EVM poderia aplicar regras equivalentes, mas não as fornece automaticamente e exigiria especificação, controle de papéis, idempotência e auditoria próprios.

### 4.4 MWN e MW-Ex

O registro live de ativos da MW-Ex contém seis ativos:

- MWN: ativo habilitado para compra e venda e referência padrão;
- BTC e ETH: referências visíveis, operações desabilitadas;
- IBOV, SPX e IPCA: indicadores de referência, não negociáveis.

No banco foram observados:

- 31 transações MW-Ex, todas em estado COMPLETED;
- 11 operações MWN_TO_UMS;
- 15 operações UMS_TO_MWN;
- 5 transferências MWN_TRANSFER;
- 36 lançamentos no ledger MW-Ex;
- 11 carteiras MW-Ex ativas;
- zero ordens registradas;
- zero fills registrados.

A configuração live mantém `matching.mode=MANUAL_REVIEW` e `market_orders.enabled=false`. A interface de ordens do repositório newsite declara que o motor de ordens não está conectado e que a tela é estrutural. Portanto, o que está comprovado como operacional é o MVP custodial interno de carteiras, conversões e transferências MWN; não está comprovado um mercado automatizado com matching e liquidação de ordens.

O documento de status MW-Ex de 10/11/2026 também delimita o MVP como operação interna custodial, sem negociação em exchanges externas nem saques automáticos.

**Classificação:** MW-Ex é uma camada de produto e de regras comerciais MeshWave. EVM pode eventualmente participar de liquidação ou registro de ativos, mas não substitui automaticamente matching, reservas, elegibilidade, confirmação fiduciária, reconciliação, interface ou governança do mercado.

### 4.5 Divergência de nomenclatura MWC/MWN

Foi localizada uma divergência estrutural que precisa permanecer explícita:

- o runtime e parte da documentação histórica de `meshwave-blockchain` ainda usam MWC;
- a MW-Ex live usa MWN como ativo operacional;
- o ledger de contas ainda contém lançamentos históricos identificados como MWC, enquanto o ledger MW-Ex possui operações MWN;
- o metadado da cadeia registra uma reconversão legada UMS concluída.

A presença de registros MWC históricos não autoriza tratá-los automaticamente como saldo MWN atual. A conciliação semântica e contábil deve preservar o histórico e distinguir unidade legada, ativo operacional e evento de conversão.

**Classificação:** lacuna de nomenclatura e proveniência a resolver na matriz de equivalências e no desenho de migração; não é motivo para renomear ou reescrever lançamentos históricos nesta etapa.

### 4.6 PoUW

A BCE da Foundation_MeshWave descreve PoUW como reconhecimento de contribuição útil, distinguindo execução, utilidade e integridade econômica. O material declara que os princípios e consequências arquiteturais não comprovam implementação.

Nos repositórios e componentes examinados não foi localizado um motor operacional completo de PoUW que mensure contribuição, valide utilidade, impeça duplicidade/fraude e determine remuneração de forma verificável.

**Classificação:** PoUW permanece responsabilidade conceitual/protocolar própria da MeshWave. EVM poderia registrar atestações e executar regras determinísticas após verificação; não mede, por si só, utilidade de trabalho off-chain.

### 4.7 Dados, arquivos e serviços off-chain

Os registros de conta, perfis, identidade, operações da aplicação, documentos e dados privados permanecem em serviços e bancos da MeshWave. Não foi identificada necessidade estrutural de publicar esses conteúdos em uma blockchain pública.

Hashes ou commitments podem ser avaliados para prova de integridade, mas não substituem armazenamento, disponibilidade, autorização, privacidade, retenção ou recuperação dos dados originais.

**Classificação:** manter dados pessoais, documentos, arquivos e serviços operacionais fora da cadeia, salvo requisito específico demonstrado.

## 5. Matriz estrutural MeshWave × Ethereum/EVM

| Capacidade | Estado MeshWave comprovado | Equivalência Ethereum/EVM | Classificação estrutural preliminar |
|---|---|---|---|
| Produção e ordenação de blocos | Cadeia Supabase single-operator | Rede Ethereum/L2 e seus mecanismos de consenso/sequenciamento | Candidata a substituição, se a rede externa for escolhida como fonte canônica |
| Execução de contratos | Não localizado runtime EVM/Solidity em produção | EVM + Solidity e bibliotecas | Candidata a adoção; depende da arquitetura escolhida |
| Consenso e finalização | Não há consenso distribuído nem validadores independentes comprovados | Ethereum PoS ou mecanismo próprio da L2/appchain | Não existe equivalente próprio maduro comprovado; comparar em WP26.5 |
| Integridade de eventos | JSON canônico, SHA-256 e encadeamento no banco | Hashes, receipts, logs e state roots | Integrar/adotar como prova pública, sem confundir com ledger contábil |
| UMS | Ledger interno e regras próprias | Contrato com restrições explícitas e papéis | Manter responsabilidade econômica MeshWave; adaptar somente se houver decisão |
| MWN | Ativo operacional no ledger MW-Ex | Token fungível, por exemplo ERC-20 | Candidato a adaptação; não presumir transferibilidade, supply ou custódia |
| MW-Ex | Conversões e transferências internas; matching manual; sem ordens/fills live | Contratos de escrow/liquidação e tooling de mercado | Manter produto e regras próprias; integrar componentes se justificável |
| Carteiras | Identificadores mww_ e custódia da aplicação | EOA/smart accounts, assinatura e gestão de chaves | Adaptar apenas com modelo explícito de identidade, custódia e recuperação |
| PoUW | Princípios documentados; motor completo não comprovado | Contratos para registro/atestações/recompensas | Manter prova de utilidade como camada própria; integrar registro EVM se útil |
| Dados privados e arquivos | Serviços e bancos off-chain | Armazenamento off-chain + hashes/commitments opcionais | Manter fora da cadeia |
| RPC, nós e indexação | API/banco centralizados; sem rede de validadores | Clientes, RPCs, indexadores e explorers | Adotar/integrar conforme decisão de arquitetura e requisitos de autonomia |
| Governança e permissões | Regras em funções SQL, policies e controles administrativos | AccessControl, multisig e timelock | Adaptar controles; não importar permissões padrão sem mapear as regras MeshWave |

Esta matriz é estrutural e preliminar. Não atribui pesos, não escolhe uma arquitetura A–F e não constitui decisão de adoção.

## 6. Conclusões da etapa estrutural

1. A implementação atual comprovada é um ledger piloto hash-linked e centralizado, não uma blockchain distribuída com consenso independente.
2. O repositório meshwave-blockchain contém um scaffold Python/SQLite útil para desenvolvimento e testes, mas não é o runtime da cadeia live Supabase.
3. Não foi localizada implementação Solidity/EVM nem infraestrutura de validadores independentes nos repositórios examinados.
4. A MW-Ex já executa operações internas custodiais MWN e conversões UMS↔MWN; seu motor de ordens permanece manual/não conectado, sem ordens ou fills live.
5. UMS, MWN, MW-Ex, ledger, identidade e PoUW representam regras e responsabilidades de produto MeshWave. A adoção de EVM não elimina essas responsabilidades.
6. A divergência histórica MWC/MWN é uma lacuna documental/contábil que deve ser tratada por reconciliação rastreável, não por renomeação retroativa.
7. A oportunidade estrutural mais direta a comparar no WP26.5 é delegar produção/consenso da cadeia e, eventualmente, execução programável a uma rede EVM, preservando as regras econômicas e serviços MeshWave. Isso é hipótese de comparação, não recomendação final.

## 7. Handoff para as próximas etapas

### WP26.4 — Etapa 2 operacional (SCP-TASK-000030)

- Validar os fluxos reais MWN, UMS e MW-Ex contra o código e o estado live, distinguindo operações concluídas de funções apenas existentes.
- Confirmar reservas, matching, liquidação, transferências, conversões, confirmação fiduciária e reconciliação.
- Preservar a regra UMS: bloqueio P2P por padrão, com exceções sistêmicas delimitadas e documentadas.
- Não refazer o inventário estrutural já consolidado neste OR.
- Produzir OR próprio com evidências e limitações.

### WP26.4 — Etapa 3 de síntese (SCP-TASK-000031)

- Consolidar as etapas estrutural e operacional.
- Fechar a matriz de equivalências e lacunas com confiança e justificativa.
- Não escolher a arquitetura A–F; essa decisão pertence ao WP26.5.
- Não declarar WP26.4 concluído enquanto os critérios do Blueprint permanecerem incompletos.

## 8. Integridade e alterações

- Consultas ao Supabase: somente leitura.
- Inspeção de código e documentação: somente leitura.
- Nenhum código, contrato, token, carteira, chave, saldo, ledger, ordem, schema, policy, grant ou configuração foi alterado.
- Nenhuma transação, POC executável, migração ou deploy foi realizado.
- Nenhum ZIP foi produzido. Este relatório é um artefato Markdown individual, destinado à leitura e ao preview direto no SCP.

## 9. Referências

- [MISSION_0026 — README](https://github.com/meshwave65/SofiaControlPanel/blob/main/governance/missions/0026/README.md)
- [TR aprovado](https://github.com/meshwave65/SofiaControlPanel/blob/main/governance/missions/0026/TR-v0.1.0-APPROVED.md)
- [Blueprint](https://github.com/meshwave65/SofiaControlPanel/blob/main/governance/missions/0026/BLUEPRINT.md)
- [Índice operacional anterior](https://github.com/meshwave65/SofiaControlPanel/blob/main/governance/missions/0026/OPERATIONAL_INDEX.md)
- [OR-WP26.1 — baseline MeshWave](https://github.com/meshwave65/SofiaControlPanel/blob/main/governance/missions/0026/operational_reports/OR-WP26.1-2026-11-16.md)
- [OR-WP26.4 — matriz inicial](https://github.com/meshwave65/SofiaControlPanel/blob/main/governance/missions/0026/operational_reports/OR-WP26.4-2026-11-16.md)
- [MeshWave Blockchain — README](https://github.com/meshwave65/meshwave-blockchain/blob/main/README.md)
- [MeshWave Blockchain — Architecture](https://github.com/meshwave65/meshwave-blockchain/blob/main/ARCHITECTURE.md)
- [MW-Ex — status operacional](https://github.com/meshwave65/newsite/blob/main/docs/relatorios/status-mwex-2026-11-10.md)
- [MW-Ex — ledger MVP](https://github.com/meshwave65/newsite/blob/main/supabase/migrations/20261110140000_mwex_mvp_ledger.sql)
- [MW-Ex — interface de ordens](https://github.com/meshwave65/newsite/blob/main/src/pages/MwExOrdersPanel.jsx)
- [BCE — modelo econômico UMS/MWN/PoUW](https://github.com/meshwave65/Foundation_MeshWave/blob/main/BCE/temas/economia-ums-mwn-pouw-liquidez-distribuida.md)
- [Foundation_MeshWave — preparação blockchain](https://github.com/meshwave65/Foundation_MeshWave/tree/main/BLOCKCHAIN/FASE_2/Preparação_Blockchain)

**Resultado:** etapa estrutural do WP26.4 recuperada e documentada. A missão MISSION_0026 permanece em andamento; as etapas operacional e de síntese ainda precisam ser executadas antes do WP26.5.
