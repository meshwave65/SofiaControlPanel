# Checkpoint — Auditoria de consumidores da API pública
Data: 2026-11-28
Sequência: SCP dispatch/recovery audit
Estado: investigação parcial; nenhuma alteração funcional.

## Pergunta
Há agentes ou clientes externos que utilizam as rotas `/api/public/*`?

## Declaração do operador
O operador não sabe se existem consumidores externos.

## Evidências verificadas
1. `server/_core/index.ts` importa `publicRouter` e monta `app.use("/api/public", publicRouter)`; portanto as rotas estão habilitadas no servidor.
2. `server/publicEndpoints.ts` documenta explicitamente a API como destinada a agentes externos sem autenticação OAuth, usando `agentId` como identificador.
3. A busca de referências no repositório SCP não encontrou consumidores internos identificáveis.
4. A busca no repositório `meshwave65/engines` não encontrou referências identificáveis.
5. A consulta aos logs de requisição do Render para produção, no período consultável de 30 dias, não retornou registros. Isso não prova ausência de uso: cobertura, retenção e classificação dos logs podem limitar a evidência.

## Conclusão
Consumidores externos: DESCONHECIDOS. Não classificar as rotas como sem uso e não desativar, remover ou exigir autenticação incompatível antes de ampliar o inventário.

## Próximas verificações seguras
- Identificar outros repositórios/projetos MeshWave e documentação de agentes que possam chamar a API.
- Verificar no Render se há logs de aplicação/request access suficientes para identificar paths, métodos e códigos HTTP; não inferir uso a partir de ausência de linhas.
- Se necessário, adicionar telemetria observacional sem registrar payloads, tokens ou dados pessoais, antes de qualquer mudança de autenticação.
- Planejar autenticação compatível por credencial individual de agente, rotação e escopo mínimo; não usar agentId como prova de identidade.

## Não executado
Nenhuma rota foi alterada, bloqueada ou desativada. Nenhum agente, missão, credencial, banco ou configuração de produção foi modificado.
