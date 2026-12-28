/**
 * Arte de story (1080x1920) de uma oferta, com o modelo que cada um configura em Conexoes:
 * tema, cor, logo (e onde ele fica), @ do perfil e a chamada do rodape.
 * Usa o next/og (satori + resvg) que ja vem no Next e a IBM Plex Mono do projeto.
 */
import fs from "node:fs";
import path from "node:path";
import { ImageResponse } from "next/og";
import sharp from "sharp";
import { getConfigOperacao, getDb, type Oferta } from "./db";
import { limparArtesOrfas } from "./fotos";
import { fetchSeguro } from "./rede-segura";
import { diaBrasil, escolherTema, numerarAchado, TEMAS_INICIAIS, validarTemas, type ContadorAchados, type TemaArte, type Temas } from "./arte-temas";

export type PosicaoLogo = "esquerda" | "centro" | "direita";
/**
 * Achado: perfil, "ACHADO 0N", foto no cartao e preco grande, nas cores do tema padrao.
 * Cartao: foto num cartao branco. Vitrine: foto grande e faixa colorida com o preco. Etiqueta: preco numa etiqueta inclinada.
 */
export type LayoutArte = "achado" | "cartao" | "vitrine" | "etiqueta";
export const LAYOUTS_ARTE: LayoutArte[] = ["achado", "cartao", "vitrine", "etiqueta"];

export interface ModeloArte {
  layout: LayoutArte;
  tema: "claro" | "escuro";
  /** Cor do preco e da etiqueta de desconto (#rrggbb). */
  cor: string;
  /** Logo em data URI (PNG, JPEG, WebP ou SVG). Vazio = sem logo. */
  logo: string;
  logo_posicao: PosicaoLogo;
  /** Altura do logo em pixels na arte de 1080x1920. */
  logo_altura: number;
  /** "@perfil" no topo, no lugar de "OFERTA". */
  arroba: string;
  /** Nome do perfil no topo do layout Achado ("PROMO NINJA"). */
  nome_perfil: string;
  chamada: string;
  subchamada: string;
}

export const MODELO_PADRAO: ModeloArte = {
  layout: "cartao",
  tema: "claro",
  cor: "#b45309",
  logo: "",
  logo_posicao: "centro",
  logo_altura: 110,
  arroba: "",
  nome_perfil: "",
  chamada: "ENTRE NO NOSSO GRUPO",
  subchamada: "link na bio",
};

const CHAVE = "arte_story_modelo";
const LOGO_MAX_BYTES = 512 * 1024;
const RE_LOGO = /^data:image\/(png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/;

/** Confere e completa o modelo vindo da tela. Devolve o erro em vez de salvar algo quebrado. */
export function validarModelo(bruto: unknown): { modelo: ModeloArte } | { erro: string } {
  const b = (bruto && typeof bruto === "object" ? bruto : {}) as Partial<Record<keyof ModeloArte, unknown>>;
  const texto = (v: unknown, padrao: string, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : padrao);
  const cor = texto(b.cor, MODELO_PADRAO.cor, 7);
  if (!/^#[0-9a-f]{6}$/i.test(cor)) return { erro: "Cor inválida. Use o formato #rrggbb." };
  const logo = texto(b.logo, "", LOGO_MAX_BYTES * 2);
  if (logo && !RE_LOGO.test(logo)) return { erro: "Logo inválido. Envie PNG, JPG, WebP ou SVG." };
  if (logo && Buffer.byteLength(logo.split(",")[1] || "", "base64") > LOGO_MAX_BYTES) {
    return { erro: "Logo grande demais (máximo 512 KB)." };
  }
  const posicao = b.logo_posicao === "esquerda" || b.logo_posicao === "direita" ? b.logo_posicao : "centro";
  const altura = Math.round(Number(b.logo_altura));
  const arroba = texto(b.arroba, "", 31).replace(/^@*/, "");
  if (arroba && !/^[A-Za-z0-9._]{1,30}$/.test(arroba)) return { erro: "@ do perfil inválido." };
  return {
    modelo: {
      layout: LAYOUTS_ARTE.includes(b.layout as LayoutArte) ? (b.layout as LayoutArte) : "cartao",
      tema: b.tema === "escuro" ? "escuro" : "claro",
      cor: cor.toLowerCase(),
      logo,
      logo_posicao: posicao,
      logo_altura: Number.isFinite(altura) ? Math.min(200, Math.max(50, altura)) : MODELO_PADRAO.logo_altura,
      arroba: arroba ? `@${arroba}` : "",
      nome_perfil: texto(b.nome_perfil, "", 40),
      chamada: texto(b.chamada, MODELO_PADRAO.chamada, 28) || MODELO_PADRAO.chamada,
      subchamada: texto(b.subchamada, MODELO_PADRAO.subchamada, 40),
    },
  };
}

export function lerModeloArte(): ModeloArte {
  const row = getDb().prepare("SELECT valor FROM configuracoes WHERE chave = ?").get(CHAVE) as { valor: string } | undefined;
  if (!row) return { ...MODELO_PADRAO };
  try {
    const r = validarModelo(JSON.parse(row.valor));
    return "modelo" in r ? r.modelo : { ...MODELO_PADRAO };
  } catch {
    return { ...MODELO_PADRAO };
  }
}

function arrobaDaMarca(nome: string): string {
  const limpo = nome
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9._]+/g, "")
    .slice(0, 30);
  return limpo ? `@${limpo}` : "";
}

