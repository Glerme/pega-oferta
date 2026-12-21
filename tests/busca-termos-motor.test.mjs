import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { registrar } from "./carregador-tsx.mjs";

const dados = fs.mkdtempSync(path.join(os.tmpdir(), "busca-motor-"));
Object.assign(process.env, { PEGA_DADOS_DIR: dados });
after(() => fs.rmSync(dados, { recursive: true, force: true }));
await registrar();

const { getDbV3 } = await import("../src/lib/db-v3.ts");
const motor = await import("../src/lib/busca-termos-motor.ts");

test("identidade exata diferencia variantes e preserva formato legado sem variante", () => {
  assert.equal(motor.chaveIdentidadeProduto("shopee", "555"), "shopee:555");
  assert.equal(motor.chaveIdentidadeProduto("aliexpress", "101", "sku-azul"), "aliexpress:101:sku-azul");
  assert.equal(motor.chaveIdentidadeProduto("aliexpress", "101", "sku-vermelho"), "aliexpress:101:sku-vermelho");
  assert.notEqual(
    motor.chaveIdentidadeProduto("mercadolivre", "MLB123", "var1"),
    motor.chaveIdentidadeProduto("mercadolivre", "MLB123", "var2")
  );
});

test("preco-alvo em centavos e teto inclusivo e nunca aprova preco desconhecido", () => {
  assert.equal(motor.reaisParaCentavos(40), 4000);
  assert.equal(motor.reaisParaCentavos(59.9), 5990);
  assert.equal(motor.reaisParaCentavos(0), null);
  assert.equal(motor.centavosParaReais(4000), 40);

  // Teto inclusivo: pelucia Pokemon ate R$ 40,00
  assert.equal(motor.precoAtendeTetoAlvo(39.99, 4000), true);
  assert.equal(motor.precoAtendeTetoAlvo(40.0, 4000), true);
  assert.equal(motor.precoAtendeTetoAlvo(40.01, 4000), false);

  // Preco desconhecido NUNCA aprovado quando ha teto
  assert.equal(motor.precoAtendeTetoAlvo(0, 4000), false);
  assert.equal(motor.precoAtendeTetoAlvo(-10, 4000), false);
  assert.equal(motor.precoAtendeTetoAlvo(null, 4000), false);
  assert.equal(motor.precoAtendeTetoAlvo(undefined, 4000), false);
  assert.equal(motor.precoAtendeTetoAlvo(Number.NaN, 4000), false);
});

test("heranca de filtros por termo preserva padroes omitidos e permite voltar ao padrao", () => {
  const padrao = {
    lojas: ["aliexpress", "shopee"],
    desconto_min: 20,
    preco_min: 25,
    preco_max: 250,
    vendas_min: 10,
    avaliacao_min: 4.5,
  };

  const herdado = motor.resolverFiltrosTermo(padrao, { termo: "Pokemon Chaveiro" });
  assert.equal(herdado.termo, "pokemon chaveiro");
  assert.equal(herdado.personalizado, false);
  assert.deepEqual(herdado.lojas, ["aliexpress", "shopee"]);
  assert.equal(herdado.desconto_min, 20);
  assert.equal(herdado.preco_min, 25);
  assert.equal(herdado.preco_max, 250);
  assert.equal(herdado.preco_alvo_centavos, null);
  assert.equal(herdado.campos_herdados.desconto_min, true);

  const personalizado = motor.resolverFiltrosTermo(padrao, {
    termo: "pokemon pelucia",
    preco_alvo_centavos: 4000,
    preco_max: 90,
    lojas: ["shopee"],
  });
  assert.equal(personalizado.personalizado, true);
  assert.deepEqual(personalizado.lojas, ["shopee"]);
  assert.equal(personalizado.preco_max, 90);
  assert.equal(personalizado.preco_alvo_centavos, 4000);
  assert.equal(personalizado.desconto_min, 20, "desconto omitido herda do grupo");
  assert.equal(personalizado.preco_min, 25, "preco_min omitido herda do grupo");
  assert.equal(personalizado.campos_herdados.lojas, false);
  assert.equal(personalizado.campos_herdados.desconto_min, true);

  const limpo = motor.limparSobrescritasTermo({
    termo: "pokemon pelucia",
    preco_alvo_centavos: 4000,
    lojas: ["shopee"],
    preco_max: 90,
  });
  assert.equal(motor.resolverFiltrosTermo(padrao, limpo).personalizado, false);
});

