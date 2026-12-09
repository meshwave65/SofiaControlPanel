# Pré-avaliação de governança de execução por unidade

**Identificador:** AC-019  
**Relatório:** OR-20261114-0037  
**Estado:** motor read-only implementado; autorização e execução não implementadas.

## 1. Princípio

Um ACTION_PLAN aprovado é um documento de intenção e decomposição. Não autoriza automaticamente a execução de suas unidades. Cada unidade deve passar por avaliação determinística própria, com evidências atuais e verificáveis.

## 2. Fatos exigidos pelo motor

A função `evaluateExecutionGate` recebe fatos tipados e avalia:

1. Plano integral aprovado.
2. Versões exatas de TR e Blueprint ainda vigentes.
3. Todas as dependências concluídas.
4. Classe de risco e limite permitido pela política.
5. Estimativa de créditos verificada e orçamento autorizado suficiente.
6. Permissão explícita para a ação e a unidade.
7. Executor elegível para aquela unidade no momento da avaliação.
8. Chave de idempotência persistida.
9. Adaptador validado para converter a unidade estruturada em execução.
10. Confirmação humana individual da unidade.

Valores ausentes ou não verificáveis falham fechados.

## 3. Decisões

- `BLOCKED`: existe pelo menos uma pré-condição ausente, falsa ou acima do limite.
- `AWAITING_UNIT_APPROVAL`: todas as pré-condições verificáveis foram satisfeitas, mas falta confirmação explícita desta unidade.
- `READY_FOR_SEPARATE_DISPATCH_GATE`: fatos e confirmação individual existem; ainda assim, esta decisão não despacha. O mecanismo de dispatch deve revalidar estado, idempotência, lease e autorização sob concorrência.

A resposta inclui `dispatchPerformed: false` em todos os resultados.

## 4. API e interface

`tasks.documents.evaluateActionPlanUnit` é query somente leitura. Deriva a missão raiz do task ID autorizado, valida ownership, carrega ACTION_PLAN atual, identifica unidade e revalida a cadeia Blueprint→TR. A UI mostra os bloqueios da unidade selecionada.

Dependências não vazias ficam `null`/não verificadas enquanto não existir mapeamento persistido Txx→task ID e evidência de conclusão. Elegibilidade do agente da missão-pai não é reutilizada como elegibilidade de uma tarefa-filha.

## 5. Trigger de dispatch — restrição crítica

A migration `0003_automatic_task_dispatch.sql` cria trigger `tasks_dispatch_staged` AFTER INSERT OR UPDATE OF `statusId`, `agentId`. Ao detectar STAGED, faz `net.http_post` para o endpoint de dispatch. `scripts/ensure-database.mjs` instala a migration na inicialização.

Portanto, inserir uma filha já STAGED pode despachar automaticamente antes de qualquer fluxo posterior. Não criar tarefas operacionais para materializar Txx até existir um protocolo transacional seguro. A autorização futura precisa ser verificada pelo servidor, orquestrador, endpoint interno e pelo próprio trigger SQL. Nenhuma camada isolada é suficiente.

## 6. O que ainda não existe

- Persistência do vínculo Txx→task ID, com versão imutável do plano/Blueprint.
- Estados operacionais por unidade sincronizados com dependências.
- Taxonomia de risco e política configurada/versionada.
- Modelo de custo por tarefa e orçamento autorizado verificável.
- Permissões por unidade/ação.
- Verificação de elegibilidade específica da tarefa-filha.
- Chave de idempotência persistida e proteção de concorrência ponta a ponta.
- Adaptador que traduza unidade estruturada para instrução de execução com escopo limitado.
- Confirmação humana individual persistida e vinculada a hash/versão.
- Defesa SQL do trigger para exigir autorização persistida antes do HTTP dispatch.

## 7. Critérios para o próximo incremento

- Nenhuma tarefa-filha STAGED pode existir sem vínculo imutável à unidade e aprovação correspondente.
- Inserção/update de tarefa sem autorização persistida é rejeitada pelo trigger/servidor.
- Repetição do mesmo pedido não pode gerar dispatch duplicado.
- Troca de plano/Blueprint invalida autorização não iniciada e preserva trilha histórica.
- Atribuição do executor é específica à unidade, respeita pinagem e é validada no claim atômico.
- Nenhuma aprovação do plano pai libera todas as unidades automaticamente.


