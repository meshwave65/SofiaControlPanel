---
name: fsm-fpm-synthetic-prototyping
description: Implementar e validar protótipos de referência FSM/FPM da NECO somente com dados sintéticos, escopo local e não produtivo. Use ao alterar os repositórios independentes `meshwave65/fsm` ou `meshwave65/fpm` antes de gates de plataforma, segurança ou implantação.
---

# Prototipação sintética FSM/FPM

## Limites obrigatórios

- Tratar o protótipo como modelo local, descartável e não produtivo; nunca como agente instalável ou sandbox de segurança aprovada.
- Gerar internamente toda entrada sintética. Não abrir arquivos fornecidos, consultar dispositivos, rede, APIs, credenciais, sensores, diretórios pessoais ou dados reais.
- Nunca executar código arbitrário, receber tarefas externas, persistir serviço, instalar software em participante, distribuir instaladores ou implementar pagamentos/UMS.
- Representar 1% apenas sobre uma capacidade sintética explicitamente nomeada. Se a quota inteira não puder ser expressa sem arredondamento não aprovado, rejeitar a configuração em vez de inventar regra.
- Manter a capacidade compulsória separada da capacidade voluntária; só aceitar uso voluntário dentro de horários informados e respeitando o limite anunciado.
- Distinguir capacidade anunciada de uso efetivamente produzido pelo modelo. Marcar uso da rede como não verificado e UMS como não pagável até existir medição e validação aprovadas.
- Descrever limites simulados com precisão. Diretório temporário, quotas lógicas e contagem de itens não equivalem a sandbox do sistema operacional, cotas de CPU/memória, isolamento, criptografia, exclusão segura ou segurança contra código hostil.

## Fluxo de trabalho

1. Ler TR v1.0 validado, README/HANDOFF da MISSION_0035 e os documentos atuais do repositório de destino; reconciliar branch e estado antes de alterar.
2. Implementar apenas comportamento determinístico necessário aos critérios de protótipo sintético: FSM gera bytes sintéticos numa área temporária controlada pelo próprio processo; FPM processa apenas uma função determinística incorporada, sem plugins/código submetido.
3. Fazer a configuração da janela simples e explicitamente UTC; documentar que fusos, calendário, horário de verão e janelas noturnas não são resolvidos pelo modelo.
4. Registrar separadamente capacidades/quota anunciadas, utilização simulada, estado de pausa/revogação e eventos mínimos de auditoria sem dados pessoais.
5. Testar casos positivos e negativos: quota, horário, configuração inválida, integridade/determinismo, pausa e revogação. Executar as instruções de teste dos READMEs e conferir `git diff`.
6. Não declarar isolamento ou segurança de produção validada. Atualizar documentação com decisões ainda pendentes: plataformas, denominador real, limites físicos, autenticação, retenção, medição e economia UMS.
7. Preservar os repositórios independentes; não consolidar FSM e FPM em um monorepo.

## Saída esperada

Código importável e testes locais reprodutíveis em cada repositório independente, mais documentação que identifique expressamente o modo sintético, a ausência de controles de produção e os próximos gates humanos. Não promover esta skill DRAFT nem a missão para DONE/PROGRESS oficial sem revisão/aprovação e registro operacional do SCP.
