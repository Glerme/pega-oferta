// Rode com: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { canalTelegramDaUrl, canalTelegramDaFonte, lerPostsDaPrevia, htmlParaTexto } from "../src/lib/telegram-publico.ts";

/** Um post no mesmo formato da previa publica (https://t.me/s/<canal>). */
function post(id, textoHtml, extra = "") {
  return `<div class="tgme_widget_message_wrap js-widget_message_wrap"><div class="tgme_widget_message text_not_supported_wrap js-widget_message" data-post="ofertas_br/${id}" data-view="x">
${extra}
<div class="tgme_widget_message_text js-message_text" dir="auto">${textoHtml}</div>
<div class="tgme_widget_message_footer"><a class="tgme_widget_message_date" href="https://t.me/ofertas_br/${id}"><time datetime="2026-12-03T20:00:0${id % 10}+00:00" class="time">20:00</time></a></div>
</div></div>`;
}

test("canal publico a partir de link, @ ou nome", () => {
  assert.equal(canalTelegramDaUrl("https://t.me/ofertas_br"), "ofertas_br");
  assert.equal(canalTelegramDaUrl("t.me/s/ofertas_br"), "ofertas_br");
  assert.equal(canalTelegramDaUrl("https://telegram.me/ofertas_br/123"), "ofertas_br");
  assert.equal(canalTelegramDaUrl("@ofertas_br"), "ofertas_br");
  assert.equal(canalTelegramDaUrl("ofertas_br"), "ofertas_br");
});

test("fonte salva so e canal do Telegram quando a URL e t.me/telegram.me", () => {
  assert.equal(canalTelegramDaFonte("https://t.me/Fraguas84Oficial"), "Fraguas84Oficial");
  assert.equal(canalTelegramDaFonte("https://telegram.me/s/ofertas_br"), "ofertas_br");
  assert.equal(canalTelegramDaFonte("t.me/ofertas_br"), "ofertas_br");
  assert.equal(canalTelegramDaFonte("ofertas_br"), null);
  assert.equal(canalTelegramDaFonte("https://www.promobit.com.br/"), null);
  assert.equal(canalTelegramDaFonte("https://t.me/+AbCdEfGh"), null);
  assert.equal(canalTelegramDaFonte(null), null);
});

test("grupo privado e outro site nao sao canal publico", () => {
  assert.equal(canalTelegramDaUrl("https://t.me/+AbCdEfGh"), null);
  assert.equal(canalTelegramDaUrl("https://t.me/joinchat/AbCdEf"), null);
  assert.equal(canalTelegramDaUrl("https://t.me.evil.com/ofertas_br"), null);
  assert.equal(canalTelegramDaUrl("https://www.promobit.com.br/"), null);
  assert.equal(canalTelegramDaUrl(""), null);
});

test("le os posts em ordem, com texto, link real, foto e data", () => {
  const html = `<html><body><section class="tgme_channel_history">
${post(42, '🔥 <b>Fone Bluetooth XYZ</b><br/><br/>De R$ 199,90 por <b>R$ 99,90</b><br/>🛒 <a href="https://amzn.to/3abcDEF" target="_blank" rel="noopener">https://amzn.to/3abcDEF</a>',
  `<a class="tgme_widget_message_photo_wrap 1 2" href="https://t.me/ofertas_br/42" style="width:800px;background-image:url('https://cdn4.telesco.pe/file/foto42.jpg')"></a>`)}
${post(41, 'Cupom <code>MELI20</code> &amp; frete grátis<br/><a href="https://mercadolivre.com/sec/1a2b3c">Pegar oferta</a>')}
${post(43, "")}
</section></body></html>`;
  const posts = lerPostsDaPrevia(html);
  assert.deepEqual(posts.map((p) => p.id), [41, 42], "post sem texto fica de fora e a ordem e do mais antigo");
  assert.equal(posts[0].texto, "Cupom MELI20 & frete grátis\nPegar oferta https://mercadolivre.com/sec/1a2b3c");
  assert.equal(posts[1].texto, "🔥 Fone Bluetooth XYZ\n\nDe R$ 199,90 por R$ 99,90\n🛒 https://amzn.to/3abcDEF");
  assert.equal(posts[1].foto, "https://cdn4.telesco.pe/file/foto42.jpg");
  assert.equal(posts[1].data, "2026-12-03T20:00:02+00:00");
  assert.equal(posts[0].foto, "");
});

test("o canal vem da pagina, mesmo com nome digitado diferente", () => {
  const html = post(7, "R$ 10,00 https://amzn.to/x").replace("ofertas_br/7", "NomeAtual_do_Canal/7");
  assert.deepEqual(lerPostsDaPrevia(html).map((p) => p.id), [7]);
});

test("post de outro canal no meio da pagina fica de fora", () => {
  const html = post(7, "R$ 10,00 https://amzn.to/x") + post(8, "R$ 20,00 https://amzn.to/y").replace("ofertas_br/8", "outro_canal/8");
  assert.deepEqual(lerPostsDaPrevia(html).map((p) => p.id), [7]);
});

test("link cortado com reticencias vira o endereco completo", () => {
  assert.equal(
    htmlParaTexto('<a href="https://www.amazon.com.br/dp/B0ABCDEF12?tag=x">www.amazon.com.br/dp/B0AB…</a>'),
    "https://www.amazon.com.br/dp/B0ABCDEF12?tag=x"
  );
});

test("link que nao e http fica so com o texto", () => {
  assert.equal(htmlParaTexto('Fale com <a href="tg://resolve?domain=x">o suporte</a>'), "Fale com o suporte");
});
