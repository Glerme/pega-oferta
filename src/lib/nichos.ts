// Catalogo de nichos: cada grupo escolhe os seus, cada oferta e classificada aqui.
// Palavra com "!" no fim so casa a palavra inteira (ex.: "pet!" nao pega "peteca").
// Sem "!", casa o comeco da palavra (ex.: "game" pega "gamer" e "games").

export interface FonteNicho {
  nome: string;
  url: string;
}

export interface Nicho {
  id: string;
  nome: string;
  palavras: string[];
  fontes: FonteNicho[];
}

const promobit = (slug: string, nome: string): FonteNicho => ({
  nome: `Promobit · ${nome}`,
  url: `https://www.promobit.com.br/promocoes/${slug}/`,
});

const PALAVRAS_AUTOMOTIVAS = [
  "pneu", "carro", "automotivo", "oleo de motor", "capacete", "som automotivo", "calibrador", "aspirador automotivo",
];

export const NICHOS: Nicho[] = [
  {
    id: "tech",
    nome: "Tech & Informática",
    palavras: [
      "notebook", "pc!", "computador", "monitor", "ssd", "hd!", "placa de video", "placa mae", "processador",
      "ryzen", "intel", "memoria ram", "teclado", "mouse", "webcam", "roteador", "impressora", "fone",
      "headset", "earbud", "caixa de som", "soundbar", "tv!", "smart tv", "televis", "tablet", "ipad",
      "kindle", "smartwatch", "smartband", "apple watch", "carregador", "power bank", "cabo usb",
      "filtro de linha", "alexa", "echo dot", "projetor", "camera", "drone", "pendrive", "cartao de memoria",
      "water cooler", "gabinete", "fonte atx", "nobreak", "airpods", "jbl",
    ],
    fontes: [promobit("informatica", "Informática"), promobit("eletronicos-audio-e-video", "Eletrônicos, Áudio e Vídeo")],
  },
  {
    id: "celulares",
    nome: "Celulares",
    palavras: [
      "celular", "smartphone", "iphone", "galaxy", "motorola", "moto g", "xiaomi", "redmi", "poco!",
      "realme", "capinha", "capa para celular", "pelicula",
    ],
    fontes: [promobit("smartphones-tablets-e-telefones", "Celulares e Tablets")],
  },
  {
    id: "games",
    nome: "Games",
    palavras: [
      "game", "playstation", "ps4!", "ps5!", "xbox", "nintendo", "switch!", "console", "dualsense",
      "controle sem fio", "joystick", "steam", "jogo!", "jogos!",
    ],
    fontes: [promobit("games", "Games e Consoles")],
  },
  {
    id: "casa",
    nome: "Casa & Cozinha",
    palavras: [
      "airfryer", "air fryer", "fritadeira", "cafeteira", "liquidificador", "batedeira", "panela", "frigideira",
      "micro-ondas", "microondas", "geladeira", "refrigerador", "fogao", "cooktop", "forno", "aspirador",
      "robo aspirador", "ventilador", "ar condicionado", "ar-condicionado", "maquina de lavar", "lava e seca",
      "lava-louca", "jogo de cama", "lencol", "toalha", "travesseiro", "edredom", "colchao", "sofa", "cadeira",
      "mesa!", "tapete", "cortina", "luminaria", "faqueiro", "talheres", "pote", "garrafa termica", "chaleira",
      "sanduicheira", "mixer", "purificador", "ferro de passar",
    ],
    fontes: [
      promobit("eletrodomesticos", "Eletrodomésticos"),
      promobit("eletroportateis", "Eletroportáteis"),
      promobit("utensilios-domesticos", "Utensílios Domésticos"),
      promobit("cama-mesa-e-banho", "Cama, Mesa e Banho"),
      promobit("moveis-e-decoracao", "Móveis e Decoração"),
    ],
  },
  {
    id: "beleza",
    nome: "Beleza & Cuidados",
    palavras: [
      "perfume", "eau de", "colonia", "maquiagem", "batom", "base liquida", "rimel", "mascara de cilios",
      "shampoo", "condicionador", "creme", "hidratante", "protetor solar", "skin care", "serum", "secador",
      "chapinha", "prancha", "escova rotativa", "barbeador", "aparador", "desodorante", "sabonete",
      "escova de dente", "creme dental", "boticario", "natura", "loreal", "nivea",
    ],
    fontes: [promobit("perfumes-e-beleza", "Perfumes e Beleza"), promobit("saude-e-higiene", "Saúde e Higiene")],
  },
  {
    id: "moda",
    nome: "Moda & Acessórios",
    palavras: [
      "camiseta", "camisa", "blusa", "calca", "bermuda", "short", "vestido", "saia", "tenis", "sapato",
      "sandalia", "chinelo", "bota!", "bolsa", "mochila", "carteira", "relogio", "jaqueta", "moletom",
      "casaco", "cueca", "calcinha", "sutia", "meia!", "meias!", "lingerie", "oculos", "bone!", "pijama",
      "nike", "adidas", "puma", "olympikus", "havaianas",
    ],
    fontes: [
      promobit("moda-e-calcados-femininos", "Moda Feminina"),
      promobit("moda-e-calcados-masculinos", "Moda Masculina"),
      promobit("relogios-e-joias", "Relógios e Joias"),
    ],
  },
  {
    id: "fitness",
    nome: "Fitness & Suplementos",
    palavras: [
      "whey", "creatina", "suplemento", "pre-treino", "pre treino", "bcaa", "colageno", "proteina", "barra de proteina",
      "termogenico", "academia", "halter", "anilha", "kettlebell", "elastico de treino", "tapete de yoga",
      "yoga", "bicicleta", "bike!", "corrida", "esteira eletrica", "squeeze", "growth", "max titanium",
      "integralmedica",
    ],
    fontes: [promobit("suplementos-e-fitness", "Suplementos e Fitness"), promobit("esporte-e-lazer", "Esporte e Lazer")],
  },
  {
    id: "bebes",
    nome: "Bebês & Crianças",
    palavras: [
      "bebe", "fralda", "pampers", "huggies", "infantil", "crianca", "brinquedo", "lego", "boneca", "barbie",
      "hot wheels", "carrinho de bebe", "mamadeira", "chupeta", "lenco umedecido", "berco", "cadeirinha",
      "fisher-price", "mega bloks",
    ],
    fontes: [promobit("bebes-e-criancas", "Bebês e Crianças")],
  },
  {
    id: "brinquedos",
    nome: "Brinquedos",
    palavras: [
      "brinquedo", "lego", "boneca", "boneco", "barbie", "hot wheels", "nerf", "pelucia", "quebra-cabeca",
      "quebra cabeca", "jogo de tabuleiro", "tabuleiro", "carrinho de controle", "pista de corrida",
      "playmobil", "funko", "massinha", "play-doh", "slime", "beyblade", "pokemon", "patinete", "velotrol",
      "triciclo", "fisher-price", "mega bloks", "hasbro", "mattel", "monopoly", "uno!", "cubo magico",
      "dinossauro", "action figure", "miniatura", "kit de montar", "blocos de montar", "casinha de boneca",
    ],
    fontes: [promobit("brinquedos-e-hobbies", "Brinquedos e Hobbies")],
  },
  {
    id: "pet",
    nome: "Pet",
    palavras: [
      "pet!", "pets!", "cachorro", "cao!", "caes!", "gato!", "gatos!", "racao", "areia sanitaria", "coleira",
      "peitoral", "petisco", "arranhador", "comedouro", "golden", "premier pet", "pedigree", "whiskas",
    ],
    fontes: [promobit("petshop", "Pet Shop")],
  },
  {
    id: "mercado",
    nome: "Mercado & Bebidas",
    palavras: [
      "biscoito", "bolacha", "cafe!", "capsula", "chocolate", "cerveja", "vinho", "vodka", "whisky", "gin!",
      "refrigerante", "leite", "arroz", "feijao", "azeite", "acucar", "sabao", "lava roupas", "detergente",
      "papel higienico", "amaciante", "nescau", "nescafe", "oreo", "heineken",
    ],
    fontes: [promobit("supermercado-e-delivery", "Supermercado"), promobit("bebidas", "Bebidas")],
  },
  {
    id: "ferramentas",
    nome: "Ferramentas & Reforma",
    palavras: [
      "furadeira", "parafusadeira", "martelete", "serra!", "esmerilhadeira", "ferramenta", "jogo de chaves",
      "lavadora de alta pressao", "wap", "torneira", "chuveiro", "jardim", "mangueira", "bosch", "makita",
      "dewalt", "black+decker", "tramontina",
    ],
    fontes: [promobit("ferramentas-e-jardim", "Ferramentas e Jardim"), promobit("casa-e-construcao", "Casa e Construção")],
  },
  {
    id: "auto",
    nome: "Carro & Moto",
    palavras: [...PALAVRAS_AUTOMOTIVAS, "moto!"],
    fontes: [promobit("pecas-e-acessorios-para-automoveis", "Carro e Moto")],
  },
  {
    id: "livros",
    nome: "Livros",
    palavras: ["livro", "ebook", "e-book", "box!", "hq!", "manga!", "colecao"],
    fontes: [promobit("livros-ebooks-e-ereaders", "Livros e eBooks")],
  },
  {
    id: "viagem",
    nome: "Viagem",
    palavras: ["passagem", "passagens", "hotel", "hospedagem", "viagem", "mala de viagem", "pacote", "voo!", "voos!", "milhas"],
    fontes: [promobit("viagem", "Viagem")],
  },
];

