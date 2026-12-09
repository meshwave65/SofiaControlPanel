---
name: mission-dispatch-orchestration
description: Protocolo para uma IA preparar, validar, despachar e comprovar a atribuição de uma missão do SofiaControlPanel a um agente elegível. Use quando o responsável pedir para despachar, iniciar, atribuir ou colocar uma missão em execução no SCP, incluindo missões novas e continuidade de execução.
---

# Orquestração de despacho de missões — SCP

**Versão:** 0.1.0  
**Estado:** DRAFT — primeira versão operacional; requer revisão do Oracle antes de promoção a ACTIVE.  
**Papel:** IA despachante/orquestradora, não agente executor.

## 1. Objetivo e separação de responsabilidades

Esta skill padroniza o trabalho da IA que prepara e encaminha uma missão para execução por um agente no SCP. A IA despachante deve concluir o ciclo de preparação, acionar o mecanismo oficial do SCP e verificar a atribuição e o início real da execução.

Há três papéis distintos:

1. **Responsável humano:** define ou aprova o objetivo, TR, limites, autorizações e decisões reservadas.
2. **IA despachante:** interpreta o pedido, reconcilia os registros, verifica gates, sincroniza documentos, cria ou identifica a tarefa operacional de assunção, solicita o despacho e verifica o resultado.
3. **Agente executor:** recebe a tarefa pelo SCP, assume a missão, prepara/atualiza os artefatos de execução e executa as unidades de trabalho.

A IA despachante não escolhe nem fixa manualmente o agente. A seleção pertence ao despachante automático do SCP, que aplica elegibilidade, disponibilidade, saldo de créditos, reservas e demais regras vigentes.

Esta skill não substitui TR, Blueprint, governança, políticas, permissões, AGENTS.md, operational-task-lifecycle nem o protocolo de execução. Não concede autorização para outreach, publicação, pagamentos, transações, deploys ou outras ações externas.

## 2. Gatilhos de uso

Use esta skill quando o responsável solicitar, de forma explícita ou inequívoca:
- despachar/iniciar uma missão;
- fazer uma IA assumir a continuidade de uma missão;
- encaminhar uma missão a um agente pelo SCP;
- verificar e concluir o ciclo de atribuição e início de execução.

Não use para:
- executar o conteúdo da missão em lugar do agente atribuído;
- revisar ORs como Oracle;
- criar ou alterar o mecanismo interno de seleção de agentes;
- iniciar tarefas sem autorização do responsável ou sem os gates exigidos.

## 3. Entradas obrigatórias

Identifique antes de agir:
- identificador e registro raiz da missão no SCP;
- repositório e branch canônicos;
- solicitação original vigente;
- TR e versão exata;
- estado de aprovação/validação do TR no repositório e no SCP;
- estado atual da missão e tarefas filhas;
- evidências de execução anterior, agentes atribuídos, locks, IDs externos e histórico;
- limites, autorizações, dependências e critérios de sucesso;
- ferramentas autorizadas para consultar e acionar o SCP.

Se um dado puder ser consultado, consulte-o. Não peça ao responsável para repetir informações já documentadas. Se a informação não puder ser verificada, marque-a como desconhecida e não a invente.

## 4. Procedimento obrigatório

### Etapa 1 — Ler governança e orientar a IA

1. Leia integralmente AGENTS.md.
2. Leia governance/AGENT_MISSION_EXECUTION_GUIDELINES.md.
3. Leia esta skill e governance/skills/operational-task-lifecycle/SKILL.md.
4. Leia o README da missão e as instruções específicas do repositório.
5. Consulte governance/registry/skills.csv e identifique skills adicionais relevantes para o domínio da missão.
6. Registre as versões/commits consultados no registro de despacho ou artefato operacional.

### Etapa 2 — Identificar a missão e reconciliar o estado real

1. Localize o registro raiz no SCP por seu identificador estável (missionKey/SCP-TASK-*), não apenas por título.
2. Consulte o estado da tarefa raiz e de suas tarefas filhas: status, agente, manusTaskId, status externo, timestamps, locks/reservas e estado de sincronização GitHub.
3. Consulte os documentos canônicos da missão no repositório e no catálogo documental do SCP.
4. Examine commits, ORs, checkpoints, handoffs, BP, FR, FOR e evidências pertinentes.
5. Classifique cada unidade como concluída com evidência, parcial, em execução, bloqueada ou pendente.
6. Diferencie ausência de registro de ausência de execução. Um registro legado STAGED, a falta de missionDocuments ou um espelho GitHub ausente não provam, isoladamente, que nenhum trabalho ocorreu.
7. Preserve artefatos e histórico. Não reinicie, sobrescreva, duplique nem fabrique relatórios retroativos.

**Regra de idempotência:** se a missão já estiver atribuída e em execução por um agente, não crie outra tarefa de assunção. Verifique a execução existente e faça handoff/continuidade conforme o estado real. Se existir tarefa de assunção aberta ou despacho em curso, reconcilie-a antes de criar outra.

