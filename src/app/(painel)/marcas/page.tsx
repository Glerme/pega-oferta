"use client";

import { useCallback, useEffect, useState } from "react";
import { ShopeeApi } from "@/components/shopee-api";
import { AmazonApiCard } from "@/components/amazon-api-card";
import { MercadoLivreApiCard } from "@/components/mercadolivre-api-card";
import { AliExpressApiCard } from "@/components/aliexpress-api-card";
import { Aviso } from "@/components/ui/aviso";
import { useAssunto } from "@/components/galpao/balcao";
import { Folha } from "@/components/galpao/folha";
import { IdentidadeMarca } from "@/components/identidade-marca";
import { EditorMensagemOferta } from "@/components/editor-mensagem-oferta";
import { AtSign, ExternalLink, Plus } from "lucide-react";

interface Marca {
  id: string;
  nome: string;
  slug: string;
  nichos: string;
  palavras_bloqueadas: string;
  preco_min: number;
  preco_max: number;
  amazon_tag: string;
  shopee_id: string;
  mercadolivre_tag: string;
  aliexpress_id: string;
  awin_id: string;
  template_mensagem: string;
}

const PLACEHOLDERS = new Set(["suatag-20", "sua_tag_ml", "seu_id_shopee", "pegaoferta-20"]);

function isTagReal(v?: string) {
  const s = (v || "").trim();
  return Boolean(s && !PLACEHOLDERS.has(s.toLowerCase()));
}

const LOJAS = [
  {
    id: "mercadolivre",
    nome: "Mercado Livre",
    logo: "/logos/mercadolivre-oficial.png",
    campo: "mercadolivre_tag",
    rotulo: "Sua tag (matt_word:matt_tool)",
    exemplo: "seuusuario:12345678",
    portal: "https://www.mercadolivre.com.br/afiliados/linkbuilder",
    passos: [
      "Entre na Central de Afiliados do Mercado Livre. Não é no Mercado Pago.",
      "Em Gerador de links, gere o link de qualquer produto.",
      "Abra esse link, copie o endereço comprido que aparece no navegador e cole aqui. Ele tem matt_word e matt_tool: os dois são precisos para a venda contar.",
    ],
    link: "https://www.mercadolivre.com.br/...?matt_word=seuusuario&matt_tool=12345678",
  },
  {
    id: "amazon",
    nome: "Amazon",
    logo: "/logos/amazon.svg",
    campo: "amazon_tag",
    rotulo: "Sua tag de associado",
    exemplo: "seucanal-20",
    portal: "https://associados.amazon.com.br/",
    passos: ["Entre no painel Amazon Associados.", "Copie o ID da loja, no canto de cima à direita. Ele termina com -20.", "Ou cole aqui um link comprido gerado no SiteStripe."],
    link: "https://www.amazon.com.br/dp/B0...?tag=seucanal-20",
  },
  {
    id: "shopee",
    nome: "Shopee",
    logo: "/logos/shopee.svg",
    campo: "shopee_id",
    rotulo: "Seu Affiliate ID",
    exemplo: "18392010293",
    portal: "https://affiliate.shopee.com.br/",
    passos: ["Entre no portal Shopee Afiliados.", "Copie o Affiliate ID, só números, em Conta.", "Ou cole aqui um link comprido da Shopee com utm_source=an_."],
    link: "https://shopee.com.br/...?utm_source=an_18392010293",
  },
  {
    id: "aliexpress",
    nome: "AliExpress",
    logo: "/logos/aliexpress.svg",
    campo: "aliexpress_id",
    rotulo: "Sua aff_short_key",
    exemplo: "_Dm9x1A",
    portal: "https://portals.aliexpress.com/",
    passos: ["Entre no AliExpress Portals.", "Copie a sua aff_short_key.", "Ou cole aqui um link gerado lá."],
    link: "https://s.click.aliexpress.com/e/_Dm9x1A",
  },
  {
    id: "awin",
    nome: "Awin",
    logo: "/logos/magalu.png",
    campo: "awin_id",
    rotulo: "Seu Publisher ID",
    exemplo: "1459201",
    portal: "https://ui.awin.com/",
    passos: ["Entre no painel da Awin. É por ela que saem Magalu, KaBuM e Nike.", "Copie o Publisher ID, no topo, ao lado do seu nome.", "Ou cole aqui um link com awinaffid."],
    link: "https://www.awin1.com/cread.php?awinaffid=1459201",
  },
] as const;

