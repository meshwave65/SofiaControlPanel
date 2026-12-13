# CHECKPOINT — T04 / WP28.4

**Data:** 2026-12-13
**Estado:** `PROGRESS/PAUSED` — diagnóstico e documentação concluídos; sincronização estrutural pendente
**Dependência:** T01 — baseline consultável agora revalidada; vínculo canônico banco↔documentos ainda não comprovado.

## Persistido
- `T04-MATRIZ-DIVERGENCIAS-2026-12-13.md`
- `OR-T04-2026-12-13.md`
- `OR-T04-ERRATA-SYNC-2026-12-13.md`
- `FR-T04-2026-12-13.md`
- entrada do OR T04 no `governance/operational_reports/INDEX.csv`

## Verificado
- TR v1 e Blueprint v2 não foram alterados.
- Projeto Supabase oficial `ufylccbdjfzydbwhpmpp` está `ACTIVE_HEALTHY`; schema `sofia` acessível.
- Registros legados confirmados: id 67 (`MISSION_0002`), id 75 (`MISSION_0010`) e id 89 (`MISSION_0026`), todos `PROGRESS`, `legacy_import`, sem `githubPath`/`githubSha` e sem documentos nativos.
- Registro 28 (`SCP-TASK-000027`) permanece distinto, `PROGRESS`, com espelho `missions/SCP-TASK-000027.md` e `githubSyncStatus=synced`.
- Repositório oficial `meshwave65/SofiaControlPanel` revalidado no `main`, HEAD `88db5a5ecbc0547823074b42e110f49b192b5e85`.
- A matriz distingue snapshots históricos, divergências semânticas, duplicidade potencial 28/89 e ausência de vínculo documental.
- O OR-T04 nativo v1 (`missionDocumentVersions.id=1677`) foi preservado; sua divergência de conteúdo em relação ao arquivo integral do GitHub foi registrada na matriz e na errata.

## Não corrigido por falta de prova
- Não foram alterados status, IDs, dependências, `githubPath`, SHAs, `githubSyncStatus`, documentos históricos ou registros de banco.
- Não foi realizado merge entre os ids 28 e 89.
- Não foi criada documentação sintética para preencher a ausência de `missionDocuments` dos ids 67/75/89.
- A sincronização integral banco↔documentos dos três registros legados permanece não confirmada.

## Handoff
Próxima unidade deve resolver, com evidência de histórico e relacionamentos, a identidade canônica e o modelo de vínculo documental dos ids 67/75/89 e da duplicidade potencial 28/89. Só então publicar nova versão nativa do OR-T04 sem sobrescrever a v1 e conferir conteúdo/hash entre Supabase e GitHub. Manter `PROGRESS/PAUSED`; não marcar `DONE`, não copiar estados/SHAs e não despachar por inferência.

## Revalidação — 2026-12-13T13:34Z
- HEAD oficial confirmado antes desta atualização: `c9b44bd9c8bb606b5aeb0fd24b46338b12f06b0c`, igual a `origin/main`.
- A consulta read-only confirmou anomalia de caminho/título no id 67 e `legacyMissionId=25` junto a `legacyMissionKey=MISSION_0026` no id 89; ambas foram registradas na matriz, sem correção inferida.
- Os ids 28/89 continuam distintos; `missionDocuments` permanece vazio para os registros legados alvo; o OR-T04 nativo v1 continua apenas resumo. Critério de sincronização integral permanece bloqueado.

## Revalidação — 2026-12-13T13:44Z
- ACTION_PLAN nativo v2 (`versionId=1650`) foi revalidado como `APPROVED`, vinculado ao TR v1 e Blueprint v2.
- O OR-T04 nativo v2 (`versionId=1694`) está `PUBLISHED`, mas seu conteúdo ainda é um resumo; a versão v1 permanece preservada. A divergência em relação ao relatório integral no GitHub continua aberta.
- A tarefa 150 está em `PROGRESS`, pai 51, com sync GitHub `failed`, SHA nulo e `githubPath=missions/SCP-TASK-000150.md`; o arquivo não está no `main` consultado (`0348634867915441362a4264613205b17598d309`).
- Os registros 67/75/89 permanecem sem documentos nativos associados; não foram alterados seus IDs, estados, caminhos, SHAs ou vínculos.
- A matriz recebeu a linha D-T04-02 e a revalidação atual. O critério de sincronização banco-documentos dos três registros-alvo continua bloqueado; manter T04 em andamento, sem `DONE`.
