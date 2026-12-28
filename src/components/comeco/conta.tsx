"use client";

import { useState, type FormEvent } from "react";
import { pedir } from "@/components/funil/comum";
import { Titulo } from "./moldura";

export function CriarConta() {
  const [v, setV] = useState({ nome: "", operacao: "", email: "", senha: "" });
  const [aceite, setAceite] = useState(false);
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const campo = (k: keyof typeof v) => ({ value: v[k], onChange: (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value }), className: "campo", required: true });

  async function criar(e: FormEvent) {
    e.preventDefault();
    setErro("");
    setEnviando(true);
    const r = await pedir("/api/auth", "POST", { acao: "instalar", ...v, aceite_termos: aceite });
    if (r.ok) return window.location.assign("/instalar/whatsapp");
    setErro(String(r.erro || "Não foi possível criar a conta."));
    setEnviando(false);
  }

  return (
    <div className="co-passo">
      <Titulo>Monte o seu galpão</Titulo>
      <form onSubmit={criar} className="co-form is-dupla chapa">
        <label>
          Seu nome
          <input {...campo("nome")} autoComplete="name" autoFocus placeholder="Ana" />
        </label>
        <label>
          Nome do seu canal
          <input {...campo("operacao")} autoComplete="organization" placeholder="Achados do Dia" />
        </label>
        <label>
          E-mail para entrar
          <input {...campo("email")} type="email" autoComplete="email" placeholder="voce@exemplo.com" />
        </label>
        <label>
          Senha, com 6 letras ou mais
          <input {...campo("senha")} type="password" autoComplete="new-password" minLength={6} />
        </label>
        <label className="is-aceite">
          <input type="checkbox" checked={aceite} onChange={(e) => setAceite(e.target.checked)} required />
          <span>
            Li e aceito os{" "}
            <a href="/termos" target="_blank" rel="noopener">
              Termos de uso
            </a>
            . Sou responsável pelos meus grupos e canais, pelo que eu divulgo e pelas fontes que eu ligar.
          </span>
        </label>
        {erro && <p role="alert" className="co-erro">{erro}</p>}
        <button type="submit" disabled={enviando || !aceite} className="co-segue">
          {enviando ? "Criando..." : "Criar conta"}
        </button>
      </form>
    </div>
  );
}
