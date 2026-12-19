# MISSION_0035 — Proposta de arquitetura neutra a plataformas

**Versão:** 0.1 — PROPOSTA, NÃO APROVADA
**Data:** 2026-12-19
**Vínculo:** TR v1.0 VALIDATED
**Estado operacional:** documento de trabalho versionado; não é Blueprint, ACTION_PLAN, autorização de execução nem decisão de plataforma.

## 1. Finalidade e limite

Esta proposta avança a discussão da etapa 35.2 sem escolher sistema operacional, API de isolamento, tecnologia de execução, denominador do 1%, política de consentimento, limite físico, retenção ou fórmula UMS. Define apenas separações lógicas que podem ser avaliadas pelo responsável. As recomendações abaixo não alteram o TR e não autorizam agente instalável, acesso a recursos reais ou piloto.

O SCP não possui registro raiz da MISSION_0035 nem Blueprint vigente READY/ACTIVE ligado ao TR. Pelo contrato de Blueprint e ACTION_PLAN consultado, este arquivo e `WORK-DECOMPOSITION-PROPOSAL.md` são propostas documentais locais ao Git; não são artefatos operacionais oficiais nem plano aprovado pelo runtime.

## 2. Princípios propostos

1. **Separar política de execução:** interface de consentimento, decisão de política, execução FSM/FPM e adaptadores de plataforma devem ser fronteiras lógicas distintas, auditáveis e testáveis.
2. **Negar trabalho quando um gate de segurança não puder ser demonstrado:** qualquer regra de fail-closed aqui é uma recomendação para revisão; sem aprovação e implementação, não pode ser tratada como controle existente.
3. **Capacidade anunciada não é consumo:** armazenar/representar separadamente capacidade declarada, cota configurada, execução observada localmente, uso verificado pela rede e elegibilidade econômica. O simulador atual só modela valores sintéticos e não prova uso real.
4. **Isolamento é específico do alvo:** a camada comum define contratos abstratos; cada adaptador futuro deverá demonstrar os controles reais disponíveis no sistema operacional aprovado. Não presumir portabilidade nem chamar diretório temporário, quota lógica ou contagem de unidades de sandbox.
5. **Minimização e proveniência:** eventos de auditoria devem ser minimizados e não conter dados pessoais desnecessários; conteúdo, retenção, identidade e assinatura permanecem decisões em aberto.
6. **Interromper e revogar como requisitos separados:** pausa, desligamento e revogação da parcela voluntária têm semânticas diferentes e precisam de testes próprios. Este documento não define como aplicar contribuição compulsória durante indisponibilidade.

## 3. Separação lógica candidata

| Fronteira lógica | Responsabilidade candidata | Não implica nesta proposta |
|---|---|---|
| Interface do participante | Expor estado e configuração de contribuição/horários; apresentar ações de pausa e revogação conforme política aprovada | Consentimento já resolvido, UI final, identidade ou autorização para executar |
| Coordenador local | Aplicar a máquina de estados aprovada e encaminhar apenas operações declaradas pelos módulos | Serviço persistente, privilégio elevado, execução atual ou mecanismo de dispatch |
| Política e cotas | Manter separadas capacidade compulsória, parcela voluntária, limites configurados e uso observado | Base real do 1%, enforcement físico, arredondamento ou política de energia |
| Módulo FSM | Tratar somente área de armazenamento de rede aprovada e operações de integridade | Acesso a arquivos pessoais, formato de retenção, criptografia ou backend aprovado |
| Módulo FPM | Solicitar execução de tarefas autenticadas/autorizadas em ambiente isolado por plataforma | Executar código arbitrário, modelo de autenticação definido, isolamento real ou sandbox validada |
| Adaptador de plataforma | Traduzir contratos abstratos para primitivas comprovadas do SO-alvo e reportar capacidades/falhas | Qualquer plataforma escolhida ou promessa de equivalência entre desktop e mobile |
| Evidência/telemetria | Distinguir configuração, tentativa, resultado observado localmente, verificação externa e fatos econômicos | Uso pela rede verificado, medição assinada, armazenamento/retenção definidos ou UMS pagável |

**Fluxo conceitual (proposto):** participante/política → coordenador → autorização e cota → módulo FSM ou FPM → adaptador do alvo aprovado → evidência com estados explicitamente diferenciados. As setas representam fronteiras para debate, não interfaces implementadas.

### Máquina de estados conceitual a revisar

`UNCONFIGURED → CONFIGURED → ELIGIBLE → RUNNING → PAUSED | STOPPED | REVOKED | FAILED`

Os nomes são rótulos provisórios. As pré-condições, transições, precedência entre parcela compulsória e voluntária, comportamento offline e recuperação de falhas exigem decisão humana e testes por plataforma. Não mapear estes rótulos a estados do SCP ou ao comportamento atual dos protótipos.

## 4. Alternativas de decomposição

