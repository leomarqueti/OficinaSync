import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Bell, KeyRound, Loader2, LogOut, Percent } from "lucide-react";
import { BigButton } from "@/components/kit";
import { useShellMode } from "@/components/shell/ModeContext";
import { logout } from "@/lib/session";
import { Button } from "@/components/ui/button";
import { PasswordStrength } from "@/components/fields/PasswordStrength";
import { apiFetch } from "@/lib/api";
import { isStrongPassword } from "@/lib/validators";
import { useDarkTheme } from "@/hooks/useDarkTheme";
import { isOfficeRole, patchMeCache, useMe } from "@/lib/me";
import { AvatarPicker } from "@/components/team/AvatarPicker";
import type { Face } from "@/components/kit";
import { resetTour } from "@/lib/tours";
import { fieldClass } from "@/components/kit";

const inputClass = fieldClass;

export function SettingsPage() {
  useDarkTheme();
  const navigate = useNavigate();
  const { mode } = useShellMode();
  const { me } = useMe();

  const [myFace, setMyFace] = useState<Face | null>(null);
  const face: Face | null = myFace ?? (me ? { user_id: me.user_id, name: me.name, avatar_url: me.avatar_url ?? null } : null);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const passwordsMatch = newPassword.length > 0 && newPassword === confirmPassword;
  const canSubmit =
    currentPassword.length > 0 && isStrongPassword(newPassword) && passwordsMatch;

  const submit = async () => {
    if (!canSubmit) return;

    try {
      setLoading(true);
      await apiFetch("/users/me/password", {
        method: "PATCH",
        json: { current_password: currentPassword, new_password: newPassword },
      });
      toast.success("Senha atualizada com sucesso.");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch {
      // apiFetch já mostrou o toast de erro
    } finally {
      setLoading(false);
    }
  };

  return (
    <>

        <div className="min-h-full p-4 text-foreground md:p-6">
          <div className="mx-auto max-w-2xl">
            <div className="flex items-center gap-3">
              <div>
                <h1 className="text-2xl font-bold tracking-tight">Configurações</h1>
                <p className="text-sm text-muted-foreground">
                  Gerencie sua conta e preferências
                </p>
              </div>
            </div>

            {mode === "simple" && (
              <section aria-label="Atalhos" className="mt-6 flex flex-col gap-3">
                <BigButton variant="secondary" icon={<Percent />} onClick={() => navigate("/comissoes")}>
                  Minhas comissões
                </BigButton>
              </section>
            )}

            {face && (
              <div className="mt-6 rounded-3xl border border-border bg-card p-6">
                <h2 className="text-lg font-semibold">Sua foto</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Aparece redonda nas OS em que você trabalha, pro escritório ver quem está em cada carro.
                </p>
                <div className="mt-4">
                  <AvatarPicker
                    face={face}
                    size="lg"
                    withLabels
                    onChanged={(next) => {
                      setMyFace(next);
                      patchMeCache({ avatar_url: next.avatar_url });
                    }}
                  />
                </div>
              </div>
            )}

            {isOfficeRole(me?.role) && (
              <div className="mt-6 rounded-3xl border border-border bg-card p-6">
                <div className="flex items-center gap-2">
                  <Bell className="h-5 w-5 text-brand" />
                  <h2 className="text-lg font-semibold">Lembretes de serviço</h2>
                </div>
                <p className="mt-1 text-sm text-muted-foreground">
                  De quanto em quanto tempo ou KM cada serviço precisa ser refeito (troca de óleo, fluido de freio...). O escritório vê quem está vencendo e manda a mensagem pelo WhatsApp.
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button variant="outline" onClick={() => navigate("/lembretes/prazos")}>
                    Configurar prazos
                  </Button>
                  <Button variant="ghost" onClick={() => navigate("/lembretes")}>
                    Ver lembretes
                  </Button>
                </div>
              </div>
            )}

            <div className="mt-6 rounded-3xl border border-border bg-card p-6">
              <div className="flex items-center gap-2">
                <KeyRound className="h-5 w-5 text-brand" />
                <h2 className="text-lg font-semibold">Trocar senha</h2>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                Escolha uma senha forte e diferente das anteriores.
              </p>

              <form
                className="mt-6 flex flex-col gap-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  submit();
                }}
              >
                <div className="flex flex-col gap-2">
                  <label htmlFor="current" className="text-sm font-medium">
                    Senha atual
                  </label>
                  <input
                    id="current"
                    type="password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    className={inputClass}
                  />
                </div>

                <div className="flex flex-col gap-2">
                  <label htmlFor="new" className="text-sm font-medium">
                    Nova senha
                  </label>
                  <input
                    id="new"
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className={inputClass}
                  />
                  <PasswordStrength password={newPassword} />
                </div>

                <div className="flex flex-col gap-2">
                  <label htmlFor="confirm" className="text-sm font-medium">
                    Confirmar nova senha
                  </label>
                  <input
                    id="confirm"
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className={inputClass}
                  />
                  {confirmPassword.length > 0 && !passwordsMatch && (
                    <p className="text-xs text-red-400">As senhas não coincidem.</p>
                  )}
                </div>

                <Button
                  type="submit"
                  className="h-11 w-fit bg-brand text-brand-foreground hover:bg-brand/90"
                  disabled={loading || !canSubmit}
                >
                  {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  {loading ? "Salvando..." : "Salvar nova senha"}
                </Button>
              </form>
            </div>

            <div className="mt-6 rounded-3xl border border-border bg-card p-6">
              <h2 className="text-lg font-semibold">Passo a passo</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Reveja o tour rápido que mostra como usar o sistema.
              </p>
              <Button
                variant="outline"
                className="mt-4 h-11"
                onClick={() => {
                  if (me) resetTour(localStorage, me.user_id);
                  navigate("/dashboard");
                }}
              >
                Rever passo a passo
              </Button>
            </div>

            {mode === "simple" && (
              <div className="mt-10 border-t border-white/10 pt-6">
                <BigButton variant="secondary" icon={<LogOut />} onClick={() => logout(navigate)}>
                  Sair da conta
                </BigButton>
              </div>
            )}
          </div>
        </div>
    </>
  );
}