export default function MarcasPage() {
  const [marcas, setMarcas] = useState<Marca[]>([]);
  const [selecionada, setSelecionada] = useState<Marca | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);

  const [escolhido, abrir] = useAssunto();
  const [novoNome, setNovoNome] = useState("");

  // Testador de link ao vivo
  const [urlTeste, setUrlTeste] = useState("");
  const [resultadoTeste, setResultadoTeste] = useState<{
    url_afiliado: string;
    loja: string;
    convertido: boolean;
  } | null>(null);
  const [testando, setTestando] = useState(false);

  // Extrator de tag a partir de um link de afiliado colado na gaveta
  const [linkColado, setLinkColado] = useState("");
  const [msgExtracao, setMsgExtracao] = useState<{ tipo: "ok" | "aviso"; texto: string } | null>(null);

  function extrairTagDoLink(texto: string) {
    setLinkColado(texto);
    setMsgExtracao(null);
    const limpo = texto.trim();
    if (!limpo || !selecionada) return;

    if (/mercadolivre\.com\/sec\/|amzn\.to\/|shope\.ee\/|s\.shopee\.com\.br\//i.test(limpo)) {
      setMsgExtracao({
        tipo: "aviso",
        texto:
          "Esse link está encurtado. Abra ele no navegador, copie o endereço comprido e cole aqui.",
      });
      return;
    }

    try {
      const u = new URL(limpo.startsWith("http") ? limpo : `https://${limpo}`);
      const p = u.searchParams;

      const mattWord = (p.get("matt_word") || "").trim();
      const mattTool = (p.get("matt_tool") || "").trim();
      if (mattWord || mattTool) {
        const valor = mattWord && mattTool ? `${mattWord}:${mattTool}` : mattWord || mattTool;
        setSelecionada({ ...selecionada, mercadolivre_tag: valor });
        setMsgExtracao(
          mattWord && mattTool
            ? { tipo: "ok", texto: "Achei a tag. Falta salvar." }
            : {
                tipo: "aviso",
                texto: `Achei só o ${mattWord ? "matt_word" : "matt_tool"}. São precisos os dois, matt_word e matt_tool, para a venda contar: cole o link comprido inteiro.`,
              }
        );
        return;
      }

      const amzTag = p.get("tag");
      if (amzTag) {
        setSelecionada({ ...selecionada, amazon_tag: amzTag.trim() });
        setMsgExtracao({
          tipo: "ok",
          texto: "Achei a tag. Falta salvar.",
        });
        return;
      }

      const utmShopee = p.get("utm_source") || p.get("af_siteid");
      if (utmShopee && (/shopee/i.test(u.hostname) || /^an_\d+/i.test(utmShopee))) {
        const idNum = utmShopee.replace(/^an_/i, "").trim();
        setSelecionada({ ...selecionada, shopee_id: idNum });
        setMsgExtracao({
          tipo: "ok",
          texto: "Achei o ID. Falta salvar.",
        });
        return;
      }

      const awinId = p.get("awinaffid") || p.get("awinmid");
      if (awinId && /awin/i.test(u.hostname)) {
        setSelecionada({ ...selecionada, awin_id: awinId.trim() });
        setMsgExtracao({
          tipo: "ok",
          texto: "Achei o ID. Falta salvar.",
        });
        return;
      }

      const aliKey = p.get("aff_short_key") || u.pathname.match(/\/e\/(_[A-Za-z0-9]+)/)?.[1];
      if (aliKey) {
        setSelecionada({ ...selecionada, aliexpress_id: aliKey.trim() });
        setMsgExtracao({
          tipo: "ok",
          texto: "Achei o código. Falta salvar.",
        });
        return;
      }

      setMsgExtracao({
        tipo: "aviso",
        texto:
          "Não achei código de afiliado nesse link.",
      });
    } catch {
      /* usuario ainda digitando */
    }
  }

  const carregar = useCallback(async () => {
    const res = await fetch("/api/marcas");
    const data = (await res.json()) as { marcas: Marca[] };
    const lista = data.marcas || [];
    setMarcas(lista);
    setSelecionada((atual) => {
      if (!atual) return lista[0] || null;
      return lista.find((m) => m.id === atual.id) || lista[0] || null;
    });
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (!selecionada) return;
    setSalvando(true);
    setAviso(null);
    try {
      const res = await fetch(`/api/marcas/${selecionada.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(selecionada),
      });
      if (res.ok) {
        setAviso("Tag salva.");
        await carregar();
      } else {
        const d = (await res.json().catch(() => ({}))) as { erro?: string };
        setAviso(d.erro || "Não foi possível salvar.");
        setMsgExtracao({ tipo: "aviso", texto: d.erro || "Não foi possível salvar." });
      }
    } finally {
      setSalvando(false);
    }
  }

  async function criarMarca(e: React.FormEvent) {
    e.preventDefault();
    if (!novoNome.trim()) return;
    const res = await fetch("/api/marcas", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nome: novoNome.trim() }),
    });
    if (res.ok) {
      setNovoNome("");
      abrir("");
      setAviso("Nova marca criada.");
      await carregar();
    }
  }

  async function testarLink(e: React.FormEvent) {
    e.preventDefault();
    if (!urlTeste.trim()) return;
    setTestando(true);
    try {
      const res = await fetch("/api/parser", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ texto: urlTeste.trim() }),
      });
      const data = (await res.json()) as {
        parseada?: { url_afiliado: string; loja: string; convertido: boolean };
      };
      if (data.parseada) setResultadoTeste(data.parseada);
    } finally {
      setTestando(false);
    }
  }

  // Sair da loja sem salvar volta ao que esta guardado
  const guardada = marcas.find((m) => m.id === selecionada?.id);
  useEffect(() => {
    setLinkColado("");
    setMsgExtracao(null);
    if (guardada && JSON.stringify(guardada) !== JSON.stringify(selecionada)) {
      setSelecionada(guardada);
      setAviso("Você saiu sem salvar: nada mudou.");
    }
    // so quando troca de assunto
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [escolhido]);

  const loja = LOJAS.find((l) => l.id === escolhido);

  return (
    <>
      <Aviso texto={aviso} aoFechar={() => setAviso(null)} />
      <div className="tela">
        {marcas.length > 1 && (
          <div className="tela-topo">
            <select value={selecionada?.id} onChange={(e) => setSelecionada(marcas.find((m) => m.id === e.target.value) ?? null)} aria-label="Marca" className="campo">
              {marcas.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.nome}
                </option>
              ))}
            </select>
          </div>
        )}
        {selecionada && guardada && (
          <>
            <ul className="af-etiquetas">
              {LOJAS.map((l) => {
                const tem = isTagReal(guardada[l.campo]);
                return (
                  <li key={l.id}>
                    <button type="button" onClick={() => abrir(l.id)} className={tem ? "" : "is-vazia"}>
                      <img src={l.logo} alt="" />
                      <b>{l.nome}</b>
                      <span>{tem ? guardada[l.campo] : "Sem comissão"}</span>
                    </button>
                  </li>
                );
              })}
            </ul>

            <section className="af-testar">
              <h2>Seu link sai com a sua tag?</h2>
            <form onSubmit={testarLink} className="lado">
              <input value={urlTeste} onChange={(e) => setUrlTeste(e.target.value)} placeholder="Cole o link de um produto" aria-label="Link do produto" className="campo" />
              <button type="submit" disabled={testando || !urlTeste.trim()} className="fn-bot is-forte">
                {testando ? "Testando" : "Testar"}
              </button>
            </form>
            {resultadoTeste && (
              <div className="testado">
                <h3 className={resultadoTeste.convertido ? "is-ok" : "is-erro"}>{resultadoTeste.convertido ? "Sai com a sua tag" : "Sai sem a sua tag"}</h3>
                <code>{resultadoTeste.url_afiliado}</code>
              </div>
            )}
            </section>

            <section className="chapa af-mensagem">
              <h2>Mensagem que sai</h2>
          <EditorMensagemOferta
            key={selecionada.id}
            marcaNome={selecionada.nome}
            templateInicial={selecionada.template_mensagem}
            salvar={async (novo) => {
              const r = await fetch(`/api/marcas/${selecionada.id}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ template_mensagem: novo }),
              });
              if (!r.ok) return setAviso("Não consegui salvar a mensagem.");
              setSelecionada({ ...selecionada, template_mensagem: novo });
              setMarcas((todas) => todas.map((m) => (m.id === selecionada.id ? { ...m, template_mensagem: novo } : m)));
              setAviso("Mensagem salva.");
            }}
          />
            </section>

            <div className="botoes">
              <button type="button" onClick={() => abrir("logo")} className="fn-bot">
                <AtSign className="h-4 w-4" /> Sua logo e seu @
              </button>
              <button type="button" onClick={() => abrir("nova")} className="fn-bot">
                <Plus className="h-4 w-4" /> Outra marca
              </button>
            </div>
          </>
        )}
      </div>

      {selecionada && loja && (
        <Folha titulo={loja.nome} fechar={() => abrir("")}>
            <form onSubmit={salvar} className="formu">
              <label>
                {loja.rotulo}
                <input value={isTagReal(selecionada[loja.campo]) ? selecionada[loja.campo] : ""} onChange={(e) => setSelecionada({ ...selecionada, [loja.campo]: e.target.value })} placeholder={loja.exemplo} className="campo" />
              </label>
              <label>
                Ou cole um link seu, que eu acho a tag
                <input value={linkColado} onChange={(e) => extrairTagDoLink(e.target.value)} placeholder={loja.link} className="campo" />
              </label>
              {msgExtracao && (
                <p role="status" className={`dica ${msgExtracao.tipo === "ok" ? "is-ok" : "is-erro"}`}>
                  {msgExtracao.texto}
                </p>
              )}
              <button type="submit" disabled={salvando} className="fn-bot is-forte">
                {salvando ? "Salvando" : "Salvar"}
              </button>
            </form>
            <h3>Onde pegar</h3>
            <ol className="passos">
              {loja.passos.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ol>
            <div className="botoes">
              <a href={loja.portal} target="_blank" rel="noreferrer" className="fn-bot">
                <ExternalLink className="h-4 w-4" /> Abrir o portal
              </a>
            </div>
            {loja.id === "mercadolivre" && (
              <>
                <div className="risco mt-5">
                  <h3>Regra de listas do Mercado Livre</h3>
                  {isTagReal(guardada?.mercadolivre_tag) ? (
                    <p>
                      Listas sociais do Mercado Livre só saem nos grupos se forem do seu perfil{" "}
                      <b>{guardada!.mercadolivre_tag.split(":")[0].trim()}</b>. Listas de outros perfis ficam retidas para você trocar o link.
                    </p>
                  ) : (
                    <p>
                      Salve sua tag do Mercado Livre acima para liberar listas sociais do seu próprio perfil. Sem a tag, listas ficam retidas.
                    </p>
                  )}
                </div>
                <MercadoLivreApiCard />
              </>
            )}
            {loja.id === "amazon" && <AmazonApiCard />}
            {loja.id === "shopee" && <ShopeeApi />}
            {loja.id === "aliexpress" && (
              <>
                <p className="dica mt-4">
                  Quando a oferta mencionar moedas do AliExpress, o aviso de moedas entra automaticamente logo abaixo do preço na mensagem.
                </p>
                <AliExpressApiCard />
              </>
            )}
        </Folha>
      )}
      {escolhido === "logo" && (
        <Folha titulo="Sua logo e seu @" fechar={() => abrir("")}>
          <IdentidadeMarca />
        </Folha>
      )}
      {escolhido === "nova" && (
        <Folha titulo="Outra marca" fechar={() => abrir("")}>
          <form onSubmit={criarMarca} className="formu">
            <label>
              Nome da marca
              <input required value={novoNome} onChange={(e) => setNovoNome(e.target.value)} placeholder="Achados Casa" className="campo" />
            </label>
            <button type="submit" className="fn-bot is-forte">
              Criar marca
            </button>
          </form>
        </Folha>
      )}
    </>
  );
}
