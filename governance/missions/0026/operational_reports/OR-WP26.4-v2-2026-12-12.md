# OR — MISSION_0026 / WP26.4 — Matriz consolidada de equivalências MeshWave × Ethereum/EVM

**Versão:** 2.0.0 — consolidação de 2026-12-12  
**Estado:** PUBLISHED — WP26.4 concluído como análise; nenhuma arquitetura A–F selecionada  
**Missão:** MISSION_0026 — Avaliação Estratégica e Técnica de Reaproveitamento da Stack Ethereum no Ecossistema MeshWave  
**Tarefa de origem:** SCP-TASK-000031 — Análise Estratégica / Síntese  
**Tarefa-raiz:** SCP-TASK-000027 (registro Supabase: task id 28)  
**TR:** v0.1.0 — VALIDATED, versão documental id 3  
**Blueprint:** v1.0.0 — READY, versão documental id 4  
**Método:** síntese dos ORs WP26.1–WP26.4, consulta live read-only de 2026-12-12 e inspeção dos repositórios identificados.

## 1. Controle de versão e rastreabilidade

Este documento é a versão consolidada 2.0.0 do mapa WP26.4. Ele não apaga nem substitui fisicamente o OR inicial de 2026-11-16.

| Documento | Função |
|---|---|
| OR-WP26.4-2026-11-16.md | Versão inicial, preservada como histórico |
| OR-WP26.4-STRUCTURAL-RECOVERY-2026-12-12.md | Recuperação da etapa 1 — inventário estrutural |
| OR-WP26.4-OPERATIONAL-RECOVERY-2026-12-12.md | Recuperação da etapa 2 — fluxos operacionais e lacunas |
| Este OR v2.0.0 | Síntese da etapa 3 — classificação final por capacidade, justificativa, custo/risco e confiança |

Os ORs WP26.1, WP26.2 e WP26.3 continuam como fontes anteriores da missão. O baseline de 16/11 permanece nos documentos originais; os números live de 12/12 são registrados nos ORs de recuperação. Não houve sobrescrita de evidência histórica.

Os estados originais no banco foram preservados: SCP-TASK-000029 continua FAIL e SCP-TASK-000030/000031 continuam STAGED. Os três entregáveis de recuperação foram publicados manualmente como documentos SOFIA vinculados à missão, sem simular despacho Manus nem alterar o ciclo de vida dessas tarefas. A tarefa-raiz SCP-TASK-000027 permanece PROGRESS.

## 2. Resposta consolidada à pergunta do TR

A MeshWave não precisa desenvolver uma EVM própria, linguagem de contratos, padrões de tokens, bibliotecas de acesso, toolchain de contratos, SDK de carteira ou indexador quando já existem componentes maduros e reutilizáveis no ecossistema Ethereum.

Isso não significa migrar toda a MeshWave para Ethereum. As regras econômicas, a MW-Ex, a identidade MeshWalker, o PoUW, a confirmação FIAT, os dados privados e a orquestração de recursos continuam sendo responsabilidades de produto MeshWave.

A direção técnica preliminar é:

1. Reaproveitar EVM, Solidity, padrões, bibliotecas e ferramentas maduras caso contratos on-chain sejam aprovados.
2. Não construir runtime EVM, linguagem, padrão de token ou infraestrutura RPC/indexadora proprietária sem requisito concreto.
3. Manter UMS como unidade interna segregada e não livremente transferível; não aplicar ERC-20 irrestrito a UMS.
4. Tratar MWN como candidato a representação fungível EVM, mas somente após definir supply, precisão, custódia, transferibilidade e gateway exclusivo MW-Ex.
5. Manter a MW-Ex como produto e camada de regras; integrar contratos somente para funções específicas de escrow/registro/liquidação, se justificadas.
6. Manter PoUW como camada MeshWave de reconhecimento e verificação de contribuição útil; EVM pode registrar atestações já verificadas, mas não prova utilidade off-chain.
7. Manter FIAT, identidade, dados pessoais e arquivos fora da cadeia, com prova/commitment on-chain apenas quando houver requisito demonstrado.
8. Se a MeshWave decidir que precisa de uma cadeia canônica distribuída, comparar redes existentes antes de construir validadores ou consenso próprios.