test("validacao servidor/UI bloqueia faixa invertida, alvo abaixo do minimo, lojas vazias e emite aviso quando alvo > max", () => {
  const padrao = {
    lojas: ["aliexpress", "shopee"],
    desconto_min: 20,
    preco_min: 25,
    preco_max: 250,
    vendas_min: 10,
    avaliacao_min: 4.5,
  };

  // Valido
  const ok = motor.validarFiltrosGrupoETermos(padrao, [
    { termo: "pokemon pelucia", preco_alvo_centavos: 4000, preco_max: 90 },
  ]);
  assert.equal(ok.valido, true);
  assert.equal(ok.erros.length, 0);
  assert.equal(ok.avisos.length, 0);

  // Faixa invertida no termo (min herdado 25 > max 20) e alvo abaixo do minimo
  const inv = motor.validarFiltrosGrupoETermos(padrao, [
    { termo: "pelucia", preco_min: 95, preco_max: 80 },
    { termo: "chaveiro", preco_alvo_centavos: 2000 }, // 20 < min herdado 25
    { termo: "funko", lojas: [] }, // sobrescrita vazia invalida
    { termo: "boneco", desconto_min: 105, avaliacao_min: 5.5 },
  ]);
  assert.equal(inv.valido, false);
  assert.ok(inv.erros.some((e) => e.termo === "pelucia" && e.campo === "preco_min"));
  assert.ok(inv.erros.some((e) => e.termo === "chaveiro" && e.campo === "preco_alvo_centavos"));
  assert.ok(inv.erros.some((e) => e.termo === "funko" && e.campo === "lojas"));
  assert.ok(inv.erros.some((e) => e.termo === "boneco" && e.campo === "desconto_min"));
  assert.ok(inv.erros.some((e) => e.termo === "boneco" && e.campo === "avaliacao_min"));

  // Aviso nao bloqueante quando preco_alvo > preco_max
  const aviso = motor.validarFiltrosGrupoETermos(padrao, [
    { termo: "pokemon", preco_max: 60, preco_alvo_centavos: 8000 },
  ]);
  assert.equal(aviso.valido, true);
  assert.equal(aviso.avisos.length, 1);
  assert.equal(aviso.avisos[0].termo, "pokemon");
});

test("avaliarItemBusca rejeita preco desconhecido e aplica teto alvo + filtros resolvidos", () => {
  const filtros = motor.resolverFiltrosTermo(
    { lojas: ["aliexpress", "shopee"], desconto_min: 15, preco_min: 10, preco_max: 100, vendas_min: 20, avaliacao_min: 4.5 },
    { termo: "pokemon pelucia", preco_alvo_centavos: 4000 }
  );

  const semPreco = motor.avaliarItemBusca(
    { loja: "shopee", titulo: "Pelúcia Pikachu", preco: 0, desconto: 50, urlProduto: "https://shopee.com.br/p/1/2", vendas: 100, avaliacao: 4.9 },
    filtros
  );
  assert.equal(semPreco.aprovado, false);
  assert.equal(semPreco.motivo, "preco_desconhecido");
  assert.equal(semPreco.preco_desconhecido, true);

  const noTeto = motor.avaliarItemBusca(
    { loja: "shopee", titulo: "Pelúcia Pikachu", preco: 40, desconto: 25, urlProduto: "https://shopee.com.br/p/1/2", vendas: 50, avaliacao: 4.8 },
    filtros
  );
  assert.equal(noTeto.aprovado, true);
  assert.equal(noTeto.atingiu_alvo, true);

  const acimaTeto = motor.avaliarItemBusca(
    { loja: "shopee", titulo: "Pelúcia Pikachu", preco: 40.01, desconto: 25, urlProduto: "https://shopee.com.br/p/1/2", vendas: 50, avaliacao: 4.8 },
    filtros
  );
  assert.equal(acimaTeto.aprovado, false);
  assert.equal(acimaTeto.motivo, "preco_alvo");

  // Vendas/nota nulas nao rejeitam quando a loja nao informa
  const semVendas = motor.avaliarItemBusca(
    { loja: "aliexpress", titulo: "Pelúcia Eevee", preco: 35, desconto: 20, urlProduto: "https://pt.aliexpress.com/item/1.html", vendas: null, avaliacao: null },
    filtros
  );
  assert.equal(semVendas.aprovado, true);
});

