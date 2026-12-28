import { MessageCircle, Send, Share2 } from "lucide-react";
import type { Canal } from "@/lib/canais";

const ICONES = { whatsapp: MessageCircle, telegram: Send, redes: Share2 };

/** O selo de um canal, com o mesmo icone do menu. Apagado quando nada aconteceu ali. */
export function MarcaCanal({ canal, tamanho = 28, apagada }: { canal: Canal; tamanho?: number; apagada?: boolean }) {
  const Icone = ICONES[canal];
  return (
    <span className={`marca-canal is-${canal} ${apagada ? "is-apagada" : ""}`} style={{ width: tamanho, height: tamanho }} aria-hidden>
      <Icone style={{ width: tamanho * 0.55, height: tamanho * 0.55 }} />
    </span>
  );
}
