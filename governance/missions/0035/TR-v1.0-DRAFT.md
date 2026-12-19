**info.sevenrock.com.br | referência: 2026-12-19 18:20 -03:00**

# Termo de Referência — MISSION_0035

**Versão:** 1.0 (rascunho)  
**Estado:** AWAITING_HUMAN_VALIDATION  
**Missão:** FSM e FPM da NECO Network Ecosystem  
**Repositórios:** `meshwave65/fsm` e `meshwave65/fpm`

## 1. Resultado esperado

Definir e desenvolver, em repositórios separados, versões iniciais do FSM e do FPM que permitam aos participantes oferecer recursos à NECO Network Ecosystem de forma explícita, mensurável e isolada. O resultado inicial deve ser um protótipo de referência não produtivo; não deve instalar um serviço operacional nem utilizar dados ou recursos reais de participantes antes dos gates de segurança.

## 2. Requisitos funcionais

- Representar separadamente a contribuição compulsória de 1% e a parcela voluntária adicional.
- Permitir que o participante configure a parcela adicional e os horários de disponibilidade, e a suspenda ou revogue.
- Distinguir capacidade anunciada de utilização efetivamente verificada pela rede.
- Registrar evidência de uso da capacidade adicional como pré-requisito para eventual remuneração em UMS.
- No FSM, limitar o armazenamento a uma área de rede isolada, sem acesso aos arquivos pessoais do participante.
- No FPM, executar somente tarefas autenticadas e autorizadas numa sandbox de mínimo privilégio, com limites explícitos.
- Informar uso de recursos e permitir pausa segura, desligamento e desinstalação.

## 3. Requisitos de segurança, privacidade e operação

- Modelar ameaças, fronteiras de confiança, dados coletados, retenção e exclusão antes de processar dados reais.
- Usar isolamento suportado pelo sistema operacional-alvo; documentar diferenças entre desktop e mobile.
- Definir cotas e proteções para CPU, memória, armazenamento, duração, rede, temperatura, energia/bateria e concorrência.
- Usar criptografia em trânsito e repouso quando aplicável, integridade de dados, autenticação, autorização, logs auditáveis com minimização de dados e atualizações verificáveis.
- Proibir execução privilegiada, acesso a arquivos pessoais e código arbitrário não validado.
- O modo de contribuição compulsória precisa ser transparente, observável e consistente com consentimento informado, legislação e regras de plataforma. Iniciar/instalar qualquer agente executável em dispositivos reais requer aprovação explícita do operador e do participante.

## 4. Decisões pendentes — bloqueiam o agente instalável

1. Plataformas da primeira versão (por exemplo, sistemas de desktop e plataformas móveis específicas).
2. Denominador e método de cálculo dos 1% para armazenamento e processamento.
3. Se e como a contribuição compulsória será executada em estados de indisponibilidade, economia de energia, bateria baixa ou ausência de conectividade.
4. Capacidades máximas e políticas de proteção térmica, de energia, rede e latência.
5. Modelo de autenticação, distribuição e validação das tarefas, fronteira de confiança e requisitos de conformidade por plataforma.
6. Regra de medição verificável, tarifas, arredondamento, periodicidade, liquidação e tratamento de falhas para UMS; o pagamento não faz parte do protótipo até aprovação separada.
7. Dados permitidos, retenção, localização, exclusão e política de incidentes.

## 5. Etapas e critérios de aceite

- **Etapa A — especificação:** resolver as decisões pendentes e aprovar modelo de ameaça, arquitetura de sandbox e critérios de medição.
- **Etapa B — FSM protótipo:** demonstrar com dados sintéticos a cota compulsória e a opção extra agendada, armazenamento isolado, integridade, medição de uso, pausa e revogação.
- **Etapa C — FPM protótipo:** demonstrar com tarefa determinística e não privilegiada a cota compulsória e a opção extra agendada, isolamento, limites de recursos, resultado auditável e interrupção segura.
- **Etapa D — validação:** executar testes de isolamento, autorização, limites, restauração/exclusão, falhas e consumo; revisar documentação e preparar recomendações para piloto.

Aceite: cada etapa deve ter evidências reproduzíveis; a medição deve diferenciar capacidade disponível de capacidade efetivamente utilizada; falhas devem fechar em modo seguro; nenhuma integração de pagamento ou implantação em dispositivos reais ocorre sem autorização específica.

## 6. Limites do rascunho

Este TR registra os requisitos fornecidos, mas não define por conta própria a base de cálculo nem os detalhes econômicos de UMS. A criação dos repositórios e desta missão não autoriza acesso a dispositivos, consumo de recursos de participantes, execução de código de terceiros, distribuição pública de instaladores ou pagamentos. O TR aguarda validação humana antes do despacho de tarefas de implementação.
