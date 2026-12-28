"use client";

import Link from "next/link";
import { Aviso } from "@/components/ui/aviso";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";

interface Usuario {
  id: string;
  nome: string;
  operacao: string;
  email: string;
  criado_em: string;
}

export default function ContaPage() {
  const router = useRouter();
  const [carregando, setCarregando] = useState(true);
  const [usuario, setUsuario] = useState<Usuario | null>(null);

  const [nome, setNome] = useState("");
  const [operacao, setOperacao] = useState("");
  const [email, setEmail] = useState("");

  const [senhaAtual, setSenhaAtual] = useState("");
  const [novaSenha, setNovaSenha] = useState("");
  const [confirmarSenha, setConfirmarSenha] = useState("");

  const [salvandoPerfil, setSalvandoPerfil] = useState(false);
  const [salvandoSenha, setSalvandoSenha] = useState(false);
  const [feedback, setFeedback] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);

  const [confirmarLimparOfertas, setConfirmarLimparOfertas] = useState(false);
  const [confirmarResetConta, setConfirmarResetConta] = useState(false);
  const [senhaReset, setSenhaReset] = useState("");
  const [executandoAcao, setExecutandoAcao] = useState<string | null>(null);

  async function carregar() {
    try {
      const res = await fetch("/api/auth");
      const data = (await res.json()) as {
        usuario?: Usuario | null;
      };
      setUsuario(data.usuario || null);
      if (data.usuario) {
        setNome(data.usuario.nome);
        setOperacao(data.usuario.operacao);
        setEmail(data.usuario.email);
      }
    } finally {
      setCarregando(false);
    }
  }

  useEffect(() => {
    carregar();
  }, []);

  async function salvarPerfil(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setSalvandoPerfil(true);
    try {
      const res = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          acao: "atualizar_perfil",
          nome,
          operacao,
          email,
        }),
      });
      const d = (await res.json().catch(() => ({}))) as { ok?: boolean; erro?: string };
      if (!res.ok || !d.ok) {
        setFeedback({ tipo: "erro", texto: d.erro || "Não foi possível salvar os dados." });
        return;
      }
      setFeedback({ tipo: "ok", texto: "Dados da conta atualizados." });
      await carregar();
      router.refresh();
    } finally {
      setSalvandoPerfil(false);
    }
  }

  async function trocarSenha(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    if (novaSenha.length < 6) {
      setFeedback({ tipo: "erro", texto: "A nova senha precisa ter pelo menos 6 caracteres." });
      return;
    }
    if (novaSenha !== confirmarSenha) {
      setFeedback({ tipo: "erro", texto: "A confirmação não confere com a nova senha." });
      return;
    }
    setSalvandoSenha(true);
    try {
      const res = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          acao: "trocar_senha",
          senha_atual: senhaAtual,
          nova_senha: novaSenha,
        }),
      });
      const d = (await res.json().catch(() => ({}))) as { ok?: boolean; erro?: string };
      if (!res.ok || !d.ok) {
        setFeedback({ tipo: "erro", texto: d.erro || "Senha atual incorreta." });
        return;
      }
      setSenhaAtual("");
      setNovaSenha("");
      setConfirmarSenha("");
      setFeedback({ tipo: "ok", texto: "Senha alterada com sucesso." });
    } finally {
      setSalvandoSenha(false);
    }
  }

  async function sair() {
    setExecutandoAcao("sair");
    try {
      await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acao: "sair" }),
      });
      router.push("/entrar");
      router.refresh();
    } finally {
      setExecutandoAcao(null);
    }
  }

  async function limparOfertas() {
    if (!confirmarLimparOfertas) {
      setConfirmarLimparOfertas(true);
      return;
    }
    setExecutandoAcao("limpar");
    setFeedback(null);
    try {
      const res = await fetch("/api/limpar-dados", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ escopo: "ofertas_fila" }),
      });
      if (res.ok) {
        setConfirmarLimparOfertas(false);
        setFeedback({
          tipo: "ok",
          texto: "Ofertas, fila e histórico de ciclos limpos. Suas fontes, tags e WhatsApp foram mantidos.",
        });
        router.refresh();
      }
    } finally {
      setExecutandoAcao(null);
    }
  }

  async function resetarComecarDeNovo() {
    if (!confirmarResetConta) {
      setConfirmarResetConta(true);
      return;
    }
    if (!senhaReset) {
      setFeedback({ tipo: "erro", texto: "Digite sua senha atual para resetar a conta." });
      return;
    }
    setExecutandoAcao("resetar");
    setFeedback(null);
    try {
      const res = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acao: "resetar_conta", senha_atual: senhaReset }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { erro?: string };
        setFeedback({ tipo: "erro", texto: data.erro || "Não foi possível resetar a conta." });
        return;
      }
      setSenhaReset("");
      router.push("/instalar");
      router.refresh();
    } finally {
      setExecutandoAcao(null);
    }
  }

  const senha = (rotulo: string, valor: string, mudar: (v: string) => void, nova: boolean) => (
    <label>
      {rotulo}
      <input type="password" value={valor} onChange={(e) => mudar(e.target.value)} minLength={nova ? 6 : undefined} required autoComplete={nova ? "new-password" : "current-password"} className="campo" />
    </label>
  );

  return (
    <>
      <Aviso texto={feedback?.texto ?? null} ok={feedback?.tipo === "ok"} aoFechar={() => setFeedback(null)} />
      <div className="tela ct">
        {!carregando && (
          <>
            <div className="ct-dupla">
              <section>
                <h2>Seus dados</h2>
          <form onSubmit={salvarPerfil} className="formu">
            <label>
              Nome do canal
              <input value={operacao} onChange={(e) => setOperacao(e.target.value)} placeholder="Achados do Dia" required className="campo" />
            </label>
            <label>
              Seu nome
              <input value={nome} onChange={(e) => setNome(e.target.value)} autoComplete="name" className="campo" />
            </label>
            <label>
              E-mail para entrar
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" className="campo" />
            </label>
            <button type="submit" disabled={salvandoPerfil} className="fn-bot is-forte">
              {salvandoPerfil ? "Salvando" : "Salvar"}
            </button>
          </form>
              </section>
              <section>
                <h2>Trocar senha</h2>
          <form onSubmit={trocarSenha} className="formu">
            {senha("Senha de agora", senhaAtual, setSenhaAtual, false)}
            {senha("Senha nova, com 6 letras ou mais", novaSenha, setNovaSenha, true)}
            {senha("A nova outra vez", confirmarSenha, setConfirmarSenha, true)}
            <button type="submit" disabled={salvandoSenha} className="fn-bot is-forte">
              {salvandoSenha ? "Trocando" : "Trocar senha"}
            </button>
          </form>
              </section>
            </div>
            <section className="ct-fim">
              <h2>Começar de novo</h2>
          <div className="linhas">
            <ul>
              <li>
                <span>
                  <b>Esvaziar o funil</b>
                  <small>Apaga as ofertas e a fila. Fontes, tags e WhatsApp ficam.</small>
                </span>
                <span className="linhas-fim">
                  {confirmarLimparOfertas && (
                    <button type="button" onClick={() => setConfirmarLimparOfertas(false)}>
                      Cancelar
                    </button>
                  )}
                  <button type="button" onClick={limparOfertas} disabled={executandoAcao === "limpar"} className="is-perigo">
                    {confirmarLimparOfertas ? "Apagar mesmo" : "Esvaziar"}
                  </button>
                </span>
              </li>
              <li>
                <span>
                  <b>Refazer a instalação</b>
                  <small>Apaga esta conta e abre a instalação para criar outra.</small>
                </span>
                <span className="linhas-fim">
                  {confirmarResetConta && (
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmarResetConta(false);
                        setSenhaReset("");
                      }}
                    >
                      Cancelar
                    </button>
                  )}
                  <button type="button" onClick={resetarComecarDeNovo} disabled={executandoAcao === "resetar"} className="is-perigo">
                    {confirmarResetConta ? "Apagar a conta" : "Refazer"}
                  </button>
                </span>
                {confirmarResetConta && (
                  <input type="password" value={senhaReset} onChange={(e) => setSenhaReset(e.target.value)} placeholder="Sua senha de agora" aria-label="Sua senha de agora" autoComplete="current-password" className="campo is-inteiro" />
                )}
              </li>
            </ul>
          </div>
              <div className="botoes">
                <button type="button" onClick={sair} disabled={executandoAcao === "sair"} className="fn-bot">
                  <LogOut className="h-4 w-4" /> {usuario?.email ? `Sair de ${usuario.email}` : "Sair da conta"}
                </button>
              </div>
              <div className="linhas mt-6">
                <h3>Sobre o Pega Oferta</h3>
                <ul>
                  <li>
                    <span>
                      <b>Projeto de código aberto</b>
                      <small>Criado por Matheus Mongarde &amp; Comunidade Pega Oferta · Licença MIT</small>
                    </span>
                    <span className="linhas-fim">
                      <Link href="/termos">Termos de uso</Link>
                    </span>
                  </li>
                </ul>
              </div>
            </section>
          </>
        )}
      </div>
    </>
  );
}
