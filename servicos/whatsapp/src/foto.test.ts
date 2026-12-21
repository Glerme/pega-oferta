import assert from "node:assert/strict";
import { test } from "node:test";
import pino from "pino";
import { fotoDaMensagem } from "./foto.js";

const sock = { updateMediaMessage: async () => { throw new Error("nao deveria baixar"); } };
const logger = pino({ level: "silent" });

test("texto com link e sem foto usa a miniatura da prévia", async () => {
  const miniatura = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
  const baixar = fotoDaMensagem({
    key: { id: "m1" },
    message: { extendedTextMessage: { text: "Oferta https://mercadolivre.com/sec/abc", jpegThumbnail: miniatura } },
  }, sock as never, logger);
  assert.equal(await baixar?.(), miniatura.toString("base64"));
});

test("texto sem foto nem miniatura não tem imagem", () => {
  assert.equal(fotoDaMensagem({ key: { id: "m2" }, message: { extendedTextMessage: { text: "oi" } } }, sock as never, logger), undefined);
  assert.equal(fotoDaMensagem({ key: { id: "m3" }, message: { conversation: "oi" } }, sock as never, logger), undefined);
});
