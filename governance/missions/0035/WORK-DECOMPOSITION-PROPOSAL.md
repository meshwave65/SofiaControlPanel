# MISSION_0035 — Decomposição de trabalho proposta (não oficial)

**Versão:** 0.4 — PROPOSTA, NÃO APROVADA
**Data:** 2026-12-20
**Fonte de escopo:** TR v1.0 VALIDATED
**Estado:** checkpoint documental local ao repositório; **não é** Blueprint, ACTION_PLAN, tarefa operacional, autorização de crédito, atribuição ou dispatch SCP.

## Por que este artefato existe

O contrato SCP consultado exige missão raiz, TR vigente validado e Blueprint READY/ACTIVE ligado exatamente ao TR para gerar ACTION_PLAN. A MISSION_0035 não tem registro raiz ou Blueprint confirmado. Portanto, esta decomposição não deve ser publicada como ACTION_PLAN operacional nem usada para mudar status no runtime. É apenas uma proposta de continuidade com artefatos, critérios e dependências explícitos; cada unidade requer seu próprio checkpoint/OR antes de iniciar a próxima.

## Unidades propostas

| Ordem | Unidade | Escopo permitido | Artefato/evidência | Critérios e validação | Estado nesta proposta |
|---|---|---|---|---|---|
| U35.2a | Arquitetura neutra e matriz de gates | Separações lógicas, alternativas, dúvidas e gates; sem escolha de plataforma/controles | `ARCHITECTURE-NEUTRAL-PROPOSAL.md`; OR específico; checkpoint TASKS/PROGRESS/HANDOFF | Cobrir gates do TR; rotular como proposta; revisar links/consistência/status; sem alegação de implementação | DOCUMENTADA nesta revisão; 35.2 continua PARTIAL |
| U35.3a | Revisão sintética delimitada do FSM | Inspecionar um conjunto pequeno de casos negativos/limite no simulador existente; mudança apenas se defeito demonstrável e reproduzível, dados gerados internamente | Teste/diff no repositório privado FSM, reprodução e resultado de suíte; OR/checkpoint no SCP | Seguir skill sintética DRAFT e commits independentes; não ler arquivos externos no protótipo, chamar rede ou adicionar execução real; suíte atual/regressão passa | Executada: validação fail-fast das janelas em `b22b82b`; 10 testes; etapa 35.3 continua PARTIAL |
| U35.4a | Revisão sintética delimitada do FPM | Inspecionar um conjunto pequeno de casos negativos/limite da soma determinística existente; sem novas tarefas/plugins | Teste/diff no repositório privado FPM, reprodução e resultado da suíte; OR/checkpoint no SCP | Seguir skill sintética DRAFT; nenhum código submetido, arquivo externo, rede, serviço ou cota física; suíte atual/regressão passa | Executada: validação fail-fast das janelas em `3c2e694`; 8 testes; etapa 35.4 continua PARTIAL |
| G35.2b | Blueprint oficial e decisões arquiteturais | Só pelo fluxo oficial do SCP, depois de localizar/criar raiz e vincular ao TR validado | Blueprint com proveniência exata e estado compatível com contrato; decisões humanas | Confirmar plataforma, consentimento, threat model e gates relevantes; nunca inventar ID/autor/status nem escrever DB por bypass | BLOQUEADA pela ausência de raiz/Blueprint e decisões |
| U35.5 | Segurança e recomendação de piloto | Não executável com evidência atual; requer arquitetura aprovada, alvo e autorização separada | Plano/testes de segurança e evidência por alvo, decisão de piloto pelo responsável | Testes de isolamento, autorização, limites, falhas, recuperação/exclusão, consumo e revisão de conformidade conforme TR; nenhum piloto sem aprovação | STAGED/BLOQUEADA |

## Regras de checkpoint

1. Uma unidade por vez. Encerrar e publicar OR/checkpoint antes de começar a seguinte.
2. Uma unidade que revele necessidade de decisão fora do escopo deve parar localmente; não bloqueia tarefas sintéticas independentes.
3. Commits pequenos em `main` somente se a árvore e o remoto estiverem reconciliados; preservar branches e histórico dos três repositórios.
4. Não representar esta tabela como plano oficial ou estado de tarefa SCP. `PARTIAL` e `STAGED` nos documentos de missão são classificações documentais, não estados operacionais.
5. Não criar serviço, espera automática, cadeia infinita, dispatch, escrita Supabase, lock ou consumo de hardware/contas de participantes.

## Situação atual da sequência após os checkpoints

U35.2a está documentada como proposta; U35.3a (FSM) e U35.4a (FPM) foram executadas nos limites sintéticos descritos na tabela e têm OR/checkpoint próprios. U35.2c (folha de decisão G1–G9) também foi concluída e publicada com OR-20261220-0002; todos os nove campos de resposta seguem pendentes. Nenhuma unidade conclui as etapas 35.2–35.4: seus estados permanecem PARTIAL. G35.2b permanece bloqueada pela ausência de raiz/Blueprint/ACTION_PLAN oficial confirmado e pelas decisões humanas pendentes; a ausência operacional não foi reconsultada ao vivo nesta continuação. U35.5 continua STAGED. Não há próxima unidade segura independente definida nesta proposta.

## Parâmetros propostos para as próximas unidades — v0.2 (2026-12-20)

