import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { estaInstalado, usuarioAtual } from "@/lib/auth";
import { TERMOS_VERSAO, lerTermosMarkdown, termosAceitos } from "@/lib/termos";
import { AceitarTermos } from "./aceitar";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Termos e privacidade · pega-oferta" };

/** Negrito e `codigo` dentro de uma linha do TERMOS.md. */
function inline(texto: string): ReactNode[] {
  return texto.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((parte, i) => {
    if (parte.startsWith("**") && parte.endsWith("**")) {
      return <strong key={i} className="font-semibold text-tinta">{parte.slice(2, -2)}</strong>;
    }
    if (parte.startsWith("`") && parte.endsWith("`")) {
      return <code key={i} className="rounded bg-rebaixo px-1 font-mono text-[0.9em]">{parte.slice(1, -1)}</code>;
    }
    return parte;
  });
}

/** Markdown simples do TERMOS.md: titulos, paragrafos, listas e separador. */
function renderizar(md: string): ReactNode[] {
  const blocos = md.replace(/\r/g, "").split(/\n{2,}/);
  return blocos.map((bloco, i) => {
    const b = bloco.trim();
    if (!b) return null;
    if (b === "---") return <hr key={i} className="my-6 border-linha" />;
    if (b.startsWith("# ")) {
      return <h1 key={i} className="display text-3xl font-extrabold text-tinta">{b.slice(2)}</h1>;
    }
    if (b.startsWith("## ")) {
      return <h2 key={i} className="display mt-8 text-xl font-bold text-tinta">{b.slice(3)}</h2>;
    }
    if (b.split("\n").every((l) => l.startsWith("- "))) {
      return (
        <ul key={i} className="mt-3 list-disc space-y-2 pl-5">
          {b.split("\n").map((l, j) => <li key={j}>{inline(l.slice(2))}</li>)}
        </ul>
      );
    }
    return <p key={i} className="mt-3">{inline(b.replace(/\n/g, " "))}</p>;
  });
}

export default async function TermosPage() {
  const usuario = await usuarioAtual();
  const aceitos = termosAceitos();

  return (
    <main className="min-h-dvh bg-fundo px-4 py-10 sm:py-14">
      <article className="caixa mx-auto max-w-[760px] p-6 text-[15px] leading-relaxed text-tinta-2 sm:p-10">
        {renderizar(lerTermosMarkdown())}

        <div className="mt-10 border-t border-linha pt-6">
          {usuario && !aceitos && <AceitarTermos versao={TERMOS_VERSAO} />}
          {usuario && aceitos && (
            <p className="text-sm text-tinta-3">
              Você aceitou esta versão dos termos.{" "}
              <Link href="/" className="font-semibold text-tinta underline">Voltar ao painel</Link>
            </p>
          )}
          {!usuario && estaInstalado() && (
            <p className="text-sm text-tinta-3">
              <Link href="/entrar" className="font-semibold text-tinta underline">Entrar no painel</Link>
            </p>
          )}
        </div>
      </article>
    </main>
  );
}
