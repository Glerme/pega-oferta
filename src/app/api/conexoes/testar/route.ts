import { NextResponse } from "next/server";
import { EnderecoBloqueado, fetchConexao } from "@/lib/rede-segura";
import { getDb, type Conexao } from "@/lib/db";

export async function POST(req: Request) {
  const db = getDb();
  const body = (await req.json()) as { id?: string };
  if (!body.id) {
    return NextResponse.json({ erro: "ID da conexao obrigatorio." }, { status: 400 });
  }

  const cnx = db.prepare("SELECT * FROM conexoes WHERE id = ?").get(body.id) as
    | Conexao
    | undefined;
  if (!cnx) {
    return NextResponse.json({ erro: "Conexao nao encontrada." }, { status: 404 });
  }

  try {
    if (cnx.tipo === "telegram") {
      if (!cnx.token) {
        return NextResponse.json({ ok: false, detalhe: "Cole o token do @BotFather primeiro." });
      }
      const res = await fetch(`https://api.telegram.org/bot${cnx.token}/getMe`);
      const data = (await res.json()) as { ok?: boolean; result?: { username?: string }; description?: string };
      const ok = Boolean(res.ok && data.ok);
      const status = ok ? "conectada" : "erro";
      db.prepare("UPDATE conexoes SET ultimo_status = ? WHERE id = ?").run(status, cnx.id);
      return NextResponse.json({
        ok,
        detalhe: ok
          ? `Bot @${data.result?.username || "ok"} autenticado com sucesso.`
          : data.description || "Token invalido.",
      });
    }

    if (cnx.tipo === "whatsapp_evolution") {
      if (!cnx.endpoint || !cnx.instancia || !cnx.token) {
        return NextResponse.json({ ok: false, detalhe: "Preencha URL, instancia e apikey." });
      }
      const base = cnx.endpoint.replace(/\/+$/, "");
      const res = await fetchConexao(`${base}/instance/connectionState/${encodeURIComponent(cnx.instancia)}`, {
        headers: { apikey: cnx.token },
      });
      const ok = res.ok;
      db.prepare("UPDATE conexoes SET ultimo_status = ? WHERE id = ?").run(
        ok ? "conectada" : "erro",
        cnx.id
      );
      return NextResponse.json({
        ok,
        detalhe: ok
          ? "Evolution API respondeu com sucesso."
          : `Evolution API retornou HTTP ${res.status}.`,
      });
    }

    if (cnx.tipo === "whatsapp_wuzapi") {
      if (!cnx.endpoint || !cnx.token) {
        return NextResponse.json({ ok: false, detalhe: "Preencha URL e token do WuzAPI." });
      }
      const base = cnx.endpoint.replace(/\/+$/, "");
      const res = await fetch(`${base}/session/status`, { headers: { token: cnx.token } });
      const s = ((await res.json()) as {
        data?: { connected?: boolean; Connected?: boolean; loggedIn?: boolean; LoggedIn?: boolean };
      }).data ?? {};
      const ok = res.ok && Boolean((s.connected ?? s.Connected) && (s.loggedIn ?? s.LoggedIn));
      db.prepare("UPDATE conexoes SET ultimo_status = ? WHERE id = ?").run(
        ok ? "conectada" : "erro",
        cnx.id
      );
      return NextResponse.json({
        ok,
        detalhe: ok ? "WuzAPI conectado." : `WuzAPI sem sessão ativa (HTTP ${res.status}).`,
      });
    }

    if (cnx.endpoint) {
      const res = await fetchConexao(cnx.endpoint, { method: "HEAD" }).catch((e) => (e instanceof EnderecoBloqueado ? "bloqueado" as const : null));
      if (res === "bloqueado") {
        return NextResponse.json({ ok: false, detalhe: "Endereço local ou da rede interna bloqueado. Se a sua API roda na sua rede, coloque PEGA_PERMITIR_ENDPOINT_LOCAL=1 no .env e reinicie." });
      }
      const ok = Boolean(res);
      db.prepare("UPDATE conexoes SET ultimo_status = ? WHERE id = ?").run(
        ok ? "conectada" : "erro",
        cnx.id
      );
      return NextResponse.json({
        ok,
        detalhe: ok ? "Endpoint acessivel." : "Nao foi possivel alcancar a URL.",
      });
    }

    return NextResponse.json({ ok: false, detalhe: "Preencha os campos da conexao." });
  } catch (err) {
    db.prepare("UPDATE conexoes SET ultimo_status = 'erro' WHERE id = ?").run(cnx.id);
    return NextResponse.json({
      ok: false,
      detalhe: err instanceof EnderecoBloqueado ? "Endereço local ou da rede interna bloqueado. Se a sua API roda na sua rede, coloque PEGA_PERMITIR_ENDPOINT_LOCAL=1 no .env e reinicie." : err instanceof Error ? err.message : "Erro ao testar conexao.",
    });
  }
}
