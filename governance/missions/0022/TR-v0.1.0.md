# TR — MISSION_0022
**Versão:** 0.1.0
**Estado:** VALIDATED — aprovado expressamente pelo responsável em 2026-12-09
**Data:** 2026-12-09  
**Título proposto:** Operação comercial e tecnológica ROB / Genesis

## 1. Objetivo e resultado esperado

Estruturar uma operação comercial e tecnológica utilizável, rastreável e escalável para comercializar quotas Genesis, desde a geração e qualificação do interesse até a aquisição, confirmação de pagamento, disponibilização de acesso e administração continuada de quotas, direitos, opções e transferências contratuais.

O resultado não é apenas uma página promocional. É um fluxo operacional integrado, com interfaces públicas, formulários, registros administrativos e mecanismos de acompanhamento, sem confundir inscrição, intenção de compra, pagamento, aquisição e exercício/cessão de direitos.

## 2. Base comercial autorizada

A execução deverá preservar, sem reinterpretar:

- Preço: **€ 1.463,40 por quota**.
- Genesis: aquisição direta de UMS Genesis do fundador; não é venda direta de equity.
- Para cada quota totalmente adquirida, até **31/03/2027**, o titular do direito poderá optar por **0,3% em ações preferenciais da futura MeshWave** ou por bônus de UMS Genesis equivalente à quota adquirida.
- A opção é facultativa e o direito contratual pode ser transferido a terceiro, que passa a ser seu titular, sujeito aos requisitos legais aplicáveis.
- A quantidade exata de UMS Genesis deve ser lida do contrato vigente e registrada como fonte; não pode ser inferida ou hardcoded sem confirmação.
- A inscrição em evento não representa aquisição, pagamento ou exercício de direito.

## 3. Escopo de execução

### WP22.1 — Reconciliação comercial e editorial
1. Reconciliar o master ROB vigente, documentos derivados e condições Genesis efetivamente aprovadas.
2. Separar a narrativa ROB/MWN da oferta Genesis e explicar a relação sem sugerir que a aquisição Genesis seja equity.
3. Produzir uma base editorial única para página, apresentação, LinkedIn, Live e materiais de acompanhamento.
4. Identificar fatos que exigem validação contratual/especializada sem converter a tarefa em auditoria jurídica.

**Aceite:** fonte canônica identificada por versão; termos, números, direitos e ressalvas consistentes; divergências registradas sem inferência.

### WP22.2 — Inscrição e operação das Lives
1. Completar e validar a página única de inscrição para as nove sessões de 15–17/12/2026, às 08h30, 12h30 e 18h30 (Brasília).
2. Manter limite de 1.000 inscritos por sessão com bloqueio atômico no servidor.
3. Exibir somente “Disponível” ou “Indisponível”; não exibir vagas restantes; desabilitar sessões lotadas.
4. Capturar nome, e-mail, telefone, organização, sessão e timestamps.
5. Enviar confirmação por e-mail com sessão escolhida e instrução de acesso.
6. Criar/associar conta com `role = live` e habilitar recuperação de senha pelo fluxo existente, sem enviar senha temporária em texto.
7. Disponibilizar consulta administrativa de inscrições e ocupação por sessão.

**Aceite:** inscrição end-to-end testada; limite concorrente comprovado; confirmação de e-mail comprovada; conta e role verificadas; fluxo de redefinição de senha testado; consulta administrativa autorizada; nenhum dado de participante exposto indevidamente.

### WP22.3 — Jornada de aquisição Genesis
1. Definir e implementar o fluxo de manifestação de interesse e compra.
2. Capturar dados mínimos do comprador e a quantidade de quotas pretendida/adquirida.
3. Registrar estados separados para intenção, instrução de pagamento, pagamento pendente, pagamento confirmado, aquisição registrada, direito disponível, direito exercido e direito transferido.
4. Associar comprovantes e referências de pagamento apenas pelos meios autorizados e com trilha de auditoria.
5. Não confirmar aquisição com base apenas em formulário ou comprovante enviado; a confirmação deverá seguir o processo operacional aprovado pelo responsável.
6. Preservar segregação entre receita do fundador e eventual reinvestimento voluntário posterior.

**Aceite:** fluxo demonstrável em ambiente de teste, estados não ambíguos, prevenção de duplicidade, trilha auditável e reconciliação de quotas adquiridas com pagamentos confirmados. Nenhuma transação financeira real será iniciada pelo agente.

### WP22.4 — Cadastro, acesso e administração dos titulares
1. Definir o cadastro mestre de compradores/titulares e o vínculo com as quotas adquiridas.
2. Registrar titular original, quantidade, data, evidência de aquisição e estado do direito contratual.
3. Permitir registrar exercício ou não exercício da opção dentro do prazo.
4. Permitir registrar cessão/transferência do direito contratual, com cedente, cessionário, data, evidência e estado de validação.
5. Distinguir o titular do direito do comprador Genesis original.
6. Disponibilizar acesso e visão administrativa conforme papéis e permissões existentes, sem expor dados de outros titulares.

**Aceite:** consulta por titular e por quota; histórico imutável/auditável de eventos; exercício e cessão representados sem confusão com emissão/transferência societária; controle de acesso validado.

### WP22.5 — Presença digital e conversão comercial
1. Integrar a comunicação Genesis à página oficial de investidores, preservando a arquitetura e o conteúdo fora do escopo.
2. Disponibilizar apresentação e informações suficientes para encaminhar o interessado à conversa, Live ou jornada de compra.
3. Preparar abordagem LinkedIn curta e clara para abrir conversas pessoais.
4. Manter consistência entre página, apresentação, Live, formulários e mensagens.
5. Tratar vídeos como material complementar, sem bloquear os fluxos comerciais essenciais.

