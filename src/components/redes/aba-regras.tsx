"use client";

import { useEffect, useRef, useState } from "react";
import { Foto } from "@/components/funil/cartao";
import { nomeLoja } from "@/components/funil/comum";
import { TravasEnvio } from "@/components/funil/travas";
import { Opcoes } from "@/components/ui/opcoes";
import { reais } from "./comum";

type Nivel = "tudo" | "boas" | "bombas" | "personalizado";

interface Regras {
  nivel: Nivel;
  nota_min: number;
  nichos: string[];
  lojas: string[];
  desconto_min: number;
  preco_min: number;
  preco_max: number;
  limite_dia: number;
  horario_inicio: string;
  horario_fim: string;
  nao_repetir_dias: number;
}

interface Previa {
  analisadas: number;
  passariam: number;
  por_dia: number;
  motivos: Array<{ motivo: string; n: number }>;
  melhores: Array<{ id: string; titulo: string; loja: string; preco: number; imagem_url: string; nota: number; desconto: number }>;
  faixas: number[];
}

interface Estado {
  regras: Regras;
  nichos: Array<{ id: string; nome: string }>;
  lojas: string[];
  canais: number;
  previa: Previa;
}

const NIVEIS: Array<{ id: Nivel; nome: string; nota: number | null }> = [
  { id: "tudo", nome: "Tudo", nota: 0 },
  { id: "boas", nome: "Boas", nota: 60 },
  { id: "bombas", nome: "Só as melhores", nota: 80 },
  { id: "personalizado", nome: "Do meu jeito", nota: null },
];