/** Fontes de varios nichos ao mesmo tempo (cada oferta e classificada pelo titulo). */
export const FONTES_GERAIS: FonteNicho[] = [
  { nome: "Pechinchou · Ofertas do Dia", url: "https://www.pechinchou.com.br/" },
];

export const NICHOS_POR_ID = new Map(NICHOS.map((n) => [n.id, n]));

function normalizar(texto: string): string {
  return ` ${texto
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9+\-]+/g, " ")} `;
}

function termoNormalizado(palavra: string): string {
  return normalizar(palavra.endsWith("!") ? palavra.slice(0, -1) : palavra).trim();
}

export function compilarPalavrasNicho(palavras: string[]): string[] {
  return palavras.map((palavra) => {
    const termo = termoNormalizado(palavra);
    return palavra.endsWith("!") ? ` ${termo} ` : ` ${termo}`;
  });
}

export const LIMITE_PALAVRAS_NICHO = 3000;

export function lerPalavrasNicho(texto: string): string[] {
  const termos = new Map<string, string>();
  for (const parte of texto.split(/[,\n]/)) {
    const palavra = parte.trim();
    const termo = termoNormalizado(palavra);
    if (!/[a-z0-9]/.test(termo)) continue;
    const chave = palavra.endsWith("!") ? `${termo}!` : termo;
    if (!termos.has(chave)) termos.set(chave, palavra);
  }
  return [...termos.values()];
}

