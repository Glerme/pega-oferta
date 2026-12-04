// Rode com: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.PEGA_DADOS_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "filtro-"));

const { aplicarPalavrasBloqueadas } = await import("../src/lib/filtro-oferta.ts");
const { getConfigOperacao, salvarConfigOperacao } = await import("../src/lib/db.ts");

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
