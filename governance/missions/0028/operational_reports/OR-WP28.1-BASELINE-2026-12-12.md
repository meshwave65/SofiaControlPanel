# OR — MISSION_0028 / T01 — Revalidação do baseline operacional

## Errata v2 — 12/12/2026

Esta versão corrige a interpretação dos eventos de sincronização Manus descritos na versão 1 e explicita o estado real de governança de T01 após a publicação dos documentos.

- O operador esclareceu que os agentes 19 e 22 não estavam habilitados/cadastrados para integração Manus; um era agente Gemini e o provedor do outro não foi confirmado. Portanto, os dez retornos `invalid api key` observados não comprovam credenciais Manus inválidas de agentes elegíveis. O problema foi uma tentativa indevida de consultar agentes fora da integração Manus.
- O operador removeu manualmente os agentes 19 e 22 do cadastro. Nenhuma credencial foi alterada pelo trabalho desta missão.
- A PR #81 foi integrada no commit `095d162d22e4724db2232d41ea115ade3441c9ad` e publicada no Render (`LIVE`, deploy `dep-dcelrqe8bjmc7387s8rg`, concluído às 14:46:50 UTC). A implementação evita repetir polling para agentes marcados `invalid_credential`; não implementa, por si só, seleção explícita por provedor. O modelo atual de agentes não possui campo explícito de provedor.
- O agente 23 permaneceu conectado e teve saldo de 300 créditos confirmado. A ausência de novos erros após a publicação foi observada depois da remoção dos agentes 19 e 22; não deve ser interpretada como prova de suporte completo a múltiplos provedores.
- O CHECKPOINT e o OR estão publicados no catálogo documental do Supabase. Contudo, a tarefa 147 continua `PAUSED / execution_interrupted`; a unidade T01 consta `READY_FOR_DISPATCH`, sem aprovação individual registrada e com zero tentativas de despacho. Assim, a recuperação documental do baseline não equivale ao encerramento formal da tarefa. O gate de aprovação individual do ACTION_PLAN permanece válido.

A versão 1 permanece preservada como histórico. Esta versão 2 é a interpretação corrigida e prevalece para leitura operacional.


**OR ID:** OR-20261212-0001  
**Data:** 2026-12-12  
**Tarefa:** SCP-TASK-000147 — T01 Revalidar baseline  
**Missão-raiz:** SCP-TASK-000051 — Restabelecimento da confiabilidade operacional e integridade do SCP  
**TR:** versão 1 — VALIDATED (document version id 49)  
**Blueprint:** versão 2 — READY (document version id 51)  
**Action Plan:** versão 2 — APPROVED no Supabase (document version id 1650)  
**Estado deste artefato:** SUBMITTED / PUBLISHED — recuperação manual read-only  
**Método:** consulta somente leitura ao Supabase, GitHub e Render; nenhuma execução Manus.

## 1. Resultado

O baseline foi revalidado. O SCP está ativo em produção, mas a fila de execução da MISSION_0028 permanece bloqueada e existem divergências entre o estado canônico no Supabase e os espelhos/documentos do GitHub.

O inventário integral das 107 tarefas, estados, prioridades, agentes, estado Manus, sincronização GitHub e chaves documentais está no checkpoint JSON individual:

- [BASELINE-2026-12-12.json](../checkpoints/BASELINE-2026-12-12.json)
- Documento SCP: `WP28.1-BASELINE-2026-12-12` (tipo CHECKPOINT, PUBLISHED)

## 2. Supabase — estado canônico consultado

Projeto MeshWave65: `ufylccbdjfzydbwhpmpp`, status ACTIVE_HEALTHY, região `us-east-1`, PostgreSQL 17.6.1.029.

- Schema `sofia`: 24 tabelas base.
- Tarefas: 107.
- Estados: 39 DONE, 24 PROGRESS, 14 STAGED, 27 PAUSED, 3 FAIL.
- Documentos de missão: 152; versões documentais: 1.654.
- `githubSyncStatus`: 48 synced, 26 failed, 33 legacy_import.
- Os 26 sync failures históricos são classificados como HTTP 401; primeiro registro em 20/11/2026 e último em 01/12/2026. Nenhum novo HTTP 401 do GitHub foi encontrado nos logs após o deploy da correção PR #78 em 12/12.

