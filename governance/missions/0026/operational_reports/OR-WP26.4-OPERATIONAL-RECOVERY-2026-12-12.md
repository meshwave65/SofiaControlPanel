# OR — MISSION_0026 / WP26.4 — Etapa operacional (recuperação)

**Data da verificação:** 2026-12-12  
**Missão:** MISSION_0026 — Avaliação Estratégica e Técnica de Reaproveitamento da Stack Ethereum no Ecossistema MeshWave  
**Tarefa de origem:** SCP-TASK-000030 — Análise Operacional  
**Tarefa-raiz:** SCP-TASK-000027 (registro Supabase: task id 28)  
**TR de referência:** versão 0.1.0 — VALIDATED, versão documental id 3  
**Blueprint de referência:** versão 1.0.0 — READY, versão documental id 4  
**Estado deste relatório:** PUBLISHED — recuperação documental da etapa operacional  
**Método:** inspeção read-only de funções PostgreSQL, políticas RLS, dados agregados live e código dos repositórios.

## 1. Objetivo e limite

Este relatório executa a etapa operacional do WP26.4, após o inventário estrutural. Verifica o que realmente opera em MWN, UMS, MW-Ex, FIAT, ledger, carteiras e PoUW; diferencia funções existentes de fluxos comprovadamente utilizados; e identifica os requisitos que uma eventual integração Ethereum/EVM teria de preservar.

Não escolhe arquitetura A–F (WP26.5), não implementa, não altera código, contratos, tokens, supply, carteiras, chaves, saldos, ledger, ordens, dados financeiros, schema, RLS ou configurações. Não executa transações, migrações, POC ou deploy.

## 2. Evidências operacionais atuais

### 2.1 Cadeia e ledger de contas

Na consulta live ao projeto Supabase MeshWave65:

- Chain ID: `meshwave-genesis-v1`.
- Estado: `canonical=false`, `consensus=single-operator`.
- 87 blocos (0–86) e 87 transações.
- 147 lançamentos em `mw_account_ledger`.
- Sequência de blocos contínua; parent hashes sem divergências relacionais; nenhuma transação órfã.
- A função `mw_append_event` serializa a escrita com lock na metadata, exige event_id único e registra bloco/transação com SHA-256 sobre JSON canônico.

Isso comprova um ledger piloto centralizado com encadeamento e trilha de eventos. Não comprova consenso distribuído, validação independente nem auditoria criptográfica externa dos payloads.

### 2.2 MW-Ex e MWN

Estado live observado:

| Elemento | Evidência |
|---|---:|
| Carteiras MW-Ex | 11 ativas |
| Transações MW-Ex | 31 COMPLETED |
| Conversões MWN→UMS | 11 |
| Conversões UMS→MWN | 15 |
| Transferências MWN | 5 |
| Lançamentos no ledger MW-Ex | 36 |
| Ordens | 0 |
| Fills | 0 |
| Reservas de ordens | 0 |
| Histórico de status de ordens | 0 |

As 31 transações possuem lançamentos no ledger MW-Ex. As 26 conversões possuem também evento correspondente na cadeia e lançamento UMS correspondente. As cinco transferências MWN possuem os dois lançamentos contábeis de origem/destino no ledger MW-Ex, mas não possuem evento correspondente em `mw_transactions` nem lançamento correspondente em `mw_account_ledger`.

O cadastro de ativos contém seis entradas. MWN está habilitado para compra e venda e é a referência padrão. BTC e ETH estão visíveis apenas como referência e desabilitados para operação; IBOV, SPX e IPCA são indicadores, não ativos negociáveis.

A MW-Ex é, portanto, um MVP custodial interno funcional para carteira, conversões UMS↔MWN e transferências MWN. A existência de cadastro de ativos e funções de ordens não significa que o mercado automatizado esteja operacional.

### 2.3 Conversão UMS→MWN

A função live `mwex_convert_ums_to_mwn`:

1. exige usuário autenticado e elegível como MeshWalker;
2. aceita quantidade positiva de UMS com até seis casas decimais e múltiplo de 1.000;
3. exige chave de idempotência;
4. verifica o saldo UMS disponível na carteira do próprio usuário;
5. registra evento `MWEX_UMS_TO_MWN` na cadeia;
6. debita UMS no ledger de contas e credita MWN no ledger MW-Ex;
7. registra a transação MW-Ex como COMPLETED.

