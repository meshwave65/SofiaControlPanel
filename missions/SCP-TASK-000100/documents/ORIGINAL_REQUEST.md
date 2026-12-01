# Solicitação original

> Documento versionado da missão 100. O conteúdo-fonte e o histórico de versões permanecem no Supabase; este arquivo é o espelho versionado no GitHub.

## Metadata

| Campo | Valor |
| --- | --- |
| documentKey | ORIGINAL_REQUEST |
| type | ORIGINAL_REQUEST |
| version | 1 |
| state | PUBLISHED |
| authorType | HUMAN |
| authorAgentId |  |
| sourceDocumentVersionId |  |
| contentHash |  |
| publishedAt | 2026-11-30T20:15:45.785Z |

## Content

# Solicitação original — Inventário geral de missões e tarefas do SCP

**Origem:** operador humano (usuário #1425)
**Registrada em:** 2026-11-30T20:15:44.995Z

## Descrição original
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
