/**
 * Layout "Achado" (story 1080x1920, post 1080x1350 e post "3 achados de hoje"), nas cores de um tema
 * e com a arte de fundo dele, se houver. Sai em PNG; quem precisa de JPEG (Instagram pelo Buffer) converte.
 */
import fs from "node:fs";
import path from "node:path";
import type { ReactNode } from "react";
import { ImageResponse } from "next/og";
import sharp from "sharp";
import { corSobre, RE_ARQUIVO_ARTE, type TemaArte } from "./arte-temas";
import { fontesInstrument, fotoDoProduto, logoPronto, LOJAS, reais, setaCima, zonaSticker, type DadosArte, type ModeloArte } from "./arte-story";
import { pastaArtes } from "./fotos";
import { quebraLigada } from "./quebra";

export type FormatoArte = "story" | "feed";

export const TAMANHOS: Record<FormatoArte, { width: number; height: number }> = {
  story: { width: 1080, height: 1920 },
  feed: { width: 1080, height: 1350 },
};

/** Arte de fundo do tema, cortada no tamanho da arte. Vazio se o arquivo sumiu. */
async function fundoPronto(arquivo: string, width: number, height: number): Promise<string> {
  if (!RE_ARQUIVO_ARTE.test(arquivo)) return "";
  try {
    const png = await sharp(fs.readFileSync(path.join(pastaArtes(), arquivo)), { limitInputPixels: 40_000_000 })
      .resize(width, height, { fit: "cover" })
      .png()
      .toBuffer();
    return `data:image/png;base64,${png.toString("base64")}`;
  } catch {
    return "";
  }
}

function dataHoje() {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" }).format(new Date());
}

const dois = (n: number) => String(n).padStart(2, "0");
const nomeLoja = (loja: string) => (LOJAS[loja] || loja || "").toUpperCase();
/** "OFERTA NA AMAZON", mas "NO MERCADO LIVRE". */
const naLoja = (loja: string) => `${loja === "mercadolivre" || loja === "aliexpress" ? "NO" : "NA"} ${nomeLoja(loja)}`;
const precoAntigo = (o: DadosArte) => (o.preco_antigo && o.preco_antigo > o.preco ? o.preco_antigo : null);

/** Os dois destinos do feed: link na legenda nao e clicavel, entao tudo aponta para a bio. */
const DOIS_DESTINOS = "Links na bio • Grupo grátis na bio";
const ICONE_LINK =
  '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>';

const ICONE_SETA = '<path d="M5 12h14M13 5l7 7-7 7"/>';
const ICONE_RAIO = '<path d="M13 2 3 14h7l-1 8 10-12h-7l1-8z"/>';

/** Icone em SVG (a Instrument Sans latin nao tem esses glifos). */
function icone(caminho: string, cor: string, tamanho: number, estilo: Record<string, unknown> = {}) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="${cor}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${caminho}</svg>`;
  return <img src={`data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`} style={{ width: tamanho, height: tamanho, ...estilo }} alt="" />;
}

function Linhas({ texto, tamanho, linhas, cor, peso = 700 }: { texto: string; tamanho: number; linhas: number; cor: string; peso?: number }) {
  return (
    <div
      style={{
        display: "block",
        lineClamp: linhas,
        overflow: "hidden",
        maxHeight: Math.ceil(tamanho * 1.15 * linhas) + 2,
        fontSize: tamanho,
        fontWeight: peso,
        lineHeight: 1.15,
        color: cor,
        flexShrink: 0,
      }}
    >
      {texto}
    </div>
  );
}

