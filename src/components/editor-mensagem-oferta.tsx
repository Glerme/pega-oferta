"use client";

import { useRef, useState } from "react";
import { Chave } from "@/components/ui/chave";

interface Props {
  marcaNome: string;
  templateInicial: string;
  /** Previa com as cores do Telegram. */
  telegram?: boolean;
  salvar: (texto: string) => Promise<unknown>;
}

const VARIAVEIS: Array<{ chave: string; label: string; exemplo: string }> = [
  { chave: "{{titulo}}", label: "Título", exemplo: "Fone JBL Tune 520BT Bluetooth" },
  { chave: "{{nome_produto}}", label: "Nome curto", exemplo: "Fone JBL Tune 520BT" },
  { chave: "{{loja}}", label: "Loja", exemplo: "Amazon" },
  { chave: "{{bloco_preco}}", label: "Preço completo", exemplo: "De ~R$ 299,00~ por *R$ 179,90* (-40%)" },
  { chave: "{{preco}}", label: "Preço atual", exemplo: "R$ 179,90" },
  { chave: "{{preco_antigo}}", label: "Preço antigo", exemplo: "R$ 299,00" },
  { chave: "{{desconto}}", label: "Desconto", exemplo: "40%" },
  { chave: "{{economia}}", label: "Economia", exemplo: "R$ 119,10" },
  { chave: "{{parcelas}}", label: "Parcelas", exemplo: "10x de R$ 17,99 sem juros" },
  { chave: "{{aviso_moedas}}", label: "Aviso de moedas", exemplo: "🪙 Desconto com moedas no app AliExpress" },
  { chave: "{{bloco_cupom}}", label: "Cupom completo", exemplo: "🏷️ Cupom: `JBL15`" },
  { chave: "{{cupom}}", label: "Código do cupom", exemplo: "JBL15" },
  { chave: "{{link}}", label: "Link", exemplo: "https://amzn.to/pega-oferta" },
  { chave: "{{marca}}", label: "Sua marca", exemplo: "Pega Oferta" },
  { chave: "{{vitrine}}", label: "Sua vitrine", exemplo: "https://seusite.com/vitrine" },
];

const PRESETS: Array<{ nome: string; texto: string }> = [
  {
    nome: "Padrão",
    texto: `🔥 *{{titulo}}*\n\n💰 {{bloco_preco}}\n{{bloco_cupom}}\n🏪 Loja: {{loja}}\n\n🛒 *Compre aqui:* {{link}}`,
  },
  {
    nome: "Relâmpago",
    texto: `🚨 *BAIXOU MUITO na {{loja}}!*\n\n*{{titulo}}*\n\n💸 De ~{{preco_antigo}}~ por *{{preco}}* ({{desconto}} OFF)\n✨ Você economiza *{{economia}}*\n{{bloco_cupom}}\n\n👉 Garanta antes que acabe:\n{{link}}`,
  },
  {
    nome: "Curta",
    texto: `*{{titulo}}*\n{{bloco_preco}}\n{{bloco_cupom}}\n{{link}}`,
  },
  {
    nome: "Com parcelas",
    texto: `⚡ *{{titulo}}*\n\n💰 {{bloco_preco}}\n💳 {{parcelas}}\n{{bloco_cupom}}\n🏪 {{loja}}\n\n🔗 *Link oficial:* {{link}}\n\n_{{marca}}_`,
  },
];

