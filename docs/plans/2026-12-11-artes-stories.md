# Artes de stories e posts a partir das promoções — plano

## O que já existe (reaproveitar)

- `src/lib/arte-story.tsx`: gera o story 1080x1920 no servidor com `next/og` (satori) + `sharp`.
  Já baixa a foto do produto com segurança (`fetchSeguro`), formata preço, desenha o logo, usa a IBM Plex Mono.
  Tem 3 layouts (`cartao`, `vitrine`, `etiqueta`), tema claro/escuro, **uma** cor, logo, @ e chamada.
  O modelo fica salvo como JSON em `configuracoes` (chave `arte_story_modelo`) e é validado por `validarModelo`.
- `POST /api/buffer/previa`: prévia ao vivo do modelo (salvo ou não) usando uma oferta real.
- Tela **Redes → Arte do story** (`src/components/redes/aba-arte.tsx`): editor do modelo com prévia que se atualiza 500 ms depois de cada mudança.
- O Buffer já publica a arte gerada (`buffer.ts` chama `gerarArteStory`).
- Em **Ofertas** há um botão que abre `gerador-card.tsx`: um card em canvas no navegador, com download. É uma segunda implementação, separada da arte do servidor.
- `src/lib/fotos.ts`: guarda imagens enviadas em `dados/fotos/<sha1>.<ext>` e confere o tipo pelos bytes.
- A oferta (`ofertas`) já tem `titulo`, `nome_produto`, `loja`, `preco`, `preco_antigo`, `desconto_pct`, `cupom` e `imagem_url`. Não falta nenhum campo.

Conclusão: tudo sai do satori que já está no projeto. A única dependência nova é um pacote de fonte (veja "Como ficou").

## Renderização

1. Acrescentar ao `arte-story.tsx` 3 layouts novos, copiados das artes de referência:
   - `achado` (story 1080x1920): perfil no topo, "CATEGORIA / ACHADO 0N", título, subtítulo (`nome_produto` • `% OFF`), foto num cartão branco, botão da chamada, "OFERTA NA <LOJA>", preço antigo riscado, preço grande, "Preço consultado hoje (dd/mm)", cupom quando houver e rodapé "Publicidade • Link de afiliado".
   - `achado_feed` (1080x1350): o mesmo layout, mais compacto.
   - `achados_3` (1080x1350): "3 achados de hoje", selo "ATÉ R$ <maior preço>", 3 cartões e uma caixa com a chamada.
   A função passa a receber `formato` (`story` ou `feed`) e uma **lista** de ofertas (1 ou 3).
2. Fonte: as referências usam uma sans pesada. O projeto já tem `@fontsource-variable/instrument-sans` e `bricolage-grotesque`. Vou usar a Instrument Sans nesses layouts. O satori não lê fonte variável em woff2, então pode ser preciso apontar para um arquivo estático. Se não houver, fica a IBM Plex Mono.
3. A saída é **PNG** para download (o Buffer continua recebendo JPEG).

## Modelo de dados

O modelo continua sendo um JSON em `configuracoes`, sem tabela nova. Ele ganha estes campos:

```ts
interface ModeloArte {
  layout: "cartao" | "vitrine" | "etiqueta" | "achado";  // achado = referências
  paleta: { fundo: string; destaque: string; texto: string; texto_2: string; cartao: string };
  fundo_arte: string;      // nome do arquivo da arte enviada (vazio = fundo de cor)
  nome_perfil: string;     // "PROMO NINJA"
  categoria: string;       // "VERÃO" → "VERÃO / ACHADO 01"
  // ...os campos que já existem: logo, logo_posicao, logo_altura, arroba, chamada, subchamada
}
```

