**info.sevenrock.com.br | atualizado: 2026-12-20 09:08 -03:00**

# MISSION_0035 — Quadro de trabalho

**Estado geral:** TR v1.0 VALIDATED; FSM v1 tem protótipo sintético alinhado ao escopo em commit publicado; nenhum produto instalável existe. O estado operacional SCP não foi revalidado ao vivo nesta continuação.
**Modo desta continuação:** FSM-only — revisão do protótipo sintético, opções open source e documentação. FPM não foi alterado. Nada altera status, atribuição, locks ou dispatch no SCP.

| Etapa | Unidade | Estado | Critério de conclusão / evidência atual |
|---|---|---|---|
| 35.1 | Validar TR v1.0 e resolver decisões pendentes | PARTIAL | TR validado; alvos Android/iPhone/Linux/Windows solicitados, mas versões, consentimento, base por dispositivo, arredondamento, isolamento e medição UMS permanecem pendentes |
| 35.2 | Definir arquitetura comum de agente, consentimento e sandbox | PARTIAL | Proposta lógica neutra e matriz G1–G9, mais revisão [`PLATFORM-AND-OSS-OPTIONS-2026-12-20.md`](./PLATFORM-AND-OSS-OPTIONS-2026-12-20.md); documentos não aprovados, não são Blueprint/ACTION_PLAN e não selecionam arquitetura |
| 35.3 | Implementar protótipo FSM com dados sintéticos | PARTIAL | FSM v1 sintético alinhado a 1% da capacidade nominal, sem adicionais/janelas e com inventário sem caminhos; 7 testes passam no commit `cbd3cbc9b005139ce155a18f2d103b6dc478f7f6`; não é sandbox de SO nem instalador |
| 35.4 | Implementar protótipo FPM com tarefa determinística | PARTIAL | FPM permanece inalterado nesta continuação; último estado registrado: simulador sintético, 8 testes, commit `3c2e694b9e9d4f89361791d7aa2e5c3eead8d0f4`; sem enforcement físico |
| 35.5 | Executar validação de segurança e preparar decisão de piloto | STAGED | Exige evidência futura de arquitetura aprovada e testes de segurança; nenhum piloto/dispositivo real autorizado |

## Exceção direta registrada

Em `2026-12-19T19:46:29-03:00`, o operador autorizou explicitamente uma execução direta excepcional, somente para protótipos sintéticos e sem uso real, dispensando nesta intervenção a exigência de atribuição/dispatch do SCP. Esta exceção não cria registro raiz, tarefa filha, lock, agente atribuído ou estado PROGRESS no sistema operacional; nenhum banco foi escrito.

## Limites ainda vigentes

A validação do TR não decide as questões de sua seção 4. Nenhum dispositivo de participante, capacidade/hardware real, dado real, código arbitrário, serviço persistente, instalador distribuído, conexão de rede ou pagamento foi usado ou implementado. O produto instalável é um alvo desejado, ainda não um artefato. A quota de 1% é exercitada apenas contra valores nominais sintéticos explícitos; valores que exigiriam regra de arredondamento não aprovada são rejeitados. O protótipo não comprova sandbox, segurança ou medição de uso pela rede. `network_use_verified` e UMS pagável permanecem falsos.

## Testes executados nesta intervenção

- FSM: `PYTHONPATH=src python3 -m unittest discover -s tests -v` — 7 testes passaram após o alinhamento de escopo; `py_compile`, demo com JSON parseável e `git diff --check` passaram. Commit/push `cbd3cbc9b005139ce155a18f2d103b6dc478f7f6`, `origin/main` confirmado igual.
- FPM: não foi retestado nem alterado nesta continuação; último estado publicado foi 8 testes em `3c2e694b9e9d4f89361791d7aa2e5c3eead8d0f4`.
- Demos FSM geram bytes sintéticos; nenhuma leitura de hardware/arquivos do host ou chamada de rede foi introduzida.


## Checkpoint documental — U35.2a (2026-12-19 20:04 -03)

- Proposta neutra a plataformas e matriz de gates registradas em [`ARCHITECTURE-NEUTRAL-PROPOSAL.md`](./ARCHITECTURE-NEUTRAL-PROPOSAL.md); decomposição candidata em [`WORK-DECOMPOSITION-PROPOSAL.md`](./WORK-DECOMPOSITION-PROPOSAL.md).
- Ambos são documentos de proposta no Git, **não** Blueprint, ACTION_PLAN oficial, decisão do responsável ou autorização operacional. A raiz e o Blueprint MISSION_0035 permanecem não localizados; nenhuma escrita Supabase/dispatch foi feita.
- 35.2 permanece PARTIAL; 35.1 PARTIAL; 35.3–35.4 PARTIAL; 35.5 STAGED. G1–G9 e respostas humanas permanecem pendentes conforme a matriz.
- **Nota histórica daquele checkpoint:** a próxima unidade então proposta era U35.3a; ela e U35.4a foram posteriormente executadas e registradas abaixo, cada uma com OR/checkpoint próprio. O ponto de parada atual é o gate humano/Blueprint descrito no handoff final.


## Checkpoint documental — U35.4a (2026-12-19 20:10 -03)