**Aceite:** conteúdo consistente, links funcionais, responsividade básica e caminho claro entre interesse, Live e aquisição. Publicação ou outreach só ocorre nos limites de autorização específica já concedida.

### WP22.6 — Testes integrados, operação e handoff
1. Testar a jornada completa em ambiente controlado, do lead ao registro administrativo de aquisição simulada.
2. Testar exceções: duplicidade, sessão lotada, falha de e-mail, pagamento não confirmado, cancelamento, cessão e exercício de opção.
3. Verificar segurança, permissões, trilha de auditoria e recuperação operacional.
4. Documentar procedimentos operacionais, limitações e dependências de especialistas.
5. Consolidar evidências e entregar handoff.

**Aceite:** critérios de cada WP verificados; pendências classificadas; documentação e artefatos persistidos; FOR consolidado após os ORs de cada unidade.

## 4. Fora de escopo e restrições

- Auditoria ou constituição da S.A., revisão jurídica geral, parecer contábil ou tributário.
- Alteração unilateral de contratos, direitos, preço, quantidade de quotas, percentuais ou prazo.
- Inventar quantidade de UMS Genesis ou regras não presentes no contrato.
- Execução de pagamentos, movimentação de fundos, emissão/transferência de ativos ou qualquer transação financeira real.
- Atribuir à empresa receitas que pertencem ao fundador, salvo registro explícito de reinvestimento separado.
- Redesign global do website, refatorações não necessárias ou mudanças em módulos não relacionados.
- Comunicação externa, distribuição de oferta ou outreach além da autorização específica do responsável.
- Declarar compra, pagamento, direito exercido ou cessão concluída sem evidência suficiente.

## 5. Sequência, dependências e protocolo SCP

1. **Gate 0 — validação deste TR:** nenhuma delegação ou execução operacional antes da aprovação expressa desta versão pelo responsável.
2. Após aprovação, o SCP despacha a missão conforme elegibilidade/disponibilidade; não fixar agente por preferência manual.
3. O agente atribuído cria e persiste, nesta ordem, CHECKPOINT inicial, HANDOFF inicial, BP vinculado à versão aprovada do TR, FR e FOR inicial. O BP detalha unidades, dependências, evidências e critérios de aceite.
4. Executar as unidades do BP sequencialmente. Cada unidade concluída, parcial, bloqueada ou malsucedida gera seu próprio OR; atualizar BP, FR, FOR, CHECKPOINT, HANDOFF, PROGRESS, TASKS e índices pertinentes no mesmo ciclo documental.
5. Não criar OR antecipado antes da execução da primeira unidade. Preservar os relatórios já submetidos; correções posteriores devem ser erratas/versionamentos.
6. Ao final, reconciliar todos os artefatos, evidências, repositórios e estados do SCP; o FOR consolida os ORs sem substituir seus registros individuais.
7. Se houver perda de créditos, indisponibilidade de agente ou falha externa, registrar interrupção, preservar checkpoint/estado e continuar com outro agente elegível conforme protocolo.

## 6. Evidências obrigatórias

- Versão e hash do master ROB e de cada fonte contratual relevante.
- Links, commits e ambientes usados.
- Evidência de inscrição, contagem/limite por sessão e confirmação de e-mail.
- Evidência de criação/associação da conta e role, sem expor credenciais.
- Evidência de testes de recuperação de senha.
- Registros de compra, pagamento e quotas em ambiente de teste, com estados claramente separados.
- Eventos de exercício e cessão, com fonte e validação apropriadas.
- Testes de acesso e isolamento de dados.
- OR por unidade, índice operacional, checkpoint, handoff, FR e FOR.

## 7. Estado inicial observado em 2026-12-09

- A documentação versionada da MISSION_0022 ainda apresenta o escopo anterior: pacote visual ROB, página Investimento e vídeos; estado registrado STAGED.
- O registro operacional Supabase `sofia.tasks.id=87` / `SCP-TASK-000087` existe como STAGED, `legacy_import`, sem agente, sem `manusTaskId`, sem `githubPath`/`githubSha` e sem documentos em `sofia.missionDocuments`.
- A pasta GitHub `governance/missions/0022/` contém README, BLUEPRINT, PROGRESS e TASKS antigos; não contém TR, ORIGINAL_REQUEST, CHECKPOINT, HANDOFF, FR, FOR ou OR.
- O índice de OR contém `OR-20261111-0053` (setup), mas o arquivo correspondente não foi localizado em `governance/operational_reports/`; requer reconciliação, sem fabricar conteúdo.
- A página Genesis Live foi implementada em branch de prévia do repositório `meshwave65/newsite`, rota `/investidores/live`, com deployment Vercel READY e função Supabase ativa v3. Não está publicada no domínio oficial. O teste end-to-end de inscrição, entrega de e-mail e redefinição de senha ainda não foi comprovado.
- A prévia foi autorizada para consulta CORS apenas pela origem de preview; a origem oficial deverá ser configurada antes da publicação.
- O trabalho da Live é evidência de implementação parcial do WP22.2, não prova de conclusão do WP22.2 nem de compra Genesis.

## 8. Aprovação

**Estado: VALIDATED — aprovado expressamente pelo responsável em 2026-12-09.**

Registro de aprovação: após esclarecimento sobre a continuidade da MISSION_0022, o responsável declarou: “estou aprovando agora o TR”. Esta aprovação valida o conteúdo da versão **TR MISSION_0022 v0.1.0** como base de execução. Não autoriza, por si só, publicação externa, envio de ofertas, outreach ou transações financeiras reais além dos gates específicos descritos no TR.

Qualquer alteração material posterior exige nova versão e aprovação conforme o protocolo SCP.
