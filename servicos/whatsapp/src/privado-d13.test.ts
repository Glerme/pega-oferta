import assert from "node:assert/strict";
import EventEmitter from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { generateWAMessageContent } from "@whiskeysockets/baileys";
import { criarPrivado, criarVerificadorConversas, PALAVRAS_PEDIDO_CRM } from "./privado.js";

test("D13: com Conversas desligada, nenhuma mensagem, reacao, edicao ou presenca privada sai do servico", async () => {
  const recebidos: Array<Record<string, unknown>> = [];
  let ativo = false;
  const ev = new EventEmitter();
  const sock = {
    ev,
    user: { id: "5511999990000:1@s.whatsapp.net" },
    signalRepository: {
      lidMapping: {
        getPNForLID: async () => null,
        getLIDForPN: async () => null,
      },
    },
  };

  const privado = criarPrivado({
    pasta: os.tmpdir(),
    ehNosso: () => false,
    estaAtivo: () => ativo,
    mandar: async () => undefined,
    avisar: async (corpo) => {
      recebidos.push(corpo);
      return {};
    },
  });

  privado.ligar({ id: "principal", sock: sock as never }, sock as never);

  // Conversas desligada: nada deve ser entregue ao painel
  ev.emit("messages.upsert", {
    messages: [
      {
        key: { id: "m1", remoteJid: "5511888887777@s.whatsapp.net", fromMe: false },
        message: { conversation: "Oi, tudo bem?" },
        pushName: "Cliente",
        messageTimestamp: Math.floor(Date.now() / 1000),
      },
    ],
  });
  ev.emit("messages.reaction", [
    {
      key: { id: "m1", remoteJid: "5511888887777@s.whatsapp.net" },
      reaction: { text: "👍", key: { fromMe: false } },
    },
  ]);
  ev.emit("messages.update", [
    {
      key: { id: "m1", remoteJid: "5511888887777@s.whatsapp.net", fromMe: true },
      update: { status: 4 },
    },
  ]);
  ev.emit("presence.update", {
    id: "5511888887777@s.whatsapp.net",
    presences: { "5511888887777@s.whatsapp.net": { lastKnownPresence: "composing" } },
  });

  await new Promise((r) => setTimeout(r, 20));
  assert.equal(recebidos.length, 0, "nenhum evento privado deve sair enquanto Conversas estiver desligada");

  // Ao ligar Conversas, passa a entregar
  ativo = true;
  ev.emit("messages.upsert", {
    messages: [
      {
        key: { id: "m2", remoteJid: "5511888887777@s.whatsapp.net", fromMe: false },
        message: { conversation: "Agora com Conversas ligada" },
        pushName: "Cliente",
        messageTimestamp: Math.floor(Date.now() / 1000),
      },
    ],
  });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(recebidos.length, 1);
  assert.equal(recebidos[0].evento, "mensagem");
  assert.equal(recebidos[0].texto, "Agora com Conversas ligada");
});

test("D13: criarVerificadorConversas le conversas_desde no banco e nasce desligado", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pega-wa-d13-"));
  try {
    const verificar = criarVerificadorConversas(dir, 0);
    assert.equal(verificar(), false);

    const db = new DatabaseSync(path.join(dir, "pega-oferta.db"));
    db.exec("CREATE TABLE configuracoes (chave TEXT PRIMARY KEY, valor TEXT NOT NULL)");
    db.prepare("INSERT INTO configuracoes (chave, valor) VALUES ('conversas_desde', '')").run();
    assert.equal(verificar(), false);

    db.prepare("UPDATE configuracoes SET valor = '2026-12-28T10:00:00.000Z' WHERE chave = 'conversas_desde'").run();
    assert.equal(verificar(), true);

    db.prepare("UPDATE configuracoes SET valor = '' WHERE chave = 'conversas_desde'").run();
    assert.equal(verificar(), false);
    db.close();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("D13: palavras de pedido do CRM permanecem iguais as da versao anterior", () => {
  for (const ok of [
    "Quero uma airfryer",
    "Estou procurando fone bluetooth",
    "Me avisa quando cair o preco",
    "Avisa quando tiver TV",
    "Quero alerta de notebook",
    "Buscando geladeira inox",
  ]) {
    assert.ok(PALAVRAS_PEDIDO_CRM.test(ok), `deveria aceitar: ${ok}`);
  }
  for (const fora of ["parar", "cancelar", "sair", "ate 250", "Oi, bom dia"]) {
    assert.equal(PALAVRAS_PEDIDO_CRM.test(fora), false, `nao deveria casar: ${fora}`);
  }
});

test("WHATSAPP_DATA_DIR preservado no servico do WhatsApp", () => {
  const src = fs.readFileSync(new URL("./index.ts", import.meta.url), "utf8");
  assert.ok(src.includes("process.env.WHATSAPP_DATA_DIR"));
  assert.ok(src.includes("path.join(DATA_DIR, \".espelho.json\")"));
  assert.ok(src.includes("path.join(DATA_DIR, \".instancias.json\")"));
  assert.ok(src.includes("path.join(DATA_DIR, \".sessao\")"));
});

test("Baileys 7.2.4 sem link-preview-js: texto puro envia sem previa automatica e sem quebrar", async () => {
  const msg = await generateWAMessageContent(
    { text: "Confira https://ofertas.example.com/l/abc123" },
    { upload: async () => ({ mediaUrl: "", directPath: "" }) }
  );
  // Sem link-preview-js instalado, Baileys envia o texto limpo sem montar cartao automatico de previa
  assert.equal(msg.extendedTextMessage?.text, "Confira https://ofertas.example.com/l/abc123");
  assert.equal(msg.extendedTextMessage?.matchedText ?? null, null);
  assert.equal(msg.extendedTextMessage?.jpegThumbnail ?? null, null);
});