Esta direção não escolhe Ethereum Mainnet, L2, appchain, runtime próprio ou alternativa não-EVM. Essa comparação pertence ao WP26.5.

## 3. Matriz consolidada de decisão

Escala de confiança:
- **Alta:** fato de estado ou incompatibilidade sustentado por código, consulta live ou documentação primária.
- **Média:** recomendação técnica consistente, mas depende de decisões econômicas/operacionais ainda não aprovadas.
- **Baixa:** hipótese dependente de requisitos futuros não definidos.

| Capacidade MeshWave | Classificação | Componente maduro / alternativa | Justificativa técnica | Custo e risco de mudança | Confiança |
|---|---|---|---|---|---|
| Runtime de contratos e linguagem | **ADOTAR** | EVM, Solidity, OpenZeppelin Contracts | EVM é execução determinística, não consenso. Solidity e bibliotecas maduras evitam criar runtime, compilador, padrões e primitivas de segurança próprios. | Custo baixo/médio para adotar tooling; médio/alto para contratos de produção. Risco de bugs, upgrades, chaves e configuração incorreta; auditoria continua obrigatória. | Alta |
| Toolchain de desenvolvimento e testes | **ADOTAR** | Foundry, Hardhat, viem, bibliotecas oficiais e ferramentas de análise | Ecossistema maduro de compilação, testes unitários, fuzzing, invariant testing, fork testing, ABI e integração TypeScript. Não há vantagem demonstrada em reconstruir ferramentas equivalentes. | Baixo/médio; risco de dependências, versões e cadeia de suprimentos. Fixar versões e revisar licenças. | Alta |
| Produção de blocos e consenso do ledger atual | **SUBSTITUIR — condicional** | Ethereum Mainnet ou L2 EVM, a definir no WP26.5 | O estado atual é pilot, canonical=false e single-operator. Se uma rede externa for escolhida como fonte canônica, ela substitui a produção/ordenação centralizada atual. | Alto. Migração de histórico, estado, finalização, disponibilidade, custos, RPC, sequenciador, bridges e recuperação. Não iniciar antes da comparação A–F. | Alta quanto ao estado atual; média quanto à decisão |
| Construção de EVM ou consenso próprios | **NÃO USAR** nesta fase | Clientes e redes EVM existentes | Não há requisito demonstrado que justifique manter EVM própria ou implementar consenso do zero. Isso duplica software maduro e amplia superfície de segurança/operação. | Muito alto; risco muito alto de bugs de protocolo, centralização, indisponibilidade e custo permanente. | Alta |
| RPC, clientes, indexação e leitura de eventos | **ADOTAR** | Clientes Ethereum, JSON-RPC, indexadores e explorers maduros | Reutilizar protocolos abertos e tooling existente. Manter opção de múltiplos provedores ou nó próprio evita dependência de um único fornecedor. | Baixo/médio. Risco de indisponibilidade, limites de API, indexação incompleta e lock-in se houver fornecedor único. | Alta |
| Integridade pública de eventos e reconciliação | **INTEGRAR** | Logs, receipts, hashes, state roots e commitments EVM | Ancorar eventos selecionados pode permitir verificação independente. Não se deve confundir evento on-chain com ledger contábil completo nem publicar dados privados. | Médio. Exige definir eventos canônicos, idempotência, indexação, reconciliação e tratamento de reorg/finalidade. | Alta |
| MWN como ativo fungível | **ADAPTAR** | ERC-20/OpenZeppelin, se a representação on-chain for aprovada | MWN é a ponte entre economia interna e mercado externo e é o candidato natural a token fungível. O ledger atual usa seis casas decimais; transferibilidade, supply, custódia e relação com a MW-Ex precisam ser especificados. | Médio/alto. Risco de divergência de supply, decimals, saldos, endereços, bridges, custódia e dupla contabilização. | Média |
| UMS e suas regras de segregação | **MANTER PRÓPRIA** | Ledger interno atual; eventual contrato restrito apenas se requisito futuro exigir | UMS é unidade econômica interna, segregada por carteira. Transferências P2P são bloqueadas por padrão, com exceções sistêmicas específicas e documentadas. ERC-20 padrão inclui transfer/transferFrom e allowances, incompatíveis com a regra sem restrições adicionais. | Baixo para manter o ledger; alto para tokenização restrita. Risco alto de contornar bloqueios via allowances, bridges, mint/burn ou papéis administrativos. | Alta |
| Conversão UMS↔MWN | **MANTER PRÓPRIA + INTEGRAR** | MW-Ex como gateway exclusivo; contratos/escrow apenas se aprovados | A conversão é regra de negócio MeshWave e já possui fluxos próprios. EVM pode registrar/liquidar uma representação on-chain, mas não deve criar rota paralela de crédito UMS. | Médio/alto. Risco de dupla contabilização, crédito sem contrapartida, divergência entre ledgers e bypass do gateway. | Alta |
| MW-Ex como produto, política de ativos e regras comerciais | **MANTER PRÓPRIA** | Integração seletiva com contratos de settlement | MW-Ex define ativos habilitados, conversão, reserva, preço, confirmação FIAT, matching, taxas e atendimento. EVM não fornece essas regras nem um mercado completo compatível automaticamente. | Médio/alto para integrar; alto risco de liquidação, custódia e reconciliação. O motor de ordens atual ainda não está conectado. | Alta |
| Matching, ordens e liquidação de mercado | **INTEGRAR** seletivamente | Contratos de escrow/settlement ou componentes maduros de mercado | Componentes EVM podem custodiar e liquidar ativos; não substituem preço, matching, liquidez, confirmação FIAT ou governança da MW-Ex. A operação atual é manual e não possui ordens/fills live. | Alto se houver mercado on-chain. Risco de MEV, slippage, liquidez, front-running, falhas de settlement e conflito com regras UMS. | Média |
| Carteiras e assinatura | **ADAPTAR** | EOA, smart accounts, ERC-4337/EIP-7702, SDKs de carteira | Reaproveitar padrões de assinatura, smart accounts e recuperação; manter identidade MeshWalker como domínio da aplicação. Não criar criptografia ou assinatura proprietária. | Médio/alto. Risco crítico de custódia, perda/recuperação de chaves, phishing, associação pública de identidade e dependência de relayers. | Média |
| PoUW — prova de utilidade | **MANTER PRÓPRIA** | Ferramentas de atestação, registro de evidência e contratos de recompensa | PoUW MeshWave é reconhecimento de contribuição útil, não consenso presumido. EVM não mede CPU/storage/rede nem valida utilidade por si só. | Alto para especificar e verificar. Risco de Sybil, demanda artificial, duplicidade, conluio, atestado falso e recompensa insustentável. | Alta quanto à separação; média quanto ao desenho futuro |
| Registro de atestações e recompensas PoUW | **INTEGRAR** após verificação | Eventos/commitments e distribuição determinística em contrato | EVM pode registrar prova já verificada e executar regras de recompensa. A medição e validação permanecem off-chain ou em mecanismos específicos. | Médio/alto. Risco de oráculo, fonte comprometida, duplicidade e erro irreversível de recompensa. | Média |
| FIAT, comprovantes e confirmação bancária | **MANTER PRÓPRIA** off-chain | Integração com provedor, eventos auditáveis e commitment opcional | Contrato não confirma liquidação bancária. A confirmação atual é administrativa; existem lacunas em aquisição UMS COMMON/BONUS e crédito administrativo MWN que exigem reconciliação. | Médio. Risco de crédito sem entrada confirmada, chargeback, fraude documental e erro de conciliação. | Alta |
| Dados pessoais, documentos, arquivos e histórico privado | **MANTER PRÓPRIA** fora da cadeia | Storage/database off-chain; hashes/commitments quando necessários | Dados privados não devem ser publicados em blockchain pública. Hashes podem provar integridade, mas não substituem disponibilidade, autorização, retenção ou recuperação. | Baixo/médio. Risco de vazamento por correlação de hashes/endereço e perda do armazenamento off-chain. | Alta |
| Governança e permissões de contratos | **ADAPTAR** | OpenZeppelin AccessControl, multisig, timelock | Reutilizar primitives maduras para papéis, pausas e operações administrativas; manter decisão humana e controles MeshWave. | Médio. Risco de chave comprometida, administrador excessivo, upgrade malicioso ou timelock mal configurado. | Alta |
| ERC-721 / ERC-1155 | **NÃO USAR** agora | Padrões de NFT/multi-token | Não foi identificado caso de uso atual que justifique ativos únicos ou multiativos tokenizados nesta missão. Evitar complexidade sem necessidade. | Baixo para não adotar; custo e risco desnecessários se adicionados sem requisito. | Alta |
| Replicação MeshWalker da cadeia | **NÃO USAR** como substituto de consenso | Replicação/arquivo da rede escolhida e backups off-chain | Réplicas em dispositivos voluntários não criam consenso. A necessidade de replicação off-chain só deve ser reavaliada se houver requisito concreto de disponibilidade/recuperação que não seja atendido pela arquitetura escolhida. | Alto se construída sem necessidade; risco de dados inconsistentes, dispositivos indisponíveis e falsa percepção de descentralização. | Alta |