| Opção | Benefício | Custo/risco | Situação |
|---|---|---|---|
| A. Contratos lógicos comuns + adaptadores por SO (recomendada para avaliação) | Preserva módulos independentes e permite testar invariantes comuns sem alegar portabilidade do isolamento | Pode criar abstração prematura; contratos só são úteis após escolher alvos e modelo de ameaça | Proposta, requer decisão |
| B. Implementação nativa separada por plataforma desde o início | Usa primitivas de cada alvo diretamente e evidencia divergências cedo | Multiplica escopo antes de plataformas, recursos, UX e limites estarem decididos | Não selecionada |
| C. Runtime portátil único | Reaproveita mais código entre plataformas | Pode obscurecer diferenças de isolamento e capacidades, contrariando o TR quando não há equivalência demonstrada | Não selecionada; não recomendada sem prova por alvo |

A recomendação da opção A é apenas para orientar a discussão documental. Nenhuma decisão arquitetural foi aprovada pelo responsável.

## 5. Matriz de gates, premissas e perguntas

| Gate | Questão a decidir pelo responsável | Evidência mínima antes da etapa dependente | Bloqueia |
|---|---|---|---|
| G1 — registro e plano formal | Como reconciliar/criar a raiz MISSION_0035 e publicar TR/Blueprint pelos fluxos oficiais? | Raiz encontrada ou criada por mecanismo autorizado; TR vigente vinculado; Blueprint READY/ACTIVE conforme contrato; ACTION_PLAN gerado/aprovado no fluxo SCP, quando exigido | Qualquer status operacional, atribuição ou dispatch oficial |
| G2 — plataformas | Quais sistemas/versões entram primeiro? Há alvos distintos desktop/mobile? | Matriz de capacidade e restrições por SO, baseada em documentação oficial do alvo escolhido | Arquitetura específica, adaptador e instalação |
| G3 — base do 1% | Qual denominador por recurso, unidade, arredondamento, janela e tratamento de indisponibilidade? | Regra aprovada com exemplos de borda e casos de não divisibilidade | Cálculo real e política de contribuição |
| G4 — compulsório, voluntário e consentimento | Qual relação entre compulsoriedade declarada, consentimento informado, disponibilidade, pausa e revogação? O que acontece com bateria baixa, economia de energia e offline? | Política explícita revisada quanto a legislação e regras de plataforma; estados e transições verificáveis | Uso de recursos de participante ou UX final |
| G5 — limites e segurança do host | Quais cotas e proteções para CPU, memória, armazenamento, duração, rede, energia/bateria, temperatura, latência e concorrência? Quais adversários são considerados? | Threat model, fronteiras de confiança, mitigação por SO e testes de isolamento/limites | Executor instalável e testes de segurança conclusivos |
| G6 — identidade e tarefas | Como autenticar participante, autorizar tarefa, validar origem/conteúdo e revogar credenciais? | Protocolo e modelo de chaves aprovados, threat model e testes negativos | Tarefa real, conexão à rede ou processamento federado |
| G7 — dados, retenção e incidentes | Quais metadados/dados são permitidos, onde ficam, por quanto tempo, como excluir e responder a incidentes? | Política de dados/retention, inventário, fluxo de exclusão e procedimento de incidente aprovados | Dados reais, telemetry persistente ou piloto |
| G8 — medição e UMS | O que constitui uso efetivo pela rede, evidência verificável, período, tarifa, arredondamento, liquidação e falhas? | Especificação auditável de medição e decisão econômica aprovada; testes de reconciliação | Qualquer UMS pagável ou liquidação |
| G9 — operação e ciclo de vida | Como atualizar, pausar, desligar, desinstalar, recuperar após crash e verificar integridade da atualização? | Modelo de distribuição/atualização e recuperação testado no alvo; autorização específica | Serviço persistente, distribuição ou piloto |

Os gates G2–G9 não se resolvem mutuamente por inferência e não devem ser tratados como aprovados porque este documento existe. O gate G1 também não pode ser contornado por esta proposta ou por commits Git.

## 6. Critérios de aceitação desta unidade documental

- A proposta distingue contratos lógicos de decisões de implementação e deixa explícito seu estado não aprovado.
- A matriz cobre todas as decisões pendentes do §4 do TR, acrescentando apenas dependências procedimentais de governança.
- Nenhuma plataforma, API, denominador, limite físico, regra de consentimento, política de retenção ou fórmula UMS foi selecionada.
- Nenhum requisito é apresentado como implementação/teste já existente.
- Links locais e estrutura Markdown serão verificados; diferenças/validação ficam registradas no OR da unidade.

## 7. Próxima decisão necessária

O responsável deve decidir (a) se a decomposição lógica da opção A merece ser refinada, revisada ou rejeitada e (b) as respostas/gates aplicáveis, sem que silêncio seja tratado como aprovação. Enquanto isso, são elegíveis somente tarefas sintéticas locais claramente independentes dessas decisões, classificadas PARTIAL e sem ACTION_PLAN/estado oficial no SCP.

## Referências consultadas

- `TR-v1.0-VALIDATED.md`, §§ 2–6.
- `MISSION_BLUEPRINT_SPECIFICATION.md`, §§ 2–3 e 7.
- `MISSION_ACTION_PLAN_SPECIFICATION.md`, §§ 1–5.
- `PROTOTYPE-SYNTHETIC-BOUNDARIES.md`.
- `AGENT_MISSION_EXECUTION_GUIDELINES.md` v1.0.
