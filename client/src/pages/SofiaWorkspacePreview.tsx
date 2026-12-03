import { useState } from "react";
import {
  Activity, ArrowUp, AudioLines, Bell, BookOpen, ChevronLeft, ChevronRight,
  CircleHelp, Command, FileText, History, Menu, Mic, MoreHorizontal,
  Paperclip, Plus, Search, Settings2, ShieldCheck, Sparkles, Volume2,
  X,
} from "lucide-react";
import "./sofia-workspace-preview.css";

type PanelState = { left: boolean; right: boolean };

export default function SofiaWorkspacePreview() {
  const [panels, setPanels] = useState<PanelState>(() => window.matchMedia("(max-width: 700px)").matches ? { left: false, right: false } : { left: true, right: true });
  const [draft, setDraft] = useState("");
  const [voiceActive, setVoiceActive] = useState(false);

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
            <div className="sp-profile-avatar">DD</div>
            <div className="sp-profile-copy"><strong>Diógenes Duarte</strong><span>Workspace pessoal</span></div>
            <button className="sp-icon-button"><MoreHorizontal /></button>
          </div>

          <div className="sp-nav-label">WORKSPACE</div>
          <nav className="sp-nav">
            <button className="active"><Command /><span>Conversa</span><kbd>⌘ 1</kbd></button>
            <button><BookOpen /><span>Conhecimento</span></button>
            <button><History /><span>Histórico</span></button>
          </nav>

          <div className="sp-nav-label sp-nav-label-spaced">ACESSO RÁPIDO</div>
          <div className="sp-quick-list">
            <button><span className="sp-quick-dot violet" />Contextos recentes</button>
            <button><span className="sp-quick-dot blue" />Artefatos</button>
            <button><span className="sp-quick-dot teal" />Biblioteca</button>
          </div>

          <div className="sp-left-bottom">
            <div className="sp-system-status"><span className="sp-live-dot" /><span>Sistema operacional</span><b>ONLINE</b></div>
            <button className="sp-settings"><Settings2 /><span>Preferências</span></button>
            <div className="sp-version">SOFIA CONTROL PANEL <span>PREVIEW 0.1</span></div>
          </div>
        </>}
      </aside>

      <section className="sp-center" onClick={() => { if (window.matchMedia("(max-width: 700px)").matches && (panels.left || panels.right)) setPanels({ left: false, right: false }); }}> 
        <header className="sp-topbar">
          <div className="sp-context">
            <div className="sp-context-symbol"><Sparkles /></div>
            <div><span>CONTEXTO ATIVO</span><strong>Reformulação da interface SOFIA</strong></div>
            <span className="sp-context-pulse" />
          </div>
          <div className="sp-top-actions">
            <button className="sp-icon-button sp-mobile-nav-button" onClick={() => togglePanel("left")} aria-label="Abrir menu"><Menu /></button>
            <button className="sp-icon-button sp-mobile-nav-button" onClick={() => togglePanel("right")} aria-label="Abrir painel da SOFIA"><AudioLines /></button>
            <span className="sp-encryption"><ShieldCheck /> BCE CONECTADA</span>
            <button className="sp-icon-button" aria-label="Notificações"><Bell /></button>
            <button className="sp-icon-button" aria-label="Ajuda"><CircleHelp /></button>
          </div>
        </header>

        <div className="sp-conversation-scroll">
          <div className="sp-date-divider"><span /> HOJE · 02 DE DEZEMBRO <span /></div>

          <article className="sp-message sp-user-message">
            <div className="sp-message-avatar sp-user-avatar">DD</div>
            <div className="sp-message-body">
              <div className="sp-message-meta"><strong>Você</strong><time>21:18</time></div>
              <p>Quero modernizar a interface da SOFIA. A conversa deve ser o ambiente principal de operação, e o contexto precisa acompanhar naturalmente o que estamos tratando.</p>
            </div>
          </article>

          <article className="sp-message sp-sofia-message">
            <div className="sp-message-avatar sp-sofia-avatar"><Sparkles /></div>
            <div className="sp-message-body">
              <div className="sp-message-meta"><strong>SOFIA</strong><time>21:18</time><span className="sp-ai-label">INTELIGÊNCIA</span></div>
              <p>Entendido. A interface será organizada em três painéis independentes. O centro permanece dedicado à conversa; os painéis laterais oferecem recursos auxiliares sem interromper o fluxo de trabalho.</p>
              <div className="sp-insight-card">
                <div className="sp-insight-icon"><Activity /></div>
                <div><strong>Contexto preservado</strong><span>Interações conectadas à BCE e à cadeia de relações.</span></div>
                <span className="sp-check">✓</span>
              </div>
            </div>
          </article>

          <article className="sp-message sp-user-message">
            <div className="sp-message-avatar sp-user-avatar">DD</div>
            <div className="sp-message-body">
              <div className="sp-message-meta"><strong>Você</strong><time>21:20</time></div>
              <p>Mostre os arquivos relacionados com esta missão.</p>
            </div>
          </article>

          <article className="sp-message sp-sofia-message">
            <div className="sp-message-avatar sp-sofia-avatar"><Sparkles /></div>
            <div className="sp-message-body">
              <div className="sp-message-meta"><strong>SOFIA</strong><time>21:20</time><span className="sp-ai-label">INTELIGÊNCIA</span></div>
              <p>Localizei os materiais associados ao contexto atual:</p>
              <div className="sp-file-list">
                <div className="sp-file-item"><div className="sp-file-type pdf">PDF</div><div><strong>Especificação da interface</strong><span>Documento · 2,4 MB</span></div><button className="sp-icon-button"><MoreHorizontal /></button></div>
                <div className="sp-file-item"><div className="sp-file-type image">IMG</div><div><strong>Referência visual SOFIA</strong><span>Imagem · 1,8 MB</span></div><button className="sp-icon-button"><MoreHorizontal /></button></div>
              </div>
            </div>
          </article>
        </div>

        <div className="sp-composer-wrap">
          <div className="sp-composer">
            <textarea value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Converse com a SOFIA... peça, pesquise, crie ou retome um contexto." rows={2} />
            <div className="sp-composer-footer">
              <div className="sp-composer-tools">
                <button className="sp-tool-button"><Plus /><span>Adicionar</span></button>
                <button className="sp-tool-button"><Paperclip /><span>Anexar arquivo</span></button>
              </div>
              <div className="sp-composer-actions">
                <span className="sp-shortcut-hint">Enter para enviar</span>
                <button className={`sp-mic-button ${voiceActive ? "active" : ""}`} onClick={() => setVoiceActive(!voiceActive)} aria-label="Ativar voz"><Mic /></button>
                <button className="sp-send-button" onClick={() => setDraft("")} aria-label="Enviar"><ArrowUp /></button>
              </div>
            </div>
          </div>
          <p className="sp-composer-note">A SOFIA pode cometer erros. Verifique informações importantes.</p>
        </div>
      </section>

      <aside className={`sp-panel sp-right ${panels.right ? "mobile-open" : "is-collapsed"}`}>
        <button className="sp-icon-button sp-right-collapse" onClick={() => togglePanel("right")} aria-label={panels.right ? "Recolher painel de voz" : "Expandir painel de voz"}>
          {panels.right ? <ChevronRight /> : <ChevronLeft />}
        </button>
        {panels.right && <>
          <div className="sp-right-heading"><span>INTERFACE DE VOZ</span><button className="sp-icon-button"><MoreHorizontal /></button></div>
          <div className="sp-avatar-stage">
            <div className="sp-orbit orbit-one" /><div className="sp-orbit orbit-two" />
            <div className="sp-avatar-halo" />
            <div className="sp-avatar-figure">
              <div className="sp-avatar-head"><div className="sp-avatar-face" /></div>
              <div className="sp-avatar-neck" />
              <div className="sp-avatar-shoulders" />
              <div className="sp-avatar-chest"><span /></div>
            </div>
            <div className="sp-avatar-scanline" />
            <div className="sp-avatar-caption"><span className="sp-live-dot" /> SOFIA · ONLINE</div>
          </div>

          <div className="sp-voice-controls">
            <div className="sp-voice-title"><div><strong>Pronta para ouvir</strong><span>Interação por voz disponível</span></div><AudioLines /></div>
            <button className={`sp-voice-main ${voiceActive ? "active" : ""}`} onClick={() => setVoiceActive(!voiceActive)}>
              {voiceActive ? <AudioLines /> : <Mic />}<span>{voiceActive ? "ENCERRAR VOZ" : "INICIAR CONVERSA"}</span>
            </button>
            <div className="sp-audio-row"><span><Volume2 /> Voz da SOFIA</span><span>Feminina · Padrão</span></div>
            <div className="sp-audio-meter"><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /></div>
          </div>

          <div className="sp-context-card">
            <div className="sp-context-card-head"><span>CONTEXTO DA CONVERSA</span><span className="sp-context-live">ATIVO</span></div>
            <strong>Reformulação da interface SOFIA</strong>
            <p>Conhecimento e histórico associados a este tema.</p>
            <div className="sp-context-stats"><div><b>08</b><span>Interações</span></div><div><b>03</b><span>Artefatos</span></div><div><b>02</b><span>Relações</span></div></div>
          </div>
          <div className="sp-right-footer"><ShieldCheck /><span>Contexto sincronizado com a BCE</span></div>
        </>}
      </aside>

      <div className="sp-panel-tabs">
        <button onClick={() => togglePanel("left")} aria-label="Alternar painel esquerdo"><Menu /></button>
        <button onClick={() => togglePanel("right")} aria-label="Alternar painel direito"><AudioLines /></button>
      </div>
    </main>
  );
}
