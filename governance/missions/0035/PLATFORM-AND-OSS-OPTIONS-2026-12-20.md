# FSM v1 — viabilidade por sistema operacional e opções open source

**Data da revisão:** 2026-12-20 09:04 -03:00
**Escopo:** avaliar o pedido de instalação em Android, iPhone, Linux e Windows, e identificar software aberto que possa ser adaptado ao FSM.
**Estado:** revisão técnica informativa; não é decisão final de arquitetura, aprovação de segurança, Blueprint, ACTION_PLAN ou autorização de instalação em dispositivo.

Um único agente com execução contínua e comportamento idêntico nos quatro sistemas não é uma base realista para o FSM v1. A recomendação técnica é compartilhar protocolo, modelo de dados e regras de quota, com adaptadores e pacotes próprios por sistema. No iPhone, a execução em segundo plano impede prometer um nó de armazenamento continuamente online em uma aplicação comum; esse ponto precisa de decisão de produto antes de implementar essa plataforma.

## Restrições por plataforma

| Sistema | Armazenamento/isolamento disponível | Execução em segundo plano | Consequência para FSM v1 |
|---|---|---|---|
| Android | O armazenamento específico do app oferece diretórios próprios; o armazenamento com escopo limita o acesso externo. | Um serviço em primeiro plano exibe notificação persistente e deve corresponder a trabalho perceptível para a pessoa. | Um nó Android pode usar diretório app-specific e serviço nativo visível. Permissões, tipo de serviço, consumo e versões Android ainda precisam ser definidos. [1] [2] |
| iOS/iPhone | Os arquivos do app ficam em containers da sandbox; o acesso a outras áreas é limitado. | Tarefas agendadas são lançadas conforme decisão do sistema. Tarefas contínuas longas começam em resposta a ação da pessoa e podem continuar após o app ir para background. | Um nó always-on não pode ser prometido para um app comum. iPhone pode ser cliente de dashboard; participação como nó exigiria disponibilidade limitada e iniciada pelo usuário, se aceita pelo responsável. [3] [4] |
| Linux | Serviços `systemd` podem ter usuário dedicado, filesystem em leitura restrita e diretórios explicitamente graváveis. | `systemd` supervisiona processos de serviço. | Viável como daemon instalado com pasta de rede dedicada e configuração de confinamento; as regras de permissão e o pacote precisam ser implementados e testados por distribuição. [5] [6] |
| Windows | Serviços são registrados e controlados pelo Service Control Manager; arquivos e diretórios podem receber ACLs específicas. | O mecanismo Windows Service atende processos long-running; autostart mantém o serviço desde o boot. | Viável como serviço nativo com conta de privilégio mínimo e ACL para diretório dedicado; exige instalador e testes Windows próprios. [7] [8] |

As quatro plataformas permitem compartilhar regras de negócio sem exigir que compartilhem a mesma forma de executar serviços ou acessar arquivos. A recomendação é um núcleo portátil com interfaces explícitas para quota, armazenamento, identidade e telemetria, atrás de adaptadores nativos. Isso é uma recomendação de arquitetura, não uma plataforma já escolhida.

## Candidatos open source

| Projeto | O que já oferece | Aderência ao FSM | Decisão provisória |
|---|---|---|---|
| **Sia `hostd`** | Nó provedor de armazenamento, dashboard e API; repositório com licença MIT. A distribuição oficial lista Linux, Docker, macOS e Windows. [9] [10] | É o candidato verificado mais próximo para avaliar em Linux/Windows. Contudo, a operação depende de blockchain, contratos, collateral em Siacoin, portas acessíveis e alta disponibilidade. O projeto espera host online 24/7 e penaliza indisponibilidade ou perda de dados. A capacidade não é calculada como 1% da capacidade nominal. [9] [10] [11] | Fazer uma revisão de arquitetura/licença antes de adaptar. Pode servir como referência ou base de integração desktop; não é componente plug-and-play para o FSM atual. O app móvel da Sia permite ao usuário consumir armazenamento, não transforma `hostd` em nó host iOS/Android. [13] |
| **Storj Storage Node** | Nó aberto de armazenamento distribuído; o projeto Storj no GitHub usa licença AGPL-3.0. A configuração envolve identidade, autorização, conectividade/port forwarding e uso de armazenamento e banda; operadores são remunerados pelo uso da rede. [14] [15] | Próximo ao conceito de host desktop, mas o fluxo de identidade, protocolo, remuneração e operação é diferente do contrato FSM v1. As fontes consultadas não documentam um nó Android/iOS oficial. | Candidato para benchmark técnico de desktop, sujeito a revisão de licença AGPL e de acoplamento ao ecossistema Storj. Não assumir que seus controles de armazenamento equivalem ao isolamento de 99% exigido pelo FSM. |
| **IPFS Kubo** | Nó P2P com daemon, API RPC, WebUI e binários oficiais para Windows, macOS, Linux, FreeBSD e OpenBSD. A documentação de instalação consultada não basta para concluir como seus limites de espaço podem ser aplicados. [16] | Reaproveitável como camada de conteúdo/endereçamento P2P, mas não implementa o contrato de provedor FSM, reserva automática de 1% nominal, telemetria por dispositivo ou o dashboard de operação descrito. | Avaliar somente como componente de rede/conteúdo, não como solução FSM pronta. Não foi verificado suporte oficial móvel na documentação de instalação consultada. |
| **Syncthing** | Aplicação aberta que sincroniza arquivos entre dispositivos quando eles estão online ao mesmo tempo. [17] | Sincronização de pastas não equivale a reserva de armazenamento para uma rede com quota fixa. A equipe do projeto declara não planejar suporte oficial a iOS devido a restrições de execução em background; a FAQ cita apps de terceiros. [17] | Não é candidato principal para o nó FSM. Seu uso seria mais apropriado para sincronização de diretórios, que não é o escopo v1. |

