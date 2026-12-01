# Inventário geral de missões e tarefas do SCP

> Espelho operacional do SofiaControlPanel. A fonte executável é o registro da tarefa no Supabase; este arquivo é a fonte versionada de proveniência e contexto.

## Metadata

| Campo | Valor |
| --- | --- |
| missionKey | SCP-TASK-000100 |
| taskId | 100 |
| source | SofiaControlPanel interface |
| creator | user:1425 |
| creatorType | user |
| statusId | 2 |
| priorityId | 1 |
| parentTaskId |  |
| dueDate |  |

## Description

SOFIA, crie uma NOVA MISSÃO:

**Título:** Inventário geral de missões e tarefas do SCP.

**Objetivo:** produzir uma planilha Excel consolidada contendo todas as tarefas registradas no SCP, seus estados atuais e metadados relevantes para acompanhamento, governança e diagnóstico operacional.

**Entregável obrigatório:** arquivo XLSX, com filtros, cabeçalhos claros, datas padronizadas e abas organizadas.

A planilha deverá conter:

1. **Inventário:** uma linha por tarefa, incluindo ID, título, descrição resumida, origem, criador, classificação, status, manusStatus, agente, datas, TR e sua validação, identificador de execução Manus, documentos associados, entregáveis e observações.
2. **Resumo:** indicadores e agrupamentos por status, origem, classificação e agente.
3. **Pendências:** tarefas em FAIL, PAUSED, PROGRESS, STAGED ou com despacho interrompido/pendente, destacando a situação observada.
4. **Dicionário:** descrição dos campos, estados e critérios utilizados.

**Requisitos de integridade:**
- Incluir todas as tarefas existentes, sem limitar a consulta às tarefas recentes ou concluídas.
- Não modificar, reativar, excluir ou corrigir nenhuma tarefa durante o levantamento.
- Não inventar valores ausentes.
- Diferenciar campos vazios, desconhecidos e não aplicáveis.
- Preservar os identificadores originais.
- Informar a data e hora de referência do levantamento.
- Registrar limitações de acesso ou dados que não puderam ser verificados.
- Não declarar como concluída uma tarefa cuja execução ou persistência dos entregáveis não tenha sido comprovada.

**Resultado esperado:** disponibilizar o XLSX e um breve relatório de execução explicando a cobertura do inventário, os critérios utilizados e as inconsistências encontradas.

Execute pelo fluxo normal de uma missão sistêmica do SCP, sem intervenção manual para contornar etapas.

## Synchronization contract

- Supabase task ID: `100`
- GitHub path: `missions/SCP-TASK-000100.md`
- Alterações de execução e status devem ser persistidas no Supabase e espelhadas neste arquivo.
- Alterações manuais neste arquivo não executam a missão automaticamente.
