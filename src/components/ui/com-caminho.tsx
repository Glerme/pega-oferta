"use client";

import { useRouter } from "next/navigation";
import { paraOnde } from "@/lib/para-onde";

/** O texto do aviso e, quando ha onde resolver, o caminho para la. */
export function ComCaminho({ texto, aoIr }: { texto: string; aoIr?: () => void }) {
  const router = useRouter();
  const l = paraOnde(texto);
  if (!l) return <>{texto}</>;
  const [tela, parte] = l.href.split("#");
  return (
    <>
      {texto}{" "}
      <a
        href={l.href}
        className="aviso-ir"
        onClick={(e) => {
          if (e.metaKey || e.ctrlKey || e.shiftKey) return;
          e.preventDefault();
          // Na mesma tela, trocar so o # abre a parte certa; em outra, vai sem recarregar o painel
          if (location.pathname !== tela) router.push(l.href);
          else if (parte) {
            if (location.hash === `#${parte}`) history.replaceState(null, "", tela);
            location.hash = parte;
          }
          aoIr?.();
        }}
      >
        Ir para {l.onde}
      </a>
    </>
  );
}
