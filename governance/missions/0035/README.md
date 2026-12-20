**info.sevenrock.com.br | referência: 2026-12-19 18:20 -03:00**

# MISSION_0035 — FSM e FPM da NECO Network Ecosystem

**Versão do documento:** 1.0  
**Estado documental:** TR v1.0 VALIDATED; início dos protótipos de referência autorizado dentro do escopo não produtivo
**Estado operacional SCP:** sem registro raiz confirmado; não despachada
**Origem:** solicitação do operador nesta conversa, em 2026-12-19  
**TR vigente:** [TR-v1.0-VALIDATED.md](./TR-v1.0-VALIDATED.md)
**Rascunho histórico:** [TR-v1.0-DRAFT.md](./TR-v1.0-DRAFT.md)
**Solicitação original:** [ORIGINAL_REQUEST.md](./ORIGINAL_REQUEST.md)  
**Quadro de trabalho:** [TASKS.md](./TASKS.md)  
**Progresso:** [PROGRESS.md](./PROGRESS.md)  
**Repositórios:** [FSM](https://github.com/meshwave65/fsm) · [FPM](https://github.com/meshwave65/fpm)

## Objetivo

Definir e construir versões iniciais do **FSM (Federated Storage Module)** e do **FPM (Federated Processing Module)** como módulos independentes, instaláveis em computadores e, conforme as capacidades e limites de cada plataforma, em telefones. Os módulos devem permitir que participantes conhecidos na solicitação como “necowalkers” contribuam com armazenamento e processamento à NECO Network Ecosystem, dentro de áreas isoladas no equipamento.

## Requisitos confirmados pelo operador

1. Há uma contribuição **compulsória de 1%** da capacidade de armazenamento e de processamento para a rede.
2. O participante pode disponibilizar recursos adicionais voluntariamente e definir os horários de disponibilidade dessa parcela extra.
3. A remuneração em **UMS** aplica-se à parcela adicional quando a rede efetivamente a utilizar; utilização, medição, elegibilidade e liquidação devem ser registradas e especificadas antes de implementar pagamentos.
4. FSM e FPM devem manter repositórios GitHub independentes.
5. O projeto deve ser registrado como missão no Sofia Control Panel (SCP).

A base precisa de cálculo do 1% (por exemplo, capacidade nominal, capacidade utilizável ou parcela explicitamente cedida) ainda requer definição. Não presumir que a regra de 1% limita a contribuição voluntária: a parcela adicional é configurável pelo participante.

## Princípios de segurança e privacidade

- Isolar dados e tarefas de rede de arquivos, credenciais e processos pessoais do participante.
- Aplicar mínimo privilégio, limites auditáveis de recursos, criptografia e verificação de integridade.
- Usar APIs de sandbox suportadas por cada sistema operacional; não presumir um contêiner portátil idêntico em telefone e computador.
- Tornar explícitos a contribuição compulsória, a disponibilidade voluntária e qualquer medição de uso; oferecer pausa e revogação da parcela voluntária.
- Não executar código arbitrário, acessar dados pessoais, habilitar pagamento real ou iniciar serviços persistentes sem uma especificação aprovada e testes de segurança.

## Escopo inicial

A missão deve especificar um MVP seguro para os dois módulos, documentar plataformas-alvo, limites, área isolada, telemetria mínima e interface de consentimento. O primeiro protótipo deverá ser não produtivo e utilizar dados sintéticos. Não instalar nem consumir recursos em dispositivos de participantes nesta etapa documental.

## Gate para início de implementação

O operador validou explicitamente o TR v1.0 em `2026-12-19T18:55:34-03:00` e autorizou iniciar a implementação. Essa autorização cobre protótipos de referência não produtivos com dados sintéticos, conforme o TR vigente. As decisões sobre plataformas, base de cálculo do 1%, limites, segurança/retenção e medição/UMS continuam abertas e bloqueiam agentes instaláveis, uso de dispositivos ou recursos reais, dados reais, serviços persistentes, distribuição de instaladores e pagamentos. A aprovação foi registrada em Git; não há ainda registro raiz confirmado no Supabase nem despacho pelo SCP.

## Critérios de aceite da missão

- Requisitos de contribuição compulsória e voluntária representados sem ambiguidade nos dois módulos.
- FSM e FPM com repositórios independentes, documentados e versionados.
- Arquitetura de isolamento específica às plataformas aprovadas e testes de segurança definidos antes da execução em dispositivos reais.
- Nenhum recurso extra remunerado sem evidência de utilização pela rede e regra de liquidação aprovada.


## Protótipos de referência — atualização 2026-12-19

Após autorização direta excepcional do operador em `2026-12-19T19:46:29-03:00`, foram iniciados protótipos locais com dados sintéticos somente. FSM e FPM têm código e testes em repositórios independentes; os resultados são PARTIAL, não instaláveis e não validados como controles de segurança. Esta autorização dispensou a atribuição/dispatch SCP apenas para esta intervenção e não criou registro operacional. Detalhes, critérios pendentes e provas estão em [`TASKS.md`](./TASKS.md), [`PROGRESS.md`](./PROGRESS.md), [`HANDOFF.md`](./HANDOFF.md), [`PROTOTYPE-SYNTHETIC-BOUNDARIES.md`](./PROTOTYPE-SYNTHETIC-BOUNDARIES.md) e [`OR-20261219-0003.md`](../../operational_reports/OR-20261219-0003.md).


## Atualização de escopo — FSM v1 (2026-12-20; FSM-only)

A decisão mais recente do responsável para FSM substitui o escopo anterior de armazenamento voluntário: oferecer à rede **1% da capacidade nominal**, sem parcela voluntária adicional nem horários. A visão futura é um dashboard por nó com online/offline, percentual de tempo ativo e inventário somente da área da rede; sem gerenciamento de arquivos na primeira versão. Esta atualização não altera o FPM.

O produto desejado é instalável em Android, iPhone, Linux e Windows. As versões mínimas, arquitetura, isolamento comprovável e função do iPhone permanecem pendentes; as fontes indicam que não se deve prometer um nó iPhone continuamente ativo. Foi registrada uma revisão de opções abertas antes de desenvolver do zero. O `hostd` da Sia é o candidato desktop mais próximo para avaliação, mas requer análise de compatibilidade e licença e não é adaptação aprovada nem substituto direto. Ver [`FSM-V1-SCOPE-DECISIONS-2026-12-20.md`](./FSM-V1-SCOPE-DECISIONS-2026-12-20.md) e [`PLATFORM-AND-OSS-OPTIONS-2026-12-20.md`](./PLATFORM-AND-OSS-OPTIONS-2026-12-20.md).

O protótipo FSM atualizado em `cbd3cbc9b005139ce155a18f2d103b6dc478f7f6` é somente sintético (7 testes); não há instalador, serviço, dashboard, sandbox de SO ou validação de segurança. Não ocorreu instalação em aparelho, uso real, alteração de FPM, escrita Supabase ou mudança de estado operacional. G1–G9 não foram aprovados; ver folha de decisões e handoff.
