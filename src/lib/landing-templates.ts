// Templates prontos de landing page. HTML autocontido (CSS inline, sem JS).
// Variáveis: {{nome}} {{subtitulo}} {{logo}} {{arroba}} {{whatsapp_link}} {{telegram_link}}
// {{vitrine_link}} {{ano}}; blocos {{#whatsapp}}..{{/whatsapp}} e {{#telegram}}..{{/telegram}}.
// Textos entre [colchetes] são placeholders para o usuário editar (não inventamos números).

type Opcoes = { telegram: boolean };

function montar({ telegram }: Opcoes): string {
  const btnWhats = (classe: string) => `{{#whatsapp}}<a class="btn wa ${classe}" href="{{whatsapp_link}}" rel="noopener">Entrar no grupo do WhatsApp</a>{{/whatsapp}}`;
  const btnTele = (classe: string) =>
    telegram ? `{{#telegram}}<a class="btn tg ${classe}" href="{{telegram_link}}" rel="noopener">Entrar no canal do Telegram</a>{{/telegram}}` : "";
  const canais = telegram ? "WhatsApp e Telegram" : "WhatsApp";

  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{{nome}} · Ofertas e cupons grátis</title>
<meta name="description" content="{{subtitulo}}">
<style>
*{box-sizing:border-box;margin:0}
body{font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#111827;background:#f8fafc;line-height:1.5;padding-bottom:84px}
a{color:inherit}
.wrap{max-width:960px;margin:0 auto;padding:0 20px}
.hero{background:linear-gradient(160deg,#052e16,#14532d 60%,#16a34a);color:#fff;padding:36px 0 44px;text-align:center}
.logo{display:block;margin:0 auto;width:76px;height:76px;border-radius:50%;object-fit:cover;border:3px solid #fff;background:#fff}
.badge{display:inline-block;margin-top:14px;padding:5px 14px;border-radius:999px;background:#facc15;color:#422006;font-weight:800;font-size:12px;letter-spacing:.04em}
h1{font-size:clamp(28px,7vw,46px);line-height:1.1;margin:14px 0 10px;font-weight:900}
h1 em{font-style:normal;color:#facc15}
.sub{font-size:18px;opacity:.92;max-width:560px;margin:0 auto 22px}
.btns{display:flex;flex-direction:column;gap:12px;max-width:380px;margin:0 auto}
.btn{display:block;text-align:center;text-decoration:none;font-weight:800;font-size:17px;padding:16px 20px;border-radius:14px;box-shadow:0 6px 18px rgba(0,0,0,.25)}
.wa{background:#25d366;color:#052e16}
.tg{background:#229ed9;color:#fff}
.free{margin-top:14px;font-size:14px;opacity:.9}
.proof{margin:26px auto 0;max-width:480px;background:rgba(255,255,255,.12);border-radius:14px;padding:14px 16px;font-size:15px}
.proof b{display:block;font-size:20px;color:#facc15}
.lojas{background:#fff;border-bottom:1px solid #e5e7eb;padding:16px 0;text-align:center}
.lojas p{font-size:12px;text-transform:uppercase;letter-spacing:.08em;color:#6b7280;margin-bottom:10px}
.lojas span{display:inline-block;margin:4px 5px;padding:6px 14px;border-radius:999px;background:#f1f5f9;font-weight:700;font-size:14px}
section{padding:40px 0}
h2{font-size:26px;text-align:center;margin-bottom:22px;font-weight:900}
.grid{display:grid;gap:14px;grid-template-columns:1fr}
.card{background:#fff;border:1px solid #e5e7eb;border-radius:16px;padding:18px}
.card h3{font-size:17px;margin-bottom:4px}
.card p{color:#4b5563;font-size:15px}
.ico{font-size:28px;display:block;margin-bottom:6px}
.passos{counter-reset:p;list-style:none;padding:0;display:grid;gap:14px}
.passos li{counter-increment:p;background:#fff;border:1px solid #e5e7eb;border-radius:16px;padding:16px 16px 16px 64px;position:relative}
.passos li::before{content:counter(p);position:absolute;left:16px;top:14px;width:34px;height:34px;border-radius:50%;background:#16a34a;color:#fff;font-weight:900;display:grid;place-items:center}
.passos b{display:block}
.cta{background:#052e16;color:#fff;text-align:center}
.cta h2{color:#fff}
details{background:#fff;border:1px solid #e5e7eb;border-radius:12px;padding:14px 16px;margin-bottom:10px}
summary{font-weight:700;cursor:pointer}
details p{margin-top:8px;color:#4b5563;font-size:15px}
footer{padding:28px 0;text-align:center;font-size:12.5px;color:#6b7280}
footer p{max-width:640px;margin:0 auto 8px}
.fixo{position:fixed;left:0;right:0;bottom:0;z-index:50;display:flex;gap:8px;padding:10px 12px;background:rgba(255,255,255,.96);border-top:1px solid #e5e7eb;box-shadow:0 -6px 18px rgba(0,0,0,.12)}
.fixo:empty{display:none}
body:has(.fixo:empty){padding-bottom:0}
.fixo .btn{flex:1;padding:13px 8px;font-size:15px;box-shadow:none}
@media(min-width:700px){.grid{grid-template-columns:repeat(3,1fr)}.btns{flex-direction:row;max-width:640px}.btns .btn{flex:1}body{padding-bottom:0}.fixo{display:none}}
</style>
</head>
<body>
<header class="hero">
  <div class="wrap">
    <img class="logo" src="{{logo}}" alt="{{nome}}" onerror="this.style.display='none'">
    <div><span class="badge">100% GRATUITO</span></div>
    <h1>Chega de <em>pagar caro</em>!</h1>
    <p class="sub">{{subtitulo}} Entre no grupo e receba as melhores ofertas e cupons direto no seu celular.</p>
    <div class="btns">
      ${btnWhats("")}
      ${btnTele("")}
    </div>
    <p class="free">Sem spam · Sem custo · Saia quando quiser</p>
    <div class="proof">
      <b>[Escreva aqui: ex. "Milhares de pessoas já economizam com a gente"]</b>
      [Edite este bloco com seu número real de membros ou um depoimento verdadeiro]
    </div>
  </div>
</header>

<div class="lojas">
  <div class="wrap">
    <p>Ofertas das maiores lojas do Brasil</p>
    <span>Mercado Livre</span><span>Shopee</span><span>Amazon</span><span>Magalu</span><span>AliExpress</span><span>[Outra loja]</span>
  </div>
</div>

<section>
  <div class="wrap">
    <h2>Por que entrar no grupo?</h2>
    <div class="grid">
      <div class="card"><span class="ico">🔥</span><h3>Ofertas selecionadas</h3><p>Só chega o que realmente vale a pena: preço baixo de verdade, sem enrolação.</p></div>
      <div class="card"><span class="ico">🎟️</span><h3>Cupons exclusivos</h3><p>Cupons e códigos de desconto atualizados para você pagar menos em cada compra.</p></div>
      <div class="card"><span class="ico">⚡</span><h3>Em tempo real</h3><p>Avisamos assim que a promoção aparece, antes que o estoque acabe.</p></div>
    </div>
  </div>
</section>

<section style="background:#fff">
  <div class="wrap">
    <h2>Como funciona</h2>
    <ol class="passos">
      <li><b>Clique no botão</b>Escolha ${canais} e toque em entrar.</li>
      <li><b>Receba as ofertas</b>As promoções chegam direto no seu celular, todos os dias.</li>
      <li><b>Compre pelo link e economize</b>Toque na oferta, confira o preço na loja e finalize a compra.</li>
    </ol>
  </div>
</section>

<section class="cta">
  <div class="wrap">
    <h2>Pronto para economizar?</h2>
    <div class="btns">
      ${btnWhats("")}
      ${btnTele("")}
    </div>
  </div>
</section>

<section>
  <div class="wrap">
    <h2>Perguntas frequentes</h2>
    <details><summary>É realmente gratuito?</summary><p>Sim. Entrar e receber as ofertas não custa nada.</p></details>
    <details><summary>Com que frequência chegam ofertas?</summary><p>Publicamos ofertas ao longo do dia, sempre que encontramos uma boa oportunidade.</p></details>
    <details><summary>Posso sair quando quiser?</summary><p>Pode. É só sair do grupo a qualquer momento.</p></details>
    <details><summary>Vocês vendem os produtos?</summary><p>Não. Indicamos ofertas de lojas parceiras; a compra é feita direto na loja.</p></details>
    <details><summary>O preço pode mudar?</summary><p>Sim. Preços e estoques mudam sem aviso nas lojas, então confira o valor final antes de comprar.</p></details>
  </div>
</section>

<footer>
  <div class="wrap">
    <p><b>Aviso:</b> alguns links desta página e do grupo são links de afiliado. Se você comprar por eles, podemos receber uma pequena comissão, sem custo extra para você.</p>
    <p>Preços, cupons e disponibilidade são de responsabilidade das lojas e podem mudar a qualquer momento.</p>
    <p>{{arroba}} · <a href="{{vitrine_link}}">Ver vitrine de ofertas</a> · © {{ano}} {{nome}}</p>
  </div>
</footer>

<nav class="fixo">${btnWhats("")}${btnTele("")}</nav>
</body>
</html>`;
}

export const TEMPLATES_LANDING: { nome: string; html: string }[] = [
  { nome: "Captação WhatsApp", html: montar({ telegram: false }) },
  { nome: "Captação WhatsApp + Telegram", html: montar({ telegram: true }) },
];
