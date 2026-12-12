# MISSION_0026 — Avaliação da Stack Ethereum para MeshWave

**Estado:** PROGRESS — TR aprovado, Blueprint READY; WP26.4 concluído documentalmente em 12/12 (matriz consolidada v2.0.0 publicada); WP26.5 pendente  
**Prioridade:** CRÍTICA — nível máximo cadastrado no SCP  
**TR aprovado:** [TR-v0.1.0-APPROVED.md](./TR-v0.1.0-APPROVED.md)  
**Blueprint:** [BLUEPRINT.md](./BLUEPRINT.md)  
**Solicitação original:** [ORIGINAL_REQUEST.md](./ORIGINAL_REQUEST.md)  
**Progresso:** [PROGRESS.md](./PROGRESS.md)  
**Tarefas:** [TASKS.md](./TASKS.md)  
**Índice e ORs:** [OPERATIONAL_INDEX.md](./OPERATIONAL_INDEX.md)

**Tarefa operacional:** SCP-TASK-000027 — o registro consultado no Supabase está PROGRESS em 12/12/2026, sem agente atribuído. Documentos anteriores ainda registram PAUSED/STAGED; divergência documental preservada para reconciliação.

## Objetivo

Determinar, com evidências atuais do ecossistema, se MeshWave deve reaproveitar tecnologias maduras do universo Ethereum — especialmente EVM, Solidity, padrões de contratos, clientes, bibliotecas, carteiras, indexadores e infraestrutura — em vez de desenvolver equivalentes próprios.

A análise abrange MWN, UMS, MW-Ex, ledger, carteiras, blockchain/rede MeshWave e PoUW. O resultado deve recomendar o que adotar, integrar, adaptar, manter próprio, substituir ou não utilizar.

## Tese de trabalho

A hipótese prioritária a testar é uma arquitetura híbrida: reaproveitar uma camada madura de execução programável e seus padrões/ferramentas, preservando as regras econômicas MeshWave e investigando PoUW separadamente. Isso é hipótese de investigação, não decisão arquitetural aprovada.

## Regras de início e escopo

- O TR v0.1.0 foi aprovado explicitamente pelo responsável em 2026-11-16.
- O Blueprint v1.0.0 foi derivado do TR aprovado e está READY.
- A tarefa operacional SCP-TASK-000027 foi criada em prioridade CRÍTICA; o estado atual no banco é PAUSED, divergindo do STAGED anteriormente documentado.
- A missão é de análise e recomendação; não autoriza implementação, POC executável, migração, transação ou deploy.
- Não consumir créditos pagos nem iniciar execução em provedores externos.
- A execução documental atual é manual e usa apenas ferramentas gratuitas.
- Não presumir que documentos antigos ou snapshots reflitam o estado atual; verificar repositórios, commits, deployments e dados atuais estritamente pertinentes.
- Não transformar a investigação em auditoria geral de todos os projetos MeshWave.
- Não designar agente fixo; o SCP deve permitir atribuição conforme elegibilidade e disponibilidade.
- Preservar a diretriz de validar interesse externo antes de investimento em desenvolvimento além do conceito.

## Requisitos MeshWave que não podem ser perdidos

1. UMS é a unidade econômica interna e permanece segregada por carteira.
2. Transferências diretas entre usuários UMS não são permitidas.
3. A conversão entre UMS e MWN ocorre exclusivamente pela MW-Ex, nos dois sentidos conforme regras aprovadas.
4. MWN é a ponte entre a economia interna e o mercado externo.
5. A MW-Ex deve manter compra e venda, mas somente para ativos explicitamente habilitados; neste momento MWN é o ativo operacional padrão.
6. Crédito/saldo FIAT exige entrada financeira confirmada e registro correspondente no ledger.
7. O ledger deve preservar proveniência, reconciliação, reversões e trilha auditável.
8. PoUW não pode ser tratado como sinônimo de PoW, PoS ou simples recompensa por computação; sua função, verificabilidade e segurança precisam ser demonstradas.

## Continuidade

1. Em nova sessão, ler este README, o TR aprovado, BLUEPRINT, TASKS, PROGRESS e OPERATIONAL_INDEX.
2. Consultar os ORs para acompanhar evidências, conclusões preliminares e bloqueios.
3. Executar os work packages na ordem e dependências do Blueprint.
4. Registrar cada unidade com OR próprio, evidências e atualização do índice operacional.
5. Distinguir sempre fato observado, hipótese, inferência, recomendação e decisão humana.
6. Encerrar com decisão objetiva: adotar, integrar parcialmente, manter arquitetura atual ou rejeitar a hipótese, acompanhada de plano e gates.

## Segurança e RLS

A tabela sofia.governanceMissions estava com RLS desabilitado. Foi corrigida por migração dedicada:
- RLS habilitado.
- Política restritiva para anon e authenticated nega todas as operações.
- Nenhum grant de acesso direto foi concedido a esses papéis.
- Acesso administrativo/backend existente não foi ampliado nem removido.
- Nenhuma outra tabela, política ou grant foi alterado.

A política é intencionalmente fechada até que exista um desenho de acesso mínimo necessário para a interface. A missão não deve tornar a tabela diretamente acessível a todos os usuários.

## Estado — 2026-11-16

- Solicitação original preservada.
- TR v0.1.0 aprovado e registrado como VALIDATED.
- Blueprint v1.0.0 criado e registrado como READY, derivado do TR aprovado.
- RLS de governanceMissions corrigido.
- WP26.1 parcial; WP26.2 e WP26.3 concluídos; ver índice operacional.
- Nenhuma implementação Ethereum, contrato, token, carteira, transação ou POC foi iniciada.


## Atualização — 2026-12-12

- A etapa estrutural do WP26.4 foi recuperada e publicada em [OR-WP26.4-STRUCTURAL-RECOVERY-2026-12-12.md](./operational_reports/OR-WP26.4-STRUCTURAL-RECOVERY-2026-12-12.md).
- A etapa operacional foi recuperada e publicada em [OR-WP26.4-OPERATIONAL-RECOVERY-2026-12-12.md](./operational_reports/OR-WP26.4-OPERATIONAL-RECOVERY-2026-12-12.md).
- A síntese final e a matriz consolidada v2.0.0 foram publicadas em [OR-WP26.4-v2-2026-12-12.md](./operational_reports/OR-WP26.4-v2-2026-12-12.md); WP26.4 está concluído documentalmente.
- O banco live foi reconsultado: 87 blocos/87 transações, 147 lançamentos no ledger de contas, 31 transações MW-Ex e 36 lançamentos no ledger MW-Ex.
- A tarefa-raiz SCP-TASK-000027 consta PROGRESS no Supabase; a tentativa original da tarefa filha SCP-TASK-000029 permanece FAIL como histórico.
- WP26.4 está concluído documentalmente; WP26.5 é a próxima unidade, ainda não iniciada. Nenhum despacho Manus foi iniciado nesta recuperação.
