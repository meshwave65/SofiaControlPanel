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
| Plataformas desktop/mobile e APIs de isolamento do SO | Alvos desejados: Android, iPhone, Linux e Windows; versões, papel do iPhone, mecanismos e comprovação de isolamento seguem pendentes |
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

## Atualização sintética — FSM v1 (2026-12-20)

O commit FSM `cbd3cbc9b005139ce155a18f2d103b6dc478f7f6` alinhou o protótipo às decisões recentes: quota sintética de 1% sobre capacidade nominal sintética explicitamente informada; nenhuma quota voluntária, agenda, pausa ou exclusão; inventário de somente identificadores sintéticos/tamanhos, sem caminhos do host. O código continuou sem ler hardware, espaço livre, arquivos externos ou metadados reais.

Validação repetida: 7 testes passaram; `py_compile`, demo com saída JSON parseável e `git diff --check` passaram. A diferença de contagem (10 testes no commit anterior, 7 no novo) reflete a remoção de testes e funcionalidades voluntárias que não pertencem ao escopo FSM v1. Isto não é regressão na implementação de funcionalidades de produto porque o protótipo permanece sintético e as funções removidas estavam fora do escopo atual declarado.

O inventário sintético não comprova que uma aplicação real só verá os seus próprios dados, nem que os 99% privados são inacessíveis. Não há sandbox de SO, serviço, dashboard, nó de rede, instalador ou validação de segurança. Nenhuma alteração foi feita no FPM nesta etapa.
