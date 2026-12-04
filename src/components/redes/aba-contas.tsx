"use client";

import { useState } from "react";
import { AlertTriangle, KeyRound, Pencil, Plus, Trash2 } from "lucide-react";
import { botao, botaoForte, type Acao, type Estado } from "./comum";

/** Formulario de chave: usado para conectar a primeira conta, somar outra e trocar a chave de uma. */
export function FormChave({
  acao,
  ocupado,
  contaId,
  comNome = true,
  aoTerminar,
  rotuloBotao = "Conectar",
}: {
  acao: Acao;
  ocupado: string;
  contaId?: string;
  comNome?: boolean;
  aoTerminar?: () => void;
  rotuloBotao?: string;
}) {
  const [nome, setNome] = useState("");
  const [chave, setChave] = useState("");
  return (
    <form
      className="flex flex-col gap-2 sm:flex-row"
      onSubmit={async (e) => {
        e.preventDefault();
        const ok = contaId
          ? await acao("trocar_chave", { conta_id: contaId, chave }, "Chave nova conferida e salva.")
          : await acao("adicionar_conta", { nome, chave }, "Conta conferida! Os canais dela já estão na aba Canais.");
        if (ok) {
          setChave("");
          setNome("");
          aoTerminar?.();
        }
      }}
    >
      {comNome && !contaId && (
        <label className="sm:w-44">
          <span className="sr-only">Nome da conta</span>
          <input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Nome (ex: Loja 2)" maxLength={40} className="campo h-10 w-full text-sm" />
        </label>
      )}
      <label className="flex-1">
        <span className="sr-only">Chave da API do Buffer</span>
        <input
          value={chave}
          onChange={(e) => setChave(e.target.value)}
          type="password"
          autoComplete="off"
          placeholder="Cole a chave da API do Buffer"
          className="campo h-10 w-full font-mono text-xs"
          required
        />
      </label>
      <button type="submit" className={`${botaoForte} h-10 px-4 text-sm`} disabled={!!ocupado}>
        <KeyRound className="h-4 w-4" /> {ocupado === "adicionar_conta" || ocupado === "trocar_chave" ? "Conferindo..." : rotuloBotao}
      </button>
    </form>
  );
}

export function AbaContas({ estado, acao, ocupado }: { estado: Estado; acao: Acao; ocupado: string }) {
  const [editando, setEditando] = useState<{ id: string; modo: "nome" | "chave" } | null>(null);
  const [nome, setNome] = useState("");
  const [removendo, setRemovendo] = useState("");
  const [somando, setSomando] = useState(false);
  const naEsteira = new Set(estado.destinos.map((d) => d.canal_id));

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="caixa overflow-hidden">
        <ul className="divide-y divide-linha">
          {estado.contas.map((c) => {
            const ligados = estado.canais.filter((x) => x.conta_id === c.id && naEsteira.has(x.id)).length;
            const emEdicao = editando?.id === c.id;
            return (
              <li key={c.id} className="px-5 py-4">
                <div className="flex flex-wrap items-center gap-4">
                  <span
                    className={`grid h-10 w-10 shrink-0 place-items-center rounded-full text-sm font-bold ${
                      c.erro ? "bg-erro-suave text-erro" : "bg-[var(--sec-redes-bg)] text-[var(--sec-redes-fg)]"
                    }`}
                  >
                    {c.erro ? <AlertTriangle className="h-4 w-4" /> : c.nome.slice(0, 1).toUpperCase()}
                  </span>
                  <span className="min-w-0 flex-1">
                    {emEdicao && editando.modo === "nome" ? (
                      <form
                        className="flex gap-2"
                        onSubmit={async (e) => {
                          e.preventDefault();
                          if (await acao("renomear_conta", { conta_id: c.id, nome }, "Nome trocado.")) setEditando(null);
                        }}
                      >
                        <input value={nome} onChange={(e) => setNome(e.target.value)} maxLength={40} autoFocus className="campo h-9 flex-1 text-sm" aria-label="Nome da conta" />
                        <button type="submit" className={botaoForte} disabled={!!ocupado}>
                          Salvar
                        </button>
                        <button type="button" className={botao} onClick={() => setEditando(null)}>
                          Cancelar
                        </button>
                      </form>
                    ) : (
                      <>
                        <span className="flex items-center gap-2">
                          <span className="truncate text-sm font-semibold text-tinta">{c.nome}</span>
                          <button
                            type="button"
                            aria-label={`Renomear ${c.nome}`}
                            className="text-tinta-3 transition hover:text-tinta"
                            onClick={() => {
                              setNome(c.nome);
                              setEditando({ id: c.id, modo: "nome" });
                            }}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                        </span>
                        <span className={`block text-xs ${c.erro ? "text-erro" : "text-tinta-3"}`}>
                          {c.erro || (
                            <>
                              <span className="num">{c.chave}</span>
                              {` · ${c.canais} canal(is) · ${ligados} na Esteira`}
                            </>
                          )}
                        </span>
                      </>
                    )}
                  </span>
                  {!(emEdicao && editando.modo === "nome") && (
                    <span className="flex gap-2">
                      <button type="button" className={c.erro ? botaoForte : botao} onClick={() => setEditando(emEdicao ? null : { id: c.id, modo: "chave" })}>
                        Trocar chave
                      </button>
                      {removendo === c.id ? (
                        <>
                          <button
                            type="button"
                            className={`${botao} border-erro/40 text-erro hover:bg-erro-suave`}
                            disabled={!!ocupado}
                            onClick={async () => {
                              await acao("remover_conta", { conta_id: c.id }, `${c.nome} desconectada. Os canais dela saíram da Esteira.`);
                              setRemovendo("");
                            }}
                          >
                            Confirmar
                          </button>
                          <button type="button" className={botao} onClick={() => setRemovendo("")}>
                            Não
                          </button>
                        </>
                      ) : (
                        <button type="button" className={`${botao} w-9 px-0`} aria-label={`Desconectar ${c.nome}`} title="Desconectar" onClick={() => setRemovendo(c.id)}>
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </span>
                  )}
                </div>
                {removendo === c.id && ligados > 0 && (
                  <p className="mt-2 pl-14 text-xs text-erro">{`Os ${ligados} canal(is) dela na Esteira vão sair junto.`}</p>
                )}
                {emEdicao && editando.modo === "chave" && (
                  <div className="mt-3 pl-14">
                    <FormChave acao={acao} ocupado={ocupado} contaId={c.id} rotuloBotao="Salvar chave" aoTerminar={() => setEditando(null)} />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        <div className="border-t border-linha bg-rebaixo/40 px-5 py-4">
          {somando ? (
            <FormChave acao={acao} ocupado={ocupado} aoTerminar={() => setSomando(false)} rotuloBotao="Somar conta" />
          ) : (
            <button type="button" className={botao} onClick={() => setSomando(true)}>
              <Plus className="h-3.5 w-3.5" /> Somar outra conta do Buffer
            </button>
          )}
        </div>
      </div>

      <aside className="space-y-3 text-sm leading-relaxed text-tinta-2">
        <h3 className="text-[13px] font-semibold text-tinta">Por que mais de uma conta?</h3>
        <p>
          A conta grátis do Buffer liga 3 redes. Para mais perfis, crie outra conta grátis com outro e-mail, conecte as redes nela e some aqui. O pega junta os
          canais de todas numa lista só.
        </p>
        <p className="text-xs text-tinta-3">
          Cada conta tem os próprios limites do Buffer (cerca de 30 posts por dia em cada canal). A chave fica só no seu computador, e a tela mostra apenas o final
          dela.
        </p>
      </aside>
    </div>
  );
}
