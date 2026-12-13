# T04 — Matriz de divergências documentais

**Missão:** `MISSION_0028`  
**Unidade:** `T04` / `WP28.4`  
**TR:** `SCP-TASK-000051`, v1, `VALIDATED`  
**Blueprint:** `governance/missions/0028/BLUEPRINT.md`, v2, `READY`  
**Data da verificação:** 2026-12-13  
**Estado da unidade:** `PAUSED/BLOCKED` — leitura do registro vivo do Supabase não disponível no alvo comprovado; nenhuma correção aplicada.

## Escopo e regra de autoridade

A T04 compara o estado vivo do banco `sofia` com os documentos canônicos das `MISSION_0002`, `MISSION_0010` e `MISSION_0026`. O TR determina que snapshots históricos não sejam tratados como estado atual e que correções só sejam feitas quando a inconsistência for comprovada. O Supabase é a fonte operacional das tarefas; o GitHub preserva proveniência documental e espelhos.

Não foram alterados TR, Blueprint, estados de missão, documentos históricos, dados pessoais, ledger, saldos ou registros de banco.

## Evidência de acesso e bloqueio

| Item | Evidência | Resultado |
|---|---|---|
| Repositório oficial | `meshwave65/SofiaControlPanel`, commit local `b854d18da810ca7ceffe0c3d31181c27e2123bfe` | Confirmado; leitura disponível |
| Alvo Supabase usado para a tentativa | variável local `SUPABASE_URL` aponta para `ufylccbdjfzydbwhpmpp.supabase.co` | Não foi considerado suficiente para alegar acesso ao schema operacional |
| Schema `sofia` por REST | resposta PostgREST `PGRST106`: somente `public` e `graphql_public` expostos | Consulta operacional não concluída |
| Conexão SQL do SCP | `DATABASE_URL`, `SANDBOX_DATABASE_URL` e `SANDBOX_MIGRATION_DATABASE_URL` não disponíveis no ambiente | Consulta direta não executada |
| Evidência versionada sobre o alvo | `governance/missions/0033/PROGRESS.md`, `OR-20261126-0004/0005/0006`: destino Sandbox separado `detstgxofjnnggxluqtl`; conexão runtime ainda bloqueada | Não usar projeto alternativo nem inferir dados |

## Matriz