## 8. Identidade persistente e barreira de dispatch (AC-020 / OR-20261115-0038)

A migration 0012 introduz `missionActionUnits`, com vínculo à missão raiz, ACTION_PLAN e versão/hash exatos, identificador/título Txx, idempotency key, tarefa operacional, estado e aprovação humana. A identidade do plano/unidade/chave é imutável; constraints impedem duplicação de unidade por versão, chave ou tarefa operacional. A tabela é server-only sob RLS.

O trigger de validação da tabela confirma que a versão referenciada é a versão APPROVED mais recente do ACTION_PLAN, que o hash e o conteúdo Txx correspondem exatamente, que a aprovação é do proprietário e que a tarefa operacional, quando vinculada, é filha direta da mesma missão.

A defesa foi integrada aos quatro pontos de execução:
- SQL trigger `tasks_dispatch_staged`: se houver ACTION_PLAN vigente, bloqueia a raiz e qualquer filha sem registro de unidade aprovado, vinculado à tarefa e em `READY_FOR_DISPATCH`, antes de `net.http_post`.
- Endpoint interno: recebe a chave de idempotência do callback autenticado.
- Orquestrador: revalida o registro e exige a chave persistida para ACTION_PLAN; chamada de UI/tRPC sem chave não inicia execução.
- Repositório: verifica versão/hash, vínculo Txx/título e estado do registro antes de autorizar o início.

`ensure-database.mjs` continua instalando a migration 0003; por isso a própria definição reinstalada do trigger foi atualizada, não apenas uma migration avulsa. Se o catálogo documental estiver presente mas a tabela 0012 ainda não estiver instalada, ACTION_PLAN falha fechado. Missões legadas sem ACTION_PLAN preservam o caminho anterior.

O incremento não cria nem aprova registros de unidade e não cria tarefas operacionais. `READY_FOR_DISPATCH` só poderá ser atribuído por fluxo futuro que conclua dependências, risco, orçamento, permissão, elegibilidade específica, adaptador e aprovação humana individual. Nenhum dispatch foi realizado.

A retomada de tarefas bloqueadas por créditos também revalida a autorização da unidade antes de enviar continuação ao executor ou criar nova execução após reatribuição. A autorização de dispatch não pode ser contornada pelo caminho de recuperação.

A migration 0012 também define uma máquina de estados monotônica: `REGISTERED → AWAITING_APPROVAL → APPROVED → READY_FOR_DISPATCH → DISPATCHED`, com saídas controladas para `BLOCKED/CANCELLED`. Não se insere uma unidade diretamente aprovada/pronta; a aprovação é registrada depois da criação e vinculada ao proprietário. Depois de definido, o vínculo à tarefa operacional não pode ser removido ou reatribuído. A tarefa deve ser filha direta da missão raiz, condição repetida no repositório e no trigger 0003.

