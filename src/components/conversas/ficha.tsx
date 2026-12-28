"use client";

import { Ban, FileText, Play, Star, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { pedir, reais } from "@/components/funil/comum";
import { Foto } from "@/components/funil/cartao";
import { Gaveta } from "@/components/ui/gaveta";
import type { ConversaAberta, Ficha } from "@/lib/conversas";
import { irPara, type Agir } from "./mensagens";
import { Avatar, EmLinha, hora, nomeDe, rotuloDia, telefoneLegivel, urlDe, Verificado } from "./pecas";

/** Quem e a pessoa: a foto grande, o recado, o que ela pediu e tudo que ja passou pela conversa. */
export function FichaContato({ aberta, fechar, agir, avisar, porOferta, aoApagar }: { aberta: ConversaAberta; fechar: () => void; agir: Agir; avisar: (t: string, ok?: boolean) => void; porOferta: (oferta: string) => Promise<boolean>; aoApagar: () => void }) {
  const { conversa: c, pedido } = aberta;
  const [f, setF] = useState<Ficha | null>(null);
  const [grande, setGrande] = useState(false);
  const [certeza, setCerteza] = useState("");
  useEffect(() => {
    pedir(`/api/conversas?ficha=${encodeURIComponent(c.id)}`, "GET").then((r) => (r.midias ? setF(r as unknown as Ficha) : avisar("Não consegui abrir as fotos.", false)));
  }, [c.id, avisar]);
  const ir = (id: string) => (irPara(id) ? fechar() : avisar("Essa mensagem é mais antiga que o que está na tela.", false));
  const nome = nomeDe(c);
  const fotos = f?.midias.filter((m) => m.tipo !== "documento") ?? [];
  const docs = f?.midias.filter((m) => m.tipo === "documento") ?? [];
  const perigo = (qual: string, texto: string, Icone: typeof Ban, fazer: () => void) => (
    <button type="button" onClick={() => (certeza === qual ? fazer() : setCerteza(qual))} onBlur={() => setCerteza("")} className="flex w-full items-center justify-center gap-2 rounded-xl px-3 py-3 text-[15.5px] font-semibold text-erro hover:bg-erro-suave">
      <Icone className="h-4 w-4" /> {certeza === qual ? `${texto}? Clique de novo` : texto}
    </button>
  );
  return (
    <Gaveta aberta aoFechar={fechar} titulo="Contato">
      <div className="flex flex-col items-center text-center">
        <button type="button" disabled={!c.foto} onClick={() => setGrande((g) => !g)} aria-label={grande ? "Diminuir foto" : "Aumentar foto"} className="rounded-full enabled:cursor-zoom-in">
          <Avatar nome={nome} foto={c.foto} tamanho={grande ? 300 : 128} />
        </button>
        <h3 className="mt-4 flex max-w-full items-center gap-2 font-display text-[28px] font-semibold tracking-tight">
          <span className="min-w-0 break-words">{nome}</span>
          {Boolean(c.verificado) && <Verificado />}
        </h3>
        {c.telefone && nome !== telefoneLegivel(c.telefone) && <p className="num mt-1 text-[16px] text-tinta-2">{telefoneLegivel(c.telefone)}</p>}
        {c.comercial && <p className="mt-1 text-[15px] text-tinta-2">Conta comercial{c.comercial !== "Conta comercial" && c.comercial !== nome ? `: ${c.comercial}` : ""}</p>}
        {c.recado && <p className="mt-3 max-w-[340px] break-words text-[16px]">{c.recado}</p>}
        {f?.desde && (
          <p className="num mt-3 text-[15px] text-tinta-2">
            {f.dela} {f.dela === 1 ? "recebida" : "recebidas"}, {f.suas} {f.suas === 1 ? "enviada" : "enviadas"}
          </p>
        )}
      </div>

      {pedido && (
        <section className="mt-7">
          <h4 className="cv-h4">Pediu</h4>
          <p className="mt-1 text-[17px]">
            {pedido.produto}
            {pedido.teto > 0 && <span className="num text-tinta-2"> até {reais(pedido.teto)}</span>}
          </p>
          <ul className="mt-3 grid gap-2">
            {pedido.ofertas.map((o) => (
              <li key={o.id}>
                <button
                  type="button"
                  onClick={() => porOferta(o.id).then((foi) => foi && fechar())}
                  className="cv-oferta"
                >
                  <Foto src={o.imagem_url} />
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 text-[15px] leading-snug">{o.titulo}</span>
                    <strong className="num text-[17px]">{o.preco > 0 ? reais(o.preco) : "Sem preço"}</strong>
                  </span>
                  <b>Escrever</b>
                </button>
              </li>
            ))}
          </ul>
          {!pedido.ofertas.length && <p className="mt-2 text-[15px] text-tinta-2">Nada parecido chegou ainda.</p>}
        </section>
      )}

      {fotos.length > 0 && (
        <section className="mt-7">
          <h4 className="cv-h4">Fotos e vídeos</h4>
          <ul className="mt-2 grid grid-cols-3 gap-1.5">
            {fotos.map((m) => (
              <li key={m.id}>
                <button type="button" onClick={() => ir(m.id)} aria-label={m.tipo === "video" ? "Ir para o vídeo" : "Ir para a foto"} className="relative block aspect-square w-full overflow-hidden rounded-lg bg-rebaixo">
                  {m.tipo === "video" ? <video src={`${urlDe(m.arquivo)}#t=0.1`} preload="metadata" muted playsInline className="h-full w-full object-cover" /> : <img src={urlDe(m.arquivo)} alt="" loading="lazy" className="h-full w-full object-cover" />}
                  {m.tipo === "video" && <Play className="absolute bottom-1.5 left-1.5 h-4 w-4 fill-white text-white drop-shadow" />}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {docs.length > 0 && (
        <section className="mt-7">
          <h4 className="cv-h4">Arquivos</h4>
          <ul className="mt-1">
            {docs.map((m) => (
              <li key={m.id}>
                <a href={urlDe(m.arquivo)} target="_blank" rel="noreferrer" className="flex items-center gap-3 rounded-lg px-2 py-2.5 text-[15.5px] hover:bg-rebaixo">
                  <FileText className="h-4 w-4 shrink-0" />
                  <span className="truncate">{m.texto || "Documento"}</span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
      {f && f.favoritas.length > 0 && (
        <section className="mt-7">
          <h4 className="cv-h4">Favoritas</h4>
          <ul className="mt-2 grid gap-1.5">
            {f.favoritas.map((m) => (
              <li key={m.id}>
                <button type="button" onClick={() => ir(m.id)} className="flex w-full items-start gap-3 rounded-xl bg-rebaixo px-3 py-2.5 text-left">
                  <Star className="mt-1 h-4 w-4 shrink-0 fill-current text-alerta" />
                  <span className="min-w-0">
                    <span className="line-clamp-3 break-words text-[15.5px]">
                      <EmLinha m={m} />
                    </span>
                    <span className="text-[14px] text-tinta-2">
                      {m.minha ? "Você" : nome}, {rotuloDia(m.em).toLowerCase()} às {hora(m.em)}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="mt-8 border-t border-linha pt-3">
        {c.bloqueada ? (
          <button type="button" onClick={() => agir("bloquear", { sim: false }, "Desbloqueada.")} className="flex w-full items-center justify-center gap-2 rounded-xl px-3 py-3 text-[15.5px] font-semibold hover:bg-rebaixo">
            <Ban className="h-4 w-4" /> Desbloquear
          </button>
        ) : (
          perigo("bloquear", "Bloquear no WhatsApp", Ban, () => agir("bloquear", { sim: true }, "Bloqueada."))
        )}
        {perigo("apagar", "Apagar a conversa daqui", Trash2, aoApagar)}
      </div>
    </Gaveta>
  );
}