export function compararPalavrasNicho(titulo: string) {
  const texto = normalizar(titulo);
  return (padroes: string[]) => padroes.some((padrao) => texto.includes(padrao));
}

export function ehGrupoGramaAltaPokemon(nome: string): boolean {
  return normalizar(nome).trim() === "grama alta ofertas pokemon";
}

export const MOTIVO_TEMA_POKEMON = "Sem tema Pokémon";

const TEMA_POKEMON = compilarPalavrasNicho([
  "pokemon!", "pikachu!", "eevee!", "charizard!", "bulbasaur!", "charmander!", "squirtle!",
  "jigglypuff!", "snorlax!", "mew!", "mewtwo!", "gengar!", "lucario!", "greninja!", "pokebola", "pokeball",
]);

export function temTemaPokemon(titulo: string): boolean {
  return compararPalavrasNicho(titulo.replace(/[-–—]/g, " "))(TEMA_POKEMON);
}

const PADROES = NICHOS.map((n) => ({ id: n.id, testes: compilarPalavrasNicho(n.palavras) }));
const CONTEXTO_AUTOMOTIVO = compilarPalavrasNicho(PALAVRAS_AUTOMOTIVAS);
const EXCLUSOES_CARRO_MOTO = compilarPalavrasNicho([
  "smartphone", "celular!", "celulares!", "motorola!", "iphone", "moto g!",
  "moto g0", "moto g1", "moto g2", "moto g3", "moto g4", "moto g5", "moto g6", "moto g7", "moto g8", "moto g9",
  "fone bluetooth", "headset", "notebook", "tablet", "smartwatch", "eletronico",
]);

/** Um título de eletrônico precisa de outro contexto automotivo além de "moto". */
export function excluiCarroMoto(casa: ReturnType<typeof compararPalavrasNicho>): boolean {
  return casa(EXCLUSOES_CARRO_MOTO) && !casa(CONTEXTO_AUTOMOTIVO);
}

/** Descobre os nichos de uma oferta pelo titulo (pode ser mais de um). */
export function classificarNichos(titulo: string, nichoFonte?: string): string[] {
  const casa = compararPalavrasNicho(titulo);
  const nichos = PADROES.filter((p) => casa(p.testes)).map((p) => p.id);
  if (nichoFonte && !nichos.includes(nichoFonte)) nichos.push(nichoFonte);
  return nichos.includes("auto") && excluiCarroMoto(casa) ? nichos.filter((id) => id !== "auto") : nichos;
}

export function lerListaNichos(valor: string | null | undefined): string[] {
  return (valor || "")
    .split(",")
    .map((s) => s.trim())
    .filter((s) => NICHOS_POR_ID.has(s));
}