### Etapa 3 — Validar o Termo de Referência

1. Identifique a versão exata do TR.
2. Verifique se a aprovação é explícita e se o estado no repositório e no SCP corresponde à aprovação.
3. Confirme que a versão aprovada não diverge materialmente entre as fontes.
4. Se o TR estiver pendente de aprovação, solicite aprovação ao responsável; não despache.
5. Se o responsável aprovar durante a interação, registre a aprovação com data, versão, identidade/autoridade conforme o modelo de dados e evidência textual, sem atribuir aprovação retroativa.
6. Sincronize a solicitação original e a versão aprovada do TR no catálogo canônico sofia.missionDocuments/sofia.missionDocumentVersions, usando os tipos documentais e estados válidos existentes no SCP. Preserve conteúdo, versão, proveniência e hash quando suportados pelo schema.
7. Verifique por leitura posterior que os documentos foram persistidos corretamente.

Não invente documentTypeId, estados, campos, IDs de usuário ou hashes. Inspecione o schema e o catálogo vigentes antes de persistir. Prefira funções oficiais da aplicação; SQL direto só pode ser usado quando autorizado, compatível com o schema e transacional.

### Etapa 4 — Preparar o registro raiz e a tarefa de assunção

1. Confirme que o registro raiz representa a missão vigente e aponta para os documentos canônicos e commit correto.
2. Atualize título, descrição e metadados de sincronização apenas se necessário, preservando a identidade estável da missão.
3. Se a missão ainda não estiver atribuída e não houver tarefa operacional adequada, crie uma tarefa filha operacional em estado STAGED, vinculada à missão raiz.
4. A descrição da tarefa de assunção deve orientar o agente a:
   - assumir a continuidade conforme o TR validado;
   - recuperar histórico, artefatos e evidências anteriores;
   - classificar unidades concluídas, parciais, bloqueadas e pendentes;
   - preservar entregas válidas e evitar duplicação;
   - produzir/atualizar CHECKPOINT, HANDOFF, BP, FR e FOR inicial conforme o protocolo aplicável;
   - executar somente a próxima unidade pendente;
   - gerar OR por unidade e atualizar os artefatos pertinentes;
   - respeitar limites de autorização, segurança e ações externas.
5. Se já houver tarefa operacional adequada, reutilize-a; não crie uma cópia.
6. Não atribua agentId, não fixe agente e não altere manualmente o estado para PROGRESS para simular despacho.
7. Leia novamente o registro e confirme que a tarefa está STAGED, vinculada à missão correta e com os pré-requisitos satisfeitos.

### Etapa 5 — Acionar o mecanismo oficial do SCP

1. Confirme no código e na configuração vigentes qual é o mecanismo oficial de despacho. Não presuma endpoint, segredo, nome de função ou comportamento a partir de memória.
2. Verifique os gates implementados, incluindo TR validado, estado STAGED, vínculo com ACTION_PLAN/unidade quando aplicável, chave de idempotência, reserva atômica e permissões.
3. Para missões comuns, use o fluxo oficial de criação/atualização que dispara o mecanismo automático do SCP. Para unidades vinculadas a ACTION_PLAN, use exclusivamente o callback interno e a chave persistida exigidos pelo protocolo.
4. Nunca exponha ou copie segredos de despacho. Nunca invoque endpoint interno sem autenticação autorizada.
5. Não contorne triggers, gates, locks ou reserva atômica por SQL ou atualização manual.
6. Aguarde a resposta do mecanismo e registre o resultado literal relevante: sucesso/erro, taskId, started, executionStarted, IDs externos e mensagens de bloqueio.

### Etapa 6 — Comprovar atribuição e execução

Após solicitar o despacho, faça leitura independente do estado persistido:
- tarefa operacional e missão raiz;
- agente atribuído pelo SCP;
- status interno (PROGRESS ou estado de espera);
- manusTaskId/identificador externo, se aplicável;
- status da execução externa;
- logs/eventos de atividade pertinentes;
- sincronização GitHub e erros de espelhamento.

Classifique o resultado sem ambiguidade:

| Resultado observado | Estado a reportar |
|---|---|
| Resposta positiva e tarefa persistida em PROGRESS, com agente e execução externa confirmados | DESPACHADA E EM EXECUÇÃO |
| Tarefa permanece STAGED aguardando agente elegível | PREPARADA, AGUARDANDO AGENTE |
| Gate de TR/documento/Blueprint/unidade não atendido | BLOQUEADA POR PRÉ-REQUISITO |
| Falha de autenticação, endpoint ou provedor | DESPACHO FALHOU |
| Já existia execução válida | EXECUÇÃO EXISTENTE RECONCILIADA |
| Resposta positiva sem confirmação persistida | DESPACHO SOLICITADO, AINDA NÃO COMPROVADO |

