import Link from "next/link";
import { Braco, CorpoRobo } from "@/components/galpao/robo";

export const metadata = { title: "Página não encontrada, pega-oferta" };

export default function NaoEncontrada() {
  return (
    <main className="nf">
      <svg viewBox="-70 -132 140 136" aria-hidden>
        <CorpoRobo />
        <Braco d="M-18-46-40-62" mao={[-42, -64]} />
        <Braco d="M18-46 40-62" mao={[42, -64]} />
      </svg>
      <h1>Essa página não existe</h1>
      <Link href="/" className="fn-bot is-forte">
        Voltar para o Início
      </Link>
    </main>
  );
}