/**
 * Modelo para as artes baixadas em Ofertas: sem logo ou @ no modelo, usa os de Configuracoes
 * (o card antigo de Ofertas usava esses, entao quem so preencheu la continua com logo e @).
 */
export function modeloComIdentidade(): ModeloArte {
  const modelo = lerModeloArte();
  const config = getConfigOperacao();
  const logo = modelo.logo || (RE_LOGO.test(config.logo_data_url || "") ? config.logo_data_url : "");
  const arrobaCfg = config.arroba_marca?.trim() ? `@${config.arroba_marca.trim().replace(/^@*/, "")}` : "";
  const nomeMarca = (config.nome_vitrine || "").trim();
  const arrobaDerivada = nomeMarca && nomeMarca.toLowerCase() !== "pega oferta" ? arrobaDaMarca(nomeMarca) : "";
  const arroba =
    modelo.arroba ||
    (arrobaCfg && arrobaCfg.toLowerCase() !== "@pegaoferta" ? arrobaCfg : arrobaDerivada || arrobaCfg);
  return { ...modelo, logo, arroba };
}

export function salvarModeloArte(modelo: ModeloArte) {
  getDb()
    .prepare("INSERT INTO configuracoes (chave, valor) VALUES (?, ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor")
    .run(CHAVE, JSON.stringify(modelo));
}

const CHAVE_TEMAS = "arte_temas";
const CHAVE_CONTADOR = "arte_achados_dia";

function lerConfig(chave: string): unknown {
  const row = getDb().prepare("SELECT valor FROM configuracoes WHERE chave = ?").get(chave) as { valor: string } | undefined;
  try {
    return row ? JSON.parse(row.valor) : null;
  } catch {
    return null;
  }
}

function gravarConfig(chave: string, valor: unknown) {
  getDb()
    .prepare("INSERT INTO configuracoes (chave, valor) VALUES (?, ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor")
    .run(chave, JSON.stringify(valor));
}

export function lerTemas(): Temas {
  const r = validarTemas(lerConfig(CHAVE_TEMAS));
  return "temas" in r ? r.temas : structuredClone(TEMAS_INICIAIS);
}

export function salvarTemas(temas: Temas) {
  gravarConfig(CHAVE_TEMAS, temas);
  // A tela sempre manda a lista inteira: o que nao esta nela nao e usado por nenhum tema.
  limparArtesOrfas(new Set(temas.temas.map((t) => t.fundo_arte).filter(Boolean)));
}

/** Numero do "ACHADO 0N" da oferta hoje. Reservar so quando a arte sai de verdade (download, Buffer). */
export function numeroAchado(ofertaId: string | undefined, reservar: boolean): number {
  const r = numerarAchado(lerConfig(CHAVE_CONTADOR) as ContadorAchados | null, ofertaId, reservar, diaBrasil());
  if (reservar && ofertaId) gravarConfig(CHAVE_CONTADOR, r.contador);
  return r.numero;
}

export const LOJAS: Record<string, string> = {
  amazon: "Amazon",
  mercadolivre: "Mercado Livre",
  shopee: "Shopee",
  aliexpress: "AliExpress",
  magalu: "Magalu",
};

