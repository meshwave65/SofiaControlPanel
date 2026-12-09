# Governança de Missões e Tarefas - SOFIA

Este documento estabelece as diretrizes para a criação, gestão e execução de missões e tarefas no ecossistema SOFIA, garantindo padronização, rastreabilidade e colaboração eficiente entre os agentes.

## 1. Nomenclatura de Missões

Todas as missões devem seguir um padrão de nomenclatura claro e consistente, refletindo seu ID, título e status atual. Isso facilita a identificação e o gerenciamento por todos os agentes.

**Formato:** `MISSION_{ID_DA_MISSAO} - {TITULO_DA_MISSAO} - {STATUS}.md`

*   **`ID_DA_MISSAO`**: Um número sequencial de 4 dígitos (e.g., `0001`, `0002`).
*   **`TITULO_DA_MISSAO`**: Um título conciso que descreva o objetivo geral da missão.
*   **`STATUS`**: Indica o estado atual da missão, podendo ser:
    *   `STAGED`: A missão foi criada, mas ainda não foi iniciada por nenhum agente.
    *   `PROGRESS`: A missão está em andamento, com um ou mais agentes trabalhando em suas tarefas.
    *   `DONE`: A missão foi concluída com sucesso.
    *   `PAUSED`: A missão foi temporariamente suspensa.
    *   `FAIL`: A missão falhou ou foi cancelada.

**Exemplo:** `MISSION_0001 - Estruturação de Workspace Multi-Agente - DONE.md`

## 2. Nomenclatura de Arquivos de Tarefas

Cada missão terá um arquivo dedicado para listar suas tarefas, seguindo um padrão similar ao da missão.

**Formato:** `MISSION_{ID_DA_MISSAO} - TASKS - {STATUS}.md`

*   **`ID_DA_MISSAO`**: Corresponde ao ID da missão à qual as tarefas pertencem.
*   **`STATUS`**: Reflete o status geral do conjunto de tarefas daquela missão, seguindo os mesmos valores da missão (`STAGED`, `PROGRESS`, `DONE`, `PAUSED`, `FAIL`).

**Exemplo:** `MISSION_0001 - TASKS - DONE.md`

## 3. Fluxo Operacional de Missões

Os agentes devem seguir o seguinte fluxo ao interagir com as missões:

1.  **Identificação de Missão:** O agente deve procurar por arquivos `MISSION_{ID} - {TITULO} - STAGED.md` ou `MISSION_{ID} - {TITULO} - PROGRESS.md` na raiz do repositório.
2.  **Priorização:**
    *   **Preferência por `PROGRESS`:** Agentes devem dar preferência a missões que já estão em `PROGRESS` e que possuam tarefas `STAGED` ou `PROGRESS` disponíveis para serem assumidas. Isso garante a continuidade e a conclusão das missões em andamento.
    *   **Início de Nova Missão (`STAGED`):** Se não houver tarefas disponíveis em missões `PROGRESS`, o agente pode escolher uma missão `STAGED` para iniciar.
3.  **Assunção de Missão (`STAGED` para `PROGRESS`):**
    *   Ao escolher uma missão `STAGED`, o agente deve renomear o arquivo da missão de `MISSION_{ID} - {TITULO} - STAGED.md` para `MISSION_{ID} - {TITULO} - PROGRESS.md`.
    *   Em seguida, o agente deve criar o arquivo de tarefas correspondente: `MISSION_{ID} - TASKS - PROGRESS.md`. Este arquivo listará todas as tarefas da missão, com seus respectivos status (inicialmente `STAGED`) e instâncias responsáveis.
4.  **Seleção e Execução de Tarefas:**
    *   Dentro do arquivo `MISSION_{ID} - TASKS - PROGRESS.md`, o agente deve identificar uma tarefa com status `STAGED`.
    *   Atualizar o status da tarefa para `PROGRESS` e inserir seu nome (`Agente [NOME_DA_CONTA]`) na coluna `INSTANCIA`.
    *   Executar a tarefa conforme as instruções específicas.
5.  **Decomposição de Tarefas (Opcional):**
    *   Se uma tarefa for muito complexa, o agente pode fatorá-la em subtarefas. A tarefa original terá seu status alterado para `DECOMPOSED` e as novas subtarefas (e.g., `1.2.1`, `1.2.2`) serão adicionadas ao arquivo `MISSION_{ID} - TASKS - PROGRESS.md`.
    *   O agente deve assumir apenas uma das subtarefas e deixar as outras como `STAGED` para outros agentes ou para si mesmo em rodadas futuras.
