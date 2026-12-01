# TR — Inventário geral de missões e tarefas do SCP

> Documento versionado da missão 100. O conteúdo-fonte e o histórico de versões permanecem no Supabase; este arquivo é o espelho versionado no GitHub.

## Metadata

| Campo | Valor |
| --- | --- |
| documentKey | TR |
| type | TR |
| version | 2 |
| state | VALIDATED |
| authorType | HUMAN |
| authorAgentId |  |
| sourceDocumentVersionId |  |
| contentHash |  |
| publishedAt | 2026-11-30T20:16:05.849Z |

## Content

## 1. Declaração original da missão  
> **Título:** Inventário geral de missões e tarefas do SCP  
> **Objetivo:** produzir uma planilha Excel consolidada contendo todas as tarefas registradas no SCP, seus estados atuais e metadados relevantes para acompanhamento, governança e diagnóstico operacional.  
> **Entregável obrigatório:** arquivo XLSX com filtros, cabeçalhos claros, datas padronizadas e abas organizadas (Inventário, Resumo, Pendências, Dicionário).  

### Requisitos de integridade (extraídos da descrição)  
- Incluir **todas** as tarefas existentes, sem restrição a período ou status.  
- **Não** modificar, reativar, excluir ou corrigir nenhuma tarefa durante o levantamento.  
- **Não** inventar valores ausentes; diferenciar campos vazios, desconhecidos e não aplicáveis.  
- Preservar os identificadores originais.  
- Informar a **data e hora de referência** do levantamento.  
- Registrar **limitações de acesso** ou dados que não puderam ser verificados.  
- Não declarar como concluída tarefa cujo entregável não esteja comprovado.  

### Resultado esperado (origem da missão)  
- XLSX contendo as quatro abas descritas.  
- Breve relatório de execução explicando cobertura, critérios utilizados e inconsistências encontradas.  

---

## 2. Fatos documentados (informações fornecidas)  

| Item | Informação disponível |
|------|-----------------------|
| **Origem da missão** | Human (declaração explícita) |
| **Título** | “Inventário geral de missões e tarefas do SCP” |
| **Objetivo** | Consolidar todas as tarefas do SCP em planilha Excel com metadados e indicadores. |
| **Entregáveis** | XLSX (com abas Inventário, Resumo, Pendências, Dicionário) + relatório de execução. |
| **Campos solicitados na aba Inventário** | ID, título, descrição resumida, origem, criador, classificação, status, manusStatus, agente, datas, TR e validação, identificador de execução Manus, documentos associados, entregáveis, observações. |
| **Requisitos de integridade** | Inclusão total, preservação de identificadores, distinção de valores ausentes, registro de data/hora de referência, registro de limitações de acesso, nenhuma alteração nas tarefas. |
| **Critérios de agrupamento (aba Resumo)** | Status, origem, classificação, agente. |
| **Critérios de filtragem (aba Pendências)** | Tarefas em FAIL, PAUSED, PROGRESS, STAGED ou com despacho interrompido/pendente. |
| **Conteúdo da aba Dicionário** | Descrição dos campos, estados e critérios utilizados. |
| **Fluxo de execução** | “Executar pelo fluxo normal de uma missão sistêmica do SCP, sem intervenção manual para contornar etapas.” |

---

## 3. Interpretação da SOFIA  

| Aspecto | Interpretação |
|---------|--------------|
| **Objetivo compreendido** | Criar, como primeira entrega, um *Termo de Referência (TR) preliminar* que descreva o que será feito para atender à missão, sem ainda realizar a coleta de dados. |
| **Escopo conhecido** | - Levantamento **exhaustivo** de todas as tarefas registradas no SCP. <br> - Geração de planilha Excel estruturada conforme especificado. <br> - Produção de relatório resumido. |
| **Critérios de integridade** | Aplicar os requisitos de não‑alteração, preservação de IDs, distinção entre “vazio”, “desconhecido” e “não aplicável”, e registro de data/hora de referência. |
| **Entregáveis esperados** | 1. Arquivo XLSX com quatro abas. <br> 2. Relatório de execução (breve). |
| **Limitações já identificadas** | Não foram fornecidos: <br> - **Data/hora de referência** para o levantamento. <br> - **Lista de sistemas/ bases de dados** onde as tarefas estão armazenadas. <br> - **Credenciais ou níveis de acesso** necessários para leitura das tarefas. <br> - **Formato atual** dos registros (ex.: tabelas SQL, documentos JSON, etc.). <br> - **Definições detalhadas** de campos como “manusStatus”, “TR e sua validação”, “identificador de execução Manus”. |
| **Próximos passos propostos** (não executados ainda) | 1. **Mapeamento de fontes de dados**: identificar todos os repositórios que contêm tarefas do SCP. <br> 2. **Obtenção de credenciais/ permissões** para acesso read‑only. <br> 3. **Definir data/hora de referência** (ponto de corte) em conjunto com o solicitante. <br> 4. **Elaborar modelo de extração**: queries ou scripts que coletem os campos listados, respeitando a integridade dos registros. <br> 5. **Documentar campos “desconhecidos”**: criar convenção para marcar valores não disponíveis (ex.: `NULL`, `N/D`). <br> 6. **Planejar validação**: checklist de consistência (IDs únicos, datas padronizadas, etc.). <br> 7. **Agendar entrega**: estimar prazo após a conclusão das etapas acima. |
| **Critérios de sucesso (informados)** | - Planilha contém todas as tarefas existentes. <br> - Campos obedecem ao padrão de nomenclatura e formatação. <br> - Relatório descreve cobertura e inconsistências encontradas. |