| ID | Campo/objeto comparado | Banco vivo | Documento/espelho canônico | Classificação atual | Decisão rastreável | Evidência de origem |
|---|---|---|---|---|---|---|
| D-0002-01 | Estado da `MISSION_0002` | **Não consultado** nesta execução | `MISSIONS_INDEX.md` registra `PROGRESS`; `MISSION_0002 - Ativação de Sistemática de DB para Missões e Tarefas - DONE.md` registra `DONE`; `MISSION_0002 - Implementação de Features Operacionais - PROGRESS.md` registra `PROGRESS` | Divergência documental entre snapshots; não é possível afirmar divergência banco/documento | Preservar todos os snapshots históricos. Não alterar estado nem escolher `DONE`/`PROGRESS` sem consulta viva ao registro correspondente | `MISSIONS_INDEX.md`; os dois arquivos `MISSION_0002*` citados |
| D-0002-02 | Identidade/escopo da `MISSION_0002` | **Não consultado** | Os dois documentos usam ID `0002`, mas descrevem escopos distintos: ativação do sistema de DB versus features operacionais | Possível colisão de namespace/duplicidade histórica | Não mesclar, renomear ou apagar. Tratar como registros documentais históricos até a chave/ID canônica do banco ser reconsultada | `MISSION_0002 - Ativação...DONE.md`, linhas 1–18; `MISSION_0002 - Implementação...PROGRESS.md`, linhas 1–22 |
| D-0010-01 | Estado global da `MISSION_0010` | **Não consultado** | `MISSIONS_INDEX.md` registra `PROGRESS`; `governance/missions/0010/CONSOLIDACAO-ESTADOS-E-CONTINUIDADE.md` registra `CONSOLIDATED`, com ARC-001–ARC-009 como `DONE` | Divergência documental de índice versus consolidação | Preservar a consolidação como evidência de fechamento das etapas ARC, mas não atualizar o índice nem o banco sem confirmar o estado vivo e a autoridade de continuidade | `MISSIONS_INDEX.md`; `CONSOLIDACAO-ESTADOS-E-CONTINUIDADE.md`, linhas 1–36 |
| D-0010-02 | Estado de validação real versus estática | **Não consultado** nesta execução | A consolidação distingue validação local/estática e confirmação Supabase, mas também registra que UI autenticada não foi exercitada | Snapshot de escopo/limite, não necessariamente contradição | Não reabrir ARC-001–ARC-009 e não converter validação estática em aceite operacional; manter a ressalva explícita | `CONSOLIDACAO-ESTADOS-E-CONTINUIDADE.md`, linhas 38–60 e 71–94 |
| D-0026-01 | Estado da `MISSION_0026` | **Não consultado** | `governance/missions/0026/PROGRESS.md` registra `PROGRESS`; `MISSIONS_INDEX.md` também registra `PROGRESS` | Sem divergência documental de estado global identificada | Nenhuma correção de estado; confirmar no banco quando o acesso canônico estiver disponível | `PROGRESS.md`, linhas 1–15; `MISSIONS_INDEX.md` |
| D-0026-02 | Estado da tarefa associada à MISSION_0026 | **Não consultado** | `PROGRESS.md` afirma que `SCP-TASK-000027` foi consultada como `PAUSED`, sem agente e `githubSyncStatus=pending`; o espelho `missions/SCP-TASK-000027.md` contém `statusId=2`, `taskId=28`, `mirroredAt=2026-11-20T02:45:14.379Z` | Divergência potencial entre snapshot vivo histórico e espelho; `statusId=2` não foi remapeado sem lookup atual | Não alterar `statusId`, `agentId`, `githubSyncStatus` nem despachar. Reconciliar somente após leitura viva de `sofia.tasks`, lookup de status e metadados de sincronização | `governance/missions/0026/PROGRESS.md`, linhas 13–16; `missions/SCP-TASK-000027.md`, linhas 5–18 |
| D-0026-03 | Existência do espelho operacional | **Não consultado** | `PROGRESS.md` de 2026-11-17 dizia que o espelho ainda não existia; o checkout atual contém o arquivo e informa `mirroredAt` em 2026-11-20 | Snapshot histórico supersedido por evidência posterior do Git | Não tratar a ausência antiga como estado atual; não reverter o arquivo | `PROGRESS.md`, linhas 13–16; `missions/SCP-TASK-000027.md`, linhas 1–3 e 18 |
| S-ALL-01 | Sincronização banco ↔ documentos | **Não confirmada** | O checkout local contém documentos e espelhos, mas não há leitura atual de `sofia.tasks`/`missionDocumentVersions` nem confirmação de SHA/estado vivo | Critério de aceite pendente | Manter T04 bloqueada/PAUSED; nenhuma correção executada. Próximo passo é obter conexão canônica somente leitura e repetir a matriz com timestamps | TR v1, E3 e critério de aceite; `missions/README.md` |

## Correções aplicadas

Nenhuma. A ausência de acesso comprovado ao banco impede distinguir divergência real de snapshot histórico. Não houve alteração documental, de estado, metadado, banco ou dispatch.

## Conclusão de aceite

A matriz e as decisões conservadoras foram entregues. O aceite integral da T04 **não** pode ser declarado: a sincronização banco-documentos não foi confirmada e não há correções comprovadas a aplicar. O bloqueio é operacional, não uma aprovação para usar outro projeto Supabase ou inferir estados.

## Próximo passo seguro

Executar nova leitura somente no projeto Supabase operacional comprovado, com conexão ao schema `sofia`, consultando as linhas de `sofia.tasks`, `sofia.taskStatuses`, `sofia.missionDocuments` e `sofia.missionDocumentVersions` relacionadas às três missões. Depois comparar `missionKey`, `status`, `parentTaskId`, `githubPath`, `githubSha`, `githubSyncStatus`, versões documentais e `sourceDocumentVersionId`, sem sobrescrever históricos.