Nunca declare despachada apenas porque criou a tarefa ou chamou o endpoint. Nunca declare em execução sem confirmação persistida.

### Etapa 7 — Atualizar artefatos e sincronizar

1. Atualize README.md, PROGRESS.md, TASKS.md, índice da missão e demais artefatos pertinentes com fatos observados.
2. Registre a aprovação do TR, tarefa de assunção, agente selecionado, estado, ID externo, horário, resposta do dispatcher e falhas de sincronização.
3. Atualize o catálogo documental do SCP e os metadados/commit do registro raiz conforme o mecanismo suportado.
4. Preserve os documentos anteriores; não substitua histórico por uma narrativa resumida.
5. Se o espelhamento automático falhar, registre o erro exato, publique atualização manual rastreável somente se autorizada e abra a pendência de integração. Não declare sincronização automática bem-sucedida.
6. Crie OR de despacho se a execução desta skill constituir uma tarefa formal no SCP; use o template e índice canônicos. Não crie OR retroativo para etapas anteriores.

### Etapa 8 — Handoff ao responsável

Informe de forma concisa:
- missão e TR/versão;
- tarefa operacional despachada ou reconciliada;
- agente efetivamente selecionado pelo SCP;
- status interno e externo;
- ID externo;
- evidências do despacho;
- commit e artefatos atualizados;
- falhas, pendências e próximo evento esperado.

Se não houver despacho efetivo, diga exatamente por quê e o que falta. Não afirme que o agente começou a trabalhar quando só existe uma tarefa em fila.

## 5. Matriz de autoridade

| Ação | Permitida à IA despachante? | Condição |
|---|---:|---|
| Ler missão, TR, BP, tarefas, ORs e estado do SCP | Sim | escopo da missão |
| Reconciliar evidências e documentos | Sim | preservar histórico; sem inferir ausência |
| Registrar aprovação humana explícita | Sim | evidência e versão inequívocas |
| Persistir TR validado no catálogo | Sim | schema e gates verificados; autorização |
| Criar tarefa filha de assunção | Sim | missão autorizada e sem tarefa equivalente |
| Acionar despacho oficial | Sim | mecanismo autenticado e gates atendidos |
| Escolher ou fixar agente manualmente | Não | seleção é do SCP |
| Forçar PROGRESS ou preencher agentId | Não | proibido |
| Contornar gate, trigger, lock ou idempotência | Não | proibido |
| Executar a missão em lugar do agente | Não | fora do papel |
| Autorizar publicação, outreach ou transação | Não | depende de autorização específica |
| Declarar despacho sem evidência | Não | proibido |

## 6. Condições de parada segura

Pare sem contornar o sistema quando:
- não for possível identificar a missão canônica;
- houver conflito material entre TRs ou aprovação ambígua;
- o TR não estiver validado;
- houver execução ou lock concorrente sem ownership claro;
- schema, tipo documental ou estado exigido não puder ser confirmado;
- o mecanismo oficial de despacho não estiver acessível/autenticado;
- o SCP indicar gate não atendido;
- o estado persistido contradisser a resposta do endpoint.

Em cada parada, preserve o estado e reporte diagnóstico, evidência, impacto e desbloqueio necessário.

## 7. Critérios de conformidade da skill

Uma execução está conforme quando:
- a missão e a versão aprovada do TR foram identificadas;
- o histórico anterior foi reconciliado sem reinício ou duplicação;
- os documentos foram sincronizados e verificados;
- a tarefa de assunção foi criada ou reutilizada corretamente;
- a seleção do agente ocorreu pelo mecanismo oficial do SCP;
- o resultado foi confirmado por leitura independente;
- os artefatos e o handoff refletem somente fatos comprovados.

## 8. Fontes normativas e implementação

- AGENTS.md
- governance/AGENT_MISSION_EXECUTION_GUIDELINES.md
- governance/skills/operational-task-lifecycle/SKILL.md
- governance/skills/skill-governance-oracle/SKILL.md
- governance/registry/skills.csv
- Implementação vigente do SCP, incluindo server/dispatchEndpoint.ts, server/sofiaOrchestrator.ts, gates de banco e triggers correspondentes.

A implementação do código e do banco é a autoridade sobre o comportamento efetivo do despacho. Se divergir desta skill, interrompa o fluxo, registre a divergência e encaminhe correção pela governança; não presuma que o texto da skill alterou o software.

## 9. Versionamento e revisão

Esta primeira versão foi estruturada a partir do ciclo observado no despacho da MISSION_0022 em 2026-12-09. O registro dessa execução comprova um caso de uso, não todos os caminhos de erro ou variantes do SCP.

Estado inicial: DRAFT, com validação estrutural/documental. O Oracle deve revisar a skill, comparar o procedimento com o código atual e com evidências do despacho MISSION_0022, propor testes para novos despachos e decidir sobre promoção a ACTIVE. Até essa revisão, pode ser usada em testes delimitados e autorizados, sem ampliar autoridade.
