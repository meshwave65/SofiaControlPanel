# Composição e proveniência — mission-dispatch-orchestration

**Versão:** 0.1.0  
**Estado:** DRAFT — estrutura/documentação preparada; revisão Oracle pendente.  
**Criada em:** 2026-12-09.

## Objetivo

Tornar reutilizável por IAs autorizadas o procedimento de preparação, reconciliação, acionamento e comprovação do despacho de uma missão no SCP.

## Fontes consultadas

| Fonte | Contribuição |
|---|---|
| AGENTS.md | Governança geral, seleção de skills, preservação de histórico, OR e handoff. |
| governance/AGENT_MISSION_EXECUTION_GUIDELINES.md | Hierarquia, autorização, validação e limites da IA. |
| governance/skills/operational-task-lifecycle/SKILL.md | Ciclo do agente executor após assumir a tarefa. |
| governance/skills/skill-governance-oracle/SKILL.md | Versionamento, revisão Oracle e governança de skills. |
| server/dispatchEndpoint.ts | Autenticação e contrato do endpoint interno de despacho. |
| server/sofiaOrchestrator.ts | Reserva de agente, elegibilidade, estados e criação da execução externa. |
| Despacho MISSION_0022 / SCP task #106 | Evidência de um fluxo real de persistência do TR, criação da tarefa de assunção, despacho automático e verificação de execução. |

## Competências reutilizadas

- Leitura obrigatória de governança e seleção de skills.
- Reconciliação não destrutiva de estado e artefatos.
- Separação entre aprovação humana, orquestração e execução do agente.
- Registro operacional, evidência, sincronização e handoff.
- Revisão de segurança e limites de autoridade.

## Adaptações específicas

- Define a responsabilidade da IA despachante, distinta do agente executor e do Oracle.
- Especifica sincronização do TR validado ao catálogo documental do SCP.
- Define criação/reutilização idempotente de tarefa filha de assunção.
- Define acionamento pelo mecanismo oficial, sem atribuição manual de agente.
- Exige confirmação independente do estado persistido e do identificador externo.
- Define estados de resultado e condições de parada segura.

## Exclusões

- Não altera o algoritmo de seleção de agentes.
- Não implementa novo endpoint ou trigger.
- Não modifica o protocolo de execução do agente.
- Não substitui o Oracle Dispatcher.
- Não autoriza ações externas ou financeiras.

## Validação

**Resultado:** STRUCTURE_VALIDATED_ONLY.  
**Não realizado:** testes automatizados de despacho, simulação de falhas, revisão Oracle e promoção a ACTIVE.  
**Evidência inicial:** despacho real da MISSION_0022, SCP task #106, agente FILIPE, execução Manus Jhjax8fXopTgGKXhL8eZV6, com resposta HTTP 200 e confirmação posterior no SCP. Um único caso não cobre todas as variantes.