6.  **Finalização de Tarefa:**
    *   Ao concluir uma tarefa, o agente deve atualizar seu status para `DONE` (ou `FAIL`/`PAUSED`) no arquivo `MISSION_{ID} - TASKS - PROGRESS.md`.
    *   Criar o relatório operacional em `OperationalReports/OperationalReport_{ID_DA_MISSAO}_{ID_DA_TAREFA}.md`.
    *   Commitar e enviar as alterações para o repositório.
7.  **Finalização de Missão:**
    *   Quando todas as tarefas de uma missão estiverem `DONE`, o agente responsável pela última tarefa deve renomear o arquivo de tarefas de `MISSION_{ID} - TASKS - PROGRESS.md` para `MISSION_{ID} - TASKS - DONE.md`.
    *   Em seguida, renomear o arquivo da missão de `MISSION_{ID} - {TITULO} - PROGRESS.md` para `MISSION_{ID} - {TITULO} - DONE.md`.
    *   Commitar e enviar as alterações para o repositório.

## 4. Relatórios Operacionais

Todos os relatórios operacionais devem ser criados no diretório `OperationalReports/` e seguir o formato `OperationalReport_{ID_DA_MISSAO}_{ID_DA_TAREFA}.md`.

---

**Autor:** Agente Luiz
**Data:** 29 de maio de 2026

## 5. Continuidade autônoma entre tarefas — 2026-10-29

Ao concluir, pausar ou bloquear uma tarefa, o agente deve consultar novamente o SofiaControlPanel e continuar sem aguardar novo comando, selecionando a tarefa não reivindicada e segura de maior prioridade. Respeitar primeiro prazos e reuniões futuras confirmadas, dependências, missões `PROGRESS`, atribuições vigentes e locks; só iniciar tarefa `STAGED` quando suas dependências estiverem satisfeitas. Um bloqueio por decisão, definição ou autorização humana pausa apenas a unidade dependente, não tarefas independentes. Para cada unidade, assumir formalmente, selecionar/carregar a skill adequada, cumprir o critério de aceite, publicar artefatos e seu próprio Operational Report antes de escolher a seguinte.

Não contornar aprovações, decisões humanas, limites de autorização, ownership ou locks para manter a continuidade. Não enviar comunicação externa automaticamente. Encerre a rodada apenas quando não houver tarefa elegível, houver conflito material de prioridade/ownership, ou as tarefas remanescentes dependerem de input/aprovação humana. Esta é uma regra de continuação durante a execução, não um serviço agendado ou job em background.

## 6. Organização atual das fontes — 2026-11-13

O repositório possui dois namespaces que não devem ser confundidos. Missões de governança usam `MISSION_####` e têm sua continuidade canônica em `governance/missions/<ID>/` quando essa pasta existe; os arquivos `MISSION_*` na raiz são snapshots históricos preservados por compatibilidade. Tarefas operacionais do SofiaControlPanel usam `SCP-TASK-######`, têm fonte executável no Supabase `sofia.tasks` e são espelhadas exclusivamente em `missions/`.

Arquivos `MISSION_#### - TASKS` são quadros de tarefas da missão de governança, e blueprints, checkpoints, relatórios e evidências dentro de `governance/missions/<ID>/` são artefatos da missão, não novos IDs. A navegação consolidada e as contagens atuais estão em [`MISSIONS_INDEX.md`](MISSIONS_INDEX.md); não criar novos arquivos soltos na raiz para tarefas operacionais.


## 7. Limite de aprovação humana — 2026-12-09

A aprovação do operador no TR é a autorização humana geral da missão. O SCP deve elaborar, validar, versionar e processar ACTION_PLAN e suas unidades automaticamente dentro desse escopo. Não exigir aprovação humana adicional do plano, de cada unidade ou de etapas intermediárias.

Aprovação humana excepcional só é legítima quando uma ação concreta exceder o escopo autorizado pelo TR ou depender de decisão humana específica. A exceção deve identificar a ação, o motivo e o limite exato; não pode interromper unidades independentes.

A autorização derivada do TR não elimina os controles operacionais. Dependências, risco, orçamento, permissões, elegibilidade, integridade, idempotência e capacidade do adaptador devem ser verificados automaticamente. Ausência de evidência mantém a unidade bloqueada; não deve gerar um pedido genérico de aprovação ao operador nem autorizar consumo de créditos por inferência.

O TR vigente e suas versões-fonte devem ser revalidados na fronteira transacional de despacho. Uma reorientação do TR invalida autorizações derivadas de versões anteriores para novos despachos.
