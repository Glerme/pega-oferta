import assert from "node:assert/strict";
import { test } from "node:test";
import { generateWAMessageContent, type AnyMessageContent, type WASocket } from "@whiskeysockets/baileys";
import { enviarMensagem } from "./envio.js";

test("escolhe prévia, foto ou texto sem consultar o link curto", async (t) => {
  const url = "https://ofertas.example.com/ir/teste";
  const imagemUrl = "https://loja.example.com/foto.png";
  const foto = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAGUlEQVQokWNYdeYdSYhhVMOZ0VBaNVyTBgAV92QfEome2gAAAABJRU5ErkJggg==", "base64");
  const consultas: string[] = [];
  t.mock.method(globalThis, "fetch", async (destino: string) => {
    consultas.push(destino);
    return new Response(foto);
  });

  const mensagens: AnyMessageContent[] = [];
  const sock: Pick<WASocket, "sendMessage" | "waUploadToServer"> = {
    async sendMessage(_jid, mensagem) {
      mensagens.push(mensagem);
      return { key: { id: "teste" } };
    },
    async waUploadToServer() {
      return { mediaUrl: "https://media.example.com/foto", directPath: "/miniatura" };
    },
  };
  const jid = "123@g.us";
  const texto = `Oferta de teste\n${url}`;
  const dados = { texto, imagemUrl, imagemBase64: "", previaOferta: { url, titulo: "Oferta de teste" } };

  await enviarMensagem(sock, jid, dados);
  assert.equal(mensagens.length, 1);
  const mensagem = mensagens.shift();
  assert.ok(mensagem);
  const { extendedTextMessage: previa, imageMessage } = await generateWAMessageContent(mensagem, {
    upload: sock.waUploadToServer,
  });
  assert.ok(!imageMessage);
  assert.equal(previa?.matchedText, url);
  assert.equal(previa?.title, "Oferta de teste");
  assert.equal(previa?.thumbnailDirectPath, "/miniatura");
  assert.ok(previa?.jpegThumbnail?.length);

  sock.waUploadToServer = async () => { throw new Error("Falha no upload da miniatura"); };
  await enviarMensagem(sock, jid, dados);
  assert.deepEqual(mensagens.splice(0), [{ image: { url: imagemUrl }, caption: texto }]);

  await enviarMensagem(sock, jid, { ...dados, imagemUrl: "" });
  assert.deepEqual(mensagens.splice(0), [{ text: texto, linkPreview: null }]);
  assert.deepEqual(consultas, [imagemUrl, imagemUrl]);
});