`manusStatus` agregado:
- 10 execution_interrupted;
- 7 awaiting_execution_governance;
- 5 awaiting_tr_validation;
- 3 waiting_for_available_agent;
- 2 dispatch_pending;
- 2 error;
- 1 dispatch_failed;
- 1 awaiting_child_tasks;
- 30 stopped;
- 34 legacy_import;
- 12 sem valor.

Os estados e contagens estão no checkpoint JSON. Os campos de erro foram sanitizados para classe HTTP; mensagens potencialmente sensíveis não foram exportadas.

## 3. GitHub — repositório e sincronização

Repositório: `meshwave65/SofiaControlPanel`  
Branch principal: `main`  
Commit principal consultado: `e631e0939e005282d0ba919d794c0505455fc924`.

A branch principal corresponde ao commit atualmente implantado no Render. Havia 15 PRs abertos na consulta; a lista integral está no checkpoint. Entre os PRs relevantes:
- PR #59 permanece draft e relacionado ao fluxo ACTION_PLAN;
- PR #79 é um espelho documental da recuperação MISSION_0026, sem alteração de código.

Os 26 estados `githubSyncStatus=failed` são históricos e todos classificados como HTTP 401, com último registro em 01/12. Após o deploy do PR #78, não há novo log de HTTP 401 do GitHub. Portanto, os estados antigos no banco não demonstram que o problema continue ativo.

## 4. Render — serviço em produção

Serviço: `SofiaControlPanel`  
URL: https://sofiacontrolpanel-bgpm.onrender.com  
Estado: ACTIVE / não suspenso  
Branch: `main`  
Auto deploy: habilitado  
Instâncias: 1  
Health check path: não configurado.

Último deploy:
- ID: `dep-dcel7n68bjmc73871e50`
- Estado: LIVE
- Commit: `e631e0939e005282d0ba919d794c0505455fc924`
- Início: 14:02:05 UTC
- Conclusão: 14:03:47 UTC de 12/12/2026.

### 4.1 Tentativas indevidas de consulta Manus

Entre 14:08 e 14:28 UTC foram registrados dez retornos `invalid api key` nas tentativas de consulta associadas aos agentes 19 e 22. Após a captura do baseline, o operador esclareceu que nenhum dos dois estava habilitado/cadastrado para a integração Manus; um era agente Gemini e o provedor do outro não foi confirmado. Portanto, os retornos não demonstram que agentes Manus habilitados possuíam credenciais inválidas. O achado correto é que a rotina de créditos tentou consultar agentes que não pertenciam ao conjunto elegível para a integração Manus.

O operador removeu manualmente os dois agentes do cadastro. Nenhuma chave foi substituída ou alterada pelo trabalho desta missão.

A PR #81 foi integrada no commit `095d162d22e4724db2232d41ea115ade3441c9ad` e implantada no Render como deploy `dep-dcelrqe8bjmc7387s8rg`, estado LIVE, concluído às 14:46:50 UTC. O patch ignora agentes já marcados `invalid_credential` durante o polling; não equivale a um filtro explícito por provedor. O modelo atual de agentes não possui campo explícito de provedor, portanto a elegibilidade multi-provedor permanece como limitação arquitetural.

O agente 23 permaneceu conectado e teve saldo de 300 créditos confirmado. Não foram observados novos retornos de erro no intervalo de logs consultado após a publicação e a remoção dos agentes 19 e 22.

### 4.2 Fila ACTION_PLAN

Entre 14:03 e 14:32 UTC, o heartbeat registrou 58 observações com:
- 0 unidades liberadas;
- 7 unidades aguardando dependências/gates.

Não houve despacho de tarefa nesta recuperação. Os registros continuam protegidos pelos gates do ACTION_PLAN.

## 5. MISSION_0028 — divergências específicas

### 5.1 Estado da tarefa-raiz

- Supabase: SCP-TASK-000051 está PROGRESS, `manusStatus=awaiting_child_tasks`, `githubSyncStatus=synced`.
- Espelho GitHub `missions/SCP-TASK-000051.md`: registra PAUSED.

A divergência foi documentada, não corrigida nesta etapa.

### 5.2 Action Plan

- Supabase: ACTION_PLAN versão 2 — APPROVED.
- GitHub: `governance/missions/0028/ACTION_PLAN.json` — versão 1, DRAFT.
- A versão aprovada no banco mantém `individualUnitApprovalRequired=true` e `noUnitDispatchWithoutOwnerApproval=true`.

