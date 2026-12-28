"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Check, QrCode } from "lucide-react";
import { pedir } from "@/components/funil/comum";
import { Esteira, Etiquetas, Moldura, PASSOS, Titulo } from "./moldura";

export type PassoId = "whatsapp" | "afiliados" | "fontes" | "pronto";

const SITES = [
  { nome: "Promobit · Ofertas do Dia", url: "https://www.promobit.com.br/" },
  { nome: "Promobit · Central de Cupons", url: "https://www.promobit.com.br/cupons/" },
  { nome: "Pechinchou · Ofertas do Dia", url: "https://www.pechinchou.com.br/" },
];
const chaveUrl = (u: string) => u.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/+$/, "");

const LOJAS = [
  { id: "mercadolivre_tag", nome: "Mercado Livre", logo: "/logos/mercadolivre-oficial.png", exemplo: "seuusuario:12345678", vazia: /sua_tag/i },
  { id: "amazon_tag", nome: "Amazon", logo: "/logos/amazon.svg", exemplo: "seucanal-20", vazia: /suatag|pegaoferta/i },
  { id: "shopee_id", nome: "Shopee", logo: "/logos/shopee.svg", exemplo: "18392010293", vazia: /seu_id/i },
] as const;
type Tags = Record<(typeof LOJAS)[number]["id"], string>;
const SEM_TAGS: Tags = { mercadolivre_tag: "", amazon_tag: "", shopee_id: "" };