/** O que passa para as redes: a regra de um lado e, na hora, o que ela deixaria passar. */
export function AbaRegras({ avisar }: { avisar: (texto: string, ok?: boolean) => void }) {
  const [estado, setEstado] = useState<Estado | null>(null);
  const [regras, setRegras] = useState<Regras | null>(null);
  const [previa, setPrevia] = useState<Previa | null>(null);
  const [calculando, setCalculando] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [travas, setTravas] = useState(false);
  const primeira = useRef(true);

  useEffect(() => {
    fetch("/api/redes/regras")
      .then((r) => r.json())
      .then((d: Estado) => {
        setEstado(d);
        setRegras(d.regras);
        setPrevia(d.previa);
      });
  }, []);

  // Previa ao vivo: refaz 400ms depois da ultima mudanca
  useEffect(() => {
    if (!regras) return;
    if (primeira.current) {
      primeira.current = false;
      return;
    }
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      setCalculando(true);
      try {
        const r = await fetch("/api/redes/regras", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ acao: "simular", regras }),
          signal: ctrl.signal,
        });
        const d = await r.json();
        if (r.ok) setPrevia(d.previa);
      } catch {
        /* trocou de novo antes de responder */
      } finally {
        setCalculando(false);
      }
    }, 400);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [regras]);

  if (!estado || !regras || !previa) return null;

  const mudou = JSON.stringify(regras) !== JSON.stringify(estado.regras);
  const mudar = <K extends keyof Regras>(campo: K, valor: Regras[K]) => setRegras({ ...regras, [campo]: valor });
  const notaMin = regras.nivel === "personalizado" ? regras.nota_min : (NIVEIS.find((n) => n.id === regras.nivel)?.nota ?? 0);
  const maiorFaixa = Math.max(1, ...previa.faixas);
  const limite = regras.limite_dia > 0 ? Math.min(regras.limite_dia, previa.por_dia) : previa.por_dia;

  async function salvar() {
    setSalvando(true);
    try {
      const r = await fetch("/api/redes/regras", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acao: "salvar", regras }),
      });
      const d = await r.json();
      if (!r.ok) {
        avisar(d.erro || "Não deu para salvar.", false);
        return;
      }
      setEstado(d);
      setRegras(d.regras);
      setPrevia(d.previa);
      avisar(d.aplicadas ? "Regras salvas. A fila das redes foi refeita." : "Regras salvas. Valem para os canais que você ligar.");
    } finally {
      setSalvando(false);
    }
  }

  const varias = (campo: "nichos" | "lojas", rotulo: string, opcoes: Array<{ id: string; nome: string }>) => (
    <Opcoes
      rotulo={rotulo}
      opcoes={[{ id: "", nome: "Todos" }, ...opcoes]}
      ligada={(id) => (id ? regras[campo].includes(id) : regras[campo].length === 0)}
      trocar={(id) => mudar(campo, !id ? [] : regras[campo].includes(id) ? regras[campo].filter((x) => x !== id) : [...regras[campo], id])}
    />
  );
  const numero = (campo: "desconto_min" | "preco_min" | "preco_max" | "limite_dia" | "nao_repetir_dias", rotulo: string, max?: number) => (
    <li>
      <span>{rotulo}</span>
      <input type="number" inputMode="numeric" min={0} max={max} value={regras[campo] || ""} placeholder="livre" aria-label={rotulo} onChange={(e) => mudar(campo, Math.max(0, Number(e.target.value) || 0))} className="num campo" />
    </li>
  );
  const hora = (campo: "horario_inicio" | "horario_fim", rotulo: string) => (
    <li>
      <span>{rotulo}</span>
      <input type="time" value={regras[campo]} aria-label={rotulo} onChange={(e) => mudar(campo, e.target.value)} className="num campo" />
    </li>
  );

  return (
    <div className="editor regras">
      <div>
        <h3>Quais passam</h3>
        <div role="radiogroup" aria-label="Quais passam" className="troca mt-3.5">
          {NIVEIS.map((n) => (
            <button key={n.id} type="button" role="radio" aria-checked={regras.nivel === n.id} onClick={() => setRegras({ ...regras, nivel: n.id, nota_min: n.nota ?? regras.nota_min })}>
              {n.nome}
            </button>
          ))}
        </div>
        {regras.nivel === "personalizado" && (
          <label className="num block text-[15px] font-semibold">
            {`Nota mínima ${regras.nota_min}`}
            <input type="range" min={0} max={100} step={5} value={regras.nota_min} onChange={(e) => mudar("nota_min", Number(e.target.value))} className="regua" />
          </label>
        )}
        <h3>Tipo de oferta</h3>
        {varias("nichos", "Tipo de oferta", estado.nichos)}
        <h3>Lojas</h3>
        {varias("lojas", "Lojas", estado.lojas.map((l) => ({ id: l, nome: nomeLoja(l) })))}
        <div className="linhas mt-7">
          <ul>
            {numero("desconto_min", "Desconto mínimo, em %", 95)}
            {numero("preco_min", "Preço mínimo, em reais")}
            {numero("preco_max", "Preço máximo, em reais")}
            {numero("limite_dia", "Posts por dia em cada canal", 100)}
            {numero("nao_repetir_dias", "Dias sem repetir o produto", 60)}
            {hora("horario_inicio", "Começa às")}
            {hora("horario_fim", "Para às")}
          </ul>
          <p className="dica mt-3">
            O limite diário único, o horário e o intervalo entre envios valem para WhatsApp, Telegram e Redes juntos.{" "}
            <button type="button" onClick={() => setTravas(true)} className="font-semibold text-fogo underline">
              Abrir Horário e limites
            </button>
          </p>
        </div>
        {travas && (
          <TravasEnvio
            aoFechar={() => setTravas(false)}
            aoSalvar={() => setTravas(false)}
            avisar={avisar}
          />
        )}
      </div>

      <div aria-live="polite" className={calculando ? "opacity-60" : ""}>
        <dl className="numeros !mb-3">
          <div>
            <dd className="num">{previa.passariam}</dd>
            <dt>{`de ${previa.analisadas} passariam`}</dt>
          </div>
          <div>
            <dd className="num">{limite}</dd>
            <dt>por dia em cada canal</dt>
          </div>
        </dl>
        <div className="barras is-baixa" role="img" aria-label="Quantas ofertas em cada faixa de nota">
          {previa.faixas.map((n, i) => (
            <i key={i} title={`Nota ${i * 10} a ${i === 9 ? 100 : i * 10 + 9}: ${n}`} className={i * 10 + 9 >= notaMin ? "" : "is-fora"} style={{ height: `${Math.max(n ? 6 : 2, (n / maiorFaixa) * 100)}%` }} />
          ))}
        </div>
        <p className="barras-eixo num">
          <span>Nota 0</span>
          <span>100</span>
        </p>
        {previa.motivos.length > 0 && (
          <div className="linhas">
            <h3>O que mais barra</h3>
            <ul className="is-curta">
              {previa.motivos.map((m) => (
                <li key={m.motivo} className="is-junto">
                  <span className="truncate">{m.motivo}</span>
                  <b className="num">{m.n}</b>
                </li>
              ))}
            </ul>
          </div>
        )}
        {previa.melhores.length > 0 && (
          <div className="linhas">
            <h3>As primeiras que sairiam</h3>
            <ul>
              {previa.melhores.map((o) => (
                <li key={o.id} className="is-junto">
                  <span className="flex min-w-0 items-center gap-3.5">
                    <Foto src={o.imagem_url} className="w-12" />
                    <span className="min-w-0">
                      <b className="block truncate">{o.titulo}</b>
                      <small className="num">{[reais(o.preco), o.desconto && `${o.desconto}% menos`].filter(Boolean).join(", ")}</small>
                    </span>
                  </span>
                  <b className="num" title="Nota">
                    {o.nota}
                  </b>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {mudou && (
        <div className="guardar">
          <button type="button" className="fn-bot" onClick={() => setRegras(estado.regras)}>
            Desfazer
          </button>
          <button type="button" className="fn-bot is-forte" disabled={salvando} onClick={salvar}>
            {salvando ? "Salvando" : "Salvar regras"}
          </button>
        </div>
      )}
    </div>
  );
}
