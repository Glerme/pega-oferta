import { NextResponse } from "next/server";
import { lerCorpo } from "@/lib/corpo";
import { getDb, gerarId, type Conexao } from "@/lib/db";
import { PREFIXO_CONEXAO } from "@/lib/canais";
import { getDbGrupos, removerGrupo, triarGrupo } from "@/lib/grupos";
import { ehMascara, mascararSegredo } from "@/lib/segredo-interno";

/** Telegram tem tela e API proprias (/api/telegram). Wuzapi preservado (D5). */
const TIPOS = new Set(["whatsapp_evolution", "whatsapp_wuzapi", "whatsapp_zapi", "whatsapp_baileys", "webhook"]);

/** O token salvo nunca volta inteiro para o navegador. */
function semSegredo(c: Conexao | undefined) {
  return c ? { ...c, token: mascararSegredo(c.token) } : c;
}

export async function GET() {
  const db = getDb();
  const conexoes = db
    .prepare("SELECT * FROM conexoes ORDER BY criado_em ASC")
    .all() as unknown as Conexao[];
  return NextResponse.json({ conexoes: conexoes.map(semSegredo) });
}

export async function POST(req: Request) {
  const db = getDb();
  const body = await lerCorpo<Partial<Conexao>>(req, "id", "nome", "tipo", "marca_id", "destino", "endpoint", "token", "instancia");
  const tipo = body.tipo;
  if (!body.nome?.trim() || !tipo || !TIPOS.has(tipo)) {
    return NextResponse.json({ erro: "Informe o nome e o tipo da ligação." }, { status: 400 });
  }

  const marcaPadrao = db
    .prepare("SELECT id FROM marcas ORDER BY criado_em ASC LIMIT 1")
    .get() as { id: string } | undefined;

  const id = body.id || gerarId("cnx");
  const existe = body.id
    ? db.prepare("SELECT id FROM conexoes WHERE id = ?").get(body.id)
    : null;

  if (existe) {
    // Token mascarado ou ausente = manter o que ja esta salvo
    const tokenAtual = (db.prepare("SELECT token FROM conexoes WHERE id = ?").get(id) as { token: string }).token;
    const tokenNovo = body.token === undefined || ehMascara(body.token) ? tokenAtual : (body.token || "").trim();
    db.prepare(`
      UPDATE conexoes SET
        nome = ?, tipo = ?, marca_id = ?, destino = ?, endpoint = ?, token = ?, instancia = ?, ativa = ?
      WHERE id = ?
    `).run(
      body.nome.trim(),
      tipo,
      body.marca_id || marcaPadrao?.id || "mrc_principal",
      (body.destino || "").trim(),
      (body.endpoint || "").trim(),
      tokenNovo,
      (body.instancia || "").trim(),
      body.ativa === 0 ? 0 : 1,
      id
    );
  } else {
    db.prepare(`
      INSERT INTO conexoes (id, tipo, nome, marca_id, destino, endpoint, token, instancia, ativa, ultimo_status, criado_em)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 'configurada', ?)
    `).run(
      id,
      tipo,
      body.nome.trim(),
      body.marca_id || marcaPadrao?.id || "mrc_principal",
      (body.destino || "").trim(),
      (body.endpoint || "").trim(),
      ehMascara(body.token) ? "" : (body.token || "").trim(),
      (body.instancia || "").trim(),
      new Date().toISOString()
    );
  }

  const conexao = db.prepare("SELECT * FROM conexoes WHERE id = ?").get(id) as Conexao | undefined;
  if (conexao) {
    const jid = `${PREFIXO_CONEXAO}${conexao.id}`;
    getDbGrupos()
      .prepare(
        `INSERT INTO grupos_auto (jid, nome, instancia, nichos, modo, desconto_min, ativo, criado_em)
         VALUES (?, ?, '', '', 'manual', 0, ?, ?)
         ON CONFLICT(jid) DO UPDATE SET nome = excluded.nome, ativo = excluded.ativo`
      )
      .run(jid, conexao.nome.slice(0, 120), conexao.ativa, new Date().toISOString());
    triarGrupo(jid);
  }
  return NextResponse.json({ conexao: semSegredo(conexao) }, { status: existe ? 200 : 201 });
}

export async function DELETE(req: Request) {
  const db = getDb();
  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ erro: "ID obrigatorio." }, { status: 400 });
  db.prepare("DELETE FROM conexoes WHERE id = ?").run(id);
  removerGrupo(`${PREFIXO_CONEXAO}${id}`);
  return NextResponse.json({ ok: true });
}
