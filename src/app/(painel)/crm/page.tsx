"use client";

import { useCallback, useEffect, useState } from "react";
import { Avatar } from "@/components/conversas/pecas";
import { Foto } from "@/components/funil/cartao";
import { pedir, reais } from "@/components/funil/comum";
import { useAssunto } from "@/components/galpao/balcao";
import { Folha } from "@/components/galpao/folha";
import { Aviso } from "@/components/ui/aviso";
import { BellRing, MessageCircle, Plus, Send, Trash2, UserCheck } from "lucide-react";

interface OfertaMatch {
  id: string;
  titulo: string;
  preco: number;
  cupom: string;
  url_afiliado: string;
  imagem_url?: string;
}

interface CrmContato {
  id: string;
  nome: string;
  telefone: string;
  desejo_produto: string;
  desejo_preco_max: number;
  status: "ativo" | "avisado" | "converteu" | "parou";
  ofertas_match: OfertaMatch[];
}

export default function CrmPage() {
  const [contatos, setContatos] = useState<CrmContato[]>([]);
  const [conversas, setConversas] = useState(false);
  const [sozinho, setSozinho] = useState(false);
  const [parado, setParado] = useState("");
  const [carregou, setCarregou] = useState(false);
  const [escolhido, abrir] = useAssunto();
  const [enviandoId, setEnviandoId] = useState<string | null>(null);
  const [avisoEnvio, setAvisoEnvio] = useState<string | null>(null);
  const [nome, setNome] = useState("");
  const [telefone, setTelefone] = useState("");
  const [desejo, setDesejo] = useState("");
  const [precoMax, setPrecoMax] = useState("");

  const carregar = useCallback(async () => {
    const res = await fetch("/api/crm");
    const data = (await res.json()) as { contatos: CrmContato[]; conversas?: boolean; sozinho?: boolean; parado?: string };
    setContatos((data.contatos || []).map((c) => ({ ...c, ofertas_match: c.ofertas_match || [] })));
    setConversas(Boolean(data.conversas));
    setSozinho(Boolean(data.sozinho));
    setParado(data.parado || "");
    setCarregou(true);
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  async function adicionar(e: React.FormEvent) {
    e.preventDefault();
    if (!nome.trim()) return;
    await fetch("/api/crm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        nome,
        telefone,
        desejo_produto: desejo,
        desejo_preco_max: Number(precoMax) || 0,
      }),
    });
    setNome("");
    setTelefone("");
    setDesejo("");
    setPrecoMax("");
    abrir("");
    await carregar();
  }

  async function avisarNoWhatsapp(c: CrmContato, oferta: OfertaMatch) {
    setEnviandoId(`${c.id}-${oferta.id}`);
    setAvisoEnvio(null);
    try {
      const res = await fetch("/api/crm/avisar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contato_id: c.id, oferta_id: oferta.id }),
      });
      const d = (await res.json()) as { ok?: boolean; erro?: string; simulado?: boolean };
      setAvisoEnvio(
        d.ok
          ? d.simulado
            ? `Modo teste: o alerta para ${c.nome} foi só simulado, nada saiu no WhatsApp.`
            : `Alerta enviado no WhatsApp de ${c.nome}!`
          : d.erro || "Não foi possível enviar no WhatsApp agora."
      );
      await carregar();
    } finally {
      setEnviandoId(null);
    }
  }

  async function mudarSozinho() {
    const r = await pedir("/api/crm", "PATCH", { sozinho: !sozinho });
    if (r.erro) setAvisoEnvio(String(r.erro));
    await carregar();
  }

  async function marcarStatus(id: string, status: CrmContato["status"]) {
    await fetch("/api/crm", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status }),
    });
    await carregar();
  }

  async function remover(id: string) {
    await fetch(`/api/crm?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    abrir("");
    await carregar();
  }

  const comprou = contatos.filter((c) => c.status === "converteu");
  const pararam = contatos.filter((c) => c.status === "parou");
  const vivos = contatos.filter((c) => c.status !== "converteu" && c.status !== "parou");
  const achei = vivos.filter((c) => c.ofertas_match.length > 0).sort((a, b) => Number(a.status === "avisado") - Number(b.status === "avisado"));
  const procurando = vivos.filter((c) => c.ofertas_match.length === 0);

  const pessoa = (c: CrmContato) => (
    <div className="pd-pessoa">
      <Avatar nome={c.nome} tamanho={52} />
      <div>
        <b>{c.nome}</b>
        <p>
          {c.status === "converteu" ? "comprou" : "quer"} <strong>{c.desejo_produto || "qualquer oferta"}</strong>
          {c.desejo_preco_max > 0 && <span className="num">{` até ${reais(c.desejo_preco_max)}`}</span>}
        </p>
        <div className="pd-acoes">
          {c.telefone && (
            <a href={conversas ? `/conversas?${new URLSearchParams({ telefone: c.telefone, nome: c.nome })}` : `https://wa.me/${c.telefone.replace(/\D/g, "")}`} target={conversas ? undefined : "_blank"} rel="noreferrer" aria-label={`Conversar com ${c.nome}`} title={`Conversar, ${c.telefone}`}>
              <MessageCircle className="h-5 w-5" />
            </a>
          )}
          {c.status !== "converteu" && (
            <button type="button" onClick={() => marcarStatus(c.id, "converteu")} aria-label={`${c.nome} comprou`} title="Marcar que comprou">
              <UserCheck className="h-5 w-5" />
            </button>
          )}
          <button type="button" onClick={() => remover(c.id)} aria-label={`Apagar pedido de ${c.nome}`} title="Apagar pedido">
            <Trash2 className="h-5 w-5" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <Aviso texto={avisoEnvio} aoFechar={() => setAvisoEnvio(null)} />
      <div className="tela pd">
        <div className="tela-topo">
          <button type="button" onClick={() => abrir("novo")} className="fn-bot is-forte">
            <Plus className="h-4 w-4" /> Novo pedido
          </button>
          <button type="button" role="switch" aria-checked={sozinho} onClick={mudarSozinho} className="fn-bot pd-sozinho" title="Quando achar o que a pessoa pediu, manda sozinho no WhatsApp dela: um aviso por dia, dentro do seu horário">
            <BellRing className="h-4 w-4" /> {!sozinho ? "Avisar sozinho: desligado" : parado ? "Avisar sozinho: parado" : "Avisar sozinho: ligado"}
          </button>
        </div>
        {sozinho && parado && <p className="cr-faz">{parado}.</p>}
        {carregou && contatos.length === 0 && <p className="vazio">Quem mandar “quero air fryer até 300” no seu WhatsApp aparece aqui sozinho.</p>}

        {achei.length > 0 && (
          <section>
            <h2>{achei.length === 1 ? "Achei para 1 pessoa" : `Achei para ${achei.length} pessoas`}</h2>
            <ul className="pd-achei">
              {achei.map((c) => (
                <li key={c.id} className="chapa">
                  {pessoa(c)}
                  <ul>
                    {c.ofertas_match.filter((o, i, todas) => todas.findIndex((x) => x.titulo === o.titulo && x.preco === o.preco) === i).map((o) => (
                      <li key={o.id}>
                        <Foto src={o.imagem_url ?? ""} />
                        <strong className="num">{reais(o.preco)}</strong>
                        <span>{o.titulo}</span>
                        {c.telefone && (
                          <button type="button" disabled={enviandoId === `${c.id}-${o.id}`} onClick={() => avisarNoWhatsapp(c, o)} className={`fn-bot ${c.status === "avisado" ? "" : "is-forte"}`}>
                            <Send className="h-4 w-4" /> {enviandoId === `${c.id}-${o.id}` ? "Enviando" : c.status === "avisado" ? "Avisar de novo" : "Avisar"}
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          </section>
        )}
        {procurando.length > 0 && (
          <section>
            <h2>Ainda procurando</h2>
            <ul className="pd-espera">
              {procurando.map((c) => (
                <li key={c.id}>{pessoa(c)}</li>
              ))}
            </ul>
          </section>
        )}
        {pararam.length > 0 && (
          <section>
            <h2>Pediram para parar</h2>
            <ul className="pd-espera">
              {pararam.map((c) => (
                <li key={c.id}>{pessoa(c)}</li>
              ))}
            </ul>
          </section>
        )}
        {comprou.length > 0 && (
          <section>
            <h2>Já compraram</h2>
            <ul className="pd-espera">
              {comprou.map((c) => (
                <li key={c.id}>{pessoa(c)}</li>
              ))}
            </ul>
          </section>
        )}
      </div>
      {escolhido === "novo" && (
        <Folha titulo="Novo pedido" fechar={() => abrir("")}>
          <form onSubmit={adicionar} className="formu">
            <label>
              Nome
              <input required value={nome} onChange={(e) => setNome(e.target.value)} className="campo" />
            </label>
            <label>
              WhatsApp, com DDD
              <input type="tel" value={telefone} onChange={(e) => setTelefone(e.target.value)} placeholder="(11) 99999-9999" className="num campo" />
            </label>
            <label>
              O que a pessoa quer
              <input required value={desejo} onChange={(e) => setDesejo(e.target.value)} placeholder="SSD 1TB" className="campo" />
            </label>
            <label>
              Até quanto, em reais
              <input type="number" min={0} value={precoMax} onChange={(e) => setPrecoMax(e.target.value)} placeholder="350" className="num campo" />
            </label>
            <button type="submit" className="fn-bot is-forte">
              Salvar pedido
            </button>
          </form>
        </Folha>
      )}
    </>
  );
}