A migration valida formato do hash SHA-256, comprimento da idempotency key, título não vazio, unicidade e ownership. A query de autorização também falha fechado se existir documento ACTION_PLAN sem versão persistida. CI final [43699884914](https://github.com/meshwave65/SofiaControlPanel/actions/runs/43699884914): TypeScript, testes, build, migrations 0010–0012, instalação do trigger e teste de barreira PostgreSQL 16 descartável passaram.


## 9. Registro e aprovação individual (AC-021 / OR-20261115-0039)

O fluxo registra todas as unidades da versão APPROVED vigente em `missionActionUnits`, com chave de idempotência por unidade e evidência da versão/hash de origem. O registro inicial fica em `AWAITING_APPROVAL`; somente o proprietário da missão raiz pode aprovar uma unidade individual. A transação revalida ownership, versão mais recente, estado APPROVED e hash SHA-256 antes de persistir `approvalUserId`, `approvedAt` e a evidência de aprovação.

A aprovação individual confirma apenas a intenção/escopo daquela unidade. Não satisfaz os gates de dependências, risco/política, orçamento, permissão, elegibilidade do executor ou adaptador e não altera estado de tarefa. A UI permite registrar o conjunto e aprovar Txx individualmente, mantendo a pré-avaliação de execução separada. Nenhuma tarefa operacional é criada neste incremento.

A validação integral de AC-021 permanece pendente: o job PostgreSQL do workflow #283 passou, mas o job de aplicação falhou no TypeScript antes dos testes/build. A correção posterior foi commitada; não foi possível confirmar execução verde no commit corrigido. Ver OR-20261115-0039. Migration 0012 não aplicada em banco persistente.


## 10. Materialização estrutural em PAUSED (AC-022 / OR-20261115-0040)

A mutation `tasks.documents.materializeApprovedActionPlanUnits` materializa somente unidades com aprovação individual persistida pelo proprietário. A função server-side:

- trava a missão raiz e o documento ACTION_PLAN para serializar a operação contra materializações concorrentes e revisões do plano;
- revalida ownership, versão APPROVED vigente, hash SHA-256, contrato estruturado e correspondência integral entre unidades do plano e registros persistidos;
- cria cada tarefa-filha em `PAUSED`, com `agentId = NULL`, sem pinagem e sem execução externa;
- grava `operationalTaskId` e evidência de materialização na mesma transação, mantendo a unidade no estado `APPROVED`;
- é idempotente: vínculos já existentes são retornados e não geram uma segunda tarefa;
- reverte toda a operação se uma tarefa ou vínculo falhar.

A migration 0012 valida imediatamente qualquer `operationalTaskId` preenchido: a tarefa deve existir, pertencer ao mesmo proprietário e ser filha direta da missão raiz, mesmo quando a unidade continua APPROVED.

A UI mostra a ação de materialização e o ID da tarefa-filha. A mensagem de estado deixa explícito que a tarefa está PAUSED, sem executor e sem dispatch.

O teste PostgreSQL descartável agora verifica que o vínculo de uma tarefa PAUSED mantém a unidade APPROVED e que a tarefa não pode chegar a STAGED antes da transição independente para READY_FOR_DISPATCH. O caminho de produção continua fechado: AC-022 não promove estados, não atribui agentes, não faz claim, não chama Manus e não consome créditos.

CI validado no workflow [#317](https://github.com/meshwave65/SofiaControlPanel/actions/runs/43707809264): TypeScript, 56/56 testes, build e PostgreSQL 16 descartável com migrations 0010–0012, trigger e teste de barreira SUCCESS. O mesmo workflow confirmou a correção de AC-021. Nenhuma migration persistente, tarefa real, merge ou deploy.


## 11. AC-023 — auditoria das fontes de evidência (OR-20261115-0041)

A auditoria do schema encontrou 21 tabelas, mas não encontrou fontes dedicadas de orçamento por missão/unidade, risco operacional, permissões granulares, catálogo de capacidade de executores ou capacidades de adaptadores.

Os dados ARC/PGC permanecem limitados à confiança/telemetria do agente. `arcPolicies` não é política de risco da ação; `arcAssessments`/ `arcEvidence` não concedem permissão. `agents.creditsRemaining` é snapshot do saldo do executor, não orçamento da missão nem ledger. `ActionPlanSchema` rejeita estimativas numéricas enquanto não existir modelo verificável.

Dependências podem ser verificadas somente por ACTION_PLAN vigente + vínculo Txx→operationalTaskId + status DONE da tarefa predecessora. Elegibilidade do executor precisa ser específica da tarefa-filha e revalidada no runtime. A existência do adaptador Manus não demonstra compatibilidade com qualquer unidade.

Contrato para a próxima implementação:
- ledger de evidências append-only tipadas por gate, vinculado à missão, ACTION_PLAN version/hash e Txx;
- categorias fechadas: DEPENDENCY, RISK_POLICY, BUDGET_AUTHORIZATION, UNIT_PERMISSION, EXECUTOR_ELIGIBILITY e ADAPTER_CAPABILITY;
- evidência com origem/autor, status, payload validado, observedAt e validade quando aplicável;
- RLS server-only, constraints de identidade e trigger de imutabilidade;
- ausência, obsolescência ou incompatibilidade mantém BLOCKED;
- nenhuma evidência ou aprovação isolada promove para READY_FOR_DISPATCH.

A auditoria e as decisões estão em OR-20261115-0041. AC-023a deve implementar o ledger e a verificação de dependências sem inventar política permissiva. Contratos de risco, orçamento e permissão continuam gates fechados até existirem fontes explícitas.

## ARC/PGC — papel estratégico e limite do protótipo

O ARC/PGC existente é um protótipo conceitual rudimentar, sem função prática de segurança ou enforcement em produção. Sua finalidade atual é demonstrar o conceito e a direção arquitetural; não deve ser apresentado como controle de segurança já implementado, nem usado como fonte de autorização operacional na AC-023.

A direção estratégica é evoluir para um módulo de segurança contínua e contextual. A autenticação pontual estabelece a identidade inicial; não é suficiente para garantir que agente, sessão, contexto, recursos e operação permaneçam íntegros durante toda a execução. O sistema deverá reavaliar continuamente sinais de identidade e comportamento, integridade do contexto e dos recursos, aderência da ação ao escopo autorizado, elegibilidade do executor e alterações relevantes de risco.

Essa avaliação contínua poderá alimentar decisões de monitoramento e resposta — por exemplo, manter, limitar, exigir revalidação, suspender ou bloquear uma operação — conforme políticas explícitas e auditáveis. A capacidade de detectar alterações em tempo real é um objetivo arquitetural futuro, não uma capacidade que se atribui ao protótipo atual.

Separação obrigatória de responsabilidades:
- autenticação: identidade inicial e prova de controle de credenciais;
- autorização determinística: ação, recurso, escopo, sujeito, missão e orçamento explicitamente permitidos;
- segurança contínua ARC/PGC: sinais dinâmicos de confiança, comportamento e integridade ao longo da operação;
- resposta operacional: reavaliação e contenção conforme políticas versionadas.

ARC e PGC são módulos consultivos: observam, analisam e fornecem contexto, evidências e avaliações ao SOFIA. Não possuem autoridade própria para bloquear conexões, suspender agentes, alterar permissões ou modificar interações. O PGC é acionado somente quando critérios definidos pelo sistema exigem prova complementar; não é executado continuamente. A avaliação (inclusive confiança muito baixa ou prova inválida) não equivale a uma decisão operacional. O SOFIA, por meio de suas políticas e mecanismos determinísticos, decide se mantém, monitora, solicita nova verificação, restringe, suspende ou bloqueia uma operação. ARC/PGC nunca concede permissões nem amplia escopo implicitamente.

## 12. AC-023a — ledger persistente de evidências

Implementado `sofia.missionActionUnitGateEvidence` por meio da migration 0013. O ledger é append-only e server-only; cada registro é vinculado ao ID da unidade, missão raiz, documento/versão ACTION_PLAN, número, SHA-256 e Txx exatos. Tipos de gate fechados: DEPENDENCY, RISK_POLICY, BUDGET_AUTHORIZATION, UNIT_PERMISSION, EXECUTOR_ELIGIBILITY e ADAPTER_CAPABILITY. Decisões: VERIFIED, BLOCKED e UNKNOWN.

A migration aplica FKs restritivas, constraints de identidade/formato, autoria OWNER vinculada ao proprietário da missão, trigger de imutabilidade e RLS server-only. O schema Drizzle foi reconstruído a partir de baseline limpo e contém uma declaração por tabela/relação. A validação CI 43708974232 passou: TypeScript, 56 testes, build, migrations 0010–0013 em PostgreSQL descartável e barreira de dispatch.

O ledger não concede autorização nem promove estado. AC-023b implementa a origem confiável DEPENDENCY, vinculada à versão/hash vigentes e ao vínculo Txx→tarefa DONE da mesma missão; os demais gates permanecem BLOCKED até suas fontes autorizativas. Ver OR-20261115-0042.


## 13. Separação consultiva ARC/PGC e autoridade decisória do SOFIA

ARC e PGC fornecem avaliação contextual e evidências; não executam enforcement. ARC observa continuamente sinais contextuais; PGC é acionado apenas quando critérios do sistema exigem prova reforçada. Nenhum dos módulos pode, por iniciativa própria, bloquear conexão, suspender agente ou alterar a interação. A política do SOFIA interpreta as evidências e determina a resposta permitida. A decisão e sua execução devem ser registradas pelo mecanismo de controle do SOFIA, com política, evidências e ação rastreáveis.


## 14. AC-023b — origem confiável para o gate DEPENDENCY

`refreshActionUnitDependencyEvidence` revalida a versão APPROVED mais recente do ACTION_PLAN, o hash SHA-256, a identidade Txx e o título persistido. Cada dependência declarada exige registro da mesma versão/hash, `operationalTaskId`, tarefa filha direta da missão raiz, mesmo proprietário e status `DONE`. Ausência, não materialização, estado diferente de DONE ou divergência de escopo produz BLOCKED com motivo. A avaliação grava evidência SYSTEM append-only e o endpoint `evaluateActionPlanUnit` consome o resultado junto à aprovação individual e à idempotency key persistidas.

A evidência de dependência é um retrato da avaliação e é recalculada em cada consulta; não substitui revalidação transacional no futuro gate de dispatch. Nenhum estado operacional é alterado. A aprovação individual não equivale a UNIT_PERMISSION. Risco/política, orçamento, permissão granular, elegibilidade do executor e capacidade do adaptador continuam bloqueados. CI [43719391912](https://github.com/meshwave65/SofiaControlPanel/actions/runs/43719391912) validou TypeScript, testes, build, migrations 0010–0013 e barreira de dispatch em PostgreSQL descartável.


## 15. AC-024 — autorização autônoma derivada do TR (2026-12-09)

**Esta seção supersede as exigências de aprovação humana individual descritas nas seções anteriores.** O histórico AC-019–AC-023 continua válido como registro da evolução técnica e dos controles implementados, mas não define mais a política de aprovação do SCP.

### Regra geral de autorização

1. A aprovação humana do operador ocorre no TR. O TR validado define o escopo, os limites e os resultados autorizados.
2. O ACTION_PLAN é uma decomposição subordinada ao TR. A SOFIA valida sua estrutura, dependências declaradas, integridade e vínculo às versões vigentes do TR e do Blueprint. Não solicita uma segunda aprovação humana.
3. A autorização de cada unidade é derivada automaticamente do TR e registrada como evidência sistêmica versionada. Ela não é registrada como aprovação humana: `approvalUserId` e `approvedAt` permanecem nulos.
4. O registro e a materialização estrutural das unidades são automáticos e idempotentes. As tarefas-filhas são criadas em `PAUSED`, sem agente, reserva, execução externa ou consumo de créditos.
5. A passagem para `READY_FOR_DISPATCH` continua condicionada aos gates operacionais determinísticos e à revalidação transacional da identidade, hash, dependências, risco, orçamento, permissões, elegibilidade do executor e adaptador.
6. A fronteira SQL de despacho valida novamente que o TR e o Blueprint que fundamentaram a autorização continuam sendo as versões vigentes. Mudança ou reorientação do TR invalida a autorização anterior para novos despachos.
7. Uma aprovação humana adicional só pode existir como exceção concreta quando a ação ultrapassar o escopo autorizado pelo TR ou depender legitimamente de decisão humana. Não pode ser usada como etapa genérica de aprovação de plano ou unidade.

### Compatibilidade e segurança

- ACTION_PLAN legado já aprovado por um humano mantém seu registro histórico. Propostas antigas ainda em `PROPOSED` não são promovidas silenciosamente; devem ser regeneradas sob o contrato autônomo atual.
- A autorização de decomposição não é autorização financeira ilimitada. Sem orçamento verificável, permissão, classificação de risco, elegibilidade específica e adaptador comprovados, a unidade permanece bloqueada.
- O saldo de créditos do agente não é orçamento da missão nem estimativa de custo.
- Nenhum gate desconhecido é interpretado como permitido.
- O ARC/PGC continua consultivo e não recebe autoridade própria para aprovar, bloquear ou despachar.
- A migration `0023_tr_scope_autonomous_action_plan.sql` substitui as barreiras de aprovação humana por evidência de autorização derivada do TR e preserva a defesa SQL de dispatch. A migration é preparada para CI/revisão e não deve ser aplicada em produção sem o processo de implantação correspondente.

### Limite desta entrega

A correção remove a aprovação humana do ACTION_PLAN e das unidades, registra a autorização derivada do TR e automatiza o registro/materialização em `PAUSED`. Ela **não** implementa por si só as fontes ainda ausentes de risco, orçamento, permissão granular, elegibilidade por unidade ou capacidade do adaptador. Enquanto essas fontes não existirem, o sistema deve continuar bloqueando o despacho, sem solicitar aprovação genérica ao operador e sem consumir créditos pagos.
