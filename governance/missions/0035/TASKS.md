**info.sevenrock.com.br | atualizado: 2026-12-19 19:46 -03:00**

# MISSION_0035 — Quadro de trabalho

**Estado geral:** TR v1.0 VALIDATED; protótipos de referência sintéticos iniciados por autorização direta excepcional; registro operacional/dispatch SCP continuam ausentes.
**Modo atual:** implementação local, não produtiva e sintética, autorizada pelo operador nesta intervenção. Não altera status, atribuição ou locks no SCP.

| Etapa | Unidade | Estado | Critério de conclusão / evidência atual |
|---|---|---|---|
| 35.1 | Validar TR v1.0 e resolver decisões pendentes | PARTIAL | TR validado e início sintético autorizado; plataformas, base real do 1%, limites físicos e medição UMS continuam pendentes |
| 35.2 | Definir arquitetura comum de agente, consentimento e sandbox | PARTIAL | Proposta lógica neutra e matriz de gates em [`ARCHITECTURE-NEUTRAL-PROPOSAL.md`](./ARCHITECTURE-NEUTRAL-PROPOSAL.md); não aprovada, não é Blueprint/ACTION_PLAN e não escolhe plataforma, threat model ou sandbox de produção |
| 35.3 | Implementar protótipo FSM com dados sintéticos | PARTIAL | Simulador e 10 testes locais passam; validação de tipo da configuração de janela voluntária incluída; capacidade sintética, uso separado, integridade, pausa e revogação; não é sandbox de SO |
| 35.4 | Implementar protótipo FPM com tarefa determinística | PARTIAL | Simulador e 8 testes locais passam; validação de tipo da configuração de janela voluntária incluída; tarefa aritmética fixa e unidades sintéticas; sem enforcement físico |
| 35.5 | Executar validação de segurança e preparar decisão de piloto | STAGED | Exige evidência futura de arquitetura aprovada e testes de segurança; nenhum piloto/dispositivo real autorizado |

## Exceção direta registrada

Em `2026-12-19T19:46:29-03:00`, o operador autorizou explicitamente uma execução direta excepcional, somente para protótipos sintéticos e sem uso real, dispensando nesta intervenção a exigência de atribuição/dispatch do SCP. Esta exceção não cria registro raiz, tarefa filha, lock, agente atribuído ou estado PROGRESS no sistema operacional; nenhum banco foi escrito.

## Limites ainda vigentes

A validação do TR não decide as questões de sua seção 4. Nenhum dispositivo de participante, capacidade/hardware real, dado real, código arbitrário, serviço persistente, distribuição de instalador, conexão de rede ou pagamento foi usado ou implementado. A quota de 1% é exercitada apenas contra valores sintéticos explícitos; valores que exigiriam regra de arredondamento não aprovada são rejeitados. O protótipo não comprova sandbox, segurança ou medição de uso pela rede. `network_use_verified` e UMS pagável permanecem falsos.

## Testes executados nesta intervenção

- FSM: `PYTHONPATH=src python3 -m unittest discover -s tests -v` — 9 testes passaram; `py_compile` passou.
- FPM: `PYTHONPATH=src python3 -m unittest discover -s tests -v` — 7 testes passaram; `py_compile` passou.
- Demos locais usam exclusivamente bytes/números gerados sinteticamente; a revisão final de código e sincronização GitHub deve ser registrada no OR desta intervenção.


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