export function Passo({ passo }: { passo: PassoId }) {
  const atual = PASSOS.findIndex((p) => p.id === passo);
  const [carregou, setCarregou] = useState(false);
  const [zap, setZap] = useState<{ estado?: string; numero?: string | null; qr?: string | null }>({});
  const [marca, setMarca] = useState("");
  const [salvas, setSalvas] = useState(SEM_TAGS);
  const [tags, setTags] = useState(SEM_TAGS);
  const [urls, setUrls] = useState<string[]>([]);
  const [liberado, setLiberado] = useState(false);
  const [ciente, setCiente] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [saindo, setSaindo] = useState(false);
  const [abrindo, setAbrindo] = useState(false);
  const [erro, setErro] = useState("");

  const lerZap = useCallback(async () => setZap(await pedir("/api/whatsapp/baileys", "GET")), []);
  const lerFontes = useCallback(async () => {
    const [f, t] = await Promise.all([pedir("/api/fontes", "GET"), pedir("/api/termos", "GET")]);
    setUrls(((f.fontes || []) as Array<{ ativa: number; url: string }>).filter((x) => x.ativa === 1).map((x) => chaveUrl(x.url || "")));
    setLiberado(Boolean(t.fontes_terceiros));
  }, []);

  useEffect(() => {
    const lerTags = async () => {
      const m = ((await pedir("/api/marcas", "GET")).marcas as Array<Partial<Tags> & { id: string }> | undefined)?.[0];
      if (!m) return;
      const v = Object.fromEntries(LOJAS.map((l) => [l.id, m[l.id] && !l.vazia.test(m[l.id]!) ? m[l.id]! : ""])) as Tags;
      setMarca(m.id);
      setSalvas(v);
      setTags(v);
    };
    Promise.all([lerZap(), lerFontes(), lerTags()]).then(() => setCarregou(true));
  }, [lerZap, lerFontes]);

  const esperandoQr = passo === "whatsapp" && (zap.estado === "aguardando_qr" || zap.estado === "reconectando");
  useEffect(() => {
    if (!esperandoQr) return;
    const t = window.setInterval(lerZap, 3000);
    return () => window.clearInterval(t);
  }, [esperandoQr, lerZap]);

  const seguir = () => {
    setSaindo(true);
    window.setTimeout(() => window.location.assign(`/instalar/${PASSOS[atual + 1].id}`), 200);
  };

  async function gerarQr() {
    setOcupado(true);
    setErro("");
    const r = await pedir("/api/whatsapp/baileys", "POST", { acao: "conectar", instancia: "principal" });
    if (r.erro) setErro(String(r.erro));
    await lerZap();
    setOcupado(false);
  }

  async function salvarTags(e: FormEvent) {
    e.preventDefault();
    if (!LOJAS.some((l) => tags[l.id].trim() !== salvas[l.id])) return seguir();
    setOcupado(true);
    setErro("");
    const r = await pedir(`/api/marcas/${marca}`, "PATCH", Object.fromEntries(LOJAS.map((l) => [l.id, tags[l.id].trim()])));
    setOcupado(false);
    if (Number(r.http) >= 200 && Number(r.http) < 300) return seguir();
    setErro(String(r.erro || "Não foi possível salvar as tags."));
  }

  async function ligarSites() {
    setOcupado(true);
    setErro("");
    // Sites de terceiros so ligam com a confirmacao de responsabilidade (TERMOS.md, item 3)
    await pedir("/api/termos", "POST", { acao: "fontes_terceiros", liberar: true, ciente: true });
    for (const s of SITES.filter((x) => !urls.includes(chaveUrl(x.url)))) {
      const r = await pedir("/api/fontes", "POST", { nome: s.nome, tipo: "rss", url: s.url, intervalo_min: 5 });
      if (r.erro) setErro(String(r.erro));
    }
    await lerFontes();
    setOcupado(false);
  }

  const temZap = zap.estado === "conectado";
  const temSites = liberado && SITES.every((s) => urls.includes(chaveUrl(s.url)));
  const temTag = Object.values(tags).some((t) => t.trim());
  const ligadas = [
    { id: "whatsapp", nome: "WhatsApp", ok: temZap },
    { id: "afiliados", nome: "Tag de afiliado", ok: temTag },
    { id: "fontes", nome: "Fontes de oferta", ok: liberado && urls.length > 0 },
  ];
  const continuar = (ok: boolean) => (
    <button type="button" className={`co-segue ${ok ? "" : "is-leve"}`} onClick={seguir}>
      {ok ? "Continuar" : "Deixar para depois"}
    </button>
  );

  return (
    <Moldura saindo={saindo} esteira={<Esteira passos={PASSOS.map((p) => p.nome)} atual={atual} />} sair={passo !== "pronto" && <a href="/">Pular por agora</a>}>
      {abrindo && <Etiquetas chuva />}

      {passo === "whatsapp" && (
        <div className="co-passo">
          <Titulo>{temZap ? "WhatsApp no ar" : "Ligue o seu WhatsApp"}</Titulo>
          <div className={`cx-celular co-celular ${temZap ? "is-ligado" : ""}`}>
            {temZap ? (
              <>
                <i>
                  <Check className="h-9 w-9" />
                </i>
                <strong className="num">{zap.numero || "Ligado"}</strong>
              </>
            ) : zap.qr ? (
              <>
                <img src={zap.qr} alt="QR Code do WhatsApp" />
                <span>Aparelhos conectados, Conectar um aparelho</span>
              </>
            ) : (
              <>
                <QrCode className="h-16 w-16" aria-hidden />
                <button type="button" className="fn-bot is-forte" disabled={ocupado || !carregou} onClick={gerarQr}>
                  {ocupado || esperandoQr ? "Gerando..." : "Gerar QR Code"}
                </button>
              </>
            )}
          </div>
          {erro && <p role="alert" className="co-erro">{erro}</p>}
          {continuar(temZap)}
        </div>
      )}

      {passo === "afiliados" && (
        <form className="co-passo is-largo" onSubmit={salvarTags}>
          <Titulo>Qual é a sua tag?</Titulo>
          <p>Preencha só as lojas que você usa. É ela que faz a comissão cair para você.</p>
          <ul className="co-tags">
            {LOJAS.map((l) => (
              <li key={l.id} className={tags[l.id].trim() ? "is-cheia" : ""}>
                <label>
                  <img src={l.logo} alt="" />
                  <b>{l.nome}</b>
                  <input value={tags[l.id]} disabled={!marca} onChange={(e) => setTags({ ...tags, [l.id]: e.target.value })} placeholder={l.exemplo} spellCheck={false} autoCapitalize="none" autoComplete="off" />
                </label>
              </li>
            ))}
          </ul>
          {erro && <p role="alert" className="co-erro">{erro}</p>}
          <button type="submit" disabled={ocupado || !carregou} className={`co-segue ${temTag ? "" : "is-leve"}`}>
            {ocupado ? "Salvando..." : temTag ? "Continuar" : "Deixar para depois"}
          </button>
        </form>
      )}

      {passo === "fontes" && (
        <div className="co-passo">
          <Titulo>De onde vêm as ofertas?</Titulo>
          <div className="co-sites chapa">
            <ul>
              {SITES.map((s) => (
                <li key={s.url}>
                  {s.nome.replace(" · ", ", ")}
                  {liberado && urls.includes(chaveUrl(s.url)) && <Check aria-label="Ligado" className="h-5 w-5" />}
                </li>
              ))}
            </ul>
            {!temSites && (
              <>
                <label className="is-aceite">
                  <input type="checkbox" checked={ciente} onChange={(e) => setCiente(e.target.checked)} />
                  <span>
                    São sites de outras pessoas, sem parceria com o pega-oferta. Eu respondo por respeitar os termos de uso deles (
                    <a href="/termos" target="_blank" rel="noopener">
                      Termos, item 3
                    </a>
                    ).
                  </span>
                </label>
                <button type="button" className="fn-bot is-forte" disabled={!ciente || ocupado || !carregou} onClick={ligarSites}>
                  {ocupado ? "Ligando..." : "Ligar os sites"}
                </button>
              </>
            )}
          </div>
          <p>Os seus grupos do WhatsApp você escolhe depois, em Fontes.</p>
          {erro && <p role="alert" className="co-erro">{erro}</p>}
          {continuar(temSites)}
        </div>
      )}

      {passo === "pronto" && (
        <div className="co-passo">
          <Titulo>Seu galpão está pronto</Titulo>
          <ul className="co-ligadas chapa">
            {ligadas.map((l) => (
              <li key={l.id}>
                {l.nome}
                {!carregou ? null : l.ok ? (
                  <span>
                    <Check className="h-5 w-5" aria-hidden /> Ligado
                  </span>
                ) : (
                  <Link href={`/instalar/${l.id}`}>Ligar agora</Link>
                )}
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="co-segue"
            disabled={abrindo}
            onClick={() => {
              setAbrindo(true);
              window.setTimeout(() => window.location.assign("/"), window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 1300);
            }}
          >
            Abrir o painel
          </button>
        </div>
      )}
    </Moldura>
  );
}
