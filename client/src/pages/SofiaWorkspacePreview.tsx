import { useMemo, useRef, useState } from "react";
import {
  Activity, ArrowUp, AudioLines, Bell, BookOpen, ChevronLeft, ChevronRight,
  CircleHelp, Command, History, Menu, Mic, MoreHorizontal,
  Paperclip, Plus, Settings2, ShieldCheck, Sparkles, Volume2, LayoutDashboard,
} from "lucide-react";
import { Link, useLocation } from "wouter";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import sofiaAvatarBase64 from "../assets/sofia-avatar.jpg.b64?raw";
import "./sofia-workspace-preview.css";
import "./sofia-workspace-mobile.css";

type PanelState = { left: boolean; right: boolean };
type ChatMessage = {
  id: number;
  role: "user" | "sofia";
  text: string;
  kind?: "missions" | "agents" | "documents";
  taskId?: number;
  createdAt?: string | Date;
};

const ONLINE_WINDOW_MS = 5 * 60 * 1000;

function isAgentOnline(agent: any) {
  if (agent.status === "online") return true;
  if (!agent.lastHeartbeat) return false;
  const heartbeat = new Date(agent.lastHeartbeat).getTime();
  return Number.isFinite(heartbeat) && heartbeat > Date.now() - ONLINE_WINDOW_MS;
}

