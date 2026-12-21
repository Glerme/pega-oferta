// Rode com: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { register } from "node:module";

process.env.PEGA_DADOS_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "filtro-"));

// disparador.ts importa sem extensão ("./db", "@/lib/x"); este hook resolve para .ts só neste teste.
register(
  "data:text/javascript," +
    encodeURIComponent(`
import fs from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
const raiz = ${JSON.stringify(path.resolve(import.meta.dirname, ".."))};
export async function resolve(spec, ctx, next) {
  if (spec.endsWith("/arte-story")) return { url: "data:text/javascript,export const gerarArteStory=()=>{},gerarArteGrupo=()=>{},modeloComIdentidade=()=>({layout:'cartao'}),lerModeloArte=()=>({layout:'cartao'}),numeroAchado=()=>1", shortCircuit: true }; // JSX, fora do escopo
  let alvo = spec.startsWith("@/") ? raiz + "/src/" + spec.slice(2) : spec.startsWith(".") && ctx.parentURL?.startsWith("file:") ? new URL(spec, ctx.parentURL).pathname : null;
  if (alvo) for (const c of [alvo, alvo + ".ts"]) if (fs.existsSync(c) && fs.statSync(c).isFile()) return next(pathToFileURL(c).href, ctx);
  return next(spec, ctx);
}`),
);

const { aplicarPalavrasBloqueadas } = await import("../src/lib/filtro-oferta.ts");
const { getConfigOperacao, salvarConfigOperacao, getDb } = await import("../src/lib/db.ts");
const { checarImagemObrigatoria, MSG_OFERTA_SEM_IMAGEM, midiaOfertaWhatsApp } = await import("../src/lib/disparador.ts");

test("troca os termos sem distinguir maiúsculas e insere o substituto literalmente", () => {
  assert.equal(
    aplicarPalavrasBloqueadas("LIQUIDAÇÃO, Cupom e cupom", "  liquidação \r\n\r\n cupom", "$& novo"),
    "$& novo, $& novo e $& novo",
  );
});

test("substituto vazio remove os termos e colapsa espaços preservando as linhas", () => {
  assert.equal(
    aplicarPalavrasBloqueadas("Fone  exclusivo  Bluetooth\nexclusivo\nEm estoque exclusivo", "exclusivo", ""),
    "Fone Bluetooth\n\nEm estoque",
  );
});

test("lista vazia ou só com linhas em branco preserva a mensagem inteira", () => {
  const mensagem = "Oferta  do dia  \n\tConfira!";
  assert.equal(aplicarPalavrasBloqueadas(mensagem, "", "novo"), mensagem);
  assert.equal(aplicarPalavrasBloqueadas(mensagem, " \r\n\t\n ", "novo"), mensagem);
});

test("trata caracteres especiais de regex como parte literal dos termos", () => {
  assert.equal(
    aplicarPalavrasBloqueadas("C++ CX 50.0 50x0 KIT (Pro) [2]? KIT Pro 2", "c++\n50.0\nkit (pro) [2]?", "novo"),
    "novo CX novo 50x0 novo KIT Pro 2",
  );
});

test("preserva URLs com e sem protocolo mesmo quando contêm termos bloqueados", () => {
  const urls = "http://cupom.exemplo.com/item https://exemplo.com/oferta?codigo=CUPOM cupom.com/oferta/cupom";
  assert.equal(aplicarPalavrasBloqueadas(`CUPOM ${urls} cupom`, "cupom", "código"), `código ${urls} código`);
});

test("config persiste palavras bloqueadas, substituto e trava sem imagem", () => {
  const padrao = getConfigOperacao();
  assert.equal(padrao.palavras_bloqueadas, "");
  assert.equal(padrao.substituto_palavras, "");
  assert.equal(padrao.bloquear_sem_imagem, false);

  salvarConfigOperacao({ palavras_bloqueadas: "cupom\nfrete", substituto_palavras: "***", bloquear_sem_imagem: true });
  const salva = getConfigOperacao();
  assert.equal(salva.palavras_bloqueadas, "cupom\nfrete");
  assert.equal(salva.substituto_palavras, "***");
  assert.equal(salva.bloquear_sem_imagem, true);

  salvarConfigOperacao({ limite_diario: 5 });
  assert.equal(getConfigOperacao().palavras_bloqueadas, "cupom\nfrete");
  salvarConfigOperacao({ bloquear_sem_imagem: false });
  assert.equal(getConfigOperacao().bloquear_sem_imagem, false);
});

test("termo com $ é trocado literalmente", () => {
  assert.equal(aplicarPalavrasBloqueadas("Por R$ 50 hoje", "R$", "X"), "Por X 50 hoje");
});

test("trava sem imagem bloqueia sempre, com motivo, e deixa passar quem tem foto", () => {
  const oferta = { id: "of_teste", imagem_url: "" };
  const r = checarImagemObrigatoria(oferta, "msg");
  assert.equal(r?.ok, false);
  assert.equal(r?.status, "bloqueado");
  assert.equal(r?.detalhe, MSG_OFERTA_SEM_IMAGEM);
  assert.equal(getDb().prepare("SELECT detalhe FROM envios WHERE oferta_id = 'of_teste' AND status = 'bloqueado'").get()?.detalhe, MSG_OFERTA_SEM_IMAGEM);
  assert.equal(checarImagemObrigatoria({ id: "of_b", imagem_url: "   " }, "msg")?.status, "bloqueado");
  assert.equal(checarImagemObrigatoria({ id: "of_d", imagem_url: "foto.jpg" }, "msg")?.status, "bloqueado");
  assert.equal(checarImagemObrigatoria({ id: "of_c", imagem_url: "https://x/y.jpg" }, "msg"), null);
});

test("título do cartão de prévia do WhatsApp também passa pelo filtro", () => {
  salvarConfigOperacao({ palavras_bloqueadas: "urubu", substituto_palavras: "ninja" });
  const { previa_oferta } = midiaOfertaWhatsApp({ id: "of_p", titulo: "Hoje é dia de estocar com o URUBU", url_afiliado: "https://x.com/p", imagem_url: "" });
  assert.equal(previa_oferta.titulo, "Hoje é dia de estocar com o ninja");
});
