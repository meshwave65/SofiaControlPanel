# Decisão de escopo: MVP conceitual da SOFIA e adiamento da implementação de produção

- **Data da decisão:** 2026-12-09
- **Contexto:** SCP / SOFIA — MISSION_0028 e PR #59
- **Natureza:** decisão de produto, arquitetura e priorização
- **Status:** vigente para a etapa atual de demonstração

## 1. Decisão

O trabalho atual tem como objetivo construir um **MVP demonstrativo do conceito da SOFIA**, e não entregar uma plataforma de produção pronta para operação real, escala comercial ou manutenção de longo prazo.

Reconhecemos que existem limitações, lacunas de governança, requisitos operacionais e necessidades de engenharia que seriam relevantes — e, em alguns casos, indispensáveis — em um sistema de produção. A decisão é **não implementar integralmente essas capacidades nesta etapa**, de forma consciente e documentada.

O adiamento não significa desconhecimento, desconsideração ou declaração de que tais requisitos são desnecessários. Significa apenas que seu custo e sua complexidade não se justificam antes de demonstrarmos o conceito central e validarmos seu valor.

## 2. Objetivo do MVP

Demonstrar, de ponta a ponta, que uma missão pode ser conduzida pela lógica de orquestração proposta:

1. receber e validar o Termo de Referência (TR);
2. elaborar automaticamente um plano de ação coerente com o TR;
3. decompor o trabalho em unidades executáveis;
4. verificar os requisitos mínimos para cada despacho;
5. selecionar e despachar agentes elegíveis;
6. acompanhar a execução;
7. reconciliar os resultados das unidades;
8. consolidar e apresentar o resultado da missão.

A demonstração deve evidenciar a autonomia do sistema após a validação do TR, respeitando o escopo autorizado e os limites essenciais definidos para a execução.

O critério de sucesso é a **funcionalidade demonstrável do ciclo**, e não a completude de todos os mecanismos que seriam necessários para operar o sistema em produção.

## 3. Capacidades reconhecidas, mas adiadas

A equipe reconhece que uma solução de produção poderá exigir, entre outras capacidades:

- governança global e por missão mais completa, com administração, versionamento, auditoria e gestão de políticas;
- controles financeiros e de créditos mais abrangentes, incluindo orçamento, contabilização, conciliação e limites operacionais;
- classificação de risco mais abrangente e critérios formais para diferentes classes de ação;
- mecanismos robustos de autorização, permissões, elegibilidade e gestão de credenciais;
- execução distribuída resiliente, filas, retentativas, recuperação de falhas e observabilidade operacional;
- idempotência, rastreabilidade e reconciliação em nível adequado à operação real;
- segurança, privacidade, segregação, auditoria e controles de acesso compatíveis com os ambientes de implantação;
- testes de carga, disponibilidade, recuperação, escalabilidade e continuidade;
- processos de implantação, atualização, migração, suporte e manutenção.

Esses itens não são considerados automaticamente resolvidos pelo MVP. Cada um deverá ser reavaliado quando houver definição de produto, equipe, ambiente operacional e requisitos concretos de produção.

## 4. O que permanece obrigatório no demonstrador

A simplificação não autoriza uma demonstração enganosa ou sem controles mínimos. O MVP deve preservar os elementos indispensáveis para que o conceito seja verificável:

- o TR validado é a referência normativa da missão;
- o plano de ação e as unidades devem permanecer coerentes com o escopo autorizado;
- dependências e pré-condições essenciais devem ser verificadas;
- agentes e recursos só podem ser despachados quando sua elegibilidade estiver demonstrada;
- limites de execução e de consumo não podem ser presumidos como ilimitados;
- ausência de evidência necessária deve resultar em bloqueio ou em comportamento explicitamente controlado;
- estados, decisões e resultados relevantes devem ser registrados o suficiente para explicar e demonstrar o ciclo;
- a conclusão da missão deve refletir a conclusão real das unidades e a consolidação dos resultados.

Quando uma proteção de produção puder ser representada no MVP por um mecanismo menor, explícito e verificável, deve-se preferir a solução simples, desde que ela não falseie o comportamento demonstrado nem permita ultrapassar os limites autorizados.

## 5. A implementação atual é descartável

Uma premissa adicional desta decisão é que **o sistema implementado nesta etapa poderá ser integralmente substituído**.

É possível que, após a demonstração do conceito, uma equipe profissional e especializada seja contratada ou assuma o desenvolvimento do sistema definitivo. Essa equipe poderá concluir que a implementação atual não deve ser aproveitada, seja por limitações técnicas, escolhas de arquitetura, linguagem, framework, infraestrutura ou padrões de engenharia.

