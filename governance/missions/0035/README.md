**info.sevenrock.com.br | referência: 2026-12-19 18:20 -03:00**

# MISSION_0035 — FSM e FPM da NECO Network Ecosystem

**Versão do documento:** 1.0  
**Estado:** STAGED — requisitos iniciais registrados; detalhes técnicos aguardam validação  
**Origem:** solicitação do operador nesta conversa, em 2026-12-19  
**TR:** [TR-v1.0-DRAFT.md](./TR-v1.0-DRAFT.md)  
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

Antes do desenvolvimento de agentes executáveis, validar: (a) sistemas operacionais e plataformas da primeira versão; (b) base de cálculo e mecanismo de aplicação do 1%; (c) limites e política de suspensão para CPU, armazenamento, energia e conectividade; (d) modelo de ameaça e política de retenção; (e) medição auditável de utilização da parcela extra e especificação de remuneração em UMS. A missão permanece STAGED até o operador validar o TR.

## Critérios de aceite da missão

- Requisitos de contribuição compulsória e voluntária representados sem ambiguidade nos dois módulos.
- FSM e FPM com repositórios independentes, documentados e versionados.
- Arquitetura de isolamento específica às plataformas aprovadas e testes de segurança definidos antes da execução em dispositivos reais.
- Nenhum recurso extra remunerado sem evidência de utilização pela rede e regra de liquidação aprovada.