function normalize(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

function formatDate(value: unknown) {
  if (!value) return "Não informado";
  const date = new Date(value as string | number | Date);
  return Number.isNaN(date.getTime()) ? "Não informado" : date.toLocaleString("pt-BR");
}

function statusName(statusId: number | null | undefined, statuses: any[]) {
  return statuses.find((item) => item.id === statusId)?.name ?? "Status não identificado";
}

function priorityName(priorityId: number | null | undefined, priorities: any[]) {
  return priorities.find((item) => item.id === priorityId)?.name ?? "Não informada";
}

export default function SofiaWorkspacePreview() {
  const { user, isAuthenticated, loading: authLoading } = useAuth();
  const [, setLocation] = useLocation();
  const [panels, setPanels] = useState<PanelState>(() => window.matchMedia("(max-width: 700px)").matches ? { left: false, right: false } : { left: true, right: true });
  const [draft, setDraft] = useState("");
  const [voiceActive, setVoiceActive] = useState(false);
  const [voiceConversationEnabled, setVoiceConversationEnabled] = useState(false);
  const [voiceBusy, setVoiceBusy] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [artifactTaskId, setArtifactTaskId] = useState<number | null>(null);
  const [nextMessageId, setNextMessageId] = useState(1);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  const agentsQuery = trpc.agents.list.useQuery(undefined, {
    enabled: isAuthenticated,
    refetchInterval: 10000,
  });
  const tasksQuery = trpc.tasks.list.useQuery(undefined, {
    enabled: isAuthenticated,
    refetchInterval: 10000,
  });
  const lookupsQuery = trpc.lookups.listAll.useQuery(undefined, {
    enabled: isAuthenticated,
    refetchInterval: 30000,
  });
  const missionDocumentsQuery = trpc.tasks.documents.list.useQuery(
    { taskId: artifactTaskId ?? 0 },
    { enabled: isAuthenticated && artifactTaskId !== null },
  );
  const messageTypesQuery = trpc.messages.types.useQuery(undefined, {
    enabled: isAuthenticated,
    refetchInterval: (query) => query.state.data?.length ? false : 3000,
  });
  const generalMessagesQuery = trpc.messages.getGeneral.useQuery(undefined, {
    enabled: isAuthenticated,
    refetchInterval: 10000,
  });
  const createGeneralMessage = trpc.messages.createGeneral.useMutation({
    onSuccess: (result) => {
      const replyText = result.reply?.content || "A SOFIA registrou a interação, mas não retornou texto.";
      addSofiaMessage(replyText);
      if (typeof window !== "undefined" && "speechSynthesis" in window && voiceConversationEnabled) {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(replyText);
        utterance.lang = "pt-BR";
        window.speechSynthesis.speak(utterance);
      }
      void generalMessagesQuery.refetch();
    },
    onError: (error) => addSofiaMessage(`Não consegui falar com a SOFIA: ${error.message}`),
  });
  const transcribeVoice = trpc.voice.transcribe.useMutation({
    onSuccess: (result) => {
      setVoiceBusy(false);
      setVoiceError(null);
      setDraft((current) => current ? `${current} ${result.text}` : result.text);
      // Em modo conversa, a fala do operador segue diretamente para a SOFIA.
      // O texto continua visível no composer antes de ser limpo pelo envio.
      if (result.text.trim()) handleSend(result.text);
    },
    onError: (error) => {
      setVoiceBusy(false);
      setVoiceError(error.message);
    },
  });

  const agents = agentsQuery.data ?? [];
  const tasks = tasksQuery.data ?? [];
  const statuses = lookupsQuery.data?.statuses ?? [];
  const priorities = lookupsQuery.data?.priorities ?? [];
  const onlineAgents = agents.filter((agent: any) => isAgentOnline(agent));
  const columns = panels.left && panels.right
    ? "33fr 34fr 33fr"
    : panels.left
      ? "34fr 63fr 3fr"
      : panels.right
        ? "3fr 63fr 34fr"
        : "3fr 94fr 3fr";

  const togglePanel = (panel: "left" | "right") => {
    if (window.matchMedia("(max-width: 700px)").matches) {
      setPanels((current) => current[panel] ? { left: false, right: false } : { left: panel === "left", right: panel === "right" });
      return;
    }
    setPanels((current) => ({ ...current, [panel]: !current[panel] }));
  };
  const closeMobilePanels = () => {
    if (window.matchMedia("(max-width: 700px)").matches) setPanels({ left: false, right: false });
  };

  const addSofiaMessage = (text: string, kind?: ChatMessage["kind"], taskId?: number) => {
    setMessages((current) => [...current, { id: nextMessageId, role: "sofia", text, kind, taskId }]);
    setNextMessageId((current) => current + 1);
  };

  const toggleVoice = async () => {
    if (voiceActive && recorderRef.current) {
      recorderRef.current.stop();
      setVoiceActive(false);
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setVoiceError("Seu navegador não oferece captura de áudio nesta página.");
      return;
    }
    try {
      setVoiceError(null);
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find((type) => MediaRecorder.isTypeSupported(type)) || "audio/webm";
      const recorder = new MediaRecorder(stream, { mimeType });
      recorderRef.current = recorder;
      audioChunksRef.current = [];
      recorder.ondataavailable = (event) => { if (event.data.size) audioChunksRef.current.push(event.data); };
      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || mimeType });
        const reader = new FileReader();
        reader.onloadend = () => {
          const result = String(reader.result || "");
          const comma = result.indexOf(",");
          if (comma < 0) {
            setVoiceError("Não foi possível preparar a gravação.");
            return;
          }
          setVoiceBusy(true);
          transcribeVoice.mutate({ audioBase64: result.slice(comma + 1), mimeType: blob.type || mimeType, language: "pt" });
        };
        reader.readAsDataURL(blob);
        recorderRef.current = null;
      };
      recorder.start();
      setVoiceActive(true);
      setVoiceConversationEnabled(true);
    } catch (error) {
      setVoiceError(error instanceof DOMException && error.name === "NotAllowedError" ? "Permissão de microfone negada." : "Não foi possível iniciar o microfone.");
      setVoiceActive(false);
    }
  };

  const handleSend = (textOverride?: string) => {
    const raw = (textOverride ?? draft).trim();
    if (!raw) return;
    setMessages((current) => [...current, { id: nextMessageId, role: "user", text: raw }]);
    setNextMessageId((current) => current + 1);
    setDraft("");

    const navigationCommand = /(mude|troque|altere|va|abra).*(ambiente classico|interface scp|scp classico|painel classico)/.test(normalize(raw))
      || normalize(raw) === "ambiente classico"
      || normalize(raw) === "interface scp";
    if (navigationCommand) {
      setLocation("/");
      return;
    }

    if (!isAuthenticated) {
      addSofiaMessage("Para consultar os dados do SCP, primeiro é necessário entrar na sua conta.");
      return;
    }
    if (agentsQuery.isLoading || tasksQuery.isLoading || lookupsQuery.isLoading) {
      addSofiaMessage("Ainda estou carregando os dados operacionais. Tente novamente em alguns segundos.");
      return;
    }
    if (agentsQuery.isError || tasksQuery.isError || lookupsQuery.isError) {
      addSofiaMessage("Não consegui consultar os dados do SCP. Verifique a conexão e tente novamente.");
      return;
    }

    const query = normalize(raw);
    const asksArtifacts = /(artefato|artefatos|arquivo|arquivos|documento|documentos)/.test(query);
    const asksAgents = /(agente|agentes|unidade|unidades)/.test(query);
    const asksUnavailable = /(indisponivel|indisponiveis|offline|inativo|inativos|nao estao ativos|nao estao online)/.test(query);
    const asksMissions = /(missao|missoes|tarefa|tarefas|protocolo|protocolos)/.test(query);
    const asksCount = /(quantos|quantas|total|numero|indicador|indicadores|ativos|online)/.test(query);

    if (asksArtifacts) {
      const idMatch = query.match(/(?:missao|tarefa|protocolo)\s*(?:numero|n[ºo.]*)?\s*#?\s*(\d+)/);
      const selectedTask = idMatch
        ? tasks.find((task: any) => task.id === Number(idMatch[1]))
        : tasks.find((task: any) => query.includes(normalize(task.title)));
      if (!selectedTask) {
        addSofiaMessage("Consigo listar os artefatos, mas preciso identificar a missão. Informe o número ou o título da missão.");
        return;
      }
      setArtifactTaskId(selectedTask.id);
      addSofiaMessage("Vou consultar os documentos formais registrados no banco para a missão #" + selectedTask.id + " — " + selectedTask.title + ".", "documents", selectedTask.id);
      return;
    }

    if (asksAgents && (asksUnavailable || asksCount || /(listar|liste|mostre|quais|quem|inventario|relacao)/.test(query))) {
      if (asksCount && !/(listar|liste|mostre|quais|quem|inventario|relacao|detalhe)/.test(query)) {
        addSofiaMessage("No inventário existem " + agents.length + " agentes cadastrados. " + onlineAgents.length + " estão online e " + (agents.length - onlineAgents.length) + " não estão online. Online não significa, por si só, elegível para receber uma missão.");
      } else {
        addSofiaMessage(
          asksUnavailable
            ? "Estes são os agentes que não estão online no momento. O inventário inclui todos os agentes cadastrados."
            : "Este é o inventário completo de agentes cadastrados, incluindo os indisponíveis. A situação online é informativa e não substitui a elegibilidade do despachante.",
          "agents",
        );
      }
      return;
    }

    if (asksMissions || /(listar|liste|mostre|quais|status das missoes)/.test(query)) {
      addSofiaMessage("Encontrei " + tasks.length + " missão(ões) no seu ambiente. Abaixo está a listagem atual do SCP.", "missions");
      return;
    }

    const messageType = (messageTypesQuery.data ?? []).find((type: any) => {
      const name = normalize(String(type.name)).replace(/[\s_-]/g, "");
      return ["message", "question", "pergunta", "mensagem"].includes(name);
    });
    if (!messageType) {
      addSofiaMessage("O tipo de interação da conversa geral ainda não está disponível. Atualize a página e tente novamente.");
      return;
    }
    createGeneralMessage.mutate({ typeId: messageType.id, content: raw });
  };

  const handleArtifactLookup = (taskId: number) => {
    setArtifactTaskId(taskId);
    addSofiaMessage("Consultando os documentos formais da missão #" + taskId + ".", "documents", taskId);
  };

  const visibleAgents = useMemo(() => {
    if (!messages.some((message) => message.kind === "agents")) return [];
    const latest = [...messages].reverse().find((message) => message.kind === "agents");
    if (!latest || !/(indisponiveis|nao estao online|offline)/i.test(normalize(latest.text))) return agents;
    return agents.filter((agent: any) => !isAgentOnline(agent));
  }, [messages, agents]);

  const currentDocumentMessage = [...messages].reverse().find((message) => message.kind === "documents");
  const currentDocumentTaskId = currentDocumentMessage?.taskId ?? null;
  const artifactTask = tasks.find((task: any) => task.id === currentDocumentTaskId);

  return (
    <main className="sofia-preview" style={{ gridTemplateColumns: columns }}>
      <aside className={`sp-panel sp-left ${panels.left ? "mobile-open" : "is-collapsed"}`}>
        <div className="sp-brand">
          <div className="sp-brand-mark"><span /></div>
          {panels.left && <div><strong>SOFIA</strong><small>INTELLIGENCE SYSTEM</small></div>}
          <button className="sp-icon-button sp-collapse" onClick={() => togglePanel("left")} aria-label={panels.left ? "Recolher menu" : "Expandir menu"}>
            {panels.left ? <ChevronLeft /> : <ChevronRight />}
          </button>
        </div>

        {panels.left && <>
          <div className="sp-profile">
            <div className="sp-profile-avatar">{user?.name?.slice(0, 2).toUpperCase() || "SO"}</div>
            <div className="sp-profile-copy"><strong>{user?.name || "Workspace"}</strong><span>Workspace pessoal</span></div>
            <button className="sp-icon-button" aria-label="Mais opções"><MoreHorizontal /></button>
          </div>

          <div className="sp-nav-label">WORKSPACE</div>
          <nav className="sp-nav">
            <button className="active"><Command /><span>Conversa</span><kbd>⌘ 1</kbd></button>
            <Link href="/"><LayoutDashboard /><span>Ambiente Clássico</span></Link>
            <Link href="/agents"><Activity /><span>Agentes</span></Link>
            <Link href="/tasks"><BookOpen /><span>Missões</span></Link>
            <Link href="/messages"><History /><span>Mensagens</span></Link>
          </nav>

          <div className="sp-nav-label sp-nav-label-spaced">ACESSO RÁPIDO</div>
          <div className="sp-quick-list">
            <button onClick={() => { setDraft("Liste as missões"); }}><span className="sp-quick-dot violet" />Missões</button>
            <button onClick={() => { setDraft("Liste todos os agentes"); }}><span className="sp-quick-dot blue" />Inventário de agentes</button>
            <button onClick={() => { setDraft("Mostre os agentes indisponíveis"); }}><span className="sp-quick-dot teal" />Agentes indisponíveis</button>
          </div>

          <div className="sp-left-bottom">
            <div className="sp-system-status"><span className="sp-live-dot" /><span>Consultas ao SCP</span><b>{isAuthenticated ? "CONECTADO" : "LOGIN"}</b></div>
            <button className="sp-settings"><Settings2 /><span>Preferências</span></button>
            <div className="sp-version">SOFIA CONTROL PANEL <span>CONSULTAS 0.2</span></div>
          </div>
        </>}
      </aside>

      <section className="sp-center" onClick={closeMobilePanels}>
        <header className="sp-topbar">
          <div className="sp-context">
            <div className="sp-context-symbol"><Sparkles /></div>
            <div><span>CONTEXTO ATIVO</span><strong>Workspace SOFIA</strong></div>
            <span className="sp-context-pulse" />
          </div>
          <div className="sp-top-actions">
            <button className="sp-icon-button sp-mobile-nav-button" onClick={(event) => { event.stopPropagation(); togglePanel("left"); }} aria-label="Abrir menu" aria-expanded={panels.left}><Menu /></button>
            <button className="sp-icon-button sp-mobile-nav-button" onClick={(event) => { event.stopPropagation(); togglePanel("right"); }} aria-label="Abrir painel da SOFIA" aria-expanded={panels.right}><AudioLines /></button>
            <span className="sp-encryption"><ShieldCheck /> SCP {isAuthenticated ? "CONECTADO" : "AGUARDANDO LOGIN"}</span>
            <button className="sp-icon-button" aria-label="Notificações"><Bell /></button>
            <button className="sp-icon-button" aria-label="Ajuda"><CircleHelp /></button>
          </div>
        </header>

        <div className="sp-live-indicators">
          <div><span>AGENTES ONLINE</span><strong>{agentsQuery.isLoading ? "—" : onlineAgents.length + "/" + agents.length}</strong></div>
          <div><span>MISSÕES</span><strong>{tasksQuery.isLoading ? "—" : tasks.length}</strong></div>
          <div><span>EM EXECUÇÃO</span><strong>{tasksQuery.isLoading ? "—" : tasks.filter((task: any) => statusName(task.statusId, statuses).toUpperCase() === "PROGRESS").length}</strong></div>
          <div><span>AGENTES OFFLINE</span><strong>{agentsQuery.isLoading ? "—" : agents.length - onlineAgents.length}</strong></div>
        </div>

        <div className="sp-conversation-scroll">
          {messages.length === 0 ? (
            <div className="sp-welcome">
              <div className="sp-welcome-icon"><Sparkles /></div>
              <h1>Olá{user?.name ? ", " + user.name.split(" ")[0] : ""}. Como posso ajudar?</h1>
              <p>Esta é a primeira etapa funcional da NewSOFIA. Você já pode consultar informações reais do Control Panel usando linguagem natural.</p>
              <div className="sp-suggestion-list">
                <button onClick={() => setDraft("Liste as missões")}> <BookOpen /> Listar missões <span>Consultar missões cadastradas</span></button>
                <button onClick={() => setDraft("Liste todos os agentes")}> <Activity /> Inventário de agentes <span>Ver todos, inclusive indisponíveis</span></button>
                <button onClick={() => setDraft("Mostre os agentes indisponíveis")}> <ShieldCheck /> Agentes indisponíveis <span>Consultar status e missão corrente</span></button>
                <button onClick={() => setDraft("Mostre os documentos da missão 1")}> <Paperclip /> Documentos da missão <span>Consultar documentos registrados no banco</span></button>
              </div>
              {!isAuthenticated && !authLoading && <p className="sp-login-hint"> <Link href="/">Entre no SCP para habilitar as consultas.</Link></p>}
            </div>
          ) : (
            messages.map((message) => (
              <article key={message.id} className={`sp-message ${message.role === "user" ? "sp-user-message" : "sp-sofia-message"}`}>
                <div className={`sp-message-avatar ${message.role === "user" ? "sp-user-avatar" : "sp-sofia-avatar"}`}>{message.role === "user" ? (user?.name?.slice(0, 2).toUpperCase() || "EU") : <Sparkles />}</div>
                <div className="sp-message-body">
                  <div className="sp-message-meta"><strong>{message.role === "user" ? "Você" : "SOFIA"}</strong><time>{new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</time>{message.role === "sofia" && <span className="sp-ai-label">CONSULTA SCP</span>}</div>
                  <p>{message.text}</p>
                  {message.kind === "missions" && (
                    <div className="sp-data-table-wrap">
                      {tasks.length === 0 ? <p>Nenhuma missão cadastrada.</p> : (
                        <table className="sp-data-table"><thead><tr><th>Missão</th><th>Status</th><th>Agente</th><th>Prioridade</th><th>Criada em</th></tr></thead>
                          <tbody>{tasks.map((task: any) => <tr key={task.id}><td><strong>#{task.id} · {task.title}</strong><small>{task.description || "Sem descrição"}</small><button onClick={() => handleArtifactLookup(task.id)}>Ver documentos</button></td><td>{statusName(task.statusId, statuses)}</td><td>{agents.find((agent: any) => agent.id === task.agentId)?.name || "Não atribuído"}</td><td>{priorityName(task.priorityId, priorities)}</td><td>{formatDate(task.createdAt)}</td></tr>)}</tbody>
                        </table>
                      )}
                    </div>
                  )}
                  {message.kind === "agents" && (
                    <div className="sp-agent-results">
                      {visibleAgents.length === 0 ? <p>Nenhum agente corresponde a esta consulta.</p> : visibleAgents.map((agent: any) => {
                        const mission = tasks.find((task: any) => task.agentId === agent.id && ["PROGRESS", "PAUSED", "STAGED"].includes(statusName(task.statusId, statuses).toUpperCase()));
                        return <div className="sp-agent-result" key={agent.id}>
                          <div className="sp-agent-result-head"><strong>{agent.name}</strong><span className={isAgentOnline(agent) ? "online" : "offline"}>{isAgentOnline(agent) ? "ONLINE" : String(agent.status || "OFFLINE").toUpperCase()}</span></div>
                          <p>{agent.description || "Sem descrição cadastrada."}</p>
                          <div className="sp-agent-meta"><span>IA associada: não identificada no cadastro atual</span><span>Versão: {agent.version || "Não informada"}</span><span>Conexão: {agent.connectionStatus || "Não informada"}</span><span>Créditos: {agent.creditsRemaining ?? "Não informado"}</span></div>
                          <div className="sp-agent-mission">Missão corrente: {mission ? "#" + mission.id + " · " + mission.title : "Nenhuma missão em andamento"}</div>
                        </div>;
                      })}
                    </div>
                  )}
                  {message.kind === "documents" && message.taskId === currentDocumentTaskId && (
                    <div className="sp-artifact-results">
                      <strong>Missão #{artifactTask?.id} · {artifactTask?.title}</strong>
                      {missionDocumentsQuery.isLoading ? <p>Consultando documentos...</p> : missionDocumentsQuery.isError ? <p>Não foi possível consultar os documentos: {missionDocumentsQuery.error.message}</p> : (missionDocumentsQuery.data ?? []).length === 0 ? <p>Nenhum documento formal registrado para esta missão.</p> : (missionDocumentsQuery.data ?? []).map((document: any) => <div className="sp-artifact-row" key={document.id}><BookOpen /><div><b>{document.title}</b><small>{document.typeLabel} · {document.latestVersion ? "v" + document.latestVersion.version + " · " + document.latestVersion.state : "Sem versão"}</small></div><span>{document.latestVersion?.authorType || "—"}</span></div>)}<p className="sp-artifact-note">Arquivos binários de saída serão listados quando a indexação no banco estiver conectada. Esta consulta não varre o Storage.</p>
                    </div>
                  )}
                </div>
              </article>
            ))
          )}
        </div>

        <div className="sp-composer-wrap">
          <div className="sp-composer">
            <textarea value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); handleSend(); } }} placeholder="Converse com a SOFIA... peça, pesquise, crie ou retome um contexto." rows={2} />
            <div className="sp-composer-footer">
              <div className="sp-composer-tools">
                <button className="sp-tool-button" type="button" onClick={() => setDraft("Liste as missões")}><Plus /><span>Consultas</span></button>
                <button className="sp-tool-button" type="button" onClick={() => setDraft("Liste todos os agentes")}><Paperclip /><span>Agentes</span></button>
              </div>
              <div className="sp-composer-actions">
                <span className="sp-shortcut-hint">Enter para enviar</span>
                <button className={`sp-mic-button ${voiceActive ? "active" : ""}`} onClick={toggleVoice} aria-label={voiceActive ? "Parar gravação" : "Gravar voz"} disabled={voiceBusy}><Mic /></button>
                <button className="sp-send-button" onClick={() => handleSend()} aria-label="Enviar" disabled={!draft.trim() || createGeneralMessage.isPending}><ArrowUp /></button>
              </div>
            </div>
          </div>
          <p className="sp-composer-note">{voiceBusy ? "Transcrevendo sua gravação..." : voiceActive ? "Gravando — fale e pressione o microfone para concluir." : voiceError || "Conversa geral conectada à SOFIA e aos dados reais do SCP."}</p>
        </div>
      </section>

      {(panels.left || panels.right) && <button className="sp-mobile-backdrop" onClick={closeMobilePanels} aria-label="Fechar painel lateral" />}

      <aside className={`sp-panel sp-right ${panels.right ? "mobile-open" : "is-collapsed"}`}>
        <button className="sp-icon-button sp-right-collapse" onClick={() => togglePanel("right")} aria-label={panels.right ? "Recolher painel de voz" : "Expandir painel de voz"}>
          {panels.right ? <ChevronRight /> : <ChevronLeft />}
        </button>
        {panels.right && <>
          <div className="sp-right-heading"><span>INTERFACE DE VOZ</span><button className="sp-icon-button"><MoreHorizontal /></button></div>
          <div className="sp-avatar-stage">
            <div className="sp-orbit orbit-one" /><div className="sp-orbit orbit-two" />
            <div className="sp-avatar-halo" />
            <img className="sp-avatar-portrait" src={`data:image/webp;base64,${sofiaAvatarBase64.trim()}`} alt="Avatar feminino da SOFIA" />
            <div className="sp-avatar-scanline" />
            <div className="sp-avatar-caption"><span className="sp-live-dot" /> SOFIA · ONLINE</div>
          </div>

          <div className="sp-voice-controls">
            <div className="sp-voice-title"><div><strong>Pronta para ouvir</strong><span>Interação por voz disponível</span></div><AudioLines /></div>
            <button className={`sp-voice-main ${voiceActive ? "active" : ""}`} onClick={toggleVoice} disabled={voiceBusy}>
              {voiceActive ? <AudioLines /> : <Mic />}<span>{voiceBusy ? "TRANSCRIBINDO" : voiceActive ? "ENCERRAR VOZ" : "INICIAR CONVERSA"}</span>
            </button>
            <div className="sp-audio-row"><span><Volume2 /> Voz da SOFIA</span><span>Feminina · Padrão</span></div>
            <div className="sp-audio-meter"><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /></div>
          </div>

          <div className="sp-context-card">
            <div className="sp-context-card-head"><span>RESUMO DO SISTEMA</span><span className="sp-context-live">AO VIVO</span></div>
            <strong>{agentsQuery.isLoading ? "Carregando agentes..." : onlineAgents.length + " de " + agents.length + " agentes online"}</strong>
            <p>{tasksQuery.isLoading ? "Carregando missões..." : tasks.length + " missões registradas no SCP."}</p>
            <div className="sp-context-stats"><div><b>{agents.length}</b><span>Agentes</span></div><div><b>{tasks.length}</b><span>Missões</span></div><div><b>{agents.length - onlineAgents.length}</b><span>Não online</span></div></div>
          </div>
          <div className="sp-right-footer"><ShieldCheck /><span>Dados consultados no Control Panel</span></div>
        </>}
      </aside>
    </main>
  );
}
