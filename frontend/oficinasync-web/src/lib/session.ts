import { stopChat } from "./chatClient";
import { clearMeCache } from "./me";

/** Sai da conta (usado no menu lateral e na tela "Eu" do modo simples). */
export function logout(navigate: (to: string) => void): void {
  let token: string | null = null;
  try {
    token = localStorage.getItem("token");
  } catch {
    // storage bloqueado
  }
  // para o chat ao vivo e os avisos deste aparelho (não deixa o próximo login receber os do anterior)
  void stopChat(token);
  try {
    localStorage.removeItem("token");
  } catch {
    // storage bloqueado: nada a remover
  }
  clearMeCache();
  navigate("/login");
}
