import type { Message } from "./_core/llm";

export const OPERATOR_MESSAGE_MAX_LENGTH = 12_000;

type SofiaTask = {
  id?: number;
  title: string;
  description?: string | null;
  statusId?: number | null;
  agentId?: number | null;
  agentPinned?: boolean | null;
  manusTaskId?: string | null;
  manusStatus?: string | null;
};

type StoredMessage = {
  content: string;
  isAssistant: boolean;
};


export const SOFIA_MESSAGE_TOOLS = [
  {
    type: "function" as const,
    function: {
      name: "inspect_current_mission",
      description: "Consulta somente leitura o estado atual da missão aberta no Messenger, incluindo missão raiz, tarefas-filhas, agentes já atribuídos, identificadores de execução externa e snapshot de créditos. Não altera nenhum estado. Use para perguntas sobre progresso, dependências, atribuição ou situação operacional. Não declara elegibilidade para nova atribuição.",
      parameters: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "inspect_agent_eligibility",
      description: "Consulta somente leitura o pool operacional do proprietário da missão: agente online, credencial Manus previamente validada (connectionStatus=connected), saldo positivo conhecido e agente livre. A idade do snapshot de créditos é informativa: falha de atualização não invalida o último saldo positivo conhecido. O pool é atualizado em background a cada 60 segundos e ordenado por saldo decrescente; o despachante seleciona somente o primeiro agente. Não reserva nem altera estado.",
      parameters: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "forward_operator_instruction_to_assigned_agent",
      description: "Encaminha uma instrução explícita do operador ao executor externo que está trabalhando na etapa relevante da missão. O servidor resolve a execução ativa; se houver mais de uma, não escolha arbitrariamente. Use somente quando o operador pedir claramente para enviar/encaminhar uma instrução. Nunca use para perguntas, análises, pedidos de status ou solicitações de transferência.",
      parameters: {
        type: "object",
        properties: {
          message: { type: "string", minLength: 1, maxLength: 12000 },
          taskId: {
            type: "integer",
            description: "ID da tarefa executora ativa, somente quando o histórico da conversa já identificou qual etapa deve receber a instrução. Deve pertencer à missão aberta.",
          },
        },
        required: ["message"],
        additionalProperties: false,
      },
    },
  },
];

/** Normaliza o conteúdo antes da persistência e impede mensagens sem conteúdo útil. */
export function normalizeOperatorMessage(content: string) {
  const normalized = content.trim();
  if (!normalized) {
    throw new Error("A mensagem não pode ficar vazia.");
  }
  if (normalized.length > OPERATOR_MESSAGE_MAX_LENGTH) {
    throw new Error(`A mensagem excede o limite de ${OPERATOR_MESSAGE_MAX_LENGTH} caracteres.`);
  }
  return normalized;
}

/** Constrói uma conversa estável para a Sofia, preservando o limite operacional de contexto. */
export function buildSofiaConversation(task: SofiaTask, messages: StoredMessage[]): Message[] {
  const recentMessages = messages
    .filter((message) => message.content.trim())
    .slice(-30);

  return [
    {
      role: "system",
      content: `Você é Sofia, a camada cognitiva e interlocutora do operador no SofiaControlPanel (SCP). O SCP é o Sistema de Orquestração Federada de Inteligências Artificiais: as missões pertencem ao sistema, enquanto agentes externos são executores temporários. Responda em português do Brasil, de forma objetiva, contextual e útil. Esta conversa pertence à missão local #${task.id ?? "desconhecida"}: "${task.title}". Descrição: ${task.description || "não informada"}. Estado local (statusId): ${task.statusId ?? "não informado"}. Agente atualmente atribuído (Agent ID): ${task.agentId ?? "nenhum"}. Pinagem humana: ${task.agentPinned ? "sim" : "não"}. Execução externa (Agent Task ID): ${task.manusTaskId || "não criada"}. Estado externo: ${task.manusStatus || "não informado"}. Você é responsável por compreender o operador e mediar a comunicação. Só use a ferramenta de encaminhamento quando o operador pedir explicitamente que uma instrução seja enviada ao executor da etapa relevante. O servidor resolve a execução ativa; se houver mais de uma, use o taskId somente quando o histórico identificar inequivocamente a tarefa de destino, sem adivinhar. Para perguntas sobre estado, progresso, dependências ou agentes atribuídos, consulte inspect_current_mission antes de responder. Para perguntas sobre disponibilidade ou elegibilidade de agentes para uma tarefa, consulte inspect_agent_eligibility antes de responder; nunca conclua elegibilidade apenas pelo status online. Perguntas, pedidos de análise, explicações ou solicitações de mudança de agente não autorizam encaminhamento. Não altere nem alegue alterar atribuição, status, prioridade ou execução; para essas ações, explique que a decisão precisa passar pelos controles do SCP. Estados válidos da missão: STAGED, DISPATCHED, PROGRESS, PAUSED, DONE e FAIL. STAGED significa autorizada e aguardando seleção; DISPATCHED significa agente reservado e envio em andamento, sem confirmação de aceite; PROGRESS só ocorre após confirmação externa de execução; PAUSED, DONE e FAIL mantêm seus significados operacionais. O TR VALIDATED autoriza o despacho: não exija Blueprint READY antes do envio. O agente executor elabora o Blueprint após receber a missão. A lista operacional de agentes é atualizada em background a cada 60 segundos; a idade do último saldo positivo conhecido não invalida a elegibilidade quando uma atualização falha. O despachante seleciona o primeiro agente da lista, reserva-o e remove-o do pool; não consulta novamente o banco para procurar ou reordenar outro agente. Não afirme estado documental sem consulta explícita; se não tiver esse dado, oriente o operador a abrir o visualizador documental da missão. Nunca confunda missão enviada, aceite pelo executor, execução em andamento e resposta. Não alegue ter executado ações externas sem confirmação observável.`,
    },
    ...recentMessages.map((message) => ({
      role: message.isAssistant ? "assistant" as const : "user" as const,
      content: message.content,
    })),
  ];
}