Este adendo registra a preferência explícita do responsável por continuidade em sequência. Continua sendo uma proposta documental no Git, não um ACTION_PLAN gerado/aprovado pelo runtime SCP. Aplicar os campos abaixo somente quando o ACTION_PLAN oficial puder ser criado pelo fluxo autorizado; não acrescentar propriedades desconhecidas ao JSON `schemaVersion=1`.

| Parâmetro | Valor/semântica proposta | Limite de aplicação |
|---|---|---|
| Granularidade | Uma unidade por entregável independentemente verificável; separar mudanças entre repositórios em unidades distintas | Evitar misturar código, decisões humanas e estado operacional na mesma unidade |
| Concorrência | Uma unidade ativa por vez; dependências sequenciais explícitas em `dependsOn` | `maxActiveTasks=1` é uma regra de execução proposta fora do schema ACTION_PLAN, não um novo campo JSON |
| Continuidade | Após aceite verificável e checkpoint persistido, iniciar imediatamente a próxima unidade elegível já definida, sem pedir confirmação de rotina | `autoAdvance` é instrução de execução proposta, não campo do schema e não autoriza dispatch, tarefa-filha ou side effect |
| Checkpoint | Antes da próxima unidade: artefato e testes; commit/push; confirmar SHA remoto; atualizar TASKS/PROGRESS/HANDOFF e publicar OR `SUBMITTED/PENDING` | Se a unidade for documental sem código, registrar validações de conteúdo/links/CSV aplicáveis |
| Critério de aceite | Específico, observável e testável para cada tarefa; incluir comando/artefato e evidência do resultado | Não inferir conclusão por ausência de erro ou pelo commit isoladamente |
| Agente proposto | `null` até existir snapshot de elegibilidade autorizado pelo servidor | Não inventar IDs nem atribuir executores por documento |
| Créditos estimados | `estimatedCredits: null` e base da estimativa indicando “não estimável: modelo de preço/consumo verificável ausente” | Saldo disponível não é custo; não inventar valor, teto ou promessa de execução até consumir todo o saldo. Se a ferramenta informar esgotamento, fechar checkpoint e parar |
| Aprovação | `approvalRequired: true` com justificativa específica em cada proposta oficial | Aprovação documental não inicia execução; cada ação exige gate, permissão e autorização próprios |
| Risco/reversibilidade | Preencher por unidade em texto concreto, incluindo efeitos, rollback e dado/ambiente tocado | Manter “somente sintético/local” como restrição transversal, não como afirmação de isolamento de SO |
| Parada | Parar somente a unidade afetada diante de decisão humana material, gate formal, risco ou esgotamento dos recursos da execução; registrar o próximo passo no handoff | Outras unidades independentes e seguras podem continuar; não criar tarefa sucessora/agendamento automaticamente |

## Sequência candidata após a U35.2c — dependente de gates

1. **U35.2c — folha de decisão G1–G9:** concluída e publicada em `DECISION-WORKSHEET-G1-G9.md`, OR-20261220-0002; respostas permanecem em branco/PENDENTE.
2. **G35.2b — raiz/Blueprint/ACTION_PLAN oficial:** continua bloqueada até reconciliação/criação pelo mecanismo SCP autorizado e decisões exigidas. Não executar por Git/Supabase direto.
3. **Unidades técnicas posteriores:** só definir após os gates pertinentes; uma unidade pequena por repositório, sintética e verificável. U35.5 permanece bloqueada até arquitetura e alvo aprovados e autorização específica. Não iniciar trabalho de plataforma, isolamento, instalação ou piloto por inferência.

Esta tabela não altera estados existentes, não define executor/créditos reais e não é invocada pelo runtime SCP. Para tornar os parâmetros operacionais, o ACTION_PLAN terá de ser gerado/aprovado no fluxo oficial depois que suas pré-condições forem satisfeitas.


## Atualização da proposta — U35.2d / U35.3b (2026-12-20 09:08 -03)

Esta atualização é somente documental no Git; mantém o artefato como proposta não aprovada, não oficial e sem efeito em ACTION_PLAN/runtime.

| Unidade | Escopo | Evidência e validação | Estado |
|---|---|---|---|
| U35.2d | Avaliar viabilidade Android/iPhone/Linux/Windows e candidatos open source para reduzir desenvolvimento do FSM | [`PLATFORM-AND-OSS-OPTIONS-2026-12-20.md`](./PLATFORM-AND-OSS-OPTIONS-2026-12-20.md), referências oficiais e OSS; recomendação de núcleo comum/adaptadores por SO; `hostd` candidato desktop não aprovado | DOCUMENTADA; sem integração/clonagem |
| U35.3b | Alinhar protótipo sintético FSM à decisão de 1% nominal sem capacidade voluntária ou horários, com inventário somente sintético | Commit FSM `cbd3cbc9b005139ce155a18f2d103b6dc478f7f6`; 7 testes, `py_compile`, demo/JSON e `git diff --check` aprovados; `origin/main` igual | CONCLUÍDA como protótipo sintético; etapa 35.3 continua PARTIAL |

O estado corrente desta proposta supersede a situação/ordem registradas na conclusão da U35.2c: U35.2d e U35.3b foram realizadas no escopo autorizado. A próxima implementação segura não está definida enquanto faltarem decisões sobre versões mínimas, mecanismo de isolamento/threat model e se o iPhone deve ser nó ou somente cliente de dashboard. G35.2b continua dependente do fluxo formal de raiz/TR/Blueprint/ACTION_PLAN; U35.5 segue STAGED. Nenhum projeto OSS foi adotado e nenhuma decisão de arquitetura foi aprovada.
