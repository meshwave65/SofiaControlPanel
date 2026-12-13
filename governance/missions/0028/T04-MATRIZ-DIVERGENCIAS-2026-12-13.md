# T04 — Matriz de divergências documentais

**Missão:** `MISSION_0028`
**Unidade:** `T04` / `WP28.4`
**TR:** `SCP-TASK-000051`, v1, `VALIDATED`
**Blueprint:** `governance/missions/0028/BLUEPRINT.md`, v2, `READY`
**Data da verificação:** 2026-12-13
**Fonte operacional consultada:** Supabase `ufylccbdjfzydbwhpmpp`, schema `sofia`
**Commit GitHub de leitura:** `23c597480088cd67a7283eb2ea1a419fa180e592` (`main`)

## Regra de autoridade e limites

O TR v1 determina que o banco operacional seja reconsultado, que documentos históricos sejam distinguidos de estado atual e que somente inconsistências comprovadas sejam corrigidas, preservando proveniência e histórico. Nesta execução, o Supabase é a autoridade do estado operacional; o GitHub preserva documentos e espelhos versionados. Não foram alterados TR, Blueprint, estados de missão, dados pessoais, ledger, saldos ou registros de banco.

A consulta confirmou que o schema `sofia` está acessível no projeto oficial. Para os três registros legados, não existem linhas correspondentes em `sofia.missionDocuments`; portanto, não há sincronização documental nativa do banco a declarar. O espelho GitHub de `SCP-TASK-000027` tem sincronização viva confirmada, mas pertence ao registro `tasks.id=28`, não ao registro legado `tasks.id=89`.

## Evidência viva do banco

Consulta read-only executada em 2026-12-13 no projeto `ufylccbdjfzydbwhpmpp`:

| ID do banco | `missionKey` operacional | `legacyMissionKey` | Título | Status | Pai | `githubPath` | `githubSha` | `githubSyncStatus` | Documentos em `missionDocuments` |
|---:|---|---|---|---|---:|---|---|---|---:|
| 67 | `SCP-TASK-000067` | `MISSION_0002` | Ativação de Sistemática de DB para Missões e Tarefas | `PROGRESS` | — | — | — | `legacy_import` | 0 |
| 75 | `SCP-TASK-000075` | `MISSION_0010` | Desenvolvimento do ARC/PGC | `PROGRESS` | — | — | — | `legacy_import` | 0 |
| 89 | `SCP-TASK-000089` | `MISSION_0026` | Avaliação Estratégica e Técnica de Reaproveitamento da Stack Ethereum no Ecossistema MeshWave | `PROGRESS` | — | — | — | `legacy_import` | 0 |
| 28 | `SCP-TASK-000027` | — | MISSION_0026 — Avaliar reaproveitamento da stack Ethereum/EVM no ecossistema MeshWave | `PROGRESS` | — | `missions/SCP-TASK-000027.md` | `b8e21879b568655fb17a5697598f353a3b8927ea` | `synced` | não consultado como documento de missão; espelho GitHub presente |

## Matriz