- `tema` e `cor` antigos viram uma `paleta` na leitura (escuro/claro + cor → destaque). Assim um modelo já salvo não quebra.
- Paletas prontas (botões de um clique): "Ninja" (preto #0d0e12, vermelho #e5242b, branco), a clara atual e mais 2 ou 3. Ao clicar, os 5 campos são preenchidos e cada um continua editável com `<input type="color">`.
- **Um modelo ativo**: a cor salva vale para todos os stories gerados, inclusive os do Buffer. Isso é o que foi pedido ("a cor escolhida se aplica a todos").
- **Arte enviada**: PNG/JPG/WebP de até 8 MB, gravada em `dados/artes/<sha1>.<ext>` reaproveitando a validação de `fotos.ts`. A lista é a própria pasta, então não precisa de tabela. No render, a arte é redimensionada com `sharp` para 1080x1920 (story) ou 1080x1350 (feed), com corte `cover`, e fica atrás do layout. Nesse caso o fundo de cor some, mas os cartões continuam. A arte só aparece para quem está logado (rota protegida igual às outras do painel).

## Telas e fluxo

1. **Redes → Arte do story** (tela que já existe), com estas mudanças:
   - o modelo "Achado" passa a ser o primeiro da lista;
   - o bloco "Cores" mostra as paletas prontas e os 5 seletores;
   - o bloco "Arte de fundo" tem enviar, miniaturas das artes enviadas, escolher uma e "sem arte";
   - campos de nome do perfil e categoria;
   - a prévia ao vivo continua como está e ganha a escolha Story / Feed.
2. **Ofertas**: o botão "Gerar card" deixa de abrir o canvas e passa a abrir a prévia do servidor (`GET /api/arte?ids=<id>&formato=story|feed`), com botão **Baixar PNG**.
   Se o usuário marcar 3 ofertas, aparece **"3 achados"**, que gera o feed com as 3.
   O `gerador-card.tsx` é apagado, porque fica duplicado.
3. Rotas novas:
   - `GET /api/arte`: devolve o PNG com `Content-Disposition: attachment`;
   - `POST/GET/DELETE /api/arte/fundos`: envia, lista e apaga artes.
   A prévia continua em `/api/buffer/previa`, que passa a aceitar `formato` e `ids`.

## Testes

- `tests/arte.test.mjs`: `validarModelo` (cor fora do formato #rrggbb, paleta incompleta, conversão do modelo antigo tema/cor → paleta), validação do tipo da arte pelos bytes, e o render de story/feed/3 achados com tamanho certo (lido do cabeçalho do PNG, usando uma oferta de exemplo sem foto).
- O `npm run typecheck` precisa passar.

## Fora do escopo

- Reel em vídeo (o mp4 de referência).
- Editor de arrastar para posicionar elementos (a menos que o dono peça; veja a dúvida 1).
- Vários modelos ou temas salvos com nome, e um tema por marca. Por enquanto há um modelo ativo e paletas prontas.
- Postar direto no Instagram (o Buffer já cobre isso).
- Gerar artes automaticamente para todas as ofertas.

## Dúvidas para o dono

1. **"Subir arte como base"**: a arte enviada é só um **fundo/moldura** sob o layout fixo, com os dados da promoção sempre nos mesmos lugares? Essa é a minha proposta, por ser simples e robusta. Ou você quer **posicionar** cada elemento (foto, preço, título) por cima da sua arte, em um editor de arrastar? Isso é bem maior.
2. **Um modelo ou vários?** Basta um modelo ativo com paletas prontas, que é o pedido de "trocar as cores de todos os stories"? Ou você quer salvar vários temas com nome, por exemplo um por marca ou por campanha, e escolher na hora de gerar?
3. O **"3 achados de hoje"** deve escolher as 3 ofertas sozinho (por exemplo, as 3 últimas aprovadas com foto) ou você marca as 3 na lista?
4. A **categoria** ("VERÃO") e o número do "ACHADO 01": são um texto fixo do modelo e um contador do dia, ou você quer digitar a cada arte?
5. O **Buffer** também deve passar a usar o layout novo e as cores novas quando o modelo "Achado" estiver ativo? Pelo plano, sim, porque o modelo é um só.
6. Os 3 layouts antigos (cartão, vitrine, etiqueta) continuam ou podem sair?

## Decisões do dono (aprovado em 2026-12-11)

1. A arte enviada é só fundo, atrás do layout fixo. Não há editor de posicionamento.
2. **Mudança em relação ao plano:** em vez de um único modelo ativo, haverá **vários temas salvos com nome** (por marca ou campanha). Cada tema tem a paleta de 5 cores e uma arte de fundo opcional. As paletas prontas só preenchem as cores de um tema. Um dos temas fica marcado como **padrão**. O Buffer usa o tema padrão e o layout Achado.
3. No post "3 achados", o dono marca as 3 ofertas na lista de Ofertas.
4. O número do "ACHADO 0N" é um contador automático. A categoria é digitada a cada arte.
5. Os layouts antigos (cartão, vitrine, etiqueta) continuam.

## Como ficou (implementação)

- **Temas:** `configuracoes.arte_temas` = `{ padrao, temas: [{ id, nome, paleta{fundo,destaque,texto,texto_2,cartao}, fundo_arte }] }`. A validação pura fica em `src/lib/arte-temas.ts`; a leitura e a gravação ficam em `arte-story.tsx`. As cores de `tema`/`cor` do modelo continuam valendo só para os layouts antigos.
- **Contador:** `configuracoes.arte_achados_dia` = `{ dia, ids }`, com o dia no fuso de São Paulo. A mesma oferta mantém o seu número; cada oferta nova pega o próximo; o contador zera a cada dia. Só o download e o Buffer reservam número; a prévia apenas mostra qual seria.
- **Categoria:** digitada no modal de Ofertas. No Buffer o story sai sem categoria, só com "ACHADO 0N".
- **Render:** `src/lib/arte-achado.tsx` (satori, com a Instrument Sans estática do `@fontsource/instrument-sans`; a versão variável vem só em woff2, que o satori não lê). Story 1080x1920, post 1080x1350 e post de 3 achados 1080x1350. O conteúdo do story fica dentro da área que o Instagram não cobre (~250px no topo e embaixo).
- **Rotas:** `GET /api/arte?ids=&formato=&tema=&categoria=` (prévia, sem gravar nada) e `POST /api/arte` (download, que reserva o número do achado), `GET/PUT /api/arte/temas`, `POST /api/arte/fundos` e `GET /api/arte/fundos/<arquivo>` (exige login). A rota `/api/buffer/previa` passou a aceitar `tema` e `formato`.
- **Telas:** Redes → Arte do story: o layout Achado mostra o editor de temas no lugar de tema/cor, e a prévia ganhou a escolha Story/Post. O editor também aparece sem o Buffer conectado. Em Ofertas, o botão "Arte" abre o modal com o PNG do servidor, e cada card ganhou a marcação "3 achados". O `gerador-card.tsx` (canvas) foi removido.
- **Logo e @ no download:** se o modelo não tiver logo ou @, a arte baixada em Ofertas usa os de Configurações, como fazia o card antigo.
- **Buffer:** o número do achado só é gasto depois que o post é aceito.
- Foi adicionada uma dependência: `@fontsource/instrument-sans`, que só traz fontes.
