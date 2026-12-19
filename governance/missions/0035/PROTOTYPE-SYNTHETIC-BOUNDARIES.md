# MISSION_0035 — Fronteiras dos protótipos sintéticos

**Data:** 2026-12-19. **TR:** v1.0 VALIDATED. **Autorização desta intervenção:** execução direta excepcional aprovada pelo operador em `2026-12-19T19:46:29-03:00`, limitada a protótipos sintéticos e sem uso real. Não houve registro/dispatch SCP ou escrita operacional no Supabase.

## Escopo implementado

FSM: gera deterministicamente bytes sintéticos, grava apenas no diretório temporário descartável do processo, limita a quota lógica por camada, agenda o uso voluntário numa janela simples UTC, permite verificação SHA-256, pausa, retomada e revogação do extra. O valor compulsório é 1% de uma capacidade sintética fornecida explicitamente; configurações sem resultado inteiro são recusadas.

FPM: executa uma soma aritmética determinística embutida sobre inteiros sintéticos derivados de uma semente, sem avaliar código, plugins ou comandos fornecidos. O orçamento de trabalho é uma contagem máxima de unidades por tarefa, não uma quota física. A capacidade compulsória sintética, o extra anunciado e a utilização efetiva são expostos separadamente; agenda UTC, pausa e revogação são exercitáveis.

Os dois repositórios continuam separados. Cada um tem testes de unidade e demo local em `meshwave65/fsm` e `meshwave65/fpm`. Os testes e demos não chamam APIs, não abrem arquivos de participantes e não geram transações.

## Modelo de ameaça limitado

Esta intervenção considera apenas erros de entrada e estado dentro do simulador. O código restringe IDs, capacidades, quantidades, hora UTC e semente; limita o trabalho aritmético; usa fixtures geradas localmente; testa quota, integridade/determinismo, horários, pausa e revogação. O FPM contém uma única operação implementada no código. O FSM grava dados gerados no diretório temporário e os remove no encerramento normal do contexto.

**Não é um modelo de ameaça completo nem aprovação de arquitetura.** Não foram examinados adversários no host, kernel, cadeia de suprimentos, rede, autenticação, gestão de chaves, tenant isolation, processos concorrentes, resistência a negação de serviço ou recuperação após encerramento abrupto. O diretório temporário não é boundary de segurança; a remoção normal não é apagamento seguro.

## Fora do escopo e bloqueadores

| Tema | Estado |
|---|---|
| Plataformas desktop/mobile e APIs de isolamento do SO | Não escolhidas; bloqueiam arquitetura específica e agente instalável |
| Denominador e política de arredondamento reais do 1% | Não definidos; simulador usa somente valores sintéticos divisíveis por 100 |
| Cotas reais de CPU, memória, duração, rede, energia, bateria, temperatura e concorrência | Não implementadas nem testadas |
| Consentimento, identidade, autenticação e autorização de tarefas | Não implementados |
| Dados reais, acesso a arquivos/dispositivos de participantes, rede e serviço persistente | Não usados nem autorizados |
| Criptografia, retenção, exclusão segura, incidentes e atualização verificável | Não implementados |
| Medição assinada/verificável de uso real pela rede e liquidação UMS | Não implementadas; `network_use_verified=false`, `ums_payable=false` |
| Instalação, distribuição, piloto e pagamentos | Não realizados; exigem decisões e autorização específicas |

## Verificações desta intervenção

Revisão estática independente de cada repositório, ajustes de validação de tipos/horário, testes locais, compilação sintática e execução das demos. Resultado final: FSM 9 testes aprovados; FPM 7 testes aprovados. Isso valida o comportamento interno desses simuladores apenas, não segurança operacional ou aceitação do piloto.

## Atualização de verificação sintética — U35.3a (2026-12-19)

Na revisão delimitada do FSM, uma configuração `voluntary_windows=(None,)` era aceita pelo construtor e falhava somente no armazenamento voluntário com `AttributeError`. A configuração agora é validada antecipadamente como tupla de `AvailabilityWindow`; lista, `None` ou membro inválido resultam em `ValueError` antes de iniciar o simulador. O teste adiciona esses três casos negativos.

Resultado atual no commit FSM `b22b82b114e9e12b3bf5fc2095581c9fbc32ed68`: 10 testes locais passam; `py_compile`, demo sintética e `git diff --check` também passaram. A referência anterior a 9 testes acima descreve o checkpoint de OR-20261219-0003 e permanece como histórico. Esta correção aumenta validação de entrada no simulador; não aumenta garantias de isolamento, segurança, quotas físicas, consentimento ou operação real.


## Atualização de verificação sintética — U35.4a (2026-12-19)

No FPM, a configuração `voluntary_windows=(None,)` era aceita e causava `AttributeError` apenas durante a execução de uma tarefa sintética com unidades voluntárias. O construtor agora exige tupla de `AvailabilityWindow`; entradas lista, `None` ou com membro malformado falham com `ValueError` antes de qualquer processamento. Testes negativos cobrem esses formatos.

Resultado atual no commit FPM `3c2e694b9e9d4f89361791d7aa2e5c3eead8d0f4`: 8 testes passam; compilação sintática, demo sintética/JSON e `git diff --check` passaram. O estado atual é FSM 10 testes (commit `b22b82b114e9e12b3bf5fc2095581c9fbc32ed68`) e FPM 8 testes. As contagens anteriores de FSM 9/FPM 7 permanecem evidência histórica do OR-20261219-0003. Estas verificações avaliam somente entradas/comportamento interno dos simuladores; não implementam nem validam sandbox, cotas físicas, consentimento, autenticação, retenção, medição pela rede, UMS ou operação em dispositivos.