test("historico_precos (db-v3) calcula referencia anterior, trata historico insuficiente e registra repetidos", () => {
  const db = getDbV3();
  const hash = motor.chaveIdentidadeProduto("aliexpress", "998877", "v1");

  // 0 observacoes anteriores -> insuficiente
  const r0 = motor.resumoHistoricoPreco(motor.lerObservacoesAnteriores(hash), 54.9, "aliexpress");
  assert.equal(r0.status, "insuficiente");
  assert.equal(r0.variacao_media_pct, null);
  assert.match(r0.texto, /Histórico insuficiente/);

  // 1 observacao anterior -> ainda insuficiente
  db.prepare("INSERT INTO historico_precos (id, hash_dedup, preco, criado_em) VALUES (?, ?, ?, ?)").run(
    "hst_1",
    hash,
    70.0,
    "2026-12-10T10:00:00.000Z"
  );
  const r1 = motor.resumoHistoricoPreco(
    motor.lerObservacoesAnteriores(hash, "2026-12-20T00:00:00.000Z"),
    54.9,
    "aliexpress"
  );
  assert.equal(r1.status, "insuficiente");
  assert.equal(r1.total_coletas, 1);

  // 2a observacao (ex.: registro de item repetido sem duplicar oferta) -> suficiente
  db.prepare("INSERT INTO historico_precos (id, hash_dedup, preco, criado_em) VALUES (?, ?, ?, ?)").run(
    "hst_2",
    hash,
    80.0,
    "2026-12-15T10:00:00.000Z"
  );
  const agoraMs = Date.parse("2026-12-21T12:00:00.000Z");
  const r2 = motor.resumoHistoricoPreco(
    motor.lerObservacoesAnteriores(hash, "2026-12-21T12:00:00.000Z"),
    54.9,
    "aliexpress",
    agoraMs
  );
  assert.equal(r2.status, "suficiente");
  assert.equal(r2.total_coletas, 2);
  assert.equal(r2.media_anterior, 75);
  assert.equal(r2.menor_anterior, 70);
  assert.equal(r2.menor_30d, 70);
  assert.equal(r2.eh_menor_historico, true);
  assert.equal(r2.variacao_media_pct, -27);
  assert.match(r2.texto, /27% abaixo da média anterior/);

  // registrarObservacaoPreco grava lojas permitidas e bloqueia Amazon
  assert.equal(motor.registrarObservacaoPreco("aliexpress", hash, 54.9), true);
  assert.equal(motor.lerObservacoesAnteriores(hash).length, 3);
  assert.equal(motor.registrarObservacaoPreco("amazon", "amazon:B0TESTE123", 54.9), false);
});

test("priorizacao explicavel reordena APENAS posicoes das buscas com desempate estavel e preserva demais fontes", () => {
  const histBom = motor.resumoHistoricoPreco(
    [
      { preco: 90, criado_em: "2026-12-10T00:00:00.000Z" },
      { preco: 85, criado_em: "2026-12-15T00:00:00.000Z" },
    ],
    54.9,
    "aliexpress",
    Date.parse("2026-12-21T12:00:00.000Z")
  );
  const histInsuf = motor.resumoHistoricoPreco([], 59.9, "shopee");

  const pAlto = motor.avaliarPrioridadeBusca({
    oferta: {
      titulo: "Pelúcia Pikachu Pokémon 30cm Original",
      loja: "aliexpress",
      preco: 54.9,
      preco_antigo: 119,
      desconto_pct: 54,
      cupom: "",
      imagem_url: "https://ae01.alicdn.com/a.jpg",
    },
    historico: histBom,
    preco_alvo_centavos: 6000,
    vendas: 320,
    avaliacao: 4.9,
  });
  assert.equal(pAlto.prioridade, "alta");
  assert.equal(pAlto.atingiu_alvo, true);
  assert.ok(pAlto.motivos.some((m) => /preço-alvo/i.test(m)));
  assert.ok(pAlto.motivos.some((m) => /menor preço registrado/i.test(m)));

  const pBaixo = motor.avaliarPrioridadeBusca({
    oferta: {
      titulo: "Chaveiro Pokébola",
      loja: "shopee",
      preco: 59.9,
      preco_antigo: null,
      desconto_pct: 5,
      cupom: "",
      imagem_url: "https://cf.shopee.com.br/b.jpg",
    },
    historico: histInsuf,
  });
  assert.ok(pAlto.pontuacao > pBaixo.pontuacao);

  // Fila mista: RSS (nao-busca) deve manter EXATAMENTE os indices 0 e 2
  const fila = [
    { id: "rss_1", criado_em: "2026-12-21T15:00:00.000Z", ehBusca: false, pontuacaoBusca: 0, notaBase: 30 },
    { id: "busca_fraca", criado_em: "2026-12-21T14:50:00.000Z", ehBusca: true, pontuacaoBusca: pBaixo.pontuacao, notaBase: pBaixo.nota_base },
    { id: "promobit_2", criado_em: "2026-12-21T14:40:00.000Z", ehBusca: false, pontuacaoBusca: 0, notaBase: 20 },
    { id: "busca_empate_b", criado_em: "2026-12-21T14:30:00.000Z", ehBusca: true, pontuacaoBusca: 80, notaBase: 60 },
    { id: "busca_empate_a", criado_em: "2026-12-21T14:30:00.000Z", ehBusca: true, pontuacaoBusca: 80, notaBase: 60 },
    { id: "busca_top", criado_em: "2026-12-21T14:20:00.000Z", ehBusca: true, pontuacaoBusca: pAlto.pontuacao, notaBase: pAlto.nota_base },
  ];

  const ordenada = motor.ordenarFilaComPrioridadeBusca(fila);
  assert.deepEqual(
    ordenada.map((i) => i.id),
    [
      "rss_1", // indice 0 preservado
      "busca_top", // melhor busca sobe pro 1o slot de busca
      "promobit_2", // indice 2 preservado
      "busca_empate_a", // desempate estavel por id ASC quando pontuacao, nota e data empatam
      "busca_empate_b",
      "busca_fraca", // busca fraca desce pro ultimo slot de busca
    ]
  );
});
