// Motivos de link bloqueado. Módulo sem dependências: o servidor e a tela da Esteira usam as mesmas constantes.
// Os textos antigos já gravados em grupo_esteira continuam reconhecidos (listas *_ANTIGOS).

export const MSG_LINK_AGREGADOR =
  "Esta oferta não tem link oficial de loja (Amazon, Mercado Livre, Shopee ou AliExpress) e não foi enviada. Troque o link pelo da página da loja ou gere o link de afiliado com a sua conta.";
export const MSG_SEM_SUA_TAG =
  "O link desta oferta não tem a sua tag de afiliado (ou é um link curto de outra pessoa) e não foi enviado. Confira as suas tags em Afiliados e gere o link de novo.";
export const MSG_LISTA_OUTRO_PERFIL =
  "Esta oferta aponta para uma lista do Mercado Livre de outro perfil e não foi enviada. Troque o link pelo de uma lista do seu próprio perfil (o mesmo usuário da sua tag de afiliado do Mercado Livre).";
export const MSG_LISTA_SEM_TAG =
  "Esta oferta aponta para uma lista do Mercado Livre e não foi enviada, porque falta a tag completa do Mercado Livre (usuário e ID) para conferir se a lista é sua. Configure a tag em Afiliados e use o link de uma lista do seu próprio perfil.";

/** Marca da oferta não existe mais (não é problema de link, por isso fica fora de MOTIVOS_DE_LINK). */
export const MSG_MARCA_APAGADA =
  "A marca desta oferta foi apagada e ela não foi enviada. Descarte esta oferta e cadastre de novo em uma marca que existe.";

/** Aviso curto do selo da Esteira clássica (Telegram/webhook): o que vai acontecer e o que fazer. Sem entrada aqui, vale a mensagem completa. */
const AVISOS_CURTOS: Record<string, string> = {
  [MSG_LINK_AGREGADOR]: "Não vai sair no Telegram/webhook: o link não é de uma loja oficial. Troque pelo link da página da loja.",
  [MSG_SEM_SUA_TAG]: "Não vai sair no Telegram/webhook: o link não tem a sua tag de afiliado. Confira as tags em Afiliados e gere o link de novo.",
  [MSG_LISTA_OUTRO_PERFIL]: "Não vai sair no Telegram/webhook: é lista do Mercado Livre de outro perfil. Use uma lista do seu perfil.",
  [MSG_LISTA_SEM_TAG]: "Não vai sair no Telegram/webhook: falta a tag completa do Mercado Livre. Configure em Afiliados.",
  [MSG_MARCA_APAGADA]: "Não vai sair no Telegram/webhook: a marca desta oferta foi apagada. Descarte esta oferta e cadastre de novo em uma marca que existe.",
};
export const avisoCurto = (motivo: string) => AVISOS_CURTOS[motivo] ?? motivo;

/** Textos curtos que a Esteira gravava antes das mensagens completas. */
const SEM_LINK_ANTIGO = "Sem link oficial de loja";
const SEM_TAG_ANTIGO = "Link sem a sua tag de afiliado";

export const MOTIVOS_SEM_LINK = [MSG_LINK_AGREGADOR, SEM_LINK_ANTIGO];
export const MOTIVOS_SEM_TAG = [MSG_SEM_SUA_TAG, SEM_TAG_ANTIGO];
export const MOTIVOS_LISTA = [MSG_LISTA_OUTRO_PERFIL, MSG_LISTA_SEM_TAG];
/** Descartes automáticos que o religar e a troca de link reavaliam. */
export const MOTIVOS_DE_LINK = [...MOTIVOS_SEM_LINK, ...MOTIVOS_SEM_TAG, ...MOTIVOS_LISTA];

/** O link tem que mudar: "voltar para a fila" não adianta. */
export const motivoPedeNovoLink = (motivo: string | null | undefined) =>
  MOTIVOS_SEM_LINK.includes(motivo || "") || MOTIVOS_LISTA.includes(motivo || "") || /^Esta oferta aponta para uma lista do Mercado Livre/.test(motivo || "");

export const marcadores = (n: number) => Array(n).fill("?").join(", ");