## 4. Regras econômicas invariáveis e controles

A adoção de qualquer componente Ethereum deve preservar:

1. UMS é unidade econômica interna, segregada por carteira.
2. Transferências diretas UMS entre MeshWalkers são bloqueadas por padrão. Exceções sistêmicas precisam ser específicas, relevantes, delimitadas e documentadas; Genesis é um exemplo, não autorização genérica.
3. Conversão UMS↔MWN ocorre exclusivamente pela MW-Ex. Não criar rota alternativa de conversão ou crédito que contorne esse gateway.
4. MWN é o ativo-ponte. A eventual tokenização não implica transferibilidade pública automática.
5. A MW-Ex só pode negociar ativos explicitamente habilitados; MWN é o ativo operacional atual, mas o motor de ordens ainda não está conectado.
6. FIAT só pode gerar saldo disponível contra entrada efetivamente confirmada e ledger auditável.
7. Saldos, emissão, aquisição, conversão, reversão e liquidação devem ser reconciliáveis por IDs de evento/transação, mesmo quando distribuídos por mais de um ledger.
8. Identidade civil, comprovantes, referências bancárias e documentos privados permanecem fora de payloads públicos.

### Achados operacionais que permanecem como gates

- Cinco transferências MWN estão no ledger MW-Ex, mas sem evento correspondente na cadeia; decidir se o ledger MW-Ex é registro canônico ou se transferências devem ser ancoradas.
- O settlement UMS/HYBRID_UMS em ordens conflita com o trigger UMS e não deve ser habilitado sem redesenho aprovado.
- Aquisições UMS COMMON/BONUS são uma emissão direta separada da conversão MW-Ex; a função administrativa não exige prova/provider_event_id e os registros atuais não apresentam data bancária/valor recebido em todas as aquisições. Reconciliar antes de tratar esse caminho como plenamente confirmado.
- Crédito administrativo MWN exige referência e nota, mas não valida evento de provedor nem lança no ledger FIAT; tratar como override controlado.
- As funções antigas MWC↔UMS ainda têm EXECUTE residual para authenticated, embora falhem intencionalmente; as funções de conversão MW-Ex têm EXECUTE para anon, mas bloqueiam por auth.uid. Revisar grants em missão própria.
- A reversão administrativa MW-Ex não cobre conversões UMS↔MWN.
- A nomenclatura MWC/MWN e a precisão de unidades divergem entre scaffold antigo e operação live; preservar histórico e reconciliar sem renomeação retroativa.

