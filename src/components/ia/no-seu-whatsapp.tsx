"use client";

import { useState } from "react";
import { telefoneLegivel } from "@/components/conversas/pecas";
import { pedir } from "@/components/funil/comum";
import type { ConfigDono } from "@/lib/zap-dono";
import { ComCaminho } from "@/components/ui/com-caminho";

const EXEMPLOS = ["segura a Shopee hoje", "solta a Shopee", "resumo", "o que arrumar", "pega, procura air fryer até 300"];

/** O pega-oferta falando com a pessoa dona: resumo do dia e comandos. */
export function NoSeuWhatsapp({ dono, carregar }: { dono: ConfigDono; carregar: () => Promise<void> }) {
  const [aviso, setAviso] = useState<{ texto: string; ok: boolean } | null>(null);
  const [mandando, setMandando] = useState(false);

  async function mudar(corpo: Partial<ConfigDono>) {
    const r = await pedir("/api/ia", "POST", { acao: "dono", ...corpo });
    setAviso(r.erro ? { texto: String(r.erro), ok: false } : null);
    await carregar();
  }
  async function testar() {
    setMandando(true);
    const r = await pedir("/api/ia", "POST", { acao: "testar_dono" });
    setMandando(false);
    setAviso(r.ok ? { texto: "Mandei. Olhe o seu WhatsApp.", ok: true } : { texto: String(r.erro || "Não consegui mandar."), ok: false });
  }
  const troca = (nome: string, campo: "resumo" | "comandos") => (
    <div className="troca" role="radiogroup" aria-label={nome}>
      {[true, false].map((v) => (
        <button key={String(v)} type="button" role="radio" aria-checked={dono[campo] === v} onClick={() => mudar({ [campo]: v })}>
          {v ? "Ligado" : "Desligado"}
        </button>
      ))}
    </div>
  );
  return (
    <section className="linhas">
      <ul>
        <li>
          <span>Resumo do dia</span>
          {troca("Resumo do dia", "resumo")}
        </li>
        {dono.resumo && (
          <li>
            <label htmlFor="dono-hora">Chega às</label>
            <input id="dono-hora" key={dono.hora} type="time" className="campo num is-largo" defaultValue={dono.hora} onBlur={(e) => e.target.value && e.target.value !== dono.hora && mudar({ hora: e.target.value })} />
          </li>
        )}
        <li>
          <span>Comandos por mensagem</span>
          {troca("Comandos por mensagem", "comandos")}
        </li>
        {(dono.resumo || dono.comandos) && (
          <li>
            <label htmlFor="dono-fone">Seu número</label>
            <input
              id="dono-fone"
              key={dono.telefone}
              type="tel"
              className="campo num is-largo"
              placeholder="O mesmo do painel"
              defaultValue={telefoneLegivel(dono.telefone)}
              onBlur={(e) => e.target.value !== telefoneLegivel(dono.telefone) && mudar({ telefone: e.target.value })}
            />
          </li>
        )}
      </ul>
      {dono.comandos && (
        <p className="ia-exemplos">
          <b>{dono.telefone ? "Mande do seu número para o do painel:" : "Escreva na conversa com você mesmo:"}</b>
          {EXEMPLOS.map((e) => (
            <span key={e}>{e}</span>
          ))}
        </p>
      )}
      {(dono.resumo || dono.comandos) && (
        <button type="button" className="fn-bot" disabled={mandando} onClick={testar}>
          {mandando ? "Mandando" : "Mandar um resumo agora"}
        </button>
      )}
      {aviso && (
        <p role="status" className={aviso.ok ? "ia-foi" : "balcao-erro"}>
          <ComCaminho texto={aviso.texto} />
        </p>
      )}
    </section>
  );
}
