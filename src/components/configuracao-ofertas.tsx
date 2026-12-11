"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Check } from "lucide-react";
import { Gaveta } from "@/components/ui/gaveta";

function Formulario({ aoFechar }: { aoFechar: () => void }) {
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [falhaCarga, setFalhaCarga] = useState(false);
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);
  const [palavras, setPalavras] = useState("");
  const [substituto, setSubstituto] = useState("");
  const [bloquearSemImagem, setBloquearSemImagem] = useState(false);
  const [linkGrupo, setLinkGrupo] = useState("");
  const [hashtags, setHashtags] = useState("");

  // Monta só com a gaveta aberta, então recarrega a cada abertura.
  useEffect(() => {
    fetch("/api/config")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(({ config }) => {
        setPalavras(config.palavras_bloqueadas ?? "");
        setSubstituto(config.substituto_palavras ?? "");
        setBloquearSemImagem(!!config.bloquear_sem_imagem);
        setLinkGrupo(config.link_grupo ?? "");
        setHashtags(config.hashtags_feed ?? "");
      })
      .catch(() => setFalhaCarga(true))
      .finally(() => setCarregando(false));
  }, []);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    setSalvando(true);
    setAviso(null);
    try {
      const r = await fetch("/api/config", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          palavras_bloqueadas: palavras,
          substituto_palavras: substituto,
          bloquear_sem_imagem: bloquearSemImagem,
          link_grupo: linkGrupo,
          hashtags_feed: hashtags,
        }),
      });
      if (!r.ok) throw new Error();
      const { config } = (await r.json()) as { config: { link_grupo: string } };
      // O servidor so guarda link https: o resto ele ignora
      if (config.link_grupo !== linkGrupo.trim()) {
        setLinkGrupo(config.link_grupo);
        setAviso({ ok: false, texto: "Link do grupo inválido: use um link que comece com https://. O resto foi salvo." });
        return;
      }
      setAviso({ ok: true, texto: "Configuração salva." });
    } catch {
      setAviso({ ok: false, texto: "Não foi possível salvar. Tente de novo." });
    } finally {
      setSalvando(false);
    }
  }

  const rotulo = "mb-1.5 block text-xs font-semibold uppercase tracking-wider text-tinta-3";
  const ajuda = "mt-1.5 text-xs text-tinta-3";

  if (carregando) return <p className="text-sm text-tinta-3">Carregando...</p>;
  // Sem o GET o formulário estaria vazio e Salvar apagaria o que já está salvo.
  if (falhaCarga)
    return (
      <p role="alert" className="rounded-[10px] bg-erro-suave px-3 py-2 text-sm font-medium text-erro">
        Não consegui carregar a configuração. Feche e abra de novo.
      </p>
    );

  return (
    <form onSubmit={salvar} className="space-y-5">
      <div>
        <label htmlFor="cfg-palavras" className={rotulo}>
          Palavras bloqueadas
        </label>
        <textarea
          id="cfg-palavras"
          rows={6}
          value={palavras}
          onChange={(e) => setPalavras(e.target.value)}
          aria-describedby="cfg-palavras-ajuda"
          className="campo resize-none"
        />
        <p id="cfg-palavras-ajuda" className={ajuda}>
          Uma palavra ou expressão por linha. Nomes de outros canais ou termos que não devem
          aparecer nas mensagens.
        </p>
      </div>

      <div>
        <label htmlFor="cfg-substituto" className={rotulo}>
          Substituir por
        </label>
        <input
          id="cfg-substituto"
          type="text"
          value={substituto}
          onChange={(e) => setSubstituto(e.target.value)}
          aria-describedby="cfg-substituto-ajuda"
          className="campo"
        />
        <p id="cfg-substituto-ajuda" className={ajuda}>
          Texto que entra no lugar das palavras bloqueadas. Deixe vazio para apagar.
        </p>
      </div>

      <div>
        <label htmlFor="cfg-sem-imagem" className="flex items-center gap-2.5 text-sm font-semibold text-tinta">
          <input
            id="cfg-sem-imagem"
            type="checkbox"
            checked={bloquearSemImagem}
            onChange={(e) => setBloquearSemImagem(e.target.checked)}
            aria-describedby="cfg-sem-imagem-ajuda"
            className="h-4 w-4"
          />
          Bloquear envio de ofertas sem imagem
        </label>
        <p id="cfg-sem-imagem-ajuda" className={ajuda}>
          Evita mensagens sem prévia no WhatsApp.
        </p>
      </div>

      <div>
        <label htmlFor="cfg-link-grupo" className={rotulo}>
          Link do grupo
        </label>
        <input
          id="cfg-link-grupo"
          type="url"
          value={linkGrupo}
          onChange={(e) => setLinkGrupo(e.target.value)}
          placeholder="https://chat.whatsapp.com/..."
          aria-describedby="cfg-link-grupo-ajuda"
          className="campo"
        />
        <p id="cfg-link-grupo-ajuda" className={ajuda}>
          Convite do seu grupo. Vai no story “Entrar no grupo grátis” (Redes → Artes e temas) para colar no adesivo de link.
        </p>
      </div>

      <div>
        <label htmlFor="cfg-hashtags" className={rotulo}>
          Hashtags dos posts de feed
        </label>
        <input
          id="cfg-hashtags"
          type="text"
          value={hashtags}
          onChange={(e) => setHashtags(e.target.value)}
          maxLength={500}
          placeholder="#promocao #cupom #suamarca"
          aria-describedby="cfg-hashtags-ajuda"
          className="campo"
        />
        <p id="cfg-hashtags-ajuda" className={ajuda}>
          Entram em toda legenda de post e carrossel, depois do #publi (obrigatório) e das hashtags do nicho da oferta.
        </p>
      </div>

      {aviso && (
        <p
          role={aviso.ok ? "status" : "alert"}
          className={`rounded-[10px] px-3 py-2 text-sm font-medium ${aviso.ok ? "bg-ok-suave text-ok" : "bg-erro-suave text-erro"}`}
        >
          {aviso.texto}
        </p>
      )}

      <div className="flex gap-2">
        <button
          type="button"
          onClick={aoFechar}
          className="inline-flex h-10 flex-1 items-center justify-center rounded-[10px] border border-linha-forte bg-superficie px-3 text-sm font-semibold text-tinta hover:border-tinta-3"
        >
          Fechar
        </button>
        <button
          type="submit"
          disabled={salvando}
          className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-[10px] bg-acao px-4 text-sm font-semibold text-acao-texto hover:bg-acao-forte disabled:opacity-50"
        >
          <Check className="h-4 w-4" />
          <span>{salvando ? "Salvando..." : "Salvar"}</span>
        </button>
      </div>
    </form>
  );
}

export function ConfiguracaoOfertas({ aberta, aoFechar }: { aberta: boolean; aoFechar: () => void }) {
  return (
    <Gaveta
      aberta={aberta}
      aoFechar={aoFechar}
      sobrelinha="ENVIO"
      titulo="Configuração de ofertas"
      subtitulo="Filtros aplicados às mensagens antes de sair para os grupos."
    >
      <Formulario aoFechar={aoFechar} />
    </Gaveta>
  );
}