Esses gates não foram corrigidos nesta missão. WP26.4 é análise e recomendação, não implementação.

## 5. O que deixar de construir, reaproveitar e manter

### Deixar de construir do zero

- EVM ou runtime equivalente.
- Linguagem/compilador de contratos para uma rede EVM.
- Padrões de token fungível, NFT ou multi-token.
- Bibliotecas genéricas de permissões, assinatura, ABI, RPC e indexação quando houver implementação madura compatível.
- Toolchain de compilação, testes, fuzzing e auditoria de contratos.

### Reaproveitar ou integrar

- EVM/Solidity e bibliotecas OpenZeppelin para contratos aprovados.
- Foundry/Hardhat, viem e SDKs oficiais para desenvolvimento e integração.
- Padrões de wallet/smart account, AccessControl, multisig e timelock, com desenho de custódia MeshWave.
- RPC, clientes, indexadores e explorers com arquitetura multi-provider ou possibilidade de operação própria.
- Eventos, receipts, hashes e commitments para prova pública de operações selecionadas.

### Manter como responsabilidade própria MeshWave

- UMS e sua política de segregação/transferência.
- MWN como ativo-ponte, supply, elegibilidade e relação com a MW-Ex.
- MW-Ex como produto, gateway, regras de ativos, FIAT, matching e reconciliação.
- PoUW: critérios de utilidade, evidência, validação, antifraude e remuneração.
- Identidade MeshWalker, dados privados, documentos, storage e serviços de aplicação.
- Governança econômica e decisões de produto.

