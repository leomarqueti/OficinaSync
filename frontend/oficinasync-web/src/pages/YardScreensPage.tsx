import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Loader2, MonitorPlay, Tv } from "lucide-react";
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
import { BigButton, PageHeader, TextField } from "@/components/kit";
import { apiFetch } from "@/lib/api";
import { useDarkTheme } from "@/hooks/useDarkTheme";
import { isOfficeRole, useMe } from "@/lib/me";
import { elapsedLabel } from "@/lib/yardBoard";

type Screen = { screen_id: number; name: string; paired_at: string | null; last_seen_at: string | null };

/** A TV pede a cada 20 s e grava "visto" no máximo a cada minuto: 3 min sem sinal = desligada/sem internet. */
const ONLINE_WINDOW_MS = 3 * 60 * 1000;

/**
 * TV do pátio (escritório): liga uma TV digitando o código que ela mostra, vê quais estão
 * ligadas e desliga a que não deve mais mostrar nada. Nenhuma TV fica logada como ninguém.
 */
export function YardScreensPage() {
  useDarkTheme();
  const { me, loading } = useMe();
  const office = isOfficeRole(me?.role);

  const [screens, setScreens] = useState<Screen[] | null>(null);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const [toRevoke, setToRevoke] = useState<Screen | null>(null);

  const load = useCallback(async () => {
    try {
      setScreens(await apiFetch<Screen[]>("/yard-board/screens"));
    } catch {
      setScreens([]);
    }
  }, []);

  useEffect(() => {
    if (office) void load();
  }, [office, load]);

  const cleanCode = code.toUpperCase().replace(/[^A-Z0-9]/g, "");

  async function claim() {
    setSaving(true);
    try {
      const res = await apiFetch<{ name: string }>("/yard-board/screens", {
        method: "POST",
        json: { code: cleanCode, ...(name.trim() ? { name: name.trim() } : {}) },
      });
      toast.success(`${res.name} ligada. Em alguns segundos os carros aparecem nela.`);
      setCode("");
      setName("");
      void load();
    } catch {
      // o toast de erro já sai do apiFetch (código vencido, sem permissão…)
    } finally {
      setSaving(false);
    }
  }

  async function revoke(screen: Screen) {
    try {
      await apiFetch(`/yard-board/screens/${screen.screen_id}`, { method: "DELETE" });
      toast.success(`${screen.name} desligada. Ela volta a mostrar só um código.`);
      void load();
    } finally {
      setToRevoke(null);
    }
  }

  if (loading) {
    return (
      <div className="flex justify-center p-10">
        <Loader2 className="h-6 w-6 animate-spin text-white/60" />
      </div>
    );
  }

  if (!office) {
    return (
      <div className="mx-auto max-w-2xl p-6">
        <PageHeader title="TV do pátio" />
        <p className="mt-4 text-white/70">Só o escritório (dono e recepção) liga ou desliga a TV do pátio.</p>
      </div>
    );
  }

  const tvAddress = `${window.location.origin}/patio`;

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-6 p-6">
      <PageHeader
        title="TV do pátio"
        subtitle="Mostra cada carro em serviço, quem está mexendo e a etapa em cores. Atualiza sozinha."
      />

      <section className="flex flex-col gap-4 rounded-2xl border border-white/10 bg-white/[0.03] p-5">
        <h2 className="flex items-center gap-2 text-lg font-bold">
          <MonitorPlay className="h-5 w-5 text-brand" /> Ligar uma TV
        </h2>
        <ol className="list-decimal space-y-1 pl-5 text-white/80">
          <li>
            No navegador da TV, abra <span className="font-mono font-semibold text-white">{tvAddress}</span>
          </li>
          <li>Ela mostra um código de 6 letras e números. Digite aqui embaixo.</li>
        </ol>

        <TextField
          id="tv-code"
          label="Código que aparece na TV"
          placeholder="Ex.: K7M 4QX"
          autoCapitalize="characters"
          autoComplete="off"
          maxLength={9}
          value={code}
          onChange={(e) => setCode(e.target.value)}
          className="font-mono text-2xl tracking-[0.2em] uppercase"
        />
        <TextField
          id="tv-name"
          label="Nome da TV (opcional)"
          placeholder="TV do pátio"
          maxLength={60}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <BigButton
          onClick={claim}
          disabled={saving || cleanCode.length !== 6}
          hint={cleanCode.length !== 6 ? "Digite os 6 caracteres do código." : undefined}
          icon={saving ? <Loader2 className="h-5 w-5 animate-spin" /> : <Tv className="h-5 w-5" />}
        >
          Ligar TV
        </BigButton>

        <p className="text-sm text-white/60">
          A TV não fica logada como ninguém e só consegue ver o painel. Não aparece nome nem telefone do cliente,
          valores, comissões nem anotações internas.
        </p>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-bold">TVs ligadas</h2>
        {screens === null ? (
          <Loader2 className="h-5 w-5 animate-spin text-white/60" />
        ) : screens.length === 0 ? (
          <p className="text-white/60">Nenhuma TV ligada ainda.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {screens.map((s) => {
              const online = s.last_seen_at && Date.now() - new Date(s.last_seen_at).getTime() < ONLINE_WINDOW_MS;
              return (
                <li
                  key={s.screen_id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-4"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{s.name}</p>
                    <p className="text-sm text-white/60">
                      <span className={online ? "text-brand" : "text-white/50"}>
                        {online ? "Mostrando agora" : "Sem sinal"}
                      </span>
                      {s.last_seen_at && ` · visto ${elapsedLabel(s.last_seen_at)}`}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setToRevoke(s)}
                    className="h-11 shrink-0 rounded-lg border border-red-400/40 px-4 text-sm font-semibold text-red-300 hover:bg-red-400/10"
                  >
                    Desligar
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <AlertDialog open={toRevoke !== null} onOpenChange={(open) => !open && setToRevoke(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Desligar {toRevoke?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              Ela para de mostrar os carros na hora e volta a mostrar só um código. Pra ligar de novo, é só digitar o
              código novo aqui.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => toRevoke && void revoke(toRevoke)}>Desligar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