---

## 4. Hipóteses (informações que ainda não foram confirmadas)  

| Hipótese | Justificativa / Evidência parcial |
|----------|-----------------------------------|
| **H1 – Existência de um repositório centralizado** | A missão pressupõe que todas as tarefas podem ser consultadas em um ou poucos sistemas; ainda não há confirmação de sua localização. |
| **H2 – Campos “manusStatus” e “identificador de execução Manus” são armazenados** | Eles são citados no escopo, mas não sabemos se já existem nos registros ou se são derivados de outro processo. |
| **H3 – Data/hora de referência será o momento de início da coleta** | Não foi informada; presume‑se que a data de início da extração será usada como referência. |
| **H4 – Não há restrição de confidencialidade que impeça a exportação** | A missão não menciona restrições de nível de segurança; porém, pode existir classificação que limite exportação de certos campos. |
| **H5 – As tarefas têm metadados de “origem” e “criador” já preenchidos** | São campos requisitados; pode haver registros onde esses campos estejam vazios. |

---

## 5. Informações desconhecidas (lacunas)  

| Item | Por que é desconhecido |
|------|-----------------------|
| **Data e hora de referência do levantamento** | Não especificada na missão. |
| **Lista completa das bases de dados / sistemas de origem** | Não foi fornecida. |
| **Formato e nomenclatura exata dos campos internos** (ex.: “manusStatus”, “TR”, “identificador de execução Manus”) | Não detalhados. |
| **Critérios de classificação (ex.: classificação de risco, prioridade)** | Não informados. |
| **Limitações de acesso ou bloqueios conhecidos** | Não foram mencionados. |
| **Política de retenção ou arquivamento de tarefas antigas** | Não descrita. |
| **Requisitos de segurança para exportação de dados** (criptografia, controle de versão) | Não especificados. |
| **Responsável pelo aceite do relatório** | Não indicado. |
| **Prazo desejado para entrega** | Não mencionado. |
| **Formato de datas padrão (ex.: ISO‑8601, DD/MM/AAAA)** | Não definido, apenas “datas padronizadas”. |

---

## 6. Próximos passos propostos (para avançar a missão)  

1. **Solicitar ao solicitante**  
   - Data/hora de referência desejada.  
   - Lista de sistemas/repositórios onde as tarefas do SCP são armazenadas.  
   - Credenciais ou instruções de acesso read‑only.  
   - Definições detalhadas dos campos “manusStatus”, “identificador de execução Manus”, “TR”.  
   - Política de classificação de tarefas (ex.: risco, prioridade).  
   - Eventuais restrições de confidencialidade ou segurança para exportação.  
   - Prazo esperado para a entrega final.  

2. **Mapeamento técnico**  
   - Identificar tabelas/coleções que contenham as tarefas.  
   - Verificar se há APIs ou rotinas de exportação já existentes.  

3. **Elaboração de script de extração**  
   - Garantir que **nenhum registro seja alterado** (uso de transações read‑only).  
   - Incluir lógica para marcar campos vazios, desconhecidos e N/A.  

4. **Definir padrão de data/hora** (ex.: ISO 8601 `YYYY-MM-DDThh:mm:ssZ`).  

5. **Criar modelo de planilha** (abas, cabeçalhos, filtros) em conformidade com o escopo.  

6. **Executar extração piloto** (amostra) para validar campos e formatos.  

7. **Documentar limitações encontradas** (acessos negados, campos inexistentes, inconsistências).  

8. **Gerar relatório de execução** conforme exigido (cobertura, critérios, inconsistências).  

9. **Revisão humana** (validação final do TR e da planilha) antes da entrega ao solicitante.  

---

## 7. Conclusão da versão preliminar do TR  

- A missão foi compreendida como a produção de um inventário completo das tarefas do SCP em formato XLSX, acompanhada de um relatório resumido.  
- Todos os requisitos de integridade foram registrados e serão observados nas próximas etapas.  
- Diversas informações críticas ainda não foram fornecidas (data de referência, fontes de dados, definições de campos, restrições de acesso, prazo).  
- As hipóteses listadas deverão ser confirmadas antes de iniciar a coleta de dados.  
- Os próximos passos acima foram propostos para obter as informações faltantes, validar o ambiente e garantir que a entrega atenda integralmente ao escopo solicitado.  

*Este documento ainda não recebeu validação humana e será revisado assim que as lacunas forem preenchidas.*
