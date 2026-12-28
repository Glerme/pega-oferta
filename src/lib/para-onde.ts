// Todo aviso que tem conserto leva ao lugar do conserto. A mensagem continua a mesma; aqui se diz onde resolver.

export interface Lugar {
  href: string;
  /** O caminho no menu, como a pessoa ve. */
  onde: string;
}

const lugar = (href: string, ...passos: string[]): Lugar => ({ href, onde: passos.join(" > ") });

const HORARIO_ZAP = lugar("/whatsapp#horario", "WhatsApp", "Funil", "Horário e limites");
const NUMEROS = lugar("/conexoes", "WhatsApp", "Números");
const LOJAS: Array<[RegExp, Lugar]> = [
  [/mercado livre|matt_/i, lugar("/marcas#mercadolivre", "Afiliado", "Mercado Livre")],
  [/amazon/i, lugar("/marcas#amazon", "Afiliado", "Amazon")],
  [/shopee/i, lugar("/marcas#shopee", "Afiliado", "Shopee")],
  [/aliexpress/i, lugar("/marcas#aliexpress", "Afiliado", "AliExpress")],
  [/awin/i, lugar("/marcas#awin", "Afiliado", "Awin")],
];

/** Na ordem: a primeira que combina vale. */
const LUGARES: Array<[RegExp, Lugar]> = [
  [/^Fora do horário de envio do WhatsApp|^O WhatsApp já mandou os|^Intervalo de \d+s entre envios|modo teste/i, HORARIO_ZAP],
  [/^Fora do horário do Telegram|^Este canal já postou/i, lugar("/telegram/canais#regras", "Telegram", "Canais", "Horário e limites")],
  [/^Fora do horário das redes|^Este perfil já postou/i, lugar("/redes/contas#regras", "Redes", "Contas", "Regras")],
  [/segurou tudo|envios estão segurados|destino livre: já saiu ou está segurado/i, lugar("/ia#arrumar", "Sua IA", "Para arrumar")],
  [/só dá o link para quem é admin|não liberou o link/i, lugar("/cascata#convites", "WhatsApp", "Grupos e canais", "Link de convite")],
  [/bot primeiro|bot deste canal foi desligado|@BotFather/i, lugar("/telegram/canais#bots", "Telegram", "Canais", "Bots")],
  [/bot (saiu|não pode postar)|ponha o bot como administrador/i, lugar("/telegram/canais", "Telegram", "Canais")],
  [/canal (não encontrado|desconectado ou bloqueado) no buffer/i, lugar("/redes/contas#canais", "Redes", "Contas", "Canais")],
  [/chave do buffer|conta do buffer|recusou a chave.*buffer|buffer → api/i, lugar("/redes/contas#contas", "Redes", "Contas", "Contas do Buffer")],
  [/ligue uma ia|preciso de uma ia|\bia (está desligada|chegou no teto|não respondeu)|falta (a chave|o endereço) da ia|a chave não foi aceita|conta está sem crédito|esse modelo não existe/i, lugar("/ia#ajustes", "Sua IA", "Modelo e gasto")],
  [/ligue as conversas|conversas estão desligadas/i, lugar("/conversas", "WhatsApp", "Conversas")],
  [/(mercado livre pediu login|entre no mercado livre)/i, LOJAS[0][1]],
  [/não tem a sua tag de afiliado|pôr a sua tag nesse link|link sem a sua tag|^tag d[ao] .*inválida|appid e secret|awin recusou|relatório da shopee|devolve venda ainda/i, lugar("/marcas", "Afiliado")],
  [/fonte de site de terceiro|nenhuma fonte ligada/i, lugar("/fontes#sites", "Ofertas", "Fontes")],
  [/preço ainda está sendo conferido|sala de quebra segurou/i, lugar("/quebra", "Ofertas", "Sala de quebra")],
  [/contato não tem telefone/i, lugar("/crm", "WhatsApp", "Pedidos")],
  [/(whatsapp|servi[cç]o).*(deslig|desconect|offline|reconect|nao esta rodando|não respondeu)|conecte o whatsapp|essa conexão não existe mais|(evolution|z-api|webhook) (retornou|na)|url do webhook|url da z-api|evolution api\./i, NUMEROS],
  [/falta aceitar os termos/i, lugar("/termos", "Termos de uso")],
  [/^entre no painel|faça login/i, lugar("/entrar", "Entrar")],
];

/** Onde se resolve esse aviso, ou null quando nao ha o que abrir (ex.: "tente de novo"). */
export function paraOnde(texto: string | null | undefined): Lugar | null {
  if (!texto) return null;
  const achado = LUGARES.find(([r]) => r.test(texto))?.[1];
  // Aviso de tag que diz a loja: abre direto a dela. Citar varias lojas de uma vez nao conta
  if (achado?.href === "/marcas") {
    const lojas = LOJAS.filter(([r]) => r.test(texto));
    return lojas.length === 1 ? lojas[0][1] : achado;
  }
  return achado ?? null;
}
