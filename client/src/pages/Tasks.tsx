import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useForm } from "react-hook-form";
import { useLocation } from "wouter";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { Plus, Filter, Search, Calendar, AlertCircle, Cpu, CheckCircle2, Clock, PlayCircle, PauseCircle, XCircle, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { useEffect, useState, useMemo } from "react";

const createTaskSchema = z.object({
  title: z.string().min(1, "Título é obrigatório"),
  description: z.string().optional().default(""),
  agentId: z.string().optional().default(""),
  statusId: z.string().min(1, "Status inicial indisponível"),
  priorityId: z.string().min(1, "Prioridade indisponível"),
  dueDate: z.string().optional().default(""),
});

type CreateTaskInput = z.infer<typeof createTaskSchema>;

const STATUS_PRESENTATION: Record<string, { color: string; icon: any }> = {
  STAGED: { color: "border-slate-500/50 text-slate-400", icon: Clock },
  DISPATCHED: { color: "border-violet-500/50 text-violet-400", icon: Clock },
  PROGRESS: { color: "border-blue-500/50 text-blue-400", icon: PlayCircle },
  PAUSED: { color: "border-yellow-500/50 text-yellow-400", icon: PauseCircle },
  DONE: { color: "border-green-500/50 text-green-400", icon: CheckCircle2 },
  FAIL: { color: "border-red-500/50 text-red-400", icon: XCircle },
};

const PRIORITY_PRESENTATION: Record<string, { color: string }> = {
  BAIXA: { color: "text-slate-400" },
  "MÉDIA": { color: "text-blue-400" },
  ALTA: { color: "text-orange-400" },
  "CRÍTICA": { color: "text-red-500" },
};

export default function Tasks() {
  const { user, isAuthenticated } = useAuth();
  const isAdmin = user?.role === "admin";
  const [, navigate] = useLocation();
  const [isOpen, setIsOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [filterStatus, setFilterStatus] = useState<string>("all");
  const [filterPriority, setFilterPriority] = useState<string>("all");

  const utils = trpc.useUtils();
  const createTaskMutation = trpc.tasks.create.useMutation({
    onSuccess: async (createdTask) => {
      await utils.tasks.list.invalidate();
      toast.success("Missão criada em PAUSED. Revise o TR inicial para liberar a execução.");
      setIsOpen(false);
      form.reset();
      navigate(`/tasks/${createdTask.id}`);
    },
    onError: (error) => toast.error(`Erro ao criar tarefa: ${error.message}`),
  });
  const tasksQuery = trpc.tasks.list.useQuery(undefined, {
    enabled: isAuthenticated,
    refetchInterval: 10000,
  });
  const agentsQuery = trpc.agents.list.useQuery(undefined, {
    enabled: isAuthenticated,
  });
  const lookupsQuery = trpc.lookups.listAll.useQuery(undefined, {
    enabled: isAuthenticated,
  });
  const statuses = lookupsQuery.data?.statuses ?? [];
  const priorities = lookupsQuery.data?.priorities ?? [];
  const pausedStatusId = statuses.find((status) => status.name.toUpperCase() === "PAUSED")?.id;
  const defaultPriority = priorities.find((priority) => priority.name.toLowerCase() === "baixa")
    ?? [...priorities].sort((a, b) => a.level - b.level)[0];

  const filteredTasks = useMemo(() => {
    const tasks = tasksQuery.data || [];
    return tasks.filter(task => {
      const matchesSearch = task.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
                           (task.description || "").toLowerCase().includes(searchTerm.toLowerCase());
      const matchesStatus = filterStatus === "all" || task.statusId?.toString() === filterStatus;
      const matchesPriority = filterPriority === "all" || task.priorityId?.toString() === filterPriority;
      return matchesSearch && matchesStatus && matchesPriority;
    });
  }, [tasksQuery.data, searchTerm, filterStatus, filterPriority]);

  const form = useForm<any>({
    resolver: zodResolver(createTaskSchema) as any,
    defaultValues: {
      title: "",
      description: "",
      statusId: "",
      priorityId: "",
      agentId: "",
      dueDate: "",
    },
  });

  useEffect(() => {
    if (!isOpen) return;
    if (pausedStatusId !== undefined && !form.getValues("statusId")) {
      form.setValue("statusId", String(pausedStatusId));
    }
    if (defaultPriority && !form.getValues("priorityId")) {
      form.setValue("priorityId", String(defaultPriority.id));
    }
  }, [isOpen, pausedStatusId, defaultPriority?.id, form]);

  const onSubmit = (data: CreateTaskInput) => {
    const statusId = Number(data.statusId);
    const priorityId = Number(data.priorityId);
    if (!statuses.some((status) => status.id === statusId)) {
      toast.error("O status inicial não está disponível no banco de dados.");
      return;
    }
    if (!priorities.some((priority) => priority.id === priorityId)) {
      toast.error("A prioridade selecionada não está disponível no banco de dados.");
      return;
    }

    createTaskMutation.mutate({
      title: data.title,
      description: data.description || undefined,
      agentId: data.agentId ? Number(data.agentId) : undefined,
      statusId,
      priorityId,
      dueDate: data.dueDate ? new Date(data.dueDate) : undefined,
    });
  };

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-background text-foreground flex items-center justify-center">
        <p className="font-mono text-xs uppercase tracking-widest">Acesso Negado // Requer Autenticação</p>
      </div>
    );
  }

  return (
    <div className="min-h-full bg-background text-foreground">
      {/* Header */}
      <div className="technical-header px-6 py-8 border-b-2 border-foreground/30 bg-foreground/5">
        <div className="max-w-7xl mx-auto flex justify-between items-center">
          <div>
            <h1 className="text-4xl font-black mb-2 uppercase tracking-tighter italic">Registro de Missões</h1>
            <p className="text-muted-foreground font-mono text-xs uppercase">
              Total em Arquivo: <span className="text-accent font-bold">{tasksQuery.data?.length || 0}</span> // Filtradas: <span className="text-accent font-bold">{filteredTasks.length}</span>
            </p>
          </div>
          <Dialog open={isOpen} onOpenChange={setIsOpen}>
            <DialogTrigger asChild>
              <Button className="bg-accent text-accent-foreground hover:bg-accent/90 flex items-center gap-2 font-black uppercase tracking-widest text-xs h-12 px-8 shadow-[0_0_15px_rgba(var(--accent-rgb),0.3)]">
                <Plus className="w-4 h-4" /> Nova Missão
              </Button>
            </DialogTrigger>
            <DialogContent className="flex max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-2xl flex-col overflow-hidden border-2 border-foreground/20 bg-card">
              <DialogHeader className="mb-4 shrink-0 border-b border-foreground/10 pb-4">
                <DialogTitle className="text-3xl font-black uppercase italic tracking-tighter flex items-center gap-3">
                  <AlertCircle className="w-8 h-8 text-accent" />
                  Definir Nova Missão
                </DialogTitle>
              </DialogHeader>
              <Form {...form}>
                <form onSubmit={form.handleSubmit(onSubmit)} className="flex min-h-0 flex-1 flex-col overflow-hidden">
                  <div className="min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain pr-2">
                  <FormField
                    control={form.control}
                    name="title"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="text-[10px] font-black uppercase tracking-widest">Protocolo de Missão *</FormLabel>
                        <FormControl>
                          <Input placeholder="Ex.: Analisar relatório mensal" {...field} className="cad-box" autoFocus />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="description"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="text-[10px] font-black uppercase tracking-widest">Instruções</FormLabel>
                        <FormControl>
                          <Textarea placeholder="Descreva o objetivo e os critérios de conclusão da missão" {...field} className="cad-box min-h-24 max-h-48 resize-y overflow-y-auto field-sizing-fixed" />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <FormField
                      control={form.control}
                      name="agentId"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel className="text-[10px] font-black uppercase tracking-widest">Unidade responsável</FormLabel>
                          <Select
                            value={field.value || "unassigned"}
                            onValueChange={(value) => field.onChange(value === "unassigned" ? "" : value)}
                          >
                            <FormControl>
                              <SelectTrigger className="cad-box">
                                <SelectValue placeholder="Selecione uma unidade" />
                              </SelectTrigger>
                            </FormControl>
                            <SelectContent>
                              <SelectItem value="unassigned">Sem atribuição</SelectItem>
                              {(agentsQuery.data || []).map((agent) => (
                                <SelectItem key={agent.id} value={String(agent.id)}>{agent.name}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <FormField
                      control={form.control}
                      name="dueDate"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel className="text-[10px] font-black uppercase tracking-widest">Prazo (opcional)</FormLabel>
                          <FormControl>
                            <Input type="date" {...field} className="cad-box" />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <FormField
                      control={form.control}
                      name="statusId"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel className="text-[10px] font-black uppercase tracking-widest">Estado inicial — controlado pelo TR</FormLabel>
                          <Select onValueChange={field.onChange} value={field.value}>
                            <FormControl>
                              <SelectTrigger className="cad-box"><SelectValue placeholder="Selecione o status" /></SelectTrigger>
                            </FormControl>
                            <SelectContent>
                              {statuses.filter((status) => status.name.toUpperCase() === "PAUSED").map((status) => (
                                <SelectItem key={status.id} value={String(status.id)}>PAUSED — aguardando validação do TR</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <FormField
                      control={form.control}
                      name="priorityId"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel className="text-[10px] font-black uppercase tracking-widest">Prioridade</FormLabel>
                          <Select onValueChange={field.onChange} value={field.value}>
                            <FormControl>
                              <SelectTrigger className="cad-box"><SelectValue placeholder="Selecione a prioridade" /></SelectTrigger>
                            </FormControl>
                            <SelectContent>
                              {priorities.map((priority) => (
                                <SelectItem key={priority.id} value={String(priority.id)}>{priority.name}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>

                  </div>
                  <DialogFooter className="shrink-0 gap-3 border-t border-foreground/10 bg-card pt-4">
                    <Button type="button" variant="outline" onClick={() => setIsOpen(false)} className="uppercase font-black text-[10px] tracking-widest h-12 px-8 border-2">
                      Abortar
                    </Button>
                    <Button type="submit" disabled={createTaskMutation.isPending || statuses.length === 0 || priorities.length === 0} className="bg-accent text-accent-foreground font-black uppercase tracking-widest text-[10px] h-12 px-10">
                      Confirmar Protocolo
                    </Button>
                  </DialogFooter>
                </form>
              </Form>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {tasksQuery.isError && (
        <div className="px-6 pt-6">
          <Card role="alert" className="max-w-7xl mx-auto p-5 border-2 border-red-500/40 bg-red-500/5">
            <div className="flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-red-400 mt-0.5" />
              <div>
                <h2 className="font-black uppercase tracking-widest text-sm text-red-300">Não foi possível carregar as missões</h2>
                <p className="text-sm text-muted-foreground mt-1">O painel não deve tratar uma falha de banco como se houvesse zero missões.</p>
                <p className="font-mono text-xs text-red-200/80 mt-2">{tasksQuery.error.message}</p>
                <Button variant="outline" size="sm" className="mt-4" onClick={() => tasksQuery.refetch()}>Tentar novamente</Button>
              </div>
            </div>
          </Card>
        </div>
      )}

      {/* Filtros e Busca */}
      <div className="px-6 py-4 border-b border-foreground/20 bg-foreground/5">
        <div className="max-w-7xl mx-auto flex flex-wrap gap-6 items-center">
          <div className="relative flex-1 min-w-[300px]">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              placeholder="BUSCAR POR TÍTULO OU DESCRIÇÃO..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-12 cad-box h-12 font-mono text-xs uppercase font-black"
            />
          </div>
         
          <div className="flex gap-4 items-center">
            <Filter className="w-4 h-4 text-accent" />
            <Select value={filterStatus} onValueChange={setFilterStatus}>
              <SelectTrigger className="w-48 cad-box h-12 font-mono text-[10px] uppercase font-black">
                <SelectValue placeholder="STATUS" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all" className="font-black uppercase text-[10px]">TODOS OS STATUS</SelectItem>
                {statuses.map((status) => (
                  <SelectItem key={status.id} value={String(status.id)} className="font-black uppercase text-[10px]">{status.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={filterPriority} onValueChange={setFilterPriority}>
              <SelectTrigger className="w-48 cad-box h-12 font-mono text-[10px] uppercase font-black">
                <SelectValue placeholder="PRIORIDADE" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all" className="font-black uppercase text-[10px]">TODAS PRIORIDADES</SelectItem>
                {priorities.map((priority) => (
                  <SelectItem key={priority.id} value={String(priority.id)} className="font-black uppercase text-[10px]">{priority.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>

      {/* Tabela */}
      <div className="px-6 py-8">
        <div className="max-w-7xl mx-auto">
          <Card className="cad-card p-0 overflow-hidden border-2">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader className="bg-foreground/5">
                  <TableRow className="border-b-2 border-foreground/20 hover:bg-transparent">
                    <TableHead className="text-[10px] font-black uppercase tracking-widest text-accent py-6 pl-8">ID</TableHead>
                    <TableHead className="text-[10px] font-black uppercase tracking-widest text-accent py-6">Protocolo de Missão</TableHead>
                    {isAdmin && <TableHead className="text-[10px] font-black uppercase tracking-widest text-accent py-6">Criada por</TableHead>}
                    <TableHead className="text-[10px] font-black uppercase tracking-widest text-accent py-6">Unidade</TableHead>
                    <TableHead className="text-[10px] font-black uppercase tracking-widest text-accent py-6">Status</TableHead>
                    <TableHead className="text-[10px] font-black uppercase tracking-widest text-accent py-6">Prioridade</TableHead>
                    <TableHead className="text-[10px] font-black uppercase tracking-widest text-accent py-6 text-right pr-8">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredTasks.length > 0 ? (
                    filteredTasks.map((task) => {
                      const statusName = statuses.find((item) => item.id === task.statusId)?.name || `Status ${task.statusId}`;
                      const statusPresentation = STATUS_PRESENTATION[statusName.toUpperCase()] || {
                        color: "border-slate-500/50 text-slate-400",
                        icon: Clock,
                      };
                      const status = { label: statusName.toUpperCase(), ...statusPresentation };
                      const priorityName = priorities.find((item) => item.id === task.priorityId)?.name || `Prioridade ${task.priorityId}`;
                      const priority = {
                        label: priorityName.toUpperCase(),
                        color: PRIORITY_PRESENTATION[priorityName.toUpperCase()]?.color || "text-slate-400",
                      };
                      const StatusIcon = status.icon;
                      return (
                        <TableRow key={task.id} className="border-b border-foreground/10 hover:bg-foreground/5 transition-colors group">
                          <TableCell className="font-mono text-[10px] py-6 pl-8 font-black opacity-50">#{task.id.toString().padStart(4, '0')}</TableCell>
                          <TableCell className="py-6">
                            <div className="flex flex-col">
                              <span className="text-sm font-black uppercase tracking-tight group-hover:text-accent transition-colors">{task.title}</span>
                              <span className="text-[10px] text-muted-foreground font-bold truncate max-w-[300px] mt-1 italic">"{task.description}"</span>
                              <span className={`text-[9px] font-black uppercase tracking-widest mt-2 ${task.githubSyncStatus === "synced" ? "text-emerald-500" : "text-amber-500"}`}>
                                GitHub: {task.githubSyncStatus || "pending"}
                              </span>
                            </div>
                          </TableCell>
                          {isAdmin && (
                            <TableCell className="py-6">
                              <div className="flex flex-col">
                                <span className="text-[10px] font-black uppercase tracking-widest">{task.creatorLabel}</span>
                                {task.creatorType !== "system" && task.creatorEmail && (
                                  <span className="text-[10px] text-muted-foreground mt-1">{task.creatorEmail}</span>
                                )}
                              </div>
                            </TableCell>
                          )}
                          <TableCell className="py-6">
                            <div className="flex items-center gap-2">
                              <Cpu className="w-3 h-3 text-accent" />
                              <span className="text-[10px] font-black uppercase tracking-widest">{task.agentId ? `AGENTE #${task.agentId}` : "NÃO ATRIBUÍDA"}</span>
                            </div>
                          </TableCell>
                          <TableCell className="py-6">
                            <Badge variant="outline" className={`flex items-center gap-2 w-fit px-3 py-1 border-2 font-black text-[9px] ${status.color}`}>
                              <StatusIcon className="w-3 h-3" />
                              {status.label}
                            </Badge>
                          </TableCell>
                          <TableCell className="py-6">
                            <span className={`text-[10px] font-black tracking-widest ${priority.color}`}>{priority.label}</span>
                          </TableCell>
                          <TableCell className="py-6 text-right pr-8">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => navigate(`/tasks/${task.id}`)}
                              className="text-[10px] font-black uppercase tracking-widest hover:text-accent hover:bg-accent/10"
                            >
                              Gerenciar
                            </Button>
                          </TableCell>
                        </TableRow>
                      );
                    })
                  ) : (
                    <TableRow>
                      <TableCell colSpan={isAdmin ? 7 : 6} className="text-center py-20">
                        <p className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground font-black">Nenhuma missão encontrada nos registros.</p>
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
