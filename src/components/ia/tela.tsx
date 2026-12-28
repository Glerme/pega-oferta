"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowUp, CalendarDays, Compass, MessageCircleQuestion, MessagesSquare, PenLine, SlidersHorizontal, Smartphone, Star, Wrench } from "lucide-react";
import { Balcao, useAssunto, type Assunto } from "@/components/galpao/balcao";
import { pedir, quando, reais } from "@/components/funil/comum";
import { Porque } from "@/components/quebra/raio-x";
import type { LinhaDoDiario } from "@/lib/diario";
import type { iaParaTela } from "@/lib/ia/config";
import type { ModoPiloto } from "@/lib/ia/piloto";
import type { MensagemIa } from "@/lib/ia/modelo";
import type { NumerosDoDia, Problema } from "@/lib/saude";
import type { ResponderNaTela } from "@/lib/responder-sozinho";
import type { ConfigDono } from "@/lib/zap-dono";
import type { CuradoriaNaTela } from "@/lib/curadoria-tela";
import { CenaIa } from "./cena";
import { Curadoria } from "./curadoria";
import { LigarIa } from "./ligar";
import { NoSeuWhatsapp } from "./no-seu-whatsapp";
import { Piloto } from "./piloto";
import { ResponderQuemChama } from "./responder-quem-chama";
import { ComCaminho } from "@/components/ui/com-caminho";

interface Dados {
  ia: ReturnType<typeof iaParaTela>;
  erro_ia: string;
  hoje: NumerosDoDia;
  problemas: Problema[];
  resumo: { em: string; texto: string } | null;
  dono: ConfigDono;
  responder: ResponderNaTela;
  curadoria: CuradoriaNaTela;
  piloto: ModoPiloto;
  diario: LinhaDoDiario[];
}

const PERGUNTAS = ["O que está me fazendo perder venda?", "Qual fonte vale a pena desligar?", "Que tipo de oferta o pessoal mais clica?"];
const dolar = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "USD", maximumFractionDigits: v > 0 && v < 0.1 ? 4 : 2 });

let guardado: Dados | null = null;