export async function gerarArteAchado(p: {
  ofertas: DadosArte[];
  formato: FormatoArte;
  modelo: ModeloArte;
  tema: TemaArte;
  categoria: string;
  /** Numero do "ACHADO 0N" (so no layout de 1 produto). */
  numero: number;
  /** Story de 1 produto: area do adesivo de link no lugar da chamada (modo lembrete). */
  sticker?: boolean;
  /** Story fixo "Entrar no grupo gratis" (sem ofertas). */
  grupo?: boolean;
  /** Carrossel do feed: slide de 1 oferta com o contador 1/N no lugar do "ACHADO 0N". */
  carrossel?: { indice: number; total: number };
  /** Capa do carrossel (sem ofertas): titulo do lote e quantas ofertas vem depois. */
  capa?: { titulo: string; total: number };
  /** Slide final de CTA do carrossel (sem ofertas). */
  cta?: { total: number };
}): Promise<Buffer> {
  const tres = p.ofertas.length === 3 && !p.carrossel;
  const formato: FormatoArte = tres ? "feed" : p.formato;
  const { width, height } = TAMANHOS[formato];
  const c = p.tema.paleta;
  const sobreDestaque = corSobre(c.destaque);
  const [fotos, logo, fundo] = await Promise.all([
    Promise.all(p.ofertas.map((o) => fotoDoProduto(o.imagem_url))),
    p.modelo.logo ? logoPronto(p.modelo.logo, 140) : Promise.resolve(""),
    p.tema.fundo_arte ? fundoPronto(p.tema.fundo_arte, width, height) : Promise.resolve(""),
  ]);
  const categoria = p.categoria.trim().toUpperCase();
  const linhaFina = `${c.texto_2}55`;

  const perfil = (tamanhoLogo: number, nome: string) =>
    logo || nome || p.modelo.arroba ? (
      <div style={{ display: "flex", alignItems: "center", flexShrink: 0 }}>
        {logo ? (
          <img src={logo} style={{ width: tamanhoLogo, height: tamanhoLogo, borderRadius: tamanhoLogo / 2, objectFit: "cover", marginRight: 22 }} alt="" />
        ) : null}
        <div style={{ display: "flex", flexDirection: "column" }}>
          {nome ? <div style={{ fontSize: 30, fontWeight: 700, letterSpacing: 3, color: c.texto }}>{nome.toUpperCase()}</div> : null}
          {p.modelo.arroba ? <div style={{ fontSize: 24, color: c.texto_2, marginTop: 2 }}>{p.modelo.arroba}</div> : null}
        </div>
      </div>
    ) : null;

  // Tamanho fixo: o satori nao encolhe a foto para caber num pai que so cresce (flexGrow)
  const foto = (i: number, w: number, h: number, raio: number, pad: number, extra?: { altura: number; no: ReactNode }) => (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        background: c.cartao,
        borderRadius: raio,
        padding: pad,
        width: w,
        height: h,
        flexShrink: 0,
      }}
    >
      {fotos[i] ? (
        <img src={fotos[i]} style={{ width: w - pad * 2, height: h - pad * 2 - (extra?.altura || 0), objectFit: "contain" }} alt="" />
      ) : (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: w - pad * 2, height: h - pad * 2 - (extra?.altura || 0), fontSize: 40, color: "#857e75" }}>
          {LOJAS[p.ofertas[i].loja] || "Oferta"}
        </div>
      )}
      {extra?.no}
    </div>
  );

  const botao = (texto: string, tamanho: number, raio: number, padding: string) => (
    <div
      style={{
        display: "flex",
        justifyContent: "center",
        alignItems: "center",
        background: c.destaque,
        color: sobreDestaque,
        fontSize: tamanho,
        fontWeight: 700,
        borderRadius: raio,
        padding,
        flexShrink: 0,
      }}
    >
      {texto}
    </div>
  );

  const rotulo = (texto: string, tamanho: number) => (
    <div style={{ fontSize: tamanho, fontWeight: 700, letterSpacing: 3, color: c.destaque, flexShrink: 0 }}>{texto}</div>
  );

  let conteudo: ReactNode;
  const o = p.ofertas[0];
  const antigo = o ? precoAntigo(o) : null;
  const achado = `${categoria ? `${categoria} / ` : ""}ACHADO ${dois(p.numero)}`;

  // Barra do carrossel: um segmento por slide (capa, ofertas e CTA), no maximo 10
  const progresso = (total: number, ativo: "primeiro" | "ultimo") => {
    const n = Math.min(total + 2, 10);
    return (
      <div style={{ display: "flex", width: "100%", marginTop: ativo === "primeiro" ? 32 : 0, flexShrink: 0 }}>
        {Array.from({ length: n }, (_, i) => (
          <div
            key={i}
            style={{
              flexGrow: 1,
              height: 6,
              borderRadius: 3,
              marginRight: i < n - 1 ? 10 : 0,
              background: i === (ativo === "primeiro" ? 0 : n - 1) ? c.destaque : linhaFina,
            }}
          />
        ))}
      </div>
    );
  };
  const arraste = (texto: string, tamanho: number) => (
    <div style={{ display: "flex", alignItems: "center", flexShrink: 0 }}>
      <div style={{ fontSize: tamanho, fontWeight: 700, color: c.destaque }}>{texto}</div>
      {icone(ICONE_SETA, c.destaque, tamanho, { marginLeft: 10 })}
    </div>
  );

  if (p.capa) {
    // padding 152/72: tudo cabe nos recortes 1:1 e 3:4 do grid do perfil
    const palavras = p.capa.titulo.trim().toUpperCase().split(/\s+/).filter(Boolean);
    // Quebra no espaco mais perto do meio do texto
    const meio = palavras.join(" ").length / 2;
    let corte = 0;
    let melhor = Infinity;
    for (let i = 1, pos = 0; i < palavras.length; i++) {
      pos += palavras[i - 1].length + (i > 1 ? 1 : 0);
      if (Math.abs(pos - meio) < melhor) [melhor, corte] = [Math.abs(pos - meio), i];
    }
    const linhas = corte ? [palavras.slice(0, corte).join(" "), palavras.slice(corte).join(" ")] : [palavras.join(" ")];
    const chars = palavras.join(" ").length;
    const tamanho = chars <= 16 ? 124 : chars <= 24 ? 104 : 86;
    conteudo = (
      <div style={{ display: "flex", flexDirection: "column", width: "100%", height: "100%", padding: "152px 72px 152px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexShrink: 0 }}>
          {perfil(68, p.modelo.nome_perfil) || <div style={{ display: "flex" }} />}
          <div style={{ fontSize: 24, fontWeight: 700, letterSpacing: 2, color: c.texto_2, border: `2px solid ${linhaFina}`, borderRadius: 999, padding: "10px 24px" }}>
            {dataHoje()}
          </div>
        </div>
        {progresso(p.capa.total, "primeiro")}
        <div style={{ flexGrow: 1 }} />
        <div style={{ display: "flex", flexDirection: "column", flexShrink: 0 }}>
          <div style={{ fontSize: 26, fontWeight: 700, letterSpacing: 4, color: c.destaque }}>{categoria || "SELEÇÃO DE HOJE"}</div>
          {linhas.map((l, i) => (
            <div
              key={i}
              style={{ fontSize: tamanho, fontWeight: 700, lineHeight: 0.98, letterSpacing: -4, color: i ? c.destaque : c.texto, marginTop: i ? 6 : 22 }}
            >
              {l}
            </div>
          ))}
          <div style={{ display: "flex", alignItems: "center", marginTop: 44 }}>
            {botao(`${p.capa.total} OFERTAS`, 34, 999, "16px 38px")}
            {quebraLigada() && <div style={{ fontSize: 28, fontWeight: 600, color: c.texto_2, marginLeft: 24 }}>Preços conferidos hoje</div>}
          </div>
        </div>
        <div style={{ flexGrow: 1 }} />
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderTop: `2px solid ${linhaFina}`, paddingTop: 28, flexShrink: 0 }}>
          <div style={{ fontSize: 25, fontWeight: 600, color: c.texto_2 }}>{DOIS_DESTINOS}</div>
          {arraste("Arraste para ver", 28)}
        </div>
      </div>
    );
  } else if (p.cta) {
    const destinos: Array<[string, string, string]> = [
      [ICONE_LINK, "Links das ofertas na bio", "Todos os achados deste post em um só lugar"],
      [ICONE_RAIO, "Grupo grátis na bio", "Cupons testados todo dia, antes de esgotar"],
    ];
    conteudo = (
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width: "100%", height: "100%", padding: "64px 72px 52px" }}>
        {progresso(p.cta.total, "ultimo")}
        <div style={{ flexGrow: 1 }} />
        {logo ? <img src={logo} style={{ width: 132, height: 132, borderRadius: 66, objectFit: "cover", flexShrink: 0 }} alt="" /> : null}
        <div style={{ fontSize: 26, fontWeight: 700, letterSpacing: 4, color: c.destaque, marginTop: logo ? 28 : 0, flexShrink: 0 }}>GOSTOU DOS ACHADOS?</div>
        <div style={{ fontSize: 96, fontWeight: 700, letterSpacing: -3, lineHeight: 1, color: c.texto, marginTop: 18, flexShrink: 0 }}>Tudo no link</div>
        <div style={{ fontSize: 96, fontWeight: 700, letterSpacing: -3, lineHeight: 1, color: c.destaque, marginTop: 4, flexShrink: 0 }}>da bio</div>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            width: 936,
            marginTop: 46,
            padding: "38px 46px",
            borderRadius: 34,
            border: `3px solid ${c.destaque}`,
            backgroundColor: c.fundo,
            flexShrink: 0,
          }}
        >
          {destinos.map(([ic, titulo, sub], i) => (
            <div
              key={titulo}
              style={{
                display: "flex",
                alignItems: "center",
                ...(i === 0 ? { borderBottom: `2px solid ${linhaFina}`, paddingBottom: 28, marginBottom: 28 } : {}),
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 60, height: 60, borderRadius: 30, background: c.destaque, marginRight: 26, flexShrink: 0 }}>
                {icone(ic, sobreDestaque, 28)}
              </div>
              <div style={{ display: "flex", flexDirection: "column" }}>
                <div style={{ fontSize: 36, fontWeight: 700, color: c.texto }}>{titulo}</div>
                <div style={{ fontSize: 24, color: c.texto_2, marginTop: 4 }}>{sub}</div>
              </div>
            </div>
          ))}
        </div>
        <div style={{ display: "flex", marginTop: 36, flexShrink: 0 }}>
          {botao(p.modelo.arroba ? `Acesse a bio • ${p.modelo.arroba}` : "Acesse o link da bio", 30, 999, "18px 44px")}
        </div>
        <div style={{ flexGrow: 1 }} />
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width: "100%", borderTop: `2px solid ${linhaFina}`, paddingTop: 24, flexShrink: 0 }}>
          <div style={{ fontSize: 25, fontWeight: 700, color: c.texto }}>{DOIS_DESTINOS}</div>
          <div style={{ fontSize: 21, color: c.texto_2, marginTop: 8 }}>Publicidade • Link de afiliado • Preço e estoque podem mudar.</div>
        </div>
      </div>
    );
  } else if (p.grupo) {
    // O adesivo ja diz "Entrar no grupo gratis": o titulo fica com o motivo
    const itens = ["Cupons testados todo dia", "Achados antes de esgotar", "100% grátis e sem spam"];
    const dica = (
      <div style={{ display: "flex", alignItems: "center", marginTop: 40, flexShrink: 0 }}>
        {setaCima(c.texto_2)}
        <div style={{ fontSize: 28, color: c.texto_2 }}>Toque no botão acima para entrar</div>
      </div>
    );
    conteudo = (
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width: "100%", height: "100%", padding: "228px 76px 250px" }}>
        <div style={{ flexGrow: 1 }} />
        {logo ? <img src={logo} style={{ width: 220, height: 220, borderRadius: 110, objectFit: "cover", flexShrink: 0 }} alt="" /> : null}
        {p.modelo.nome_perfil ? (
          <div style={{ fontSize: 30, fontWeight: 700, letterSpacing: 5, color: c.destaque, marginTop: logo ? 44 : 0, flexShrink: 0 }}>
            {`${p.modelo.nome_perfil.toUpperCase()} • WHATSAPP`}
          </div>
        ) : null}
        <div style={{ fontSize: 112, fontWeight: 700, letterSpacing: -4, lineHeight: 1, color: c.texto, marginTop: 24, flexShrink: 0 }}>Receba antes</div>
        <div style={{ fontSize: 112, fontWeight: 700, letterSpacing: -4, lineHeight: 1, color: c.destaque, marginTop: 6, flexShrink: 0 }}>de esgotar</div>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            position: "relative",
            width: 928,
            marginTop: 140,
            padding: "112px 64px 56px",
            borderRadius: 40,
            border: `3px solid ${c.destaque}`,
            backgroundColor: c.fundo,
            flexShrink: 0,
          }}
        >
          {itens.map((item, i) => (
            <div key={item} style={{ display: "flex", alignItems: "center", paddingBottom: i < itens.length - 1 ? 26 : 0 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 52, height: 52, borderRadius: 26, background: c.destaque, marginRight: 26, flexShrink: 0 }}>
                {/* Visto desenhado: a fonte nao tem o simbolo */}
                <div style={{ width: 13, height: 24, borderRight: `6px solid ${sobreDestaque}`, borderBottom: `6px solid ${sobreDestaque}`, transform: "rotate(45deg)", marginTop: -6 }} />
              </div>
              <div style={{ fontSize: 40, fontWeight: 600, color: c.texto }}>{item}</div>
            </div>
          ))}
          {/* Zona do adesivo montada na borda de cima do cartao, metade para fora */}
          {zonaSticker(c.fundo, c.destaque, 840, 136, { position: "absolute", top: -68, left: 41 })}
        </div>
        {dica}
        <div style={{ flexGrow: 1 }} />
        <div style={{ fontSize: 24, color: c.texto_2, flexShrink: 0 }}>{[p.modelo.arroba, "Grupo oficial de ofertas"].filter(Boolean).join(" • ")}</div>
      </div>
    );
  } else if (tres) {
    const lojas = [...new Set(p.ofertas.map((x) => nomeLoja(x.loja)).filter(Boolean))];
    const maior = Math.max(...p.ofertas.map((x) => x.preco));
    conteudo = (
      <div style={{ display: "flex", flexDirection: "column", width: "100%", height: "100%", padding: "62px 64px 48px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexShrink: 0 }}>
          {perfil(66, p.modelo.nome_perfil) || <div style={{ display: "flex" }} />}
          {lojas.length ? botao(lojas.join(" & "), 22, 10, "12px 26px") : null}
        </div>
        <div style={{ display: "flex", marginTop: 34, flexShrink: 0 }}>
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} style={{ flexGrow: 1, height: 6, borderRadius: 3, marginRight: i < 4 ? 16 : 0, background: i === 0 ? c.destaque : linhaFina }} />
          ))}
        </div>
        <div style={{ display: "flex", flexDirection: "column", marginTop: 40, flexShrink: 0 }}>
          <div style={{ fontSize: 112, fontWeight: 700, lineHeight: 1, letterSpacing: -3, color: c.texto }}>3 achados</div>
          <div style={{ fontSize: 112, fontWeight: 700, lineHeight: 1, letterSpacing: -3, color: c.destaque, marginTop: 8 }}>de hoje</div>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 36, flexShrink: 0 }}>
          {botao(`ATÉ ${reais(Math.ceil(maior)).replace(/,00$/, "")}`, 38, 999, "14px 46px")}
          {categoria ? <div style={{ fontSize: 50, fontWeight: 700, letterSpacing: 2, color: c.destaque }}>{categoria}</div> : null}
        </div>
        <div style={{ display: "flex", marginTop: 44, flexShrink: 0 }}>
          {p.ofertas.map((x, i) => (
            <div key={i} style={{ display: "flex", flexDirection: "column", width: 297, marginRight: i < 2 ? 28 : 0 }}>
              {foto(i, 297, 300, 28, 18, { altura: 46, no: <div style={{ fontSize: 28, fontWeight: 700, color: c.destaque, marginTop: 10 }}>{dois(i + 1)}</div> })}
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", marginTop: 18, flexShrink: 0 }}>
                <div style={{ display: "block", lineClamp: 1, maxHeight: 34, overflow: "hidden", fontSize: 25, fontWeight: 600, color: c.texto, textAlign: "center" }}>
                  {x.titulo}
                </div>
                <div style={{ fontSize: 34, fontWeight: 700, color: c.destaque }}>{reais(x.preco)}</div>
              </div>
            </div>
          ))}
        </div>
        <div style={{ flexGrow: 1 }} />
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            padding: "24px 32px",
            borderRadius: 26,
            border: `3px solid ${c.destaque}`,
            flexShrink: 0,
          }}
        >
          <div style={{ fontSize: 34, fontWeight: 700, color: c.texto }}>{p.modelo.chamada}</div>
          {p.modelo.subchamada ? <div style={{ fontSize: 28, fontWeight: 600, color: c.destaque, marginTop: 8 }}>{p.modelo.subchamada}</div> : null}
        </div>
        <div style={{ display: "flex", borderTop: `2px solid ${linhaFina}`, marginTop: 30, paddingTop: 22, fontSize: 21, color: c.texto_2, flexShrink: 0 }}>
          PUBLICIDADE • LINK DE AFILIADO • PREÇOS E ESTOQUES PODEM MUDAR
        </div>
      </div>
    );
  } else if (formato === "feed") {
    const selo = [achado, o.desconto_pct ? `${o.desconto_pct}% OFF` : ""].filter(Boolean).join(" • ");
    conteudo = (
      <div style={{ display: "flex", flexDirection: "column", width: "100%", height: "100%", padding: "64px 64px 52px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexShrink: 0 }}>
          {p.carrossel ? (
            // Contador no topo esquerdo: o Instagram poe o dele no canto direito
            <div style={{ display: "flex", alignItems: "center", flexShrink: 0 }}>
              {botao(`${p.carrossel.indice}/${p.carrossel.total}`, 26, 10, "10px 20px")}
              {o.desconto_pct ? (
                <div
                  style={{
                    marginLeft: 14,
                    fontSize: 24,
                    fontWeight: 700,
                    color: c.texto,
                    border: `2px solid ${c.destaque}`,
                    backgroundColor: c.fundo,
                    backgroundImage: `linear-gradient(${c.destaque}1a, ${c.destaque}1a)`,
                    borderRadius: 10,
                    padding: "8px 18px",
                  }}
                >
                  {`${o.desconto_pct}% OFF`}
                </div>
              ) : null}
            </div>
          ) : (
            botao(selo, 24, 10, "10px 18px")
          )}
          {logo ? <img src={logo} style={{ width: 72, height: 72, borderRadius: 36, objectFit: "cover" }} alt="" /> : null}
        </div>
        <div style={{ display: "flex", marginTop: 34 }}>
          <Linhas texto={o.titulo} tamanho={62} linhas={2} cor={c.texto} />
        </div>
        <div style={{ display: "flex", marginTop: 34 }}>{foto(0, 952, 520, 34, 36)}</div>
        <div style={{ display: "flex", flexDirection: "column", marginTop: 32, flexShrink: 0 }}>
          {rotulo(`OFERTA ${naLoja(o.loja)}`, 26)}
          {antigo || o.cupom ? (
            <div style={{ display: "flex", alignItems: "center", marginTop: 10 }}>
              {antigo ? (
                <div style={{ fontSize: 28, color: c.texto_2, textDecoration: "line-through", marginRight: o.cupom ? 18 : 0 }}>{`De ${reais(antigo)}`}</div>
              ) : null}
              {o.cupom ? (
                <div style={{ fontSize: 22, fontWeight: 700, color: c.destaque, border: `2px solid ${c.destaque}`, borderRadius: 8, padding: "4px 14px" }}>
                  {`CUPOM ${o.cupom}`}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 8, flexShrink: 0 }}>
          <div style={{ fontSize: 96, fontWeight: 700, letterSpacing: -3, lineHeight: 1.02, color: c.texto }}>{reais(o.preco)}</div>
          {/* Selo contornado, nao botao: imagem do feed nao e clicavel */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              backgroundColor: c.fundo,
              backgroundImage: `linear-gradient(${c.destaque}24, ${c.destaque}24)`,
              border: `2px solid ${c.destaque}`,
              borderRadius: 999,
              padding: "14px 26px",
              flexShrink: 0,
            }}
          >
            {icone(ICONE_LINK, c.destaque, 24)}
            <div style={{ fontSize: 26, fontWeight: 700, color: c.texto, marginLeft: 12 }}>Link na bio</div>
          </div>
        </div>
        <div style={{ flexGrow: 1 }} />
        <div style={{ display: "flex", flexDirection: "column", borderTop: `2px solid ${linhaFina}`, paddingTop: 24, flexShrink: 0 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div style={{ fontSize: 26, fontWeight: 700, color: c.texto }}>{DOIS_DESTINOS + (!p.carrossel && p.modelo.arroba ? ` (${p.modelo.arroba})` : "")}</div>
            {p.carrossel ? arraste("Arraste", 26) : null}
          </div>
          <div style={{ fontSize: 22, color: c.texto_2, marginTop: 10 }}>Publicidade • Link de afiliado • Preço e estoque podem mudar.</div>
        </div>
      </div>
    );
  } else {
    // O Instagram cobre ~250px no topo (barra e perfil) e embaixo (campo de mensagem)
    conteudo = (
      <div style={{ display: "flex", flexDirection: "column", width: "100%", height: "100%", padding: "228px 76px 250px" }}>
        {perfil(72, p.modelo.nome_perfil)}
        <div style={{ display: "flex", marginTop: 44 }}>{rotulo(achado, 26)}</div>
        <div style={{ display: "flex", marginTop: 16 }}>
          <Linhas texto={o.titulo} tamanho={60} linhas={2} cor={c.texto} />
        </div>
        {o.desconto_pct ? <div style={{ fontSize: 32, color: c.texto_2, marginTop: 12, flexShrink: 0 }}>{`${o.desconto_pct}% OFF`}</div> : null}
        {/* Modo lembrete: foto mais baixa para caber a zona do adesivo e a dica */}
        <div style={{ display: "flex", marginTop: 40 }}>{p.sticker ? foto(0, 928, 340, 40, 24) : foto(0, 928, 480, 40, 30)}</div>
        {p.sticker ? (
          // Coluna explicita: o satori poe os filhos de um fragmento em linha
          <div style={{ display: "flex", flexDirection: "column", flexShrink: 0 }}>
            <div style={{ display: "flex", justifyContent: "center", marginTop: 32, flexShrink: 0 }}>{zonaSticker(c.fundo, c.destaque, 440, 150)}</div>
            <div style={{ display: "flex", justifyContent: "center", alignItems: "center", marginTop: 18, flexShrink: 0 }}>
              {setaCima(c.texto_2)}
              <div style={{ fontSize: 28, color: c.texto_2 }}>Toque em Ver oferta • Grupo grátis na bio</div>
            </div>
          </div>
        ) : (
          <div style={{ display: "flex", justifyContent: "center", marginTop: 32, flexShrink: 0 }}>{botao(p.modelo.chamada, 32, 999, "20px 80px")}</div>
        )}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            borderTop: `2px solid ${linhaFina}`,
            marginTop: p.sticker ? 32 : 44,
            paddingTop: p.sticker ? 28 : 40,
            flexShrink: 0,
          }}
        >
          {rotulo(`OFERTA ${naLoja(o.loja)}`, 26)}
          {antigo ? <div style={{ fontSize: 30, color: c.texto_2, textDecoration: "line-through", marginTop: 16 }}>{`De ${reais(antigo)}`}</div> : null}
          <div style={{ fontSize: 128, fontWeight: 700, letterSpacing: -4, lineHeight: 1.05, color: c.texto }}>{reais(o.preco)}</div>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 6 }}>
            <div style={{ fontSize: 26, color: c.texto_2 }}>{`Preço consultado hoje (${dataHoje()})`}</div>
            {o.cupom ? (
              <div style={{ fontSize: 28, fontWeight: 700, color: c.destaque, border: `3px solid ${c.destaque}`, borderRadius: 14, padding: "8px 20px" }}>
                {`CUPOM ${o.cupom}`}
              </div>
            ) : null}
          </div>
        </div>
        <div style={{ flexGrow: 1 }} />
        <div style={{ display: "flex", flexDirection: "column", borderTop: `2px solid ${linhaFina}`, marginTop: p.sticker ? 28 : 0, paddingTop: p.sticker ? 22 : 26, flexShrink: 0 }}>
          <div style={{ fontSize: 24, fontWeight: 700, color: c.texto }}>Publicidade • Link de afiliado</div>
          <div style={{ fontSize: 21, color: c.texto_2, marginTop: 8 }}>Posso receber comissão pela compra. Preço e estoque podem mudar.</div>
        </div>
      </div>
    );
  }

  const arte = (
    <div
      style={{
        width,
        height,
        display: "flex",
        position: "relative",
        background: c.fundo,
        fontFamily: "Sans",
        // Brilho da cor de destaque no canto, como nas artes de referencia
        // (sem a chave quando ha arte: o satori quebra com estilo undefined)
        ...(fundo ? {} : { backgroundImage: `radial-gradient(circle at 0% 8%, ${c.destaque}40 0%, ${c.fundo}00 45%)` }),
      }}
    >
      {fundo ? <img src={fundo} style={{ position: "absolute", top: 0, left: 0, width, height }} alt="" /> : null}
      {conteudo}
    </div>
  );

  const f = fontesInstrument();
  return Buffer.from(
    await new ImageResponse(arte, {
      width,
      height,
      fonts: [
        { name: "Sans", data: f.r, weight: 400 },
        { name: "Sans", data: f.s, weight: 600 },
        { name: "Sans", data: f.b, weight: 700 },
      ],
    }).arrayBuffer()
  );
}