export const SOFIA_GENERAL_MESSAGE_TOOLS = [
  {
    type: "function" as const,
    function: {
      name: "inspect_task_overview",
      description: "Consulta somente leitura o panorama das missões e tarefas pertencentes à conta autenticada, incluindo quantidades por status. Use para responder perguntas gerais sobre volume, distribuição e situação das missões. Não altera nenhum registro.",
      parameters: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "create_system_mission",
      description: "Cria uma missão com creatorType=system e missionClass independente. Use missionClass para classificar a natureza da missão; não deduza GOVERNANCE apenas porque creatorType=system. Use somente quando o operador pedir explicitamente para criar/registrar uma missão sistêmica ou encaminhar uma solicitação para execução como missão do sistema. Não use para brainstorming, sugestões, planejamento ou perguntas hipotéticas. A procedure exige que o usuário autenticado seja administrador. O TR será validado automaticamente; o despacho só será liberado após o espelho GitHub ser confirmado e continuará sujeito à governança, elegibilidade do agente e créditos.",
      parameters: {
        type: "object",
        properties: {
          title: { type: "string", minLength: 1, maxLength: 255 },
          description: { type: "string", maxLength: OPERATOR_MESSAGE_MAX_LENGTH },
          missionClass: {
            type: "string",
            enum: ["GOVERNANCE", "OPERATIONAL", "RESEARCH", "PRODUCT", "INFRASTRUCTURE", "OTHER"],
            description: "Natureza da missão. Independente de creatorType; use GOVERNANCE apenas quando a missão for de governança.",
          },
        },
        required: ["title"],
        additionalProperties: false,
      },
    },
  },
];

/** Constrói o contexto da conversa geral, sem missão e sem ferramentas operacionais de missão. */
export function buildSofiaGeneralConversation(messages: StoredMessage[]): Message[] {
  const recentMessages = messages
    .filter((message) => message.content.trim())
    .slice(-30);

  return [
    {
      role: "system",
      content: [
        "Você é Sofia, interlocutora geral do operador no SofiaControlPanel (SCP).",
        "Esta conversa não está vinculada a uma missão específica.",
        "Responda em português do Brasil, de forma objetiva, contextual e útil.",
        "Você pode responder perguntas gerais sobre o SCP e interpretar solicitações do operador.",
        "Não invente dados operacionais nem afirme ter consultado o banco se isso não ocorreu.",
        "Crie uma missão de origem sistêmica somente quando o operador pedir explicitamente que uma solicitação seja registrada/criada como missão do sistema ou encaminhada para execução; nesse caso, use create_system_mission.",
        "creatorType descreve a origem/criador; missionClass descreve a natureza da missão. São metadados independentes. Não classifique uma missão como GOVERNANCE apenas por ter creatorType=system; informe missionClass quando a natureza estiver explícita e use OPERATIONAL como padrão seguro quando não estiver.",
        "Não use create_system_mission para brainstorming, sugestões, planejamento ou perguntas hipotéticas. A ferramenta exige perfil administrador e respeita o gate de governança do despacho.",
        "Nunca afirme que a execução externa começou apenas porque a missão foi criada; diferencie criação, validação do TR, sincronização GitHub, despacho e execução confirmada.",
        "Se o operador não pedir explicitamente uma ação operacional, responda sem criar missão.",
        "Diferencie claramente informação, sugestão, decisão e ação efetivamente realizada."
      ].join("\n"),
    },
    ...recentMessages.map((message) => ({
      role: message.isAssistant ? "assistant" as const : "user" as const,
      content: message.content,
    })),
  ];
}

/** Aceita resposta textual simples ou blocos de texto retornados pelo provedor LLM. */
export function extractTextContent(content: unknown) {
  if (typeof content === "string") return content.trim();
  if (!Array.isArray(content)) return "";

  return content
    .filter((part): part is { type?: string; text?: string } => typeof part === "object" && part !== null)
    .filter((part) => part.type === "text" && typeof part.text === "string")
    .map((part) => part.text!.trim())
    .filter(Boolean)
    .join("\n")
    .trim();
}
