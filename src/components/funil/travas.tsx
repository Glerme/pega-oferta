"use client";

import { useEffect, useState } from "react";
import { Chave } from "@/components/ui/chave";
import { Gaveta } from "@/components/ui/gaveta";
import { pedir, type Avisar } from "./comum";

interface Travas {
  modo_teste: boolean;
  revezar_grupos: boolean;
  limite_diario: number;
  intervalo_segundos: number;
  intervalo_max_segundos: number;
  expirar_ofertas_horas: number;
  horario_inicio: string;
  horario_fim: string;
}

/** Ritmo, limite diario unico e horario dos envios para todos os canais juntos (WhatsApp, Telegram e Redes). */
export function TravasEnvio({ aoFechar, aoSalvar, avisar }: { aoFechar: () => void; aoSalvar: () => void; avisar: Avisar }) {
  const [t, setT] = useState<Travas | null>(null);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    pedir("/api/config", "GET").then((c) => {
      const cfg = c.config as Partial<Travas> | undefined;
      if (!cfg) return avisar("Não consegui abrir.", false);
      const min = Number(cfg.intervalo_segundos ?? 45);
      const max = Math.max(min, Number(cfg.intervalo_max_segundos ?? min));
      setT({
        modo_teste: Boolean(cfg.modo_teste),
        revezar_grupos: Boolean(cfg.revezar_grupos),
        limite_diario: Number(cfg.limite_diario ?? 80),
        intervalo_segundos: min,
        intervalo_max_segundos: max,
        expirar_ofertas_horas: Number(cfg.expirar_ofertas_horas ?? 24),
        horario_inicio: cfg.horario_inicio || "08:00",
        horario_fim: cfg.horario_fim || "23:00",
      });
    });
  }, [avisar]);

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (!t) return;
    setSalvando(true);
    const payload = {
      ...t,
      intervalo_max_segundos: Math.max(t.intervalo_segundos, t.intervalo_max_segundos),
    };
    const r = await pedir("/api/config", "PATCH", payload);
    setSalvando(false);
    if (!r.config) return avisar("Não consegui salvar. Tente de novo.", false);
    avisar("Horário e limites salvos para todos os canais.");
    aoSalvar();
  }

  const mudar = <K extends keyof Travas>(k: K, v: Travas[K]) => setT((a) => (a ? { ...a, [k]: v } : a));
  const rotulo = "block text-[14px] font-semibold text-tinta";
  return (
    <Gaveta aberta aoFechar={aoFechar} titulo="Horário e limites">
      {t && (
        <form onSubmit={salvar} className="space-y-4">
          <p className="text-[12px] font-semibold uppercase tracking-wide text-tinta-2">Todos os canais · Ritmo e limites</p>
          <div className="rounded-[12px] border border-linha bg-rebaixo px-3.5 py-2.5 text-[13px] text-tinta-2">
            <strong className="text-tinta">Regras únicas para o painel inteiro:</strong> o limite diário soma{" "}
            <strong className="text-tinta">WhatsApp, Telegram e Redes</strong>, e o horário e o intervalo valem juntos para os três canais.
          </div>

          <div className="flex min-h-[52px] items-center justify-between gap-3 rounded-[14px] border border-linha-forte px-4 py-2.5">
            <span>
              <span className="block text-[14px] font-semibold text-tinta">Só simular, sem enviar (Modo teste)</span>
              <span className="block text-[12px] text-tinta-2">Registra no histórico sem disparar em nenhum canal.</span>
            </span>
            <Chave ligada={t.modo_teste} rotulo="Só simular, sem enviar (Modo teste)" onClick={() => mudar("modo_teste", !t.modo_teste)} />
          </div>

          <div className="flex min-h-[52px] items-center justify-between gap-3 rounded-[14px] border border-linha-forte px-4 py-2.5">
            <span>
              <span className="block text-[14px] font-semibold text-tinta">Revezar grupos</span>
              <span className="block text-[12px] text-tinta-2">Prioriza o grupo há mais tempo sem envio. Desligado, segue a ordem de criação.</span>
            </span>
            <Chave ligada={t.revezar_grupos} rotulo="Revezar grupos" onClick={() => mudar("revezar_grupos", !t.revezar_grupos)} />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <label className={rotulo}>
              Intervalo mínimo (seg)
              <input
                type="number"
                min={0}
                value={t.intervalo_segundos}
                onChange={(e) => {
                  const min = Math.max(0, Number(e.target.value) || 0);
                  setT((a) => (a ? { ...a, intervalo_segundos: min, intervalo_max_segundos: Math.max(min, a.intervalo_max_segundos) } : a));
                }}
                className="campo mt-1.5"
              />
            </label>
            <label className={rotulo}>
              Intervalo máximo (seg)
              <input
                type="number"
                min={t.intervalo_segundos}
                value={t.intervalo_max_segundos}
                onChange={(e) => mudar("intervalo_max_segundos", Math.max(0, Number(e.target.value) || 0))}
                className="campo mt-1.5"
              />
            </label>
          </div>
          <p className="-mt-2 text-[12px] text-tinta-2">Após cada envio, sorteia a espera entre mínimo e máximo em todos os canais.</p>

          <div className="grid grid-cols-2 gap-4">
            <label className={rotulo}>
              Envios por dia (soma total)
              <input type="number" min={1} value={t.limite_diario} onChange={(e) => mudar("limite_diario", Number(e.target.value))} className="campo mt-1.5" />
            </label>
            <label className={rotulo}>
              Oferta vence em
              <select value={t.expirar_ofertas_horas} onChange={(e) => mudar("expirar_ofertas_horas", Number(e.target.value))} className="campo mt-1.5">
                {[...new Set([6, 12, 24, 48, 72, t.expirar_ofertas_horas])].filter(Boolean).sort((a, b) => a - b).map((h) => (
                  <option key={h} value={h}>
                    {h} horas
                  </option>
                ))}
                <option value={0}>Nunca</option>
              </select>
            </label>
            <label className={rotulo}>
              Começa às
              <input type="time" value={t.horario_inicio} onChange={(e) => mudar("horario_inicio", e.target.value)} className="campo mt-1.5" />
            </label>
            <label className={rotulo}>
              Para às
              <input type="time" value={t.horario_fim} onChange={(e) => mudar("horario_fim", e.target.value)} className="campo mt-1.5" />
            </label>
          </div>
          <button type="submit" disabled={salvando} className="btn-primario w-full">
            {salvando ? "Salvando..." : "Salvar horário e limites"}
          </button>
        </form>
      )}
    </Gaveta>
  );
}
