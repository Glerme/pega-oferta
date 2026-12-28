import { redirect } from "next/navigation";
import { estaInstalado, usuarioAtual, type Usuario } from "./auth";
import { termosAceitos } from "./termos";

/**
 * Entrada das telas do painel: conta criada, login e termos aceitos.
 * Toda tela do (painel) que roda no servidor chama isto na primeira linha, antes de ler o banco.
 */
export async function exigirLogin(): Promise<Usuario> {
  if (!estaInstalado()) redirect("/instalar");
  const usuario = await usuarioAtual();
  if (!usuario) redirect("/entrar");
  // Termos novos (ou nunca aceitos): le e aceita antes de usar o painel
  if (!termosAceitos()) redirect("/termos");
  return usuario;
}
