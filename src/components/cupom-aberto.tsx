"use client";

import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import Link from "next/link";
import { Check, Copy, Download, ImagePlus, Send } from "lucide-react";
import { Chave } from "@/components/ui/chave";
import { PADRAO_CUPOM_INICIAL, limparTextoInterno, limparValidadePublica, montarLegendaCupom, renderizarArteCupomPng, type PadraoCupomClient } from "@/lib/cupom-arte";
import { ehCanalDoZap } from "@/lib/canais";

export interface Cupom {
  id: string;
  codigo: string;
  loja: string;
  descricao: string;
  valor_minimo: number;
  status: "ativo" | "acabando" | "expirado";
  reportes_expirado: number;
  validade: string;
}

export interface GrupoWa {
  jid: string;
  nome: string;
  participantes: number;
  souAdmin?: boolean;
}

const PARTES = [
  ["mensagem", "Mensagem"],
  ["arte", "Arte"],
  ["grupos", "Grupos e canais"],
] as const;

/** Um cupom aberto: a arte de um lado, o que da para mudar nela do outro. */
export function CupomAberto({
  cupom,
  grupos,
  arroba,
  logo,
  padrao,
  setPadrao,
  linkInicial,
  avisar,
  mudarStatus,
  remover,
}: {
  cupom: Cupom;
  grupos: GrupoWa[];
  arroba: string;
  logo: string;
  padrao: PadraoCupomClient;
  setPadrao: Dispatch<SetStateAction<PadraoCupomClient>>;
  linkInicial: string;
  avisar: (texto: string) => void;
  mudarStatus: (status: Cupom["status"]) => void;
  remover: () => void;
}) {
  const { codigo, loja, valor_minimo: valorMinimo, validade } = cupom;
  const [parte, setParte] = useState<(typeof PARTES)[number][0]>("mensagem");
  const [link, setLink] = useState(linkInicial);
  /** null = segue o modelo; texto = a pessoa escreveu a dela. */
  const [escrita, setEscrita] = useState<string | null>(null);
  const [arte, setArte] = useState("");
  const [destinos, setDestinos] = useState<string[]>(() => grupos.filter((g) => g.souAdmin).map((g) => g.jid));
  const [confirmar, setConfirmar] = useState(false);
  const [mandando, setMandando] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [copiado, setCopiado] = useState(false);

  const mensagem = escrita ?? montarLegendaCupom({ template: padrao.templateMensagem, codigo, loja, link, arroba, valorMinimo, validade });
  const detalhe = [limparTextoInterno(cupom.descricao), valorMinimo > 0 && `mínimo de R$ ${valorMinimo.toFixed(0)}`, limparValidadePublica(validade)].filter(Boolean).join(", ");

  useEffect(() => {
    let vale = true;
    renderizarArteCupomPng({ codigo, loja, arroba, logoProjetoDataUrl: logo, valorMinimo, validade, padrao }).then((png) => {
      if (vale) setArte(png);
    });
    return () => {
      vale = false;
    };
  }, [codigo, loja, valorMinimo, validade, padrao, arroba, logo]);

  const mudar = (parcial: Partial<PadraoCupomClient>) => setPadrao((p) => ({ ...p, ...parcial }));

  function subirFundo(e: React.ChangeEvent<HTMLInputElement>) {
    const arquivo = e.target.files?.[0];
    if (!arquivo) return;
    const leitor = new FileReader();
    leitor.onload = () => {
      if (typeof leitor.result === "string") mudar({ estilo: "personalizado", fundoDataUrl: leitor.result });
    };
    leitor.readAsDataURL(arquivo);
  }

  async function salvarPadrao() {
    setSalvando(true);
    try {
      const res = await fetch("/api/cupons/padrao", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...padrao, linksPorLoja: { ...padrao.linksPorLoja, [loja]: link.trim() } }),
      });
      const d = (await res.json().catch(() => ({}))) as { padrao?: PadraoCupomClient };
      if (d.padrao) setPadrao(d.padrao);
      avisar(res.ok ? "Salvo para os próximos cupons." : "Não consegui salvar.");
    } finally {
      setSalvando(false);
    }
  }

  async function mandar() {
    if (!confirmar) return setConfirmar(true);
    setMandando(true);
    try {
      const res = await fetch(`/api/cupons/${cupom.id}/disparar`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ destinos, imagem_base64: arte, mensagem_custom: mensagem.trim(), link_cupom: link.trim() }),
      });
      const d = (await res.json()) as { ok?: boolean; enviados?: number; total?: number; erro?: string; simulado?: boolean };
      avisar(d.ok && d.simulado ? "Modo teste: nada saiu." : d.ok ? `${codigo} saiu em ${d.enviados} de ${d.total} destinos.` : d.erro || "Não consegui mandar.");
    } finally {
      setMandando(false);
      setConfirmar(false);
    }
  }

  function copiar() {
    navigator.clipboard.writeText(codigo);
    setCopiado(true);
    setTimeout(() => setCopiado(false), 1500);
  }

  function baixar() {
    const a = document.createElement("a");
    a.href = arte;
    a.download = `cupom-${loja}-${codigo}.png`;
    a.click();
  }

  const quantos = destinos.length === 1 ? "1 grupo" : `${destinos.length} grupos`;

  return (
    <article className="cupom-aberto">
      <div>
        <div className="cupom-arte">{arte && <img src={arte} alt={`Arte do cupom ${codigo}`} />}</div>
        {detalhe && <p>{detalhe}</p>}
        <div className="botoes">
          <button type="button" onClick={copiar} className="fn-bot">
            {copiado ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} {copiado ? "Copiado" : "Copiar código"}
          </button>
          <button type="button" onClick={baixar} disabled={!arte} className="fn-bot">
            <Download className="h-4 w-4" /> Baixar arte
          </button>
          <button type="button" onClick={() => mudarStatus(cupom.status === "expirado" ? "ativo" : "expirado")} className="fn-bot">
            {cupom.status === "expirado" ? "Voltou a valer" : "Venceu"}
          </button>
          <button type="button" onClick={remover} className="fn-bot is-perigo">
            Apagar
          </button>
        </div>
      </div>

      <div>
        <div role="radiogroup" aria-label="O que mudar" className="troca">
          {PARTES.map(([id, nome]) => (
            <button key={id} type="button" role="radio" aria-checked={parte === id} onClick={() => setParte(id)}>
              {nome}
            </button>
          ))}
        </div>

        {parte === "mensagem" ? (
          <div className="formu">
            <label>
              Seu link de afiliado
              <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://www.mercadolivre.com.br/cupons" className="campo" />
            </label>
            <label>
              O que vai escrito
              <textarea rows={7} value={mensagem} onChange={(e) => setEscrita(e.target.value)} className="campo" />
            </label>
            {escrita !== null && (
              <button type="button" onClick={() => setEscrita(null)} className="fn-bot">
                Voltar ao modelo
              </button>
            )}
            <label>
              Modelo de todos os cupons
              <textarea rows={6} value={padrao.templateMensagem} onChange={(e) => mudar({ templateMensagem: e.target.value })} className="campo" />
            </label>
            <p className="dica">{"{loja}, {codigo}, {link}, {arroba}, {minimo} e {validade} são trocados na hora."}</p>
          </div>
        ) : parte === "arte" ? (
          <div className="formu">
            <label>
              Fundo
              <select value={padrao.estilo} onChange={(e) => mudar({ estilo: e.target.value as PadraoCupomClient["estilo"] })} className="campo">
                <option value="oficial">Cor da loja</option>
                <option value="dark">Escuro</option>
                <option value="personalizado">Minha imagem</option>
              </select>
            </label>
            {padrao.estilo === "personalizado" && (
              <label className="fn-bot cursor-pointer">
                <span className="flex items-center gap-2">
                  <ImagePlus className="h-4 w-4" /> {padrao.fundoDataUrl ? "Trocar imagem" : "Escolher imagem"}
                </span>
                <input type="file" accept="image/png,image/jpeg,image/webp" onChange={subirFundo} className="sr-only" />
              </label>
            )}
            <label>
              Faixa de cima
              <input value={padrao.titulo} onChange={(e) => mudar({ titulo: e.target.value })} placeholder="CUPOM NOVO" className="campo" />
            </label>
            <label>
              Embaixo do código
              <input value={padrao.subtitulo} onChange={(e) => mudar({ subtitulo: e.target.value })} placeholder="Aplique no carrinho" className="campo" />
            </label>
            <label>
              Chamada no pé
              <input value={padrao.chamada} onChange={(e) => mudar({ chamada: e.target.value })} placeholder="Teste agora no link da mensagem" className="campo" />
            </label>
            <div className="linhas">
              <ul>
                <li>
                  <span>Logo da loja</span>
                  <Chave ligada={padrao.mostrarLogoLoja} rotulo="Logo da loja" onClick={() => mudar({ mostrarLogoLoja: !padrao.mostrarLogoLoja })} />
                </li>
                <li>
                  <span>
                    Sua logo e {arroba}
                    <small>
                      <Link href="/marcas#logo" className="underline underline-offset-4">
                        Trocar
                      </Link>
                    </small>
                  </span>
                  <Chave ligada={padrao.mostrarArroba} rotulo="Sua logo e seu @" onClick={() => mudar({ mostrarArroba: !padrao.mostrarArroba })} />
                </li>
              </ul>
            </div>
          </div>
        ) : grupos.length === 0 ? (
          <div className="balcao-vazio">
            <p>Nenhum grupo ou canal para mandar.</p>
            <Link href="/conexoes" className="fn-bot mt-5">
              Conectar WhatsApp
            </Link>
          </div>
        ) : (
          <div className="linhas">
            <ul>
              {grupos.map((g) => (
                <li key={g.jid} className="is-junto">
                  <span className="min-w-0">
                    <b className="block truncate">{g.nome}</b>
                    {(ehCanalDoZap(g.jid) || g.souAdmin) && <small>{ehCanalDoZap(g.jid) ? "Canal" : "Você é admin"}</small>}
                  </span>
                  <Chave
                    ligada={destinos.includes(g.jid)}
                    rotulo={g.nome}
                    onClick={() => {
                      setConfirmar(false);
                      setDestinos((atual) => (atual.includes(g.jid) ? atual.filter((x) => x !== g.jid) : [...atual, g.jid]));
                    }}
                  />
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="botoes">
          {parte === "grupos" ? (
            grupos.length > 0 && (
              <>
                <button type="button" onClick={mandar} disabled={mandando || !arte || destinos.length === 0} className="fn-bot is-forte">
                  <Send className="h-4 w-4" /> {mandando ? "Mandando" : destinos.length === 0 ? "Escolha onde mandar" : confirmar ? `Mandar mesmo em ${quantos}` : `Mandar em ${quantos}`}
                </button>
                {confirmar && !mandando && (
                  <button type="button" onClick={() => setConfirmar(false)} className="fn-bot">
                    Cancelar
                  </button>
                )}
              </>
            )
          ) : (
            <>
              <button type="button" onClick={() => setParte("grupos")} className="fn-bot is-forte">
                <Send className="h-4 w-4" /> Escolher onde mandar
              </button>
              <button type="button" onClick={salvarPadrao} disabled={salvando} className="fn-bot">
                {salvando ? "Salvando" : "Usar sempre assim"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setPadrao(PADRAO_CUPOM_INICIAL);
                  setEscrita(null);
                }}
                className="fn-bot"
              >
                Voltar ao original
              </button>
            </>
          )}
        </div>
      </div>
    </article>
  );
}