Há 15 operações concluídas desse tipo na base consultada.

### 2.4 Conversão MWN→UMS

A função live `mwex_convert_mwn_to_ums`:

1. exige usuário autenticado e elegível;
2. aceita MWN positivo com até seis casas decimais;
3. exige chave de idempotência;
4. verifica saldo MWN suficiente na carteira do próprio usuário;
5. registra evento `MWEX_MWN_TO_UMS` na cadeia;
6. debita MWN no ledger MW-Ex e credita UMS no ledger de contas;
7. registra a transação como COMPLETED.

Há 11 operações concluídas desse tipo.

As duas conversões são funções próprias da MW-Ex. Não foi encontrada uma rota operacional alternativa para converter MWC/MWN em UMS: as antigas funções `mw_convert_mwc_to_ums` e `mw_convert_ums_to_mwc` ainda concedem EXECUTE a authenticated, mas seus corpos apenas lançam exceção informando que a reconversão legada foi encerrada e que a conversão antiga está indisponível. Essas permissões residuais devem ser removidas em uma missão de hardening; não foram alteradas aqui.

As funções atuais da MW-Ex também aparecem com EXECUTE concedido a anon, mas chamam `mwex_assert_eligible()`, que exige auth.uid e elegibilidade MeshWalker. A chamada anônima é rejeitada pelo controle interno; ainda assim, a permissão anon é desnecessária e deve ser restringida a authenticated em uma etapa própria.

### 2.5 Transferência MWN entre MeshWalkers

A função `mwex_transfer_mwn`:

- exige usuário autenticado/elegível;
- rejeita destinatário inexistente, inativo ou igual ao remetente;
- valida saldo MWN, precisão de seis casas e chave de idempotência;
- registra uma transação MWN_TRANSFER e dois lançamentos compensatórios no ledger MW-Ex.

Há cinco transferências concluídas. A função não chama `mw_append_event`; portanto, essas transferências são auditáveis no ledger MW-Ex, mas não estão ancoradas como eventos da cadeia MeshWave consultada.

Isso não significa que o lançamento esteja ausente: os registros existem no ledger MW-Ex. Significa que a cadeia não é, hoje, o histórico completo de todas as operações econômicas MW-Ex. Se a exigência futura for uma trilha única verificável por terceiros, será necessário definir um evento/commitment de transferência e sua reconciliação, sem confundir ledger off-chain com consenso on-chain.

### 2.6 Genesis e créditos UMS

A função `admin_decide_genesis_ums_acquisition` valida a aquisição Genesis, exige registro da data efetiva de transferência bancária e respeita os limites de prazo e reservas de quotas. Para pagamento validado, chama `mw_credit_ums_for_acquisition`, que:

- exige a aquisição pendente e o usuário correspondente;
- verifica saldo disponível da carteira emissora após reservas;
- gera eventos `UMS_ACQUISITION_CREDIT`;
- debita a carteira Genesis e credita o beneficiário/referrer conforme o tipo de recompensa;
- grava os lançamentos no ledger e o hash da transação.

O trigger `mw_guard_ums_ledger_transfer` permite essa exceção somente quando o evento está ligado a aquisição identificada, ainda pendente de validação, com origem na carteira emissora e reward_kind permitido. Os demais movimentos diretos UMS entre usuários continuam bloqueados.

Além do Genesis, a função administrativa `admin_decide_ums_acquisition` processa aquisições não-Genesis COMMON/BONUS. Ela é restrita a administrador e, quando valida uma aquisição pendente, chama `mw_credit_ums_for_acquisition`, que credita UMS a partir da carteira emissora. Isso é emissão/aquisição direta de UMS, não conversão UMS↔MWN.