let fontesSans: { r: Buffer; s: Buffer; b: Buffer } | null = null;
/** Instrument Sans (a fonte do painel) para o layout Achado. */
export function fontesInstrument() {
  if (!fontesSans) {
    const pasta = path.join(process.cwd(), "node_modules/@fontsource/instrument-sans/files");
    const ler = (peso: number) => fs.readFileSync(path.join(pasta, `instrument-sans-latin-${peso}-normal.woff`));
    fontesSans = { r: ler(400), s: ler(600), b: ler(700) };
  }
  return fontesSans;
}

let fontes: { r: Buffer; b: Buffer } | null = null;
function fontesPlex() {
  if (!fontes) {
    const pasta = path.join(process.cwd(), "node_modules/@fontsource/ibm-plex-mono/files");
    fontes = {
      r: fs.readFileSync(path.join(pasta, "ibm-plex-mono-latin-400-normal.woff")),
      b: fs.readFileSync(path.join(pasta, "ibm-plex-mono-latin-700-normal.woff")),
    };
  }
  return fontes;
}

/** Foto do produto como PNG em data URI (o satori nao le WebP/AVIF). Vazio se nao der para baixar. */
export async function fotoDoProduto(url: string): Promise<string> {
  if (!/^https:\/\//i.test(url || "")) return "";
  try {
    const res = await fetchSeguro(url, { signal: AbortSignal.timeout(12_000), headers: { Accept: "image/*" } });
    if (!res.ok || !/^image\//i.test(res.headers.get("content-type") || "")) return "";
    const bytes = Buffer.from(await res.arrayBuffer());
    if (bytes.length > 15 * 1024 * 1024) return "";
    const png = await sharp(bytes, { limitInputPixels: 40_000_000 })
      .resize(1000, 1000, { fit: "inside", withoutEnlargement: true })
      .png()
      .toBuffer();
    return `data:image/png;base64,${png.toString("base64")}`;
  } catch {
    return "";
  }
}

export function reais(v: number) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(v).replace(/\u00a0/g, " ");
}

const cacheLogo = new Map<string, string>();

/**
 * Logo pronto para a arte. SVG vira PNG antes: o renderizador da arte nao tem fontes para texto
 * dentro do SVG (o texto sumia). Sai no dobro da altura usada, para ficar nitido.
 */
export async function logoPronto(logo: string, altura: number): Promise<string> {
  if (!logo.startsWith("data:image/svg+xml")) return logo;
  const chave = `${altura}:${logo}`;
  const salvo = cacheLogo.get(chave);
  if (salvo) return salvo;
  try {
    const svg = Buffer.from(logo.slice(logo.indexOf(",") + 1), "base64");
    const png = await sharp(svg, { density: 300, limitInputPixels: 40_000_000 }).resize({ height: altura * 2 }).png().toBuffer();
    const pronto = `data:image/png;base64,${png.toString("base64")}`;
    if (cacheLogo.size > 20) cacheLogo.clear();
    cacheLogo.set(chave, pronto);
    return pronto;
  } catch {
    return "";
  }
}

/**
 * Area onde o dono cola o adesivo de link no Instagram (story em modo lembrete): faixa com 15% do destaque,
 * sem texto. Se o adesivo nao cobrir tudo, a sobra parece halo, nao instrucao. Tamanho na proporcao do adesivo de cada arte.
 */
export function zonaSticker(fundo: string, destaque: string, largura: number, altura: number, extra: Record<string, unknown> = {}) {
  return (
    <div
      style={{
        display: "flex",
        width: largura,
        height: altura,
        borderRadius: Math.round(altura * 0.3),
        flexShrink: 0,
        backgroundColor: fundo,
        backgroundImage: `linear-gradient(${destaque}26, ${destaque}26)`,
        border: `3px solid ${destaque}80`,
        ...extra,
      }}
    />
  );
}

/** Seta para cima em SVG (a Instrument Sans latin nao tem o glifo), para a dica embaixo da zona. */
export function setaCima(cor: string, tamanho = 30) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="${cor}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20V4M5 11l7-7 7 7"/></svg>`;
  return <img src={`data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`} style={{ width: tamanho, height: tamanho, marginRight: 12 }} alt="" />;
}

/** Story fixo "Entrar no grupo gratis" no tema padrao, com a area do adesivo de link (sai em modo lembrete). */
export async function gerarArteGrupo(): Promise<Buffer> {
  const { gerarArteAchado } = await import("./arte-achado");
  const tema = escolherTema(lerTemas());
  const png = await gerarArteAchado({ ofertas: [], formato: "story", modelo: modeloComIdentidade(), tema, categoria: "", numero: 0, grupo: true });
  return sharp(png).flatten({ background: tema.paleta.fundo }).jpeg({ quality: 90, mozjpeg: true }).toBuffer();
}

export type DadosArte = Pick<Oferta, "titulo" | "loja" | "preco" | "preco_antigo" | "desconto_pct" | "cupom" | "imagem_url"> & { id?: string };

/**
 * Gera a arte do story em JPEG, pronta para o Instagram. No layout Achado usa o tema padrao
 * (ou o pedido) e mostra o numero que a oferta teria hoje, sem gastar: quem publica reserva com numeroAchado.
 */
export async function gerarArteStory(
  oferta: DadosArte,
  modelo: ModeloArte = lerModeloArte(),
  /** sticker: reserva a area do adesivo de link no lugar da chamada (story em modo lembrete). */
  opcoes: { tema?: TemaArte; sticker?: boolean; categoria?: string } = {}
): Promise<Buffer> {
  const sticker = Boolean(opcoes.sticker);
  if (modelo.layout === "achado") {
    const { gerarArteAchado } = await import("./arte-achado");
    const temas = lerTemas();
    const tema = opcoes.tema || temas.temas.find((t) => t.id === temas.padrao) || temas.temas[0];
    const png = await gerarArteAchado({
      ofertas: [oferta],
      formato: "story",
      modelo,
      tema,
      categoria: (opcoes.categoria || "").slice(0, 24),
      numero: numeroAchado(oferta.id, false),
      sticker,
    });
    return sharp(png).flatten({ background: tema.paleta.fundo }).jpeg({ quality: 90, mozjpeg: true }).toBuffer();
  }
  const escuro = modelo.tema === "escuro";
  const cor = {
    fundo: escuro ? "#141210" : "#f7f5f0",
    texto: escuro ? "#f5f1ea" : "#181614",
    apagado: escuro ? "#a8a097" : "#57524b",
    chamadaFundo: escuro ? modelo.cor : "#1c1917",
    chamadaApagado: escuro ? "rgba(255,255,255,0.82)" : "#e7e2da",
  };
  const [foto, logo] = await Promise.all([
    fotoDoProduto(oferta.imagem_url),
    modelo.logo ? logoPronto(modelo.logo, modelo.logo_altura) : Promise.resolve(""),
  ]);
  const loja = (LOJAS[oferta.loja] || oferta.loja || "").toUpperCase();
  const topo = [modelo.arroba || "OFERTA", loja].filter(Boolean).join(" · ");
  const antigo = oferta.preco_antigo && oferta.preco_antigo > oferta.preco ? oferta.preco_antigo : null;
  const alinhar = { esquerda: "flex-start", centro: "center", direita: "flex-end" }[modelo.logo_posicao];

  const cartao = (
    <div
      style={{
        width: 1080,
        height: 1920,
        display: "flex",
        flexDirection: "column",
        background: cor.fundo,
        color: cor.texto,
        fontFamily: "Plex",
        // O Instagram cobre ~250px no topo (barra e perfil) e embaixo (campo de mensagem)
        padding: "250px 72px 260px",
      }}
    >
      {logo ? (
        <div style={{ display: "flex", justifyContent: alinhar, height: modelo.logo_altura, marginBottom: 32, flexShrink: 0 }}>
          <img src={logo} style={{ height: modelo.logo_altura, maxWidth: 936, objectFit: "contain" }} alt="" />
        </div>
      ) : null}

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexShrink: 0 }}>
        <div style={{ fontSize: 38, color: cor.apagado, letterSpacing: 2 }}>{topo}</div>
        {oferta.desconto_pct ? (
          <div style={{ fontSize: 52, fontWeight: 700, color: "#ffffff", background: modelo.cor, padding: "10px 28px", borderRadius: 16 }}>
            {`-${oferta.desconto_pct}%`}
          </div>
        ) : null}
      </div>

      <div
        style={{
          marginTop: 36,
          flexGrow: 1,
          flexShrink: 1,
          minHeight: 300,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#ffffff",
          borderRadius: 40,
          padding: 44,
        }}
      >
        {foto ? (
          <img src={foto} style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain" }} alt="" />
        ) : (
          <div style={{ fontSize: 44, color: "#857e75" }}>{LOJAS[oferta.loja] || "Oferta"}</div>
        )}
      </div>

      <div
        style={{
          marginTop: 36,
          maxHeight: 173,
          flexShrink: 0,
          overflow: "hidden",
          fontSize: 46,
          fontWeight: 700,
          lineHeight: 1.25,
          display: "block",
          lineClamp: 3,
        }}
      >
        {oferta.titulo}
      </div>

      <div style={{ marginTop: 20, display: "flex", flexDirection: "column", flexShrink: 0 }}>
        {antigo ? <div style={{ fontSize: 44, color: cor.apagado, textDecoration: "line-through" }}>{`de ${reais(antigo)}`}</div> : null}
        <div style={{ fontSize: 128, fontWeight: 700, color: modelo.cor, lineHeight: 1.05, letterSpacing: -4 }}>{reais(oferta.preco)}</div>
        {oferta.cupom ? <div style={{ marginTop: 8, fontSize: 44 }}>{`cupom ${oferta.cupom}`}</div> : null}
      </div>

      {sticker ? (
        <div style={{ marginTop: 36, display: "flex", justifyContent: "center", flexShrink: 0 }}>{zonaSticker(cor.fundo, modelo.cor, 440, 150)}</div>
      ) : (
      <div
        style={{
          marginTop: 36,
          flexShrink: 0,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          background: cor.chamadaFundo,
          color: "#ffffff",
          borderRadius: 32,
          padding: "36px 32px",
        }}
      >
        <div style={{ fontSize: 54, fontWeight: 700 }}>{modelo.chamada}</div>
        {modelo.subchamada ? <div style={{ marginTop: 10, fontSize: 40, color: cor.chamadaApagado }}>{modelo.subchamada}</div> : null}
      </div>
      )}
    </div>
  );


  const logoTopo = logo ? (
    <div style={{ display: "flex", justifyContent: alinhar, height: modelo.logo_altura, marginBottom: 28, flexShrink: 0 }}>
      <img src={logo} style={{ height: modelo.logo_altura, maxWidth: 936, objectFit: "contain" }} alt="" />
    </div>
  ) : null;
  const fotoOuLoja = foto ? (
    <img src={foto} style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain" }} alt="" />
  ) : (
    <div style={{ fontSize: 44, color: "#857e75" }}>{LOJAS[oferta.loja] || "Oferta"}</div>
  );
  const tituloBloco = (tamanho: number, linhas: number, cor_: string) => (
    <div
      style={{
        maxHeight: Math.ceil(tamanho * 1.25 * linhas) + 2,
        flexShrink: 0,
        overflow: "hidden",
        fontSize: tamanho,
        fontWeight: 700,
        lineHeight: 1.25,
        color: cor_,
        display: "block",
        lineClamp: linhas,
      }}
    >
      {oferta.titulo}
    </div>
  );

  // VITRINE: foto grande no branco, faixa na cor do modelo com titulo, preco e a chamada
  const vitrine = (
    <div style={{ width: 1080, height: 1920, display: "flex", flexDirection: "column", background: "#ffffff", fontFamily: "Plex" }}>
      <div style={{ display: "flex", flexDirection: "column", flexGrow: 1, flexShrink: 1, padding: "250px 72px 40px", minHeight: 600 }}>
        {logoTopo}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexShrink: 0, color: "#57524b" }}>
          <div style={{ fontSize: 36, letterSpacing: 2 }}>{topo}</div>
          {oferta.desconto_pct ? (
            <div style={{ fontSize: 50, fontWeight: 700, color: modelo.cor }}>{`-${oferta.desconto_pct}%`}</div>
          ) : null}
        </div>
        <div style={{ display: "flex", flexGrow: 1, alignItems: "center", justifyContent: "center", marginTop: 24, minHeight: 300 }}>{fotoOuLoja}</div>
      </div>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          flexShrink: 0,
          background: escuro ? "#141210" : modelo.cor,
          color: "#ffffff",
          padding: "56px 72px 260px",
          borderTopLeftRadius: 56,
          borderTopRightRadius: 56,
        }}
      >
        {tituloBloco(44, 2, "rgba(255,255,255,0.92)")}
        {antigo ? (
          <div style={{ marginTop: 18, fontSize: 42, color: "rgba(255,255,255,0.7)", textDecoration: "line-through" }}>{`de ${reais(antigo)}`}</div>
        ) : null}
        <div style={{ fontSize: 136, fontWeight: 700, lineHeight: 1.05, letterSpacing: -4, color: escuro ? modelo.cor : "#ffffff" }}>
          {reais(oferta.preco)}
        </div>
        {oferta.cupom ? <div style={{ marginTop: 6, fontSize: 42 }}>{`cupom ${oferta.cupom}`}</div> : null}
        {sticker ? (
          <div style={{ marginTop: 40, display: "flex", justifyContent: "center" }}>{zonaSticker(escuro ? "#141210" : modelo.cor, "#ffffff", 440, 150)}</div>
        ) : (
        <div
          style={{
            marginTop: 40,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            background: "#ffffff",
            color: escuro ? "#141210" : modelo.cor,
            borderRadius: 999,
            padding: "26px 32px",
          }}
        >
          <div style={{ fontSize: 50, fontWeight: 700 }}>{modelo.chamada}</div>
          {modelo.subchamada ? <div style={{ marginTop: 4, fontSize: 34, color: "#57524b" }}>{modelo.subchamada}</div> : null}
        </div>
        )}
      </div>
    </div>
  );

  // ETIQUETA: foto num circulo e o preco numa etiqueta de loja inclinada
  const etiqueta = (
    <div
      style={{
        width: 1080,
        height: 1920,
        display: "flex",
        flexDirection: "column",
        alignItems: "stretch",
        background: cor.fundo,
        color: cor.texto,
        fontFamily: "Plex",
        padding: "250px 72px 260px",
      }}
    >
      {logoTopo}
      <div style={{ display: "flex", justifyContent: "center", fontSize: 36, color: cor.apagado, letterSpacing: 2, flexShrink: 0 }}>{topo}</div>
      <div style={{ display: "flex", justifyContent: "center", marginTop: 36, flexShrink: 0 }}>
        <div
          style={{
            width: 640,
            height: 640,
            borderRadius: 320,
            background: "#ffffff",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 90,
            border: `12px solid ${modelo.cor}`,
          }}
        >
          {fotoOuLoja}
        </div>
      </div>
      <div style={{ display: "flex", justifyContent: "center", marginTop: 44, textAlign: "center", flexShrink: 0 }}>
        {tituloBloco(42, 2, cor.texto)}
      </div>
      <div style={{ display: "flex", flexGrow: 1, alignItems: "center", justifyContent: "center", minHeight: 280 }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            background: modelo.cor,
            color: "#ffffff",
            borderRadius: 28,
            padding: "28px 56px 28px 40px",
            transform: "rotate(-4deg)",
          }}
        >
          <div style={{ width: 40, height: 40, borderRadius: 20, background: cor.fundo, marginRight: 32 }} />
          <div style={{ display: "flex", flexDirection: "column" }}>
            {antigo || oferta.desconto_pct ? (
              <div style={{ fontSize: 38, color: "rgba(255,255,255,0.85)" }}>
                {[antigo ? `de ${reais(antigo)}` : "", oferta.desconto_pct ? `-${oferta.desconto_pct}%` : ""].filter(Boolean).join("  ·  ")}
              </div>
            ) : null}
            <div style={{ fontSize: 124, fontWeight: 700, lineHeight: 1.05, letterSpacing: -4 }}>{reais(oferta.preco)}</div>
            {oferta.cupom ? <div style={{ fontSize: 38 }}>{`cupom ${oferta.cupom}`}</div> : null}
          </div>
        </div>
      </div>
      {sticker ? (
        <div style={{ display: "flex", justifyContent: "center", flexShrink: 0 }}>{zonaSticker(cor.fundo, modelo.cor, 440, 150)}</div>
      ) : (
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", flexShrink: 0 }}>
          <div style={{ fontSize: 54, fontWeight: 700, borderBottom: `8px solid ${modelo.cor}`, paddingBottom: 8 }}>{modelo.chamada}</div>
          {modelo.subchamada ? <div style={{ marginTop: 14, fontSize: 38, color: cor.apagado }}>{modelo.subchamada}</div> : null}
        </div>
      )}
    </div>
  );

  const arte = modelo.layout === "vitrine" ? vitrine : modelo.layout === "etiqueta" ? etiqueta : cartao;
  const fundoJpeg = modelo.layout === "vitrine" ? "#ffffff" : cor.fundo;

  const { r, b } = fontesPlex();
  const png = Buffer.from(
    await new ImageResponse(arte, {
      width: 1080,
      height: 1920,
      fonts: [
        { name: "Plex", data: r, weight: 400 },
        { name: "Plex", data: b, weight: 700 },
      ],
    }).arrayBuffer()
  );
  // O Instagram so aceita JPEG
  return sharp(png).flatten({ background: fundoJpeg }).jpeg({ quality: 90, mozjpeg: true }).toBuffer();
}