## Recomendação de reaproveitamento

Não é necessário assumir que todo o subsistema P2P deve ser desenvolvido do zero. O `hostd` é o candidato a examinar primeiro para Linux/Windows porque já é um nó host com painel e API, mas a compatibilidade funcional e de segurança ainda não foi demonstrada. Storj oferece outra referência de operador desktop, com obrigações de licença AGPL e dependência do ecossistema Storj. Kubo pode ser considerado como biblioteca/serviço P2P se o FSM precisar de endereçamento de conteúdo, mas não substitui as regras de quota, identidade, isolamento e monitoramento. [9] [10] [14] [15] [16]

Nenhum dos quatro projetos verificados implementa conjuntamente: 1% da capacidade nominal de cada dispositivo, sem parcela voluntária ou agenda; segregação comprovada dos demais 99%; inventário que exponha somente nomes/identificadores da área da rede; status e uptime por nó; e os quatro alvos solicitados incluindo iPhone como nó. Portanto, reaproveitar componentes pode reduzir trabalho, mas adaptar um nó completo não elimina a especificação nem a validação de segurança do FSM.

## Limites e próximo bloqueio

O pedido do responsável fixa Android, iPhone, Linux e Windows como alvos desejados e autoriza buscar/adaptar software aberto. Não define versões mínimas nem esclarece se o iPhone precisa armazenar dados como nó ou apenas exibir o dashboard. A fonte nominal da capacidade, o arredondamento da quota, consentimento/desativação, identidade, retenção, métricas de uptime e threat model também continuam pendentes.

Nenhum projeto externo foi clonado, compilado, executado, integrado ou licenciado para distribuição nesta revisão. Não houve instalação em aparelho, distribuição, acesso a dados ou arquivos reais, teste de isolamento, alteração do FPM ou operação Supabase. O protótipo FSM local segue sintético e não é instalável.

## Referências

[1]: https://developer.android.com/develop/background-work/services/fgs "Foreground services overview"
[2]: https://developer.android.com/training/data-storage "Data and file storage overview"
[3]: https://developer.apple.com/documentation/backgroundtasks/performing-long-running-tasks-on-ios-and-ipados "Performing long-running tasks on iOS and iPadOS"
[4]: https://developer.apple.com/library/archive/documentation/FileManagement/Conceptual/FileSystemProgrammingGuide/FileSystemOverview/FileSystemOverview.html "File System Basics"
[5]: https://www.freedesktop.org/software/systemd/man/latest/systemd.service.html "systemd.service"
[6]: https://www.freedesktop.org/software/systemd/man/latest/systemd.exec.html "systemd.exec"
[7]: https://learn.microsoft.com/en-us/windows/win32/services/about-services "About Services"
[8]: https://learn.microsoft.com/en-us/windows/win32/fileio/file-security-and-access-rights "File security and access rights"
[9]: https://sia.tech/provide-storage "Provide storage"
[10]: https://github.com/SiaFoundation/hostd "SiaFoundation hostd repository"
[11]: https://docs.sia.tech/provide-storage/about-hosting-on-sia "About hosting on Sia"
[13]: https://sia.tech/blog/the-state-of-sia-may-2026 "The State of Sia, May 2026"
[14]: https://storj.io/node "Storj Node Quickstart"
[15]: https://github.com/storj/storj "Storj V3 Network repository"
[16]: https://docs.ipfs.tech/install/command-line/ "Install IPFS Kubo"
[17]: https://docs.syncthing.net/users/faq.html "Syncthing FAQ"
