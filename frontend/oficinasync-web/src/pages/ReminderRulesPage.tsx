import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { ArrowLeft, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { StatusChip, fieldClassCompact, textAreaClass } from "@/components/kit";
import { apiFetch } from "@/lib/api";
import { useDarkTheme } from "@/hooks/useDarkTheme";
import { isOfficeRole, useMe } from "@/lib/me";
import {
  DEFAULT_MESSAGE,
  MESSAGE_FIELDS,
  intervalText,
  missingTemplates,
  parseTerms,
  type ReminderRule,
  type RuleDraft,
} from "@/lib/reminders";

type Form = {
  rule_id: number | null;
  name: string;
  terms: string;
  months: string;
  km: string;
  message: string;
  is_active: boolean;
};

const emptyForm = (draft?: RuleDraft): Form => ({
  rule_id: null,
  name: draft?.name ?? "",
  terms: draft?.terms.join("\n") ?? "",
  months: draft?.interval_months ? String(draft.interval_months) : "",
  km: draft?.interval_km ? String(draft.interval_km) : "",
  message: "",
  is_active: true,
});

const ruleToForm = (r: ReminderRule): Form => ({
  rule_id: r.rule_id,
  name: r.name,
  terms: r.terms.join("\n"),
  months: r.interval_months ? String(r.interval_months) : "",
  km: r.interval_km ? String(r.interval_km) : "",
  message: r.message_template ?? "",
  is_active: r.is_active,
});

const toNumber = (s: string) => {
  const n = Number(s.replace(/\D/g, ""));
  return s.trim() && n > 0 ? n : null;
};

/** Escritório: de quanto em quanto tempo (ou KM) cada serviço precisa ser refeito. */
export function ReminderRulesPage() {
  useDarkTheme();
  const navigate = useNavigate();
  const { me } = useMe();
  const office = isOfficeRole(me?.role);

  const [rules, setRules] = useState<ReminderRule[] | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [saving, setSaving] = useState(false);
  const [adding, setAdding] = useState(false);
  const [toDelete, setToDelete] = useState<ReminderRule | null>(null);

  const load = useCallback(async () => {
    try {
      setRules(await apiFetch<ReminderRule[]>("/reminder-rules", { silent: true }));
    } catch {
      setRules([]);
    }
  }, []);

  useEffect(() => {
    if (office) load();
  }, [office, load]);

  const templates = missingTemplates(rules ?? []);

  const addAllTemplates = async () => {
    setAdding(true);
    try {
      for (const t of templates) await apiFetch("/reminder-rules", { method: "POST", json: t });
      toast.success("Modelos adicionados. Ajuste o que quiser.");
    } catch {
      // apiFetch já avisou
    } finally {
      setAdding(false);
      await load();
    }
  };

  const save = async () => {
    if (!form) return;
    const terms = parseTerms(form.terms);
    const months = toNumber(form.months);
    const km = toNumber(form.km);
    if (!form.name.trim()) return toast.error("Dê um nome ao serviço.");
    if (terms.length === 0) return toast.error("Diga pelo menos uma palavra que aparece na OS, como \"troca oleo\".");
    if (!months && !km) return toast.error("Preencha o prazo em meses, em KM ou os dois.");
    const body = {
      name: form.name.trim(),
      terms,
      interval_months: months,
      interval_km: km,
      message_template: form.message.trim() || null,
      is_active: form.is_active,
    };
    setSaving(true);
    try {
      if (form.rule_id) await apiFetch(`/reminder-rules/${form.rule_id}`, { method: "PATCH", json: body });
      else await apiFetch("/reminder-rules", { method: "POST", json: body });
      toast.success("Prazo salvo.");
      setForm(null);
      await load();
    } catch {
      // apiFetch já avisou
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!toDelete) return;
    try {
      await apiFetch(`/reminder-rules/${toDelete.rule_id}`, { method: "DELETE" });
      toast.success("Prazo apagado.");
      await load();
    } catch {
      // apiFetch já avisou
    } finally {
      setToDelete(null);
    }
  };

  if (me && !office) {
    return (
      <div className="min-h-full p-4 text-foreground md:p-6">
        <div className="mx-auto max-w-3xl space-y-3">
          <h1 className="text-2xl font-bold tracking-tight">Prazos dos serviços</h1>
          <p className="text-sm text-muted-foreground">Quem configura os prazos é o escritório (dono e recepção).</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-full p-4 text-foreground md:p-6">
      <div className="mx-auto max-w-3xl space-y-5">
        <div className="flex items-start gap-3">
          <Button variant="ghost" size="icon" aria-label="Voltar para os lembretes" onClick={() => navigate("/lembretes")}>
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Prazos dos serviços</h1>
            <p className="text-sm text-muted-foreground">
              Vale o que vencer primeiro: o tempo ou o KM. O KM de hoje é estimado pela média que o carro roda entre as visitas.
            </p>
          </div>
        </div>

        {rules === null && <Loader2 className="h-5 w-5 animate-spin" />}

        {rules !== null && templates.length > 0 && (
          <section className="space-y-3 rounded-3xl border border-border bg-card p-5">
            <h2 className="text-lg font-semibold">Modelos prontos</h2>
            <p className="text-sm text-muted-foreground">Toque num para revisar antes de salvar, ou adicione todos e ajuste depois.</p>
            <div className="flex flex-wrap gap-2">
              {templates.map((t) => (
                <button
                  key={t.name}
                  type="button"
                  onClick={() => setForm(emptyForm(t))}
                  className="rounded-full border border-input px-3 py-2 text-left text-sm hover:bg-muted"
                >
                  <strong>{t.name}</strong> <span className="text-muted-foreground">{intervalText(t)}</span>
                </button>
              ))}
            </div>
            <Button variant="outline" className="h-10" onClick={addAllTemplates} disabled={adding}>
              {adding && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Adicionar todos ({templates.length})
            </Button>
          </section>
        )}

        {rules !== null && (
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-semibold">Serviços com prazo ({rules.length})</h2>
              <Button className="h-10 bg-brand text-brand-foreground hover:bg-brand/90" onClick={() => setForm(emptyForm())}>
                <Plus className="mr-2 h-4 w-4" />
                Novo
              </Button>
            </div>
            {rules.length === 0 && <p className="text-sm text-muted-foreground">Nenhum ainda. Comece pelos modelos prontos acima.</p>}
            {rules.map((r) => (
              <div key={r.rule_id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-card p-4">
                <div className="min-w-0">
                  <p className="font-semibold">
                    {r.name} {!r.is_active && <StatusChip tone="neutral">Pausado</StatusChip>}
                  </p>
                  <p className="text-sm text-muted-foreground">{intervalText(r)}</p>
                  <p className="text-xs text-muted-foreground">Conta quando a OS tem: {r.terms.join(", ")}</p>
                </div>
                <div className="flex gap-1">
                  <Button variant="ghost" size="icon" aria-label={`Editar ${r.name}`} onClick={() => setForm(ruleToForm(r))}>
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button variant="ghost" size="icon" aria-label={`Apagar ${r.name}`} onClick={() => setToDelete(r)}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            ))}
          </section>
        )}
      </div>

      <Sheet open={form !== null} onOpenChange={(o) => !o && setForm(null)}>
        <SheetContent side="bottom" className="max-h-[90vh] overflow-y-auto rounded-t-3xl">
          <SheetHeader>
            <SheetTitle>{form?.rule_id ? "Editar prazo" : "Novo prazo"}</SheetTitle>
            <SheetDescription>Quando a OS concluída tiver um desses serviços ou peças, o prazo começa a contar.</SheetDescription>
          </SheetHeader>
          {form && (
            <div className="space-y-4 px-4 pb-8">
              <label className="block space-y-1 text-sm font-medium">
                <span>Nome do serviço</span>
                <input className={fieldClassCompact} maxLength={80} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Ex: Troca de óleo" />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1 text-sm font-medium">
                  <span>A cada (meses)</span>
                  <input className={fieldClassCompact} inputMode="numeric" value={form.months} onChange={(e) => setForm({ ...form, months: e.target.value })} placeholder="6" />
                </label>
                <label className="block space-y-1 text-sm font-medium">
                  <span>Ou a cada (km)</span>
                  <input className={fieldClassCompact} inputMode="numeric" value={form.km} onChange={(e) => setForm({ ...form, km: e.target.value })} placeholder="10000" />
                </label>
              </div>
              <label className="block space-y-1 text-sm font-medium">
                <span>Palavras que aparecem na OS (uma por linha)</span>
                <textarea className={textAreaClass} value={form.terms} onChange={(e) => setForm({ ...form, terms: e.target.value })} placeholder={"troca oleo\nfiltro oleo"} />
                <span className="block text-xs font-normal text-muted-foreground">
                  Conta se a descrição do serviço ou da peça tiver todas as palavras de uma linha, em qualquer ordem. Acento e maiúscula não importam.
                </span>
              </label>
              <label className="block space-y-1 text-sm font-medium">
                <span>Mensagem pro cliente (opcional)</span>
                <textarea className={textAreaClass} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} placeholder={DEFAULT_MESSAGE} />
                <span className="block text-xs font-normal text-muted-foreground">
                  Em branco usa a mensagem padrão. Pode usar: {MESSAGE_FIELDS.map((f) => `${f.tag} (${f.label})`).join(", ")}.
                </span>
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} />
                Ativo (desmarque para pausar sem apagar)
              </label>
              <div className="flex gap-2">
                <Button className="h-11 flex-1 bg-brand text-brand-foreground hover:bg-brand/90" onClick={save} disabled={saving}>
                  {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Salvar
                </Button>
                <Button variant="outline" className="h-11" onClick={() => setForm(null)}>
                  Cancelar
                </Button>
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>

      <AlertDialog open={toDelete !== null} onOpenChange={(o) => !o && setToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Apagar {toDelete?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              Os lembretes desse serviço somem da lista, junto com o que já foi marcado (lembrado, adiado). Se for só para parar um tempo, edite e desmarque "Ativo".
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={remove}>Apagar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
