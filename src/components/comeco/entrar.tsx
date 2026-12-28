"use client";

import { useState, type FormEvent } from "react";
import { pedir } from "@/components/funil/comum";
import { Titulo } from "./moldura";

export function Entrar() {
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);

  async function entrar(e: FormEvent) {
    e.preventDefault();
    setErro("");
    setEnviando(true);
    const r = await pedir("/api/auth", "POST", { acao: "entrar", email, senha });
    if (r.ok) return window.location.assign("/");
    setErro(String(r.erro || "E-mail ou senha incorretos."));
    setEnviando(false);
  }

  return (
    <div className="co-passo">
      <Titulo>Bom te ver de novo</Titulo>
      <form onSubmit={entrar} className="co-form chapa">
        <label>
          E-mail
          <input type="email" className="campo" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required autoFocus />
        </label>
        <label>
          Senha
          <input type="password" className="campo" value={senha} onChange={(e) => setSenha(e.target.value)} autoComplete="current-password" required />
        </label>
        {erro && <p role="alert" className="co-erro">{erro}</p>}
        <button type="submit" disabled={enviando} className="co-segue">
          {enviando ? "Entrando..." : "Entrar"}
        </button>
      </form>
    </div>
  );
}
