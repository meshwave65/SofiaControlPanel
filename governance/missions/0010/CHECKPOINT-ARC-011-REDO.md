# CHECKPOINT — ARC-011 REDO — Telemetria operacional e confiança

**Data:** 2026-12-06
**Estado:** `READY_FOR_REVIEW` — implementação refeita em branch isolada
**Base obrigatória:** `bf1cc24` — checkpoint/código ARC-010
**Branch:** `arc-011-redo`
**Commit de código:** `b1937ce`
**Repositório:** `https://github.com/meshwave65/SofiaControlPanel`
**Blueprint:** `governance/missions/0010/BLUEPRINT-ARC-011.md`
**Diretrizes consultadas:** `SCP-AGENT-EXECUTION-GUIDELINES` v1.0 e `operational-task-lifecycle` v0.2.0-DRAFT

## Decisão de reexecução

Por instrução explícita do responsável em 2026-12-06, todos os artefatos da execução anterior da ARC-011 foram desconsiderados. Esta unidade foi refeita em uma árvore limpa criada diretamente a partir de `bf1cc24`, sem reutilizar o scorer, schema, migration, procedures, UI, checkpoint ou OR da execução anterior.

A branch foi mantida separada porque `origin/main` contém alterações posteriores e concorrentes no mesmo `schema.ts`, `db.ts`, `routers.ts` e `TaskDetail.tsx`. Não foi feito force-push nem reset destrutivo de `main`. O commit deve ser revisado e integrado seletivamente após aprovação.

## Implementação refeita

- `drizzle/0005_arc_telemetry_confidence.sql`: cria `arcAccessEvents`, `arcDeviceProfiles` e `arcConfidenceSnapshots`, com FKs, índices, score `0..100`, RLS server-only e revogação de acesso direto a `PUBLIC`, `anon` e `authenticated`.
- `drizzle/schema.ts`: modelos, tipos e relações Drizzle correspondentes.
- `server/confidenceScorer.ts`: scorer puro que converte posterior em score limitado, conta sinais com likelihood ratio desfavorável e produz explicação rastreável.
- `server/confidenceScorer.test.ts`: testes de score, anomalias e limites.
- `server/db.ts`: o primeiro assessment passa a persistir, na mesma transação, evento operacional, perfil proxy do agente e snapshot de confiança; também adiciona consulta histórica protegida.
- `server/routers.ts`: adiciona `arc.listConfidenceSnapshots` com ownership/admin.
- `client/src/pages/TaskDetail.tsx`: mostra score atual, barra, anomalias, explicação e até cinco snapshots históricos; mantém aviso informativo e shadow-only.

## Fluxo operacional

1. `arc.ensureAssessment` ou `arc.evaluateTask` calcula o assessment real já existente na base ARC-010.
2. A transação persiste assessment/evidências.
3. A mesma transação atualiza o perfil operacional do agente, registra `assessment_created` e grava snapshot de confiança.
4. O painel consulta o histórico protegido e exibe score e evolução.
5. Nenhuma tarefa é bloqueada e nenhum modo `assisted` ou `enforced` é ativado.

## Validação

- `pnpm check`: aprovado.
- `pnpm test -- --run`: 4 arquivos e 11 testes aprovados, incluindo 2 testes novos do scorer.
- `pnpm build`: Vite, bundle server e service worker aprovados.
- `git diff --check`: aprovado.
- Migration revisada estaticamente; aplicação contra PostgreSQL não foi executada nesta branch.
- O código está publicado em `origin/arc-011-redo` no commit `b1937ce`.

## Limites

O perfil é um proxy operacional do agente, não um equipamento identificado. Não são coletados GPS, IP, geohash, fingerprint, horários atípicos ou configuração real do dispositivo. O score é heurístico, não calibrado e não é autenticação, prova de presença ou autorização. A migration precisa ser aplicada em ambiente autorizado antes de declarar disponibilidade end-to-end.

## Próxima ação

Revisar o commit `b1937ce` contra o estado atual de `origin/main`, resolver integração dos arquivos compartilhados sem reintroduzir artefatos da ARC-011 anterior e só então atualizar o quadro canônico e publicar o OR na `main`. Após integração, executar migration em banco autorizado e validar fluxo autenticado.
