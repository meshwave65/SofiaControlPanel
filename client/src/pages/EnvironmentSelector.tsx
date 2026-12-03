import { useEffect } from "react";
import { useLocation } from "wouter";
import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { ArrowRight, CheckCircle2, LayoutDashboard, Sparkles } from "lucide-react";

function ClassicPreview() {
  return (
    <div className="overflow-hidden rounded-lg border border-slate-600/70 bg-slate-950 shadow-inner">
      <div className="flex h-5 items-center gap-1 border-b border-slate-700 bg-slate-900 px-2">
        <i className="h-1.5 w-1.5 rounded-full bg-red-400" />
        <i className="h-1.5 w-1.5 rounded-full bg-yellow-400" />
        <i className="h-1.5 w-1.5 rounded-full bg-green-400" />
        <span className="ml-2 text-[7px] tracking-widest text-slate-400">SOFIA CONTROL PANEL</span>
      </div>
      <div className="grid h-36 grid-cols-[28%_1fr] sm:h-44">
        <div className="space-y-2 border-r border-slate-700 bg-slate-900 p-2">
          <div className="mb-3 h-2 w-4/5 rounded bg-cyan-500/70" />
          {[0, 1, 2, 3].map((item) => <div key={item} className={`h-2 rounded ${item === 0 ? "w-full bg-cyan-400/30" : "w-4/5 bg-slate-700"}`} />)}
        </div>
        <div className="space-y-2 p-3">
          <div className="h-3 w-2/5 rounded bg-slate-500" />
          <div className="grid grid-cols-3 gap-2">
            {[0, 1, 2].map((item) => <div key={item} className="h-8 rounded border border-slate-700 bg-slate-800" />)}
          </div>
          <div className="space-y-1.5 pt-1">
            {[0, 1, 2].map((item) => <div key={item} className="h-3 rounded bg-slate-800"><div className="h-full w-2/3 rounded bg-cyan-500/20" /></div>)}
          </div>
        </div>
      </div>
    </div>
  );
}

function NewSofiaPreview() {
  return (
    <div className="overflow-hidden rounded-lg border border-indigo-400/30 bg-[#0b1224] shadow-inner">
      <div className="flex h-5 items-center justify-between border-b border-indigo-300/15 px-2">
        <span className="text-[7px] font-bold tracking-[.2em] text-indigo-200">SOFIA · INTELLIGENCE SYSTEM</span>
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
      </div>
      <div className="grid h-36 grid-cols-[22%_1fr_22%] sm:h-44">
        <div className="space-y-2 border-r border-indigo-300/10 p-2">
          <div className="h-4 w-4 rounded bg-indigo-400/40" />
          {[0, 1, 2, 3].map((item) => <div key={item} className="h-1.5 rounded bg-indigo-200/15" />)}
        </div>
        <div className="flex flex-col justify-between p-2.5">
          <div className="space-y-2">
            <div className="mx-auto h-2 w-3/5 rounded bg-indigo-200/25" />
            <div className="ml-auto h-5 w-4/5 rounded-lg rounded-br-none bg-indigo-400/20" />
            <div className="h-7 w-4/5 rounded-lg rounded-bl-none border border-indigo-300/15 bg-white/5" />
          </div>
          <div className="h-5 rounded-full border border-indigo-300/20 bg-white/5" />
        </div>
        <div className="flex flex-col items-center justify-center gap-2 border-l border-indigo-300/10 p-2">
          <div className="h-10 w-10 rounded-full border border-violet-300/50 bg-gradient-to-br from-indigo-300/40 to-violet-500/20" />
          <div className="h-1.5 w-4/5 rounded bg-indigo-200/20" />
          <div className="h-1.5 w-3/5 rounded bg-indigo-200/10" />
        </div>
      </div>
    </div>
  );
}

export default function EnvironmentSelector() {
  const { user, loading } = useAuth();
  const [, setLocation] = useLocation();

  useEffect(() => {
    if (!loading && !user) setLocation("/");
  }, [loading, user, setLocation]);

  if (loading || !user) {
    return <main className="flex min-h-screen items-center justify-center bg-background text-sm text-muted-foreground">Validando sua sessão…</main>;
  }

  return (
    <main className="min-h-screen bg-[#080e1c] px-5 py-10 text-white sm:px-8 sm:py-16">
      <div className="mx-auto w-full max-w-5xl">
        <header className="mb-10 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[.25em] text-cyan-300">MeshWave · SOFIA</p>
            <h1 className="mt-2 text-2xl font-semibold sm:text-3xl">Escolha seu ambiente</h1>
            <p className="mt-2 text-sm text-slate-400">Olá, {user.name || user.email || "usuário"}. A mesma conta e o mesmo sistema, duas formas de interação.</p>
          </div>
          <div className="flex items-center gap-2 rounded-full border border-emerald-400/20 bg-emerald-400/5 px-3 py-2 text-xs text-emerald-300">
            <CheckCircle2 className="h-4 w-4" /> Sessão autenticada
          </div>
        </header>

        <div className="grid gap-6 md:grid-cols-2">
          <section className="flex flex-col rounded-2xl border border-slate-700 bg-slate-900/70 p-4 transition-colors hover:border-cyan-400/50 sm:p-5">
            <ClassicPreview />
            <div className="flex flex-1 flex-col pt-5">
              <div className="flex items-center gap-2 text-cyan-300">
                <LayoutDashboard className="h-5 w-5" />
                <span className="text-xs font-bold uppercase tracking-[.16em]">Ambiente Clássico</span>
              </div>
              <h2 className="mt-2 text-xl font-semibold">Sofia Control Panel</h2>
              <p className="mt-2 flex-1 text-sm leading-6 text-slate-400">A interface operacional tradicional para acompanhar agentes, missões, mensagens e controles do SCP.</p>
              <Button className="mt-5 w-full bg-cyan-600 text-white hover:bg-cyan-500" onClick={() => setLocation("/")}>
                Entrar no Ambiente Clássico <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </div>
          </section>

          <section className="flex flex-col rounded-2xl border border-indigo-400/30 bg-slate-900/70 p-4 transition-colors hover:border-violet-300/60 sm:p-5">
            <NewSofiaPreview />
            <div className="flex flex-1 flex-col pt-5">
              <div className="flex items-center gap-2 text-violet-300">
                <Sparkles className="h-5 w-5" />
                <span className="text-xs font-bold uppercase tracking-[.16em]">Novo Ambiente Gráfico</span>
              </div>
              <h2 className="mt-2 text-xl font-semibold">Nova SOFIA</h2>
              <p className="mt-2 flex-1 text-sm leading-6 text-slate-400">A interface conversacional da SOFIA, com interação textual e evolução para comandos por voz.</p>
              <Button className="mt-5 w-full bg-indigo-600 text-white hover:bg-indigo-500" onClick={() => setLocation("/newsofia")}>
                Entrar no Novo Ambiente <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </div>
          </section>
        </div>

        <p className="mt-8 text-center text-xs leading-5 text-slate-500">A troca de ambiente não cria outra sessão. Identidade, permissões, workspace, missões, agentes e operações pertencem ao mesmo sistema.</p>
      </div>
    </main>
  );
}