## 6. Custos, riscos e limites da recomendação

- **Custo de tooling:** baixo/médio; a maior parte das ferramentas é open source e pode ser estudada sem contratação. Adoção em produção exige testes, auditoria, observabilidade e manutenção.
- **Custo de migrar a cadeia:** alto; envolve fonte canônica, histórico, finalização, endereços, saldo, indexação, recuperação, integração e convivência entre sistemas.
- **Custo de tokenizar MWN:** médio/alto; supply, decimals, custódia, permissões, transferibilidade, bridges e reconciliação precisam de decisão.
- **Custo de tokenizar UMS:** alto e desnecessário enquanto não houver requisito explícito; risco de quebrar invariantes é elevado.
- **Custo de integrar MW-Ex:** médio/alto; exige resolver matching, settlement, FIAT, reversões, trilha multiledger e compatibilidade UMS.
- **Custo de PoUW:** alto; a principal dificuldade é prova de utilidade e antifraude, não o contrato que registra a recompensa.
- **Risco de fornecedor:** RPC, sequenciador, relayer, bridge e custódia devem ter estratégia de substituição/continuidade; preferir protocolos abertos e evitar dependência única.
- **Risco de privacidade:** transações públicas permitem correlação entre endereços, valores e horários. Não publicar identidade ou evidência FIAT.
- **Risco de governança:** contratos imutáveis ou atualizáveis exigem controle de chaves, papéis, multisig, timelock e resposta a incidentes.
- **Risco de lock-in:** não escolher rede ou fornecedor antes de comparar custos, finalização, disponibilidade, autonomia, segurança e compatibilidade com as regras MeshWave.

## 7. Conclusão do WP26.4

A conclusão técnica do mapa de equivalências é:

- **ADOTAR:** EVM/Solidity, bibliotecas e toolchain maduros se houver contrato aprovado; clientes, RPC e indexadores baseados em padrões abertos.
- **INTEGRAR:** eventos/commitments EVM para prova pública de operações selecionadas; contratos para liquidação/atestações somente após definir fronteiras on-chain/off-chain.
- **ADAPTAR:** MWN como token fungível potencial, carteiras/assinatura e governança de contratos, preservando identidade e regras MeshWave.
- **MANTER PRÓPRIA:** UMS, MW-Ex, PoUW, FIAT, identidade MeshWalker, serviços, dados privados e governança econômica.
- **SUBSTITUIR:** a produção centralizada atual de blocos somente se WP26.5 recomendar uma rede EVM como fonte canônica; a escolha da rede não é feita aqui.
- **NÃO USAR:** EVM própria, consenso próprio sem requisito demonstrado, ERC-20 irrestrito para UMS, ERC-721/1155 sem caso de uso e PoUW como substituto presumido de PoS/consenso.

**WP26.4 está concluído como mapa de equivalências e gaps.** Isso não encerra MISSION_0026, não seleciona arquitetura A–F, não autoriza POC/implementação e não muda nenhuma regra econômica.

## 8. Handoff para WP26.5

WP26.5 deve comparar as alternativas A–F pelos critérios do TR, sem antecipar uma conclusão:

- Ethereum Mainnet + contratos MeshWave;
- L2 EVM;
- Appchain/sidechain EVM;
- Runtime próprio com EVM incorporada/compatibilidade seletiva;
- Arquitetura atual com adoção seletiva de tooling/padrões;
- Alternativa não-EVM somente se houver benefício técnico demonstrável.