export function TelaIa() {
  const [d, setD] = useState<Dados | null>(guardado);
  const [conversa, setConversa] = useState<MensagemIa[]>([]);
  const [pergunta, setPergunta] = useState("");
  const [ocupado, setOcupado] = useState("");
  const [erro, setErro] = useState("");
  const [trocar, setTrocar] = useState<"" | "principal" | "reserva">("");
  const [parte, irPara] = useAssunto();
  const fim = useRef<HTMLDivElement>(null);

  const carregar = useCallback(async () => {
    const r = await pedir("/api/ia", "GET");
    if (r.ia) setD((guardado = r as unknown as Dados));
    else setErro(String(r.erro || "Não consegui abrir."));
  }, []);
  useEffect(() => {
    carregar();
    const id = window.setInterval(() => document.visibilityState === "visible" && carregar(), 20_000);
    return () => window.clearInterval(id);
  }, [carregar]);
  useEffect(() => {
    if (conversa.length) fim.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [conversa]);

  function abrir(p: string) {
    irPara(p);
    setErro("");
    setTrocar("");
  }

  async function perguntar(texto: string) {
    const nova: MensagemIa[] = [...conversa, { papel: "usuario", texto }];
    setConversa(nova);
    setPergunta("");
    setErro("");
    setOcupado("perguntar");
    const r = await pedir("/api/ia", "POST", { acao: "perguntar", conversa: nova });
    setOcupado("");
    if (r.resposta) return setConversa([...nova, { papel: "ia", texto: String(r.resposta) }]);
    // Nao respondeu: a pergunta volta para o campo
    setConversa(conversa);
    setPergunta(texto);
    setErro(String(r.erro || "A IA não respondeu."));
  }

  async function escrever() {
    setOcupado("resumo");
    setErro("");
    const r = await pedir("/api/ia", "POST", { acao: "resumo" });
    setOcupado("");
    if (r.erro) setErro(String(r.erro));
    carregar();
  }

  async function ajustar(corpo: Record<string, unknown>) {
    const r = await pedir("/api/ia", "POST", { acao: "ajustar", ...corpo });
    if (r.erro) setErro(String(r.erro));
    carregar();
  }

  async function soltar(alvo: string) {
    const r = await pedir("/api/ia", "POST", { acao: "soltar", alvo });
    if (r.erro) setErro(String(r.erro));
    carregar();
  }

  if (!d)
    return (
      <div className="ia">
        <CenaIa ligada={false} pensando={false} notas={[]} />
        <div className="balcao">{erro && <p className="balcao-erro"><ComCaminho texto={erro} /></p>}</div>
      </div>
    );
  const { ia, hoje } = d;
  const numeros: Array<[string, string]> = [
    [hoje.chegaram.toLocaleString("pt-BR"), "chegaram"],
    [hoje.lixo.toLocaleString("pt-BR"), "lixo barrado"],
    [hoje.sairam.toLocaleString("pt-BR"), "postadas"],
    [hoje.cliques.toLocaleString("pt-BR"), "cliques"],
    [reais(hoje.comissao), "de comissão"],
  ];
  const gasto = ia.gasto.semPreco > 0 ? `${ia.gasto.chamadas} pedidos hoje, preço desse modelo não sei` : `${dolar(ia.gasto.usd)} em ${ia.gasto.chamadas} ${ia.gasto.chamadas === 1 ? "pedido" : "pedidos"}`;
  const meu = [d.dono.resumo && `resumo às ${d.dono.hora}`, d.dono.comandos && "comandos"].filter(Boolean).join(" e ");
  const sugestoes = d.diario.filter((l) => l.estado === "sugestao").length;
  const partes: Assunto[] = [
    ...(ia.ligada ? [{ id: "perguntar", icone: MessageCircleQuestion, nome: "Perguntar", agora: conversa.at(-1)?.texto || "Sobre as suas ofertas" }] : []),
    { id: "hoje", icone: CalendarDays, nome: "Hoje", agora: `${hoje.chegaram.toLocaleString("pt-BR")} chegaram, ${hoje.sairam.toLocaleString("pt-BR")} postadas` },
    { id: "arrumar", icone: Wrench, nome: "Para arrumar", agora: d.problemas[0]?.texto || "Tudo funcionando", conta: d.problemas.length },
    { id: "curadoria", icone: Star, nome: "Curadoria", agora: { desligada: "Nota só pelos fatos", opina: "A IA dá a nota", decide: "A IA escolhe o que sai" }[d.curadoria.modo] },
    { id: "piloto", icone: Compass, nome: "Piloto e diário", agora: sugestoes ? (sugestoes === 1 ? "1 sugestão esperando você" : `${sugestoes} sugestões esperando você`) : d.diario[0]?.fez || { desligado: "Desligado", sugere: "Sugere ajustes", faz: "Ajusta sozinho" }[d.piloto], conta: sugestoes },
    { id: "whatsapp", icone: Smartphone, nome: "No seu WhatsApp", agora: meu ? meu[0].toUpperCase() + meu.slice(1) : "Desligado" },
    { id: "responder", icone: MessagesSquare, nome: "Responder quem chama", agora: !d.responder.ligado ? "Desligado" : d.responder.preso ? "Ligado, mas parado" : d.responder.modo === "ia" ? "Tudo, com IA" : "Link e ofertas" },
    { id: "ajustes", icone: SlidersHorizontal, nome: ia.ligada ? "Modelo e gasto" : "Ligar a IA", agora: ia.ligada ? `${ia.modelo}, ${dolar(ia.gasto.usd)} hoje` : "Desligada" },
  ];
  const aberta = partes.some((p) => p.id === parte) ? parte : ia.ligada ? "perguntar" : "ajustes";

  return (
    <div className="ia">
      <CenaIa ligada={ia.ligada} pensando={Boolean(ocupado)} notas={[numeros[0], numeros[2], numeros[3]]} />
      <Balcao nome="Sua IA" assuntos={partes} aberto={aberta} escolhido={parte} abrir={abrir} erro={erro || d.erro_ia} solto={aberta === "perguntar"}>
          {aberta === "perguntar" ? (
            <>
              <div className="balcao-corpo ia-falas" aria-live="polite">
                {conversa.map((m, i) => (
                  <p key={i} className={`is-${m.papel}`}>
                    {m.texto}
                  </p>
                ))}
                {ocupado === "perguntar" && <p className="is-ia is-pensa">Olhando os números</p>}
                {conversa.length === 0 && (
                  <div className="ia-ideias">
                    {PERGUNTAS.map((p) => (
                      <button key={p} type="button" disabled={Boolean(ocupado)} onClick={() => perguntar(p)}>
                        {p}
                      </button>
                    ))}
                  </div>
                )}
                <div ref={fim} />
              </div>
              <form
                className="ia-escrever"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (pergunta.trim() && !ocupado) perguntar(pergunta.trim());
                }}
              >
                <input value={pergunta} onChange={(e) => setPergunta(e.target.value)} aria-label="Perguntar para a IA" placeholder="Pergunte sobre as suas ofertas" />
                <button type="submit" aria-label="Perguntar" disabled={!pergunta.trim() || Boolean(ocupado)}>
                  <ArrowUp className="h-5 w-5" />
                </button>
              </form>
            </>
          ) : (
            <>
              {aberta === "hoje" && (
                <>
                  <dl className="num numeros">
                    {numeros.map(([v, n]) => (
                      <div key={n}>
                        <dd>{v}</dd>
                        <dt>{n}</dt>
                      </div>
                    ))}
                  </dl>
                  {d.resumo && (
                    <div className="ia-resumo">
                      <p>{d.resumo.texto}</p>
                      <time dateTime={d.resumo.em}>{quando(d.resumo.em)}</time>
                    </div>
                  )}
                  {ia.ligada && (
                    <button type="button" className="fn-bot" disabled={Boolean(ocupado)} onClick={escrever}>
                      <PenLine className="h-4 w-4" /> {ocupado === "resumo" ? "Escrevendo" : d.resumo ? "Escrever de novo" : "Escrever o resumo"}
                    </button>
                  )}
                </>
              )}
              {aberta === "arrumar" &&
                (d.problemas.length ? (
                  <ul className="ia-problemas">
                    {d.problemas.map((p) => (
                      <li key={p.id}>
                        <Porque tom={p.tom}>{p.texto}</Porque>
                        {p.soltar || p.href.startsWith("/ia#") ? (
                          <button type="button" onClick={() => (p.soltar ? soltar(p.soltar) : abrir(p.href.slice(4)))}>
                            {p.botao}
                          </button>
                        ) : (
                          <Link href={p.href}>{p.botao}</Link>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="balcao-vazio">Tudo funcionando.</p>
                ))}
              {aberta === "curadoria" && <Curadoria c={d.curadoria} ligada={ia.ligada} carregar={carregar} />}
              {aberta === "piloto" && <Piloto modo={d.piloto} diario={d.diario} ligada={ia.ligada} carregar={carregar} />}
              {aberta === "whatsapp" && <NoSeuWhatsapp dono={d.dono} carregar={carregar} />}
              {aberta === "responder" && <ResponderQuemChama responder={d.responder} carregar={carregar} />}
              {aberta === "ajustes" &&
                (!ia.ligada || trocar ? (
                  <>
                    <LigarIa
                      reserva={trocar === "reserva"}
                      aoLigar={() => {
                        setTrocar("");
                        carregar();
                      }}
                    />
                    {trocar && (
                      <button type="button" className="ia-desiste" onClick={() => setTrocar("")}>
                        {trocar === "reserva" ? "Agora não" : `Ficar com ${ia.modelo}`}
                      </button>
                    )}
                  </>
                ) : (
                  <section className="linhas">
                    <ul>
                      <li>
                        <span>Oferta duvidosa</span>
                        <div className="troca" role="radiogroup" aria-label="Oferta duvidosa">
                          <button type="button" role="radio" aria-checked={ia.duvidosas === "opina"} onClick={() => ajustar({ duvidosas: "opina" })}>
                            Só opina
                          </button>
                          <button type="button" role="radio" aria-checked={ia.duvidosas === "decide"} onClick={() => ajustar({ duvidosas: "decide" })}>
                            Decide sozinha
                          </button>
                        </div>
                      </li>
                      <li>
                        <span>Título comprido</span>
                        <div className="troca" role="radiogroup" aria-label="Título comprido">
                          <button type="button" role="radio" aria-checked={ia.titulos} onClick={() => ajustar({ titulos: true })}>
                            Encurta
                          </button>
                          <button type="button" role="radio" aria-checked={!ia.titulos} onClick={() => ajustar({ titulos: false })}>
                            Deixa como veio
                          </button>
                        </div>
                      </li>
                      <li>
                        <label htmlFor="ia-teto">Teto por dia, em dólar</label>
                        <input
                          id="ia-teto"
                          key={ia.teto}
                          className="campo num"
                          type="number"
                          min={0}
                          max={1000}
                          step={0.5}
                          defaultValue={ia.teto}
                          onBlur={(e) => Number(e.target.value) !== ia.teto && ajustar({ teto: Number(e.target.value) })}
                        />
                      </li>
                      <li>
                        <span>Gasto de hoje</span>
                        <b className={`num ${ia.no_teto ? "is-teto" : ""}`}>
                          {gasto}
                        </b>
                      </li>
                      <li>
                        <span>
                          {ia.nome}, <code>{ia.modelo}</code>
                        </span>
                        <span className="linhas-fim">
                          <button type="button" onClick={() => setTrocar("principal")}>
                            Trocar
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await pedir("/api/ia", "POST", { acao: "desligar" });
                              setConversa([]);
                              carregar();
                            }}
                          >
                            Desligar
                          </button>
                        </span>
                      </li>
                      <li>
                        <span>
                          Se ela falhar{ia.reserva ? <>, <code>{ia.reserva.modelo}</code> assume</> : ", ninguém assume"}
                        </span>
                        <span className="linhas-fim">
                          <button type="button" onClick={() => setTrocar("reserva")}>
                            {ia.reserva ? "Trocar" : "Pôr outra de reserva"}
                          </button>
                          {ia.reserva && (
                            <button type="button" onClick={() => pedir("/api/ia", "POST", { acao: "sem_reserva" }).then(carregar)}>
                              Tirar
                            </button>
                          )}
                        </span>
                      </li>
                    </ul>
                  </section>
                ))}
            </>
          )}
      </Balcao>
    </div>
  );
}
