# MISSION_0035 — Decisões de escopo para FSM v1

**Data da decisão registrada:** 2026-12-20 08:57 -03
**Origem:** esclarecimento explícito do responsável nesta conversa
**Estado:** requisitos de escopo para FSM v1; não é Blueprint, ACTION_PLAN, aprovação de arquitetura de segurança, autorização de instalação ou mudança de estado operacional SCP.

## Decisões explícitas do responsável

1. O FSM v1 será rudimentar e oferecerá à rede somente **1% da capacidade nominal de armazenamento** do dispositivo; a base não é o espaço atualmente disponível/livre.
2. FSM v1 **não oferecerá capacidade voluntária adicional**, escolha de quantidade maior nem horários/janelas de disponibilidade.
3. A visão de dashboard pretendida é por dispositivo/nó: status online/offline, percentual de tempo ativo e indicação/listagem dos arquivos armazenados **na área da rede/sandbox**, nunca os arquivos da área privada restante (os outros 99%).
4. A primeira versão não terá funções para gerenciar os arquivos/espaço. O escopo funcional declarado é segregar e monitorar espaço e nó.
5. A prioridade indicada é FSM antes do FPM; esta atualização não altera nem decide o escopo do FPM.

## Interpretação operacional limitada

- Para protótipo sintético, a entrada de capacidade será explicitamente identificada como **capacidade nominal sintética**; não será consultado hardware nem espaço livre. A regra atual de rejeitar valores para os quais 1% não resulte em bytes inteiros permanece até o responsável definir arredondamento/unidade para casos fracionários.
- O inventário demonstrativo poderá listar somente identificadores sintéticos e tamanhos dos objetos gerados pelo próprio processo na pasta temporária do protótipo. Não poderá enumerar, abrir, indexar, alterar ou escrever em diretórios do usuário.
- Online/offline e percentual de tempo ativo são requisitos de dashboard futuro. Nenhuma telemetria real, janela de cálculo, limiar de offline, identificação/autenticação de dispositivo ou UI será implementada por este adendo.
- A lista de objetos é somente leitura. Não implementar upload/download, remoção, escolha de quota, pausa, agenda ou gerenciamento de arquivos como função de produto nesta versão.

## Itens ainda pendentes — não inferir

- Versões mínimas dos alvos solicitados (Android, iPhone/iOS, Linux e Windows), mecanismo de isolamento de SO e comprovação de que os 99% privados permanecem inacessíveis ao agente; no iPhone, ainda falta decidir se será nó de armazenamento limitado ou somente cliente/dashboard.
- Unidade exata/ fonte da capacidade nominal em cada alvo, arredondamento, granularidade mínima de quota, comportamento perante capacidade indisponível e limites físicos.
- Definição de online/offline, período e denominador do percentual ativo, coleta/retention de telemetria, identidade e autenticação de nós, segurança do dashboard e quais metadados/nomes de arquivo serão visíveis.
- Consentimento aplicável à parcela compulsória, controle de desligamento/desinstalação, threat model, retenção/exclusão e resposta a incidentes.
- Registro oficial de missão, TR vinculado, Blueprint e ACTION_PLAN pelo fluxo SCP. Nenhum gate operacional é liberado por este adendo.
- Requisitos de FPM e qualquer decisão sobre UMS/uso remunerável fora do FSM v1.

## Limites de execução desta decisão

Qualquer protótipo decorrente nesta tarefa permanece estritamente local, sintético e não produtivo. Não instalar em dispositivo real, não acessar arquivos reais, não criar serviço persistente, não usar rede/dados/contas de participantes, não efetuar escrita Supabase, não criar/atribuir tarefa operacional, lock ou dispatch. A pasta temporária e o inventário do simulador **não são sandbox de segurança do sistema operacional**, não demonstram isolamento nem apagamento seguro.

## Atualização de alvos e reuso open source — 2026-12-20

6. O responsável deseja um produto funcional instalável em Android, iPhone, Linux e Windows, preferindo solução universal quando viável e módulos específicos por sistema quando necessário. Isso registra alvos desejados, não versões mínimas nem decisão arquitetural.
7. Foi solicitado investigar projetos open source reaproveitáveis antes de desenvolver do zero. A revisão [`PLATFORM-AND-OSS-OPTIONS-2026-12-20.md`](./PLATFORM-AND-OSS-OPTIONS-2026-12-20.md) identifica `hostd` da Sia como candidato desktop mais próximo para avaliação, não adaptação aprovada; `hostd`, Storj, Kubo e Syncthing têm diferenças materiais. Nenhum foi clonado, integrado ou validado como isolamento FSM.
8. Recomendação informativa: comparar/adaptar componentes existentes e considerar núcleo lógico comum com adaptadores nativos. O iPhone não é alvo confiável para nó continuamente online em um app comum. A função iPhone e decisões de segurança permanecem abertas.

O escopo acima é FSM-only. Não altera código, escopo ou situação do FPM. O pedido por instaladores não comprova que exista um produto instalável, não autoriza distribuição/instalação em dispositivos e não libera uso produtivo.