Critérios comuns: segurança/maturidade, custo, throughput/finalidade, descentralização, governança, privacidade, interoperabilidade, esforço, manutenção, lock-in, tooling, liquidez e compatibilidade com PoUW.

A análise deve considerar os gates da seção 4 e não pode redefinir UMS/MWN/MW-Ex. Qualquer desenvolvimento posterior permanece condicionado a decisão humana, validação de interesse externo e missão/gate próprios.

## 9. Evidências e fontes

### ORs e governança da missão

- [TR aprovado — v0.1.0](../TR-v0.1.0-APPROVED.md)
- [Blueprint — v1.0.0](../BLUEPRINT.md)
- [OR-WP26.1 — baseline](./OR-WP26.1-2026-11-16.md)
- [OR-WP26.2 — catálogo Ethereum/EVM](./OR-WP26.2-2026-11-16.md)
- [OR-WP26.3 — PoUW e consenso](./OR-WP26.3-2026-11-16.md)
- [OR-WP26.4 inicial — 16/11/2026](./OR-WP26.4-2026-11-16.md)
- [OR estrutural recuperado — 12/12/2026](./OR-WP26.4-STRUCTURAL-RECOVERY-2026-12-12.md)
- [OR operacional recuperado — 12/12/2026](./OR-WP26.4-OPERATIONAL-RECOVERY-2026-12-12.md)

### Repositórios e dados

- SofiaControlPanel — commit base da consulta: e631e0939e005282d0ba919d794c0505455fc924
- newsite — commit consultado: 2a64df7b9a1303bdab04e847f6f0472e0057a587
- meshwave-blockchain — commit consultado: f6785f54bdbd7d8c016f21f2989797beed207ac2
- Foundation_MeshWave — commit consultado: d12c01dbe1d7f30ab72bf7d90178e40b5c001db7
- network — commit consultado: 22acd11ac265a7a5e5d5c220666e7e4f174dc197
- Supabase MeshWave65: ufylccbdjfzydbwhpmpp — consultas read-only de 2026-12-12.

### Fontes técnicas primárias já avaliadas em WP26.2/WP26.3

- EVM: https://ethereum.org/developers/docs/evm/
- Ethereum nodes and clients: https://ethereum.org/developers/docs/nodes-and-clients/
- Ethereum standards: https://ethereum.org/developers/docs/standards/
- Solidity: https://www.soliditylang.org/ e https://docs.soliditylang.org/
- OpenZeppelin Contracts: https://docs.openzeppelin.com/contracts/5.x/
- Hardhat: https://hardhat.org/docs/getting-started
- Foundry: https://www.getfoundry.sh/forge/index.html
- viem: https://viem.sh/docs/getting-started
- revm: https://docs.rs/revm/latest/revm/
- ERC-4337: https://eips.ethereum.org/EIPS/eip-4337
- EIP-20: https://eips.ethereum.org/EIPS/eip-20
- Hyperledger Besu: https://launchpad.ethereum.org/en/besu
- Cosmos SDK: https://github.com/cosmos/cosmos-sdk
- CometBFT: https://github.com/cometbft/cometbft
- PoUW systematic review: https://doi.org/10.1016/j.bcra.2025.100387
- ACM Computing Surveys PoUW: https://doi.org/10.1145/3828717
- Rafael Pass, The Economics of Proof-of-Useful-Work: https://arxiv.org/abs/2606.06700
- Golem Providers: https://docs.golem.network/docs/providers
- Akash Provider Verification: https://akash.network/docs/providers/operations/provider-verification/

## 10. Integridade e alterações

- Consulta ao Supabase: somente leitura.
- Inspeção de repositórios, funções, policies e documentação: somente leitura.
- Nenhum código, contrato, token, carteira, chave, saldo, ledger, ordem, schema, policy, grant ou configuração foi alterado.
- Nenhuma transação, POC executável, migração ou deploy foi realizado.
- Nenhum ZIP foi produzido. Este relatório é um documento Markdown individual, destinado à leitura e ao preview direto no SCP.

**Resultado:** WP26.4 concluído documentalmente com matriz consolidada v2.0.0. MISSION_0026 permanece PROGRESS; WP26.5 é a próxima unidade e continua bloqueada até a execução da comparação A–F.