A tabela legada `mwc_acquisitions` contém 24 aquisições COMMON e seis BONUS em estado validated. Apenas cinco COMMON e cinco BONUS têm evento `payment_proof_submitted`/caminho de comprovante. Nenhuma linha da tabela possui `bank_transfer_at` ou `received_fiat_amount com valor positivo registrado. A função `admin_decide_ums_acquisition` não exige comprovante, provider_event_id, data de transferência ou valor recebido; a validação depende da decisão administrativa. Portanto, os registros atuais não permitem demonstrar independentemente a confirmação FIAT para todas essas emissões. Isso não prova ausência de pagamento, mas exige reconciliação da evidência antes de considerar o fluxo plenamente conforme ao gate FIAT.

O caminho específico Genesis é mais restritivo: exige data efetiva da transferência, respeita prazo e reserva de quotas e registra a decisão. No estado consultado, as seis aquisições Genesis e as 27 quotas associadas estão rejeitadas, e não há conversões em `genesis_ums_conversions`.

Esses fluxos de aquisição/emissão não são conversões alternativas UMS↔MWN. A regra econômica permanece: a conversão entre UMS e MWN é feita pela MW-Ex; créditos UMS excepcionais precisam de motivação, evidência de entrada FIAT, abrangência e controle próprios, não podendo virar fluxo P2P ordinário.

### 2.7 FIAT e confirmação de entrada

O fluxo FIAT da MW-Ex possui duas etapas distintas:

1. `mwex_request_fiat_credit` cria aquisição pendente, aumenta o saldo pendente e grava lançamento/auditoria.
2. `mwex_admin_confirm_fiat_credit` exige administrador, decisão CONFIRMED ou REJECTED e provider_event_id único. Na confirmação, move o valor de pending para available e grava dois lançamentos (baixa do pendente e crédito disponível), evento de pagamento e log administrativo.

Na base consultada há uma aquisição FIAT confirmada, um evento de confirmação e dois eventos de auditoria (solicitação e decisão). O ledger contém os movimentos de pendência e liberação.

**Limite:** a confirmação é administrativa e depende de evidência externa fornecida ao operador. Não foi identificada integração automática com webhook bancário/provedor que verifique o recebimento de forma independente. O provider_event_id torna o evento rastreável/idempotente, mas, sozinho, não prova que houve liquidação bancária.

Há também `mwex_admin_credit_mwn`, função exclusiva de administrador, que credita MWN mediante deposit_reference e admin_note. Ela não consulta um evento de provedor nem grava confirmação no ledger FIAT; é um caminho de crédito administrativo separado. Não há transações ADMIN_CREDIT registradas na base atual. Para cumprir estritamente a regra “FIAT somente contra entrada confirmada e ledger auditável”, esse caminho deve ser tratado como override excepcional, com evidência de liquidação e trilha auditável obrigatórias; não deve substituir o fluxo de aquisição FIAT confirmado.

### 2.8 Ordens, matching e liquidação

Existem funções de criação de rascunho, preview, submissão, reserva, criação de fill, liquidação e cancelamento. Porém:

- `matching.mode=MANUAL_REVIEW`;
- `market_orders.enabled=false`;
- a função de submissão rejeita ordens a mercado sem fonte de preço/slippage;
- `mwex_create_fill` exige administrador e cria fill manual;
- `mwex_settle_fill` exige administrador para liquidar;
- a interface `MwExOrdersPanel` declara “Motor de ordens não conectado” e classifica a tela como estrutural;
- não existem ordens, fills, reservas ou histórico de ordens no banco consultado.

Logo, matching automatizado, execução de ordens e liquidação de mercado não estão comprovados como operacionais.

**Incompatibilidade relevante:** a função `mwex_settle_fill` possui ramos UMS e HYBRID_UMS que tentam debitar UMS do comprador e creditar UMS ao vendedor. Ela não chama `mw_append_event` para criar os eventos dessas pernas. Entretanto, o trigger de `mw_account_ledger` exige que cada lançamento UMS esteja ligado a uma transação registrada na cadeia e bloqueia transferências diretas entre MeshWalkers fora das exceções autorizadas. Portanto, esses modos de liquidação UMS não estão demonstrados como executáveis e, pela combinação atual de função e trigger, tendem a ser rejeitados: primeiro porque não existe evento de cadeia para os event_id usados; mesmo que um evento fosse criado, a transferência entre dois MeshWalkers continuaria bloqueada fora da exceção Genesis. Nenhuma ordem foi criada para testar isso; a conclusão decorre da inspeção estática das funções e da regra do trigger. A mensagem de erro do trigger ainda instrui usar MWC como ativo de transferência, texto legado que não corresponde ao ativo-ponte operacional atual MWN.

A função administrativa de reversão `mwex_admin_reverse` aceita apenas MWN_TRANSFER e ADMIN_CREDIT concluídos. Não oferece reversão genérica das conversões UMS↔MWN; correções dessas operações exigem procedimento compensatório específico, idempotente e auditável.

## 3. Regras econômicas e reconciliação

### 3.1 UMS

- Unidade interna, com saldo por usuário/carteira.
- Transferência P2P bloqueada por padrão.
- Exceção atualmente observada: crédito Genesis validado, com origem e reward_kind delimitados.
- O ledger UMS é separado do ledger MWN.
- O modelo live aceita precisão de seis casas decimais; o scaffold Python antigo de meshwave-blockchain descreve UMS como unidade inteira. Essa diferença de precisão precisa ser tratada na reconciliação entre protótipo e operação.
- A mensagem do trigger ainda diz “use MWC as the transfer asset”; a regra deve continuar bloqueando UMS P2P, mas a referência nominal está desatualizada e deve ser corrigida em hardening futuro.

### 3.2 MWN

- Unidade-ponte entre a economia interna e o mercado externo.
- MW-Ex permite conversão e transferência interna.
- A operação externa em exchanges e saques automáticos não faz parte do MVP comprovado.
- O ledger MWN usa precisão de seis casas decimais; o scaffold antigo usa nomenclatura MWC e unidade atômica de oito casas. Não se deve misturar os modelos.

### 3.3 Reconciliação multiledger

A operação atual distribui a trilha por pelo menos quatro conjuntos de registros:

1. cadeia MeshWave: blocos e transações;
2. ledger de contas UMS;
3. ledger de carteira MWN da MW-Ex;
4. ledger FIAT e auditoria de aquisições.

As conversões UMS↔MWN são vinculadas a eventos da cadeia e aos dois ledgers correspondentes. As transferências MWN, créditos administrativos MWN e fluxos FIAT ficam registrados em tabelas próprias e não são necessariamente eventos da cadeia. O mecanismo de conciliação deve usar identificadores de evento/transação e preservar a origem, sem presumir que todos os lançamentos tenham um hash de bloco.

## 4. Privacidade, autonomia e resiliência

### Privacidade

- Blocos, metadata e transações da cadeia têm leitura pública para anon/authenticated.
- Carteiras e ledger UMS têm leitura restrita ao próprio usuário e administrador.
- Ledger MWN, contas FIAT e ordens são restritos aos titulares/participantes e administradores, conforme políticas RLS.
- Eventos FIAT e auditoria de pagamento têm leitura administrativa.
- Wallet identifiers e quantidades registrados na cadeia são publicamente observáveis e podem ser correlacionados ao longo do tempo. Identidade civil, comprovantes, referências bancárias e dados pessoais devem permanecer fora do payload público.

Uma EVM pública amplia a exposição de saldos, transferências, horários e relações entre endereços. A associação entre endereço on-chain e identidade MeshWalker deve ser tratada como dado sensível, com segregação de identidade, minimização de payload e análise de privacidade antes de qualquer publicação.

### Autonomia e resiliência

A cadeia atual depende de um único projeto/banco Supabase e de um operador. Não foram comprovados validadores independentes, consenso distribuído, checkpoints externos ou recuperação verificada por terceiros. O repositório Python/SQLite é scaffold local, não uma réplica conectada da cadeia live.

Adotar Ethereum/L2 pode delegar consenso e disponibilidade da camada pública, mas cria dependência de rede, RPC, sequenciador (quando L2), gas, bridges e governança externa. Não elimina a necessidade de backup, indexação, recuperação, observabilidade e continuidade dos serviços off-chain MeshWave. Uma appchain própria exigiria implementar e operar validadores, consenso, chaves, monitoramento e recuperação — capacidades não comprovadas atualmente.

## 5. Equivalência operacional com Ethereum/EVM

| Capacidade MeshWave | Componente Ethereum/EVM relacionado | O que pode ser reaproveitado | O que continua sendo responsabilidade MeshWave |
|---|---|---|---|
| Encadeamento de eventos e finalização | Clientes Ethereum/L2, receipts, logs, state roots e consenso da rede escolhida | Infraestrutura de consenso, execução e verificação pública | Modelo econômico, eventos de negócio, reconciliação e política de dados |
| MWN | ERC-20 ou contrato de ativo equivalente | Padrão de token, bibliotecas, ferramentas e indexadores | Supply, emissão, custódia, transferibilidade, conversão e gateway MW-Ex |
| UMS | Contrato restrito ou ledger off-chain | Controle de papéis, eventos, verificação e primitives criptográficas | Proibição P2P, exceções Genesis, elegibilidade, cálculo de saldo e finalidade interna |
| MW-Ex | Contratos de escrow/settlement, AMM ou order-book tooling | Componentes de liquidação e integração de carteira, se escolhidos | Matching, reserva, preço, FIAT, compliance, regras de ativo, taxas e auditoria |
| FIAT | Oráculos/atestações e eventos on-chain | Registro de evidência e estado de liquidação | Confirmação bancária, prova de entrada, chargeback, reconciliação e responsabilidade operacional |
| Carteiras | EOA, smart accounts, account abstraction | Padrões de assinatura, SDKs e recuperação de conta | Identidade MeshWalker, custódia, recuperação, autorização e suporte |
| PoUW | Contratos para commitments, atestações e recompensas | Registro imutável de provas já verificadas | Medição de utilidade, validação off-chain, resistência Sybil e critérios de remuneração |
| Arquivos e dados privados | Hashes/commitments e armazenamento externo | Prova de integridade de artefatos | Armazenamento, privacidade, autorização, retenção e disponibilidade |

Um ERC-20 padrão não atende automaticamente às regras UMS: suas operações transfer/transferFrom e allowances criam caminhos de movimentação que precisam ser restringidos ou excluídos. MWN pode ser candidato a token fungível, mas só após definir rede, precisão, supply, custódia, bridges e conciliação. EVM não verifica, por si só, recebimento bancário nem utilidade de trabalho off-chain.

## 6. Lacunas operacionais e controles a tratar

1. **Transferência MWN fora da cadeia:** cinco transferências atuais existem no ledger MW-Ex, mas não têm evento na cadeia. Definir se o ledger MW-Ex é o registro canônico dessas operações ou se será necessário ancorar eventos/commitments.
2. **Crédito administrativo MWN:** a função exige referência e nota, mas não exige provider_event_id nem confirmação bancária verificável. Manter como exceção administrativa controlada ou exigir evidência de liquidação e auditoria equivalente ao fluxo FIAT.
3. **Liquidação UMS em ordens:** os ramos UMS/HYBRID_UMS tentam lançar transferência entre usuários sem evento de cadeia e entram em conflito com o trigger UMS. Não habilitar esses modos sem redesenhar e aprovar a regra econômica.
4. **Reversões:** o caminho de reversão atual cobre transferências MWN e créditos administrativos, mas não conversões. Definir lançamentos compensatórios específicos para cada tipo.
5. **Permissões legadas:** as funções antigas de conversão MWC↔UMS ainda têm EXECUTE para authenticated, embora seus corpos falhem intencionalmente. Revogar a permissão residual.
6. **Permissões anon:** as funções de conversão MW-Ex têm EXECUTE para anon, mas rejeitam chamadas sem auth.uid. Restringir o grant ao papel autenticado.
7. **Precisão e nomenclatura:** reconciliar MWC/MWN e UMS inteiro versus seis casas entre scaffold, documentação e operação live.
8. **Privacidade pública:** manter PII e evidências FIAT off-chain e evitar associação pública desnecessária entre endereço, usuário e saldo.
9. **Autonomia:** definir checkpoints, export determinístico, backup fora do mesmo domínio administrativo e procedimento de restauração independente.
10. **Motor de ordens:** matching, execução e liquidação permanecem manuais/não conectados; não considerar a interface estrutural como exchange automatizada.
11. **Aquisição direta UMS COMMON/BONUS:** a função administrativa de validação não exige prova de pagamento ou evento de provedor; os registros atuais têm 30 aquisições validadas, mas apenas dez eventos de comprovante e nenhuma data bancária/valor recebido preenchidos. Reconciliar evidências e definir o gate antes de manter esse caminho como emissão ativa.
12. **Nomenclatura do trigger:** a mensagem de bloqueio UMS ainda cita MWC como ativo de transferência, embora o ativo-ponte atual seja MWN.

As lacunas acima são achados de análise. Nenhuma foi corrigida nesta missão, pois o TR autoriza análise e recomendação, não implementação.

## 7. Conclusão operacional

1. A conversão UMS↔MWN pela MW-Ex está comprovadamente operacional: 26 conversões concluídas, com evento de cadeia e registros nos ledgers correspondentes.
2. Transferências MWN internas estão comprovadamente operacionais: cinco transferências concluídas com dupla entrada no ledger MW-Ex, mas sem evento de cadeia.
3. O crédito FIAT tem fluxo pendente→confirmação administrativa→saldo disponível e trilha de auditoria. A confirmação externa continua manual; não foi comprovado webhook bancário/provedor.
4. O crédito Genesis UMS é uma exceção sistêmica delimitada e validada, não uma rota alternativa de conversão UMS↔MWN.
5. O mercado automatizado não está operacionalmente comprovado: zero ordens/fills, matching MANUAL_REVIEW, ordens a mercado desabilitadas e interface declarando motor não conectado.
6. Os ramos de liquidação UMS/HYBRID_UMS precisam ser revistos antes de qualquer uso, pois conflitam com a guarda atual do ledger UMS.
7. Ethereum/EVM pode fornecer consenso, execução, padrões de token, bibliotecas e tooling. Não substitui MW-Ex, regras econômicas, confirmação FIAT, identidade MeshWalker, PoUW ou serviços privados.
8. A decisão de arquitetura continua reservada ao WP26.5; esta etapa não recomenda mainnet, L2, appchain nem runtime próprio.

## 8. Handoff para WP26.4 — Etapa 3 (SCP-TASK-000031)

A síntese deverá:

- consolidar o OR estrutural e este OR operacional;
- fechar a matriz de capacidades com ADOTAR, INTEGRAR, ADAPTAR, MANTER PRÓPRIA, SUBSTITUIR ou NÃO USAR;
- distinguir o que já opera do que existe apenas como função ou intenção de interface;
- preservar a MW-Ex como gateway exclusivo UMS↔MWN, com exceções sistêmicas de UMS explicitamente delimitadas;
- classificar as lacunas de ancoragem MWN, crédito FIAT, liquidação UMS, reversão, permissões e privacidade;
- não escolher a arquitetura A–F e não declarar WP26.4 DONE sem cumprir os critérios do Blueprint.

## 9. Integridade e alterações

- Consultas ao Supabase: somente leitura.
- Inspeção de código, funções, políticas e documentação: somente leitura.
- Nenhum código, contrato, token, carteira, chave, saldo, ledger, ordem, schema, policy, grant ou configuração foi alterado.
- Nenhuma transação, POC executável, migração ou deploy foi realizado.
- Nenhum ZIP foi produzido. Este relatório é um artefato Markdown individual, destinado à leitura e ao preview direto no SCP.

## 10. Referências

- [TR aprovado da MISSION_0026](https://github.com/meshwave65/SofiaControlPanel/blob/main/governance/missions/0026/TR-v0.1.0-APPROVED.md)
- [Blueprint da MISSION_0026](https://github.com/meshwave65/SofiaControlPanel/blob/main/governance/missions/0026/BLUEPRINT.md)
- [OR estrutural recuperado — 12/12/2026](./OR-WP26.4-STRUCTURAL-RECOVERY-2026-12-12.md)
- [MW-Ex — status operacional](https://github.com/meshwave65/newsite/blob/main/docs/relatorios/status-mwex-2026-11-10.md)
- [MW-Ex — migration do ledger](https://github.com/meshwave65/newsite/blob/main/supabase/migrations/20261110140000_mwex_mvp_ledger.sql)
- [MW-Ex — cadastro e permissões de ativos](https://github.com/meshwave65/newsite/blob/main/supabase/migrations/20261114112135_mwex_asset_operation_flags.sql)
- [MW-Ex — interface de ordens](https://github.com/meshwave65/newsite/blob/main/src/pages/MwExOrdersPanel.jsx)
- [MW-Ex — interface principal](https://github.com/meshwave65/newsite/blob/main/src/pages/MwEx.jsx)
- [MeshWave Blockchain — arquitetura](https://github.com/meshwave65/meshwave-blockchain/blob/main/ARCHITECTURE.md)
- [BCE — modelo econômico UMS/MWN/PoUW](https://github.com/meshwave65/Foundation_MeshWave/blob/main/BCE/temas/economia-ums-mwn-pouw-liquidez-distribuida.md)

**Resultado:** etapa operacional do WP26.4 recuperada e documentada. WP26.4 permanece em andamento até a síntese; WP26.5 continua bloqueado por dependência.
