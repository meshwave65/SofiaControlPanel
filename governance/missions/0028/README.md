# MISSION_0028 — Restabelecimento da confiabilidade operacional e integridade do SCP

Missão de correção sistêmica derivada da auditoria operacional de 20/11/2026.

- Tarefa-raiz: SCP-TASK-000051
- Status de governança: PROGRESS
- TR: v1 VALIDATED pelo responsável humano em 20/11/2026
- Blueprint: READY
- Execução: autorizada autonomamente dentro dos limites do TR

Leia integralmente `TR.md` e `BLUEPRINT.md` antes de executar. Revalide a baseline; preserve evidências, proveniência e sincronização Supabase/GitHub. Não declarar despacho ou execução sem confirmação do executor.

## Baseline T01 — 2026-12-12

- Checkpoint JSON: [BASELINE-2026-12-12.json](./checkpoints/BASELINE-2026-12-12.json)
- Relatório operacional: [OR-WP28.1-BASELINE-2026-12-12.md](./operational_reports/OR-WP28.1-BASELINE-2026-12-12.md)
- T01 recuperado documentalmente por consulta read-only. O registro original da tarefa 147 permanece PAUSED/execution_interrupted; nenhum despacho ou mudança de status foi simulado.
- Divergências registradas: tarefa-raiz PROGRESS no Supabase versus PAUSED no espelho GitHub; Action Plan v2 APPROVED no Supabase versus v1 DRAFT no GitHub.
- Runtime: 10 erros invalid api key para agentes 19 e 22; zero novos GitHub HTTP 401 após PR #78; 7 unidades ACTION_PLAN aguardando gates.