function renderPreview(template: string, comCupom: boolean, marcaNome: string): string {
  const mapa: Record<string, string> = {
    "{{titulo}}": "Fone JBL Tune 520BT Bluetooth 57h",
    "{{nome_produto}}": "Fone JBL Tune 520BT",
    "{{loja}}": "Amazon",
    "{{bloco_preco}}": "De ~R$ 299,00~ por *R$ 179,90* (-40%)",
    "{{preco}}": "R$ 179,90",
    "{{preco_antigo}}": "R$ 299,00",
    "{{desconto}}": "40%",
    "{{economia}}": "R$ 119,10",
    "{{parcelas}}": "10x de R$ 17,99 sem juros",
    "{{aviso_moedas}}": "🪙 Desconto com moedas no app AliExpress",
    "{{bloco_cupom}}": comCupom ? "🏷️ Cupom: `JBL15`" : "",
    "{{cupom}}": comCupom ? "JBL15" : "",
    "{{link}}": "https://www.amazon.com.br/dp/B0C1.../?tag=seucanal-20",
    "{{marca}}": marcaNome || "Pega Oferta",
    "{{vitrine}}": "http://localhost:3000/vitrine",
  };

  const linhas = template.split(/\r?\n/);
  const saida: string[] = [];
  for (const linha of linhas) {
    const vars = linha.match(/\{\{[a-z_]+\}\}/g) || [];
    let s = linha;
    for (const [k, v] of Object.entries(mapa)) s = s.replaceAll(k, v);
    if (vars.length > 0 && !vars.some((v) => Boolean(mapa[v]))) continue;
    saida.push(s.replace(/[ \t]+$/g, ""));
  }
  return saida.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

function formatarLinhaWhatsApp(linha: string) {
  const partes = linha.split(/(\*[^*]+\*|~[^~]+~|`[^`]+`|_[^_]+_)/g);
  return partes.map((p, idx) => {
    if (p.startsWith("*") && p.endsWith("*") && p.length > 2) {
      return <strong key={idx}>{p.slice(1, -1)}</strong>;
    }
    if (p.startsWith("~") && p.endsWith("~") && p.length > 2) {
      return (
        <span key={idx} className="line-through opacity-65">
          {p.slice(1, -1)}
        </span>
      );
    }
    if (p.startsWith("`") && p.endsWith("`") && p.length > 2) {
      return (
        <code key={idx} className="rounded bg-black/10 px-1 py-0.5 font-mono text-[13px] font-bold">
          {p.slice(1, -1)}
        </code>
      );
    }
    if (p.startsWith("_") && p.endsWith("_") && p.length > 2) {
      return <em key={idx}>{p.slice(1, -1)}</em>;
    }
    return <span key={idx}>{p}</span>;
  });
}

export function EditorMensagemOferta({
  marcaNome,
  templateInicial,
  telegram,
  salvar,
}: Props) {
  const [template, setTemplate] = useState(templateInicial || PRESETS[0].texto);
  const [comCupom, setComCupom] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  function inserirVariavel(chave: string) {
    const el = textareaRef.current;
    if (!el) {
      setTemplate((t) => `${t}${t.endsWith(" ") || !t ? "" : " "}${chave}`);
      return;
    }
    const inicio = el.selectionStart ?? template.length;
    const fim = el.selectionEnd ?? template.length;
    const novo = template.slice(0, inicio) + chave + template.slice(fim);
    setTemplate(novo);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(inicio + chave.length, inicio + chave.length);
    });
  }

  async function guardar() {
    setSalvando(true);
    try {
      await salvar(template);
    } finally {
      setSalvando(false);
    }
  }

  const previewTexto = renderPreview(template, comCupom, marcaNome);

  return (
    <div className="editor">
      <div>
        <div role="radiogroup" aria-label="Modelo pronto" className="troca">
          {PRESETS.map((p) => (
            <button key={p.nome} type="button" role="radio" aria-checked={template === p.texto} onClick={() => setTemplate(p.texto)}>
              {p.nome}
            </button>
          ))}
        </div>
        <textarea ref={textareaRef} rows={11} value={template} onChange={(e) => setTemplate(e.target.value)} aria-label="Modelo da mensagem" className="campo" />
        <p className="dica">Clique para pôr no texto</p>
        <div className="editor-pecas">
          {VARIAVEIS.map((v) => (
            <button key={v.chave} type="button" onClick={() => inserirVariavel(v.chave)} title={v.exemplo}>
              {v.label}
            </button>
          ))}
        </div>
        <p className="dica mt-2">
          Em ofertas com moedas do AliExpress, o aviso de moedas também entra automaticamente logo abaixo do preço se você não colocar a variável. Parcelas só aparecem quando a oferta informar.
        </p>
      </div>
      <div>
        <div className={`editor-zap ${telegram ? "is-telegram" : ""}`}>
          <div>
            <span>Foto do produto</span>
            {previewTexto.split("\n").map((l, i) => (
              <p key={i} className={l === "" ? "h-2.5" : undefined}>
                {formatarLinhaWhatsApp(l)}
              </p>
            ))}
          </div>
        </div>
        <div className="editor-fim">
          <span>Ver com cupom</span>
          <Chave ligada={comCupom} rotulo="Ver com cupom" onClick={() => setComCupom(!comCupom)} />
          <button type="button" onClick={guardar} disabled={salvando} className="fn-bot is-forte">
            {salvando ? "Salvando" : "Salvar mensagem"}
          </button>
        </div>
      </div>
    </div>
  );
}