| ID | Campo/objeto comparado | Banco vivo | Documento/espelho canônico | Classificação | Decisão rastreável | Evidência de origem |
|---|---|---|---|---|---|---|
| D-0002-01 | Estado da `MISSION_0002` | Registro legado `tasks.id=67`, `SCP-TASK-000067`, `legacyMissionKey=MISSION_0002`, status `PROGRESS`; sem `githubPath`/`githubSha`; `legacy_import`; sem documentos no catálogo | `MISSIONS_INDEX.md` registra `PROGRESS`; `MISSION_0002 - Ativação de Sistemática de DB para Missões e Tarefas - DONE.md` registra `DONE`; `MISSION_0002 - Implementação de Features Operacionais - PROGRESS.md` registra `PROGRESS` | Divergência documental histórica entre snapshots; o banco atual resolve o estado operacional como `PROGRESS` | Não alterar nem apagar snapshots. Não converter o documento `DONE` em `PROGRESS`; atualizar somente a matriz/OR para registrar que o estado atual comprovado é o do id 67 | Banco: `tasks.id=67`; GitHub: `MISSIONS_INDEX.md:33`, snapshot `DONE:9–13`, snapshot `PROGRESS:1–5` |
| D-0002-02 | Identidade e escopo de `MISSION_0002` | Um único registro legado localizado: id 67, título de ativação de DB | Dois documentos raiz usam o mesmo ID 0002, mas descrevem escopos distintos: ativação do sistema de DB versus implementação de features operacionais | Colisão/duplicidade histórica de namespace, não divergência comprovada de um mesmo documento | Não mesclar, renomear ou apagar. Preservar ambos como históricos e manter o vínculo operacional pelo `legacyMissionKey` do id 67 | Banco: id 67; GitHub: `MISSION_0002 - ...DONE.md:1–18` e `MISSION_0002 - ...PROGRESS.md:1–22` |
| D-0010-01 | Estado global da `MISSION_0010` | Registro legado `tasks.id=75`, `SCP-TASK-000075`, `legacyMissionKey=MISSION_0010`, status `PROGRESS`; sem `githubPath`/`githubSha`; `legacy_import`; sem documentos no catálogo | `MISSIONS_INDEX.md` registra `PROGRESS`; `governance/missions/0010/BLUEPRINT.md` registra `CONSOLIDATED`; `CONSOLIDACAO-ESTADOS-E-CONTINUIDADE.md` registra missão consolidada | Divergência entre estado operacional atual e documento de consolidação; também há diferença de camada semântica (missão global versus fechamento de etapas ARC) | Não alterar o banco para `CONSOLIDATED` e não reabrir ARC. Registrar que o banco continua `PROGRESS` e que a consolidação é evidência documental de fechamento das etapas, não sincronização de status do registro legado | Banco: id 75; GitHub: `MISSIONS_INDEX.md:41`, `BLUEPRINT.md:3–4,63`, `CONSOLIDACAO-ESTADOS-E-CONTINUIDADE.md:1–4` |
| D-0010-02 | Validação real versus validação estática | Não há documento nativo no banco para comprovar uma versão documental ou `sourceDocumentVersionId` | A consolidação distingue etapas concluídas, validação estática e gates de ambiente; ARC-009/continuidade preservam ressalvas de validação e não reabertura | Limite de evidência, não correção de estado | Preservar as ressalvas; não converter validação estática em aceite de produção e não marcar o registro legado como consolidado no banco | GitHub: `governance/missions/0010/CONSOLIDACAO-ESTADOS-E-CONTINUIDADE.md:38–94` e checkpoints ARC |
| D-0026-01 | Estado global da `MISSION_0026` | Registro legado `tasks.id=89`, `SCP-TASK-000089`, `legacyMissionKey=MISSION_0026`, status `PROGRESS`; sem `githubPath`/`githubSha`; `legacy_import`; sem documentos no catálogo | `MISSIONS_INDEX.md`, `PROGRESS.md`, `TASKS.md`, `OPERATIONAL_INDEX.md` e `README.md` registram `PROGRESS` | Sem divergência de estado global entre banco e governança documental | Nenhuma correção de estado. Manter `PROGRESS` | Banco: id 89; GitHub: `MISSIONS_INDEX.md:57`, `PROGRESS.md:1–15`, `OPERATIONAL_INDEX.md:1–14` |
| D-0026-02 | Identidade do espelho operacional | O registro legado id 89 não tem caminho/hash GitHub. Existe outro registro atual, id 28, `SCP-TASK-000027`, também `PROGRESS`, com `githubPath`, SHA e `githubSyncStatus=synced` | `missions/SCP-TASK-000027.md` declara `taskId=28`, `statusId=2`, `mirroredAt=2026-11-20T02:45:14.379Z`; o GitHub atual contém o arquivo no commit `23c5974...` | Duplicidade/alias operacional potencial entre id 89 (import legado) e id 28 (registro espelhado), não uma divergência que possa ser resolvida por fusão inferida | Não fundir, apagar, reparentear nem copiar o SHA do id 28 para o id 89. Abrir correção estrutural somente com decisão de identidade canônica baseada em histórico/relacionamentos adicionais | Banco: ids 28 e 89; GitHub: `missions/SCP-TASK-000027.md:5–18,24–29`; commit `23c5974...` |
| D-0026-03 | Dependências e evidências | Para ids 28 e 89, os registros consultados não fornecem `parentTaskId`; para id 89 não há documento nativo nem espelho GitHub vinculado | O Blueprint/TR de 0026 exigem evidências, ORs e dependências; o índice operacional registra WP26.1 parcial, WP26.2/3 done e WP26.4 in progress | Lacuna de sincronização/proveniência entre o registro legado e os artefatos de governança | Preservar os artefatos e não preencher dependências por inferência. A lacuna deve ser tratada em unidade estrutural própria, não por edição silenciosa em `tasks` | Banco: ids 28/89; GitHub: `governance/missions/0026/BLUEPRINT.md:37–46`, `OPERATIONAL_INDEX.md:8–14` |
| S-ALL-01 | Sincronização banco ↔ documentos | Confirmado acesso ao banco, mas os três ids legados têm zero documentos em `missionDocuments`, `githubPath`/`githubSha` nulos e `githubSyncStatus=legacy_import`; somente id 28 possui espelho GitHub sincronizado | Documentos canônicos existem no GitHub, mas não estão vinculados por versões documentais aos ids 67/75/89 | Critério de aceite integral ainda pendente; a sincronização não é confirmada para os três pares | Correção aplicada apenas à documentação desta T04 (matriz/OR/FR). Não criar documentos sintéticos nem alterar registros/estados sem modelo de vínculo comprovado. Próximo passo: unidade específica de reconciliação estrutural para mapear os documentos canônicos aos IDs corretos | Banco: `missionDocuments`/`missionDocumentVersions` sem linhas para 67/75/89; GitHub: commit `23c5974...` |

## Correções aplicadas

1. **Aplicada correção documental rastreável:** esta matriz, o `OR-T04-2026-12-13.md` e a `FR-T04-2026-12-13.md` foram atualizados no repositório oficial para substituir o bloqueio histórico de acesso por evidência viva verificável.
2. **Não aplicadas correções de estado ou de banco:** nenhum status, ID, dependência, `githubPath`, SHA, `githubSyncStatus`, documento histórico ou versão foi alterado.
3. **Não aplicado merge de MISSION_0026:** os ids 28 e 89 permanecem distintos até prova de identidade canônica e impacto em relacionamentos.

## Conclusão de aceite

A matriz e as decisões rastreáveis foram entregues. A sincronização banco-documentos dos três registros legados **não pode ser declarada confirmada**, porque não existem documentos/versionamentos associados no catálogo do banco e dois registros de 0026 coexistem com proveniências diferentes. A T04 fica concluída quanto ao diagnóstico e à documentação, mas permanece `PROGRESS/PAUSED` quanto à correção estrutural; não deve ser marcada `DONE` nem declarar sincronização integral.

## Próximo passo seguro

Criar unidade específica, com aprovação/gate próprio se necessário, para mapear a identidade canônica entre os registros legados e os registros operacionais, definir o modelo de vínculo em `missionDocuments`, e só então criar versões documentais novas preservando os snapshots históricos. Não copiar estados nem hashes entre ids por semelhança textual.
