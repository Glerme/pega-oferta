import assert from "node:assert/strict";
import { createCipheriv, createHmac, hkdfSync } from "node:crypto";
import { test, type TestContext } from "node:test";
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

const mediaKey = Buffer.alloc(32, 7);
const miniatura = Buffer.from([0xff, 0xd8, 1]);
const grande = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from("foto grande da previa")]);

/** Cifra como o WhatsApp faz (AES-256-CBC + HMAC-SHA256 nos 10 bytes finais), para o Baileys 7.2.4 validar e decifrar. */
function cifrar(dados: Buffer, tipo: "Link Thumbnail" | "Image") {
  const chaves = Buffer.from(hkdfSync("sha256", mediaKey, Buffer.alloc(0), `WhatsApp ${tipo} Keys`, 112));
  const iv = chaves.subarray(0, 16);
  const cipherKey = chaves.subarray(16, 48);
  const macKey = chaves.subarray(48, 80);
  const aes = createCipheriv("aes-256-cbc", cipherKey, iv);
  const cifrado = Buffer.concat([aes.update(dados), aes.final()]);
  const mac = createHmac("sha256", macKey).update(iv).update(cifrado).digest().subarray(0, 10);
  return Buffer.concat([cifrado, mac]);
}

function simularFetch(t: TestContext, resposta: () => Promise<Response>) {
  return t.mock.method(globalThis, "fetch", resposta);
}

function comPrevia(extra: object = {}) {
  return fotoDaMensagem({
    key: { id: "p" },
    message: {
      extendedTextMessage: {
        text: "Oferta https://exemplo.com/p", jpegThumbnail: miniatura, thumbnailDirectPath: "/v/previa.enc?x=1", mediaKey, ...extra,
      },
    },
  }, sock as never, logger);
}

test("prévia do link usa a versão maior quando existe", async (t) => {
  const f = simularFetch(t, async () => new Response(cifrar(grande, "Link Thumbnail")));
  assert.equal(await comPrevia()?.(), grande.toString("base64"));
  assert.equal(await comPrevia({ jpegThumbnail: null })?.(), grande.toString("base64"));
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), grande]);
  const webp = Buffer.concat([Buffer.from("RIFF\0\0\0\0WEBP"), grande]);
  for (const img of [png, webp]) {
    f.mock.mockImplementation(async () => new Response(cifrar(img, "Link Thumbnail")));
    assert.equal(await comPrevia()?.(), img.toString("base64"));
  }
  assert.match(String((f.mock.calls[0].arguments as unknown[])[0]), /\/v\/previa\.enc\?x=1$/);
});

test("prévia sem os campos da versão maior usa a miniatura sem baixar nada", async (t) => {
  const f = simularFetch(t, async () => new Response(cifrar(grande, "Link Thumbnail")));
  for (const extra of [{ thumbnailDirectPath: null }, { thumbnailDirectPath: "" }, { mediaKey: null }, { mediaKey: Buffer.alloc(0) }]) {
    assert.equal(await comPrevia(extra)?.(), miniatura.toString("base64"));
  }
  assert.equal(f.mock.callCount(), 0);
});

const falhas: Record<string, () => Promise<Response>> = {
  "erro de rede": async () => { throw new Error("rede"); },
  "HTTP 404": async () => new Response("x", { status: 404 }),
  "HTTP 410": async () => new Response("x", { status: 410 }),
  "conteúdo que não decifra": async () => new Response(Buffer.alloc(64, 1)),
  "corpo vazio": async () => new Response(""),
  "imagem vazia": async () => new Response(cifrar(Buffer.alloc(0), "Link Thumbnail")),
  "formato que a API descarta": async () => new Response(cifrar(Buffer.from("GIF89a nao serve"), "Link Thumbnail")),
  "mais de 8 MB": async () => new Response(cifrar(Buffer.concat([grande, Buffer.alloc(8 * 1024 * 1024)]), "Link Thumbnail")),
};
for (const [nome, resposta] of Object.entries(falhas)) {
  test(`versão maior com falha (${nome}) volta para a miniatura`, async (t) => {
    const f = simularFetch(t, resposta);
    assert.equal(await comPrevia()?.(), miniatura.toString("base64"));
    assert.equal(await comPrevia({ jpegThumbnail: null })?.(), "");
    assert.equal(f.mock.callCount(), 2);
  });
}

test("versão maior que não responde em 10s volta para a miniatura", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  simularFetch(t, () => new Promise(() => {}));
  let resultado: string | undefined;
  const espera = comPrevia()?.().then((r) => { resultado = r; });
  t.mock.timers.tick(9_999);
  await new Promise((r) => setImmediate(r));
  assert.equal(resultado, undefined);
  t.mock.timers.tick(1);
  await espera;
  assert.equal(resultado, miniatura.toString("base64"));
});

test("foto anexada continua sendo baixada e não usa miniatura", async (t) => {
  let resposta = new Response(cifrar(grande, "Image"));
  simularFetch(t, async () => resposta);
  const anexada = () => fotoDaMensagem({
    key: { id: "f" },
    message: { imageMessage: { directPath: "/v/foto.enc", mediaKey, jpegThumbnail: miniatura, url: "https://mmg.whatsapp.net/v/foto.enc" } },
  }, sock as never, logger)?.();
  assert.equal(await anexada(), grande.toString("base64"));
  resposta = new Response("x", { status: 404 });
  assert.equal(await anexada(), "");
});