- No FPM, `voluntary_windows=(None,)` era aceita na construção e falhava depois com `AttributeError` quando uma tarefa sintética precisava da parcela extra. A coleção agora exige tupla de `AvailabilityWindow`; lista, `None` ou membro inválido são rejeitados antecipadamente com `ValueError`.
- Commit independente `meshwave65/fpm`: `3c2e694b9e9d4f89361791d7aa2e5c3eead8d0f4`, publicado e sincronizado. O conjunto de testes passou com 8 testes; `py_compile`, demo/JSON e `git diff --check` passaram. Fronteiras/PROGRESS/HANDOFF/OR-0006 registram evidência adicional; 35.4 permanece PARTIAL.
- U35.3a também está publicado: 10 testes FSM no commit `b22b82b114e9e12b3bf5fc2095581c9fbc32ed68`. Este histórico não conclui 35.3 ou 35.4 como módulos de produção.
- Próximo gate: decisões humanas e registro/Blueprint/ACTION_PLAN oficial conforme fluxo SCP. 35.1/35.2/35.3/35.4 seguem PARTIAL; 35.5 STAGED. Nenhuma outra unidade segura está definida na decomposição atual sem avançar para segurança/plataforma/uso real bloqueados.

## Atualização de estado e parâmetros de continuidade — 2026-12-20

U35.3a foi concluída/publicada no FSM (`b22b82b114e9e12b3bf5fc2095581c9fbc32ed68`, 10 testes) e U35.4a no FPM (`3c2e694b9e9d4f89361791d7aa2e5c3eead8d0f4`, 8 testes). A unidade seguinte não havia sido iniciada no encerramento da tarefa anterior. A decomposição v0.2 propõe execução de uma unidade por vez e autoavanço imediato após artefato, aceite, testes, commit/push, checkpoint e OR estarem publicados. Créditos permanecem não estimáveis (`null`); não assumir teto nem saldo como custo.

Isto não cria ACTION_PLAN/runtime SCP, nem altera estado oficial: 35.1–35.4 continuam PARTIAL e 35.5 STAGED. U35.2c (folha de decisão G1–G9) é a próxima unidade documental candidata; decisões de raiz, Blueprint, plataforma e demais gates permanecem pendentes. Ver `WORK-DECOMPOSITION-PROPOSAL.md` v0.2, `HANDOFF.md` e OR-20261220-0001.


## Checkpoint documental — U35.2c: folha de decisão G1–G9 (2026-12-20)

A folha [`DECISION-WORKSHEET-G1-G9.md`](./DECISION-WORKSHEET-G1-G9.md) reúne para cada gate a pergunta, a evidência necessária e campos de resposta, referência, responsável e data. Nenhum campo foi respondido; todos os nove gates permanecem PENDENTE. A unidade não decide plataforma, política, base do 1%, segurança, retenção, medição/UMS ou governança.

OR-20261220-0002 registra esta unidade como SUBMITTED/PENDING e PROPOSED. 35.1–35.4 permanecem PARTIAL e 35.5 STAGED. G35.2b permanece bloqueada pelas pré-condições formais e decisões pendentes. Nenhum ACTION_PLAN oficial, estado operacional, lock, atribuição ou dispatch foi criado.

## Continuação — reconciliação após U35.2c (2026-12-20 08:52 -03)

O clone SCP foi fast-forwarded após inspeção de quatro commits publicados por outra instância, até `505e28dd22a4f1d9a8f18ee4dc38e27f4c90f047`. A folha U35.2c e OR-20261220-0002 já estavam completos no remoto. Todos os gates G1–G9 seguem PENDENTE; 35.1–35.4 seguem PARTIAL e 35.5 STAGED.

Não foi iniciada unidade oficial: G35.2b requer raiz/TR/Blueprint/ACTION_PLAN no fluxo oficial e decisões do responsável. A ausência de raiz/dispatch não foi consultada ao vivo no Supabase nesta data. Ver checkpoint final no HANDOFF e OR-20261220-0003.

## Checkpoint — U35.2d e U35.3b, FSM e revisão de reuso (2026-12-20 09:08 -03)

- U35.3b atualizou somente o repositório FSM: quota sintética sobre `synthetic_nominal_capacity_bytes`; removidos parcela voluntária, horários, pausa e exclusão; inventário somente de identificador sintético/tamanho, sem caminho do host. O código não implementa agente real, dashboard, isolamento do SO, telemetria, serviço ou instalador.
- Evidência FSM: 7 testes aprovados, `py_compile`, demo/JSON e `git diff --check`; commit publicado `cbd3cbc9b005139ce155a18f2d103b6dc478f7f6` idêntico a `origin/main`; árvore limpa.
- U35.2d registrou revisão de plataformas e open source. `hostd` é candidato de desktop para avaliação, não base aprovada; iPhone always-on é restrição material. Relatório e referências em [`PLATFORM-AND-OSS-OPTIONS-2026-12-20.md`](./PLATFORM-AND-OSS-OPTIONS-2026-12-20.md).
- Decisões humanas continuam parciais: alvos solicitados são Android/iPhone/Linux/Windows; papel de iPhone, versões, segurança, consentimento e arredondamento pendentes. G1–G9 continuam PENDENTE; 35.1–35.4 PARTIAL; 35.5 STAGED.
- Nenhuma alteração FPM, instalação, pacote, piloto, hardware/dado real, consulta/escrita Supabase, tarefa, lock, estado SCP ou dispatch. O responsável fará a próxima retomada; não criar sucessora nem agendamento.
- OR: OR-20261220-0003, `SUBMITTED/PENDING`, `PROPOSED`.
