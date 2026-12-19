**info.sevenrock.com.br | atualizado: 2026-12-19 19:46 -03:00**

# MISSION_0035 — Quadro de trabalho

**Estado geral:** TR v1.0 VALIDATED; protótipos de referência sintéticos iniciados por autorização direta excepcional; registro operacional/dispatch SCP continuam ausentes.
**Modo atual:** implementação local, não produtiva e sintética, autorizada pelo operador nesta intervenção. Não altera status, atribuição ou locks no SCP.

| Etapa | Unidade | Estado | Critério de conclusão / evidência atual |
|---|---|---|---|
| 35.1 | Validar TR v1.0 e resolver decisões pendentes | PARTIAL | TR validado e início sintético autorizado; plataformas, base real do 1%, limites físicos e medição UMS continuam pendentes |
| 35.2 | Definir arquitetura comum de agente, consentimento e sandbox | PARTIAL | Limites comuns do simulador sintético documentados; nenhuma plataforma, arquitetura de SO, threat model ou sandbox de produção foi aprovada |
| 35.3 | Implementar protótipo FSM com dados sintéticos | PARTIAL | Simulador e 9 testes locais passam; capacidade sintética, uso compulsório/voluntário, janela UTC, integridade, pausa e revogação modelados; não é sandbox de SO |
| 35.4 | Implementar protótipo FPM com tarefa determinística | PARTIAL | Simulador e 7 testes locais passam; tarefa aritmética fixa, unidades sintéticas, janela UTC, uso separado, pausa e revogação modelados; sem enforcement físico |
| 35.5 | Executar validação de segurança e preparar decisão de piloto | STAGED | Exige evidência futura de arquitetura aprovada e testes de segurança; nenhum piloto/dispositivo real autorizado |

## Exceção direta registrada

Em `2026-12-19T19:46:29-03:00`, o operador autorizou explicitamente uma execução direta excepcional, somente para protótipos sintéticos e sem uso real, dispensando nesta intervenção a exigência de atribuição/dispatch do SCP. Esta exceção não cria registro raiz, tarefa filha, lock, agente atribuído ou estado PROGRESS no sistema operacional; nenhum banco foi escrito.

## Limites ainda vigentes

A validação do TR não decide as questões de sua seção 4. Nenhum dispositivo de participante, capacidade/hardware real, dado real, código arbitrário, serviço persistente, distribuição de instalador, conexão de rede ou pagamento foi usado ou implementado. A quota de 1% é exercitada apenas contra valores sintéticos explícitos; valores que exigiriam regra de arredondamento não aprovada são rejeitados. O protótipo não comprova sandbox, segurança ou medição de uso pela rede. `network_use_verified` e UMS pagável permanecem falsos.

## Testes executados nesta intervenção

- FSM: `PYTHONPATH=src python3 -m unittest discover -s tests -v` — 9 testes passaram; `py_compile` passou.
- FPM: `PYTHONPATH=src python3 -m unittest discover -s tests -v` — 7 testes passaram; `py_compile` passou.
- Demos locais usam exclusivamente bytes/números gerados sinteticamente; a revisão final de código e sincronização GitHub deve ser registrada no OR desta intervenção.