Isso é aceitável e não representa fracasso do trabalho atual.

O código, o banco de dados, os serviços, as integrações e a arquitetura do demonstrador são meios para validar o conceito. Não constituem, por si só, patrimônio técnico que precise ser preservado a qualquer custo, nem impõem à futura equipe a obrigação de manter decisões estruturais tomadas para acelerar o MVP.

Não se deve confundir continuidade conceitual com continuidade de código.

## 6. O principal ativo a preservar: a base conceitual

O resultado estratégico mais importante desta etapa é uma base conceitual sólida, clara, documentada e independente de tecnologia.

Essa base deve permitir que outra equipe compreenda e, se necessário, reconstrua a solução usando outras linguagens, frameworks, bancos de dados, provedores, arquiteturas ou plataformas.

Devem ser preservados e documentados, na medida em que forem definidos e validados:

- conceitos e responsabilidades dos componentes;
- entidades, estados e relações do domínio;
- contratos entre etapas e componentes;
- fluxo de missão, planejamento, decomposição, despacho, execução e consolidação;
- regras de autorização, limites e invariantes;
- critérios de elegibilidade e transição de estados;
- decisões tomadas, alternativas consideradas e razões para adiamentos;
- comportamentos esperados e cenários demonstrativos;
- lacunas conhecidas e requisitos que deverão ser reavaliados para produção.

A documentação deve distinguir claramente **o que é princípio conceitual**, **o que é regra funcional validada**, **o que é escolha provisória de implementação** e **o que permanece pendente de definição**.

A futura equipe deverá ter liberdade para preservar os conceitos válidos e substituir qualquer solução estrutural que considere inadequada.

## 7. Diretriz de priorização para esta etapa

A ordem de prioridade é:

1. funcionalidade demonstrável do conceito;
2. clareza e consistência dos contratos e comportamentos;
3. simplicidade e rapidez de implementação;
4. refinamento técnico quando trouxer benefício concreto à demonstração;
5. preparação para produção somente quando necessária à próxima etapa.

Não se deve atrasar o MVP para construir antecipadamente uma infraestrutura de produção cuja necessidade, escala ou configuração ainda não estejam estabelecidas.

Também não se deve acrescentar funcionalidades apenas por serem tecnicamente interessantes. Cada implementação deve contribuir para demonstrar o conceito ou para manter os controles mínimos necessários à demonstração.

## 8. Como tratar os itens adiados

Os itens adiados não devem ser apresentados como concluídos, implementados ou implicitamente garantidos.

Quando pertinente, devem ser registrados como:

- **adiado conscientemente:** necessidade conhecida cuja implementação não pertence ao escopo atual;
- **simplificado para o MVP:** necessidade atendida por mecanismo reduzido, suficiente apenas para a demonstração descrita;
- **pendente de definição:** requisito cuja forma definitiva depende de decisões futuras de produto, operação ou arquitetura;
- **não validado:** comportamento que ainda não foi demonstrado por teste ou execução observável.

A retomada desses itens deverá ocorrer mediante avaliação explícita dos requisitos da solução definitiva, e não por simples reprodução automática da arquitetura atual.

## 9. Consequência para MISSION_0028 e para a PR #59

A MISSION_0028 e a PR #59 devem ser avaliadas sob este enquadramento.

O trabalho deve preservar e concluir o caminho mínimo necessário para demonstrar o ciclo autônomo da missão, com controles essenciais e resultados verificáveis. Soluções excessivamente complexas que não contribuam diretamente para esse objetivo podem ser adiadas ou simplificadas, desde que a decisão seja explícita e que não se removam proteções indispensáveis ao demonstrador.

A existência de código, tabelas, migrations ou testes para uma capacidade não significa, por si só, que essa capacidade precise ser ampliada até o padrão de produção nesta etapa.

Esta decisão não autoriza automaticamente alterações destrutivas ou remoções de código. Cada simplificação concreta deve ser avaliada dentro do escopo de trabalho e registrada quando afetar comportamento ou arquitetura.

## 10. Registro final da decisão

Temos ciência de que o demonstrador não será, necessariamente, a solução de produção. Temos ciência das limitações e das capacidades adicionais que poderão ser necessárias. Optamos conscientemente por não implementar tudo agora.

O compromisso desta etapa é demonstrar que a ideia funciona e deixar uma especificação conceitual suficientemente sólida para que a solução possa ser continuada, reconstruída ou transposta para outra estrutura tecnológica por uma equipe futura.

**O conceito deve sobreviver à implementação. A implementação não precisa sobreviver ao conceito.**