O runtime confirma que as unidades não foram liberadas. A divergência entre o documento canônico e o espelho GitHub deverá ser conciliada em T04; a regra de aprovação por unidade deve ser preservada.

### 5.3 Tarefas filhas e estado de T01

As tarefas 147–154 permanecem PAUSED no registro operacional consultado:
- T01 (147): tentativa Manus anterior `execution_interrupted`; o CHECKPOINT e o OR desta recuperação estão publicados no catálogo documental canônico, mas o registro da tarefa ainda não foi encerrado.
- T02–T08 (148–154): `awaiting_execution_governance`.

A unidade T01 está `READY_FOR_DISPATCH`, com dependência verificada, mas sem `approvalUserId` ou `approvedAt`; `dispatchAttempts=0`. O ACTION_PLAN v2 exige aprovação individual e proíbe despacho sem aprovação do responsável. A recuperação documental foi feita sem despacho e sem alterar estados. Por isso, T01 não deve ser considerada formalmente concluída até que o fluxo de governança registre a aprovação/decisão aplicável e o estado da tarefa seja reconciliado.

## 6. Divergências e riscos identificados

1. Espelho do status da tarefa-raiz desatualizado: PROGRESS no banco versus PAUSED no GitHub.
2. Action Plan divergente: v2 APPROVED no banco versus v1 DRAFT no GitHub.
3. Dez tentativas indevidas de consulta Manus aos agentes 19 e 22, que não estavam habilitados para essa integração; o retorno `invalid api key` não comprova credenciais inválidas de agentes Manus elegíveis.
4. Sete unidades ACTION_PLAN permanecem aguardando gates; nenhuma foi liberada.
5. Os 26 erros GitHub HTTP 401 são históricos, anteriores ao PR #78; não há novo erro pós-deploy.
6. O serviço Render está LIVE, mas opera com uma instância e sem health check path configurado.

## 7. Critérios de aceite do T01

- [x] Supabase, GitHub e Render consultados.
- [x] Inventário integral das 107 tarefas produzido em JSON.
- [x] Estados de tarefa, Manus, sincronização GitHub e documentos inventariados.
- [x] Logs de runtime examinados e erros de autenticação separados dos erros históricos de GitHub.
- [x] Divergências entre banco, espelho GitHub e Action Plan identificadas.
- [x] Checkpoint JSON e OR Markdown publicados como artefatos individuais.
- [x] Nenhuma chave, token, senha, dado pessoal ou payload privado exportado.
- [x] Nenhuma alteração de código, schema, permissão, estado de tarefa, configuração ou deploy.

## 8. Handoff para as unidades seguintes

- **T02 / E1:** correção de contenção do polling publicada pela PR #81; agentes 19 e 22 foram removidos manualmente pelo operador. O fechamento formal de T02 continua sujeito à dependência T01. A seleção explícita por provedor permanece como limitação a tratar antes de habilitar múltiplos provedores no cadastro.
- **T03 / E2:** auditar e corrigir exposição RLS da MW-Ex, preservando o isolamento por usuário.
- **T04 / E3:** conciliar Action Plan v2 e status raiz com os espelhos GitHub, sem sobrescrever histórico.
- **T05 / E4:** diagnosticar as tarefas FAIL e recuperar apenas os entregáveis faltantes a partir dos TRs.
- **T06 / E5:** revisar PRs e rollouts indicados pelo TR.
- **T07 / E6:** revisar a fila STAGED/PAUSED e os gates.
- **T08:** executar verificação integrada e publicar FOR.

A autorização do TR e o Action Plan aprovado não dispensam os gates explícitos de aprovação por unidade. Esta etapa não os remove nem libera despacho.

## 9. Integridade

- Consultas ao banco e logs: somente leitura.
- Nenhum código ou dado operacional foi modificado.
- Nenhum agente foi despachado.
- Nenhuma credencial foi lida ou exportada.
- Nenhum ZIP foi criado.
- Foram publicados apenas o checkpoint JSON e este OR Markdown, ambos vinculados à tarefa-raiz SCP-TASK-000051 no catálogo documental do SCP.

**Resultado:** baseline revalidado e CHECKPOINT/OR publicados no catálogo do SCP. T01 permanece PAUSED / execution_interrupted no registro da tarefa, com unidade READY_FOR_DISPATCH e aprovação individual ainda não registrada. Não declarar T01 formalmente concluída nem liberar T02 enquanto a dependência e os gates não forem reconciliados.
