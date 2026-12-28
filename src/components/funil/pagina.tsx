import Link from "next/link";
import { redirect } from "next/navigation";
import { CANAIS, type Canal } from "@/lib/canais";
import { estadoDoPainel } from "@/lib/estado-painel";
import { exigirLogin } from "@/lib/exigir-login";
import { NICHOS } from "@/lib/nichos";
import { TelaFunil } from "./tela";

/** O funil de um canal. Canal que ainda nao foi ligado leva direto para onde se liga. */
export async function PaginaFunil({ canal }: { canal: Canal }) {
  await exigirLogin();
  const e = await estadoDoPainel();
  const c = CANAIS.find((x) => x.id === canal)!;
  if (!e.canais[canal]) redirect(c.ligar);
  const caiu = canal === "whatsapp" && !e.whatsapp.conectado;
  return (
    <TelaFunil
      key={canal}
      canal={canal}
      canais={e.canais}
      nichos={NICHOS.map((n) => ({ id: n.id, nome: n.nome }))}
      pendencias={
        (caiu || !e.temTag || e.config.modo_teste) && (
          <nav aria-label="Precisa de você" className="fn-falta">
            {e.config.modo_teste && <span>Simulação</span>}
            {caiu && <Link href={c.ligar}>Conectar o WhatsApp de novo</Link>}
            {!e.temTag && <Link href="/marcas">Pôr sua tag de afiliado</Link>}
          </nav>
        )
      }
    />
  );
}
