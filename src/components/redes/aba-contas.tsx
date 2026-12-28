"use client";

import { useState } from "react";
import { type Acao, type Conta, type Estado } from "./comum";

/** Formulario de chave: usado para conectar a primeira conta, somar outra e trocar a chave de uma. */
export function FormChave({ acao, ocupado, conta, botao, aoTerminar }: { acao: Acao; ocupado: string; conta?: Conta; botao: string; aoTerminar?: () => void }) {
  const [nome, setNome] = useState("");
  const [chave, setChave] = useState("");
  return (
    <form
      className="formu"
      onSubmit={async (e) => {
        e.preventDefault();
        const ok = conta ? await acao("trocar_chave", { conta_id: conta.id, chave }, "Chave nova conferida e salva.") : await acao("adicionar_conta", { nome, chave }, "Conta conferida. Os canais dela já estão em Canais.");
        if (!ok) return;
        setChave("");
        setNome("");
        aoTerminar?.();
      }}
    >
      {!conta && (
        <label>
          Nome da conta
          <input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Loja 2" maxLength={40} className="campo" />
        </label>
      )}
      <label>
        Chave da API do Buffer
        <input value={chave} onChange={(e) => setChave(e.target.value)} type="password" autoComplete="off" className="campo" required />
      </label>
      <button type="submit" className="fn-bot is-forte" disabled={!!ocupado}>
        {ocupado === "adicionar_conta" || ocupado === "trocar_chave" ? "Conferindo" : botao}
      </button>
    </form>
  );
}

export function AbaContas({ estado, acao, ocupado }: { estado: Estado; acao: Acao; ocupado: string }) {
  const [mexendo, setMexendo] = useState<{ id: string; modo: "nome" | "chave" | "tirar" } | null>(null);
  const [nome, setNome] = useState("");
  const naEsteira = new Set(estado.destinos.map((d) => d.canal_id));
  const fechar = () => setMexendo(null);

  return (
    <div className="linhas">
      <ul>
        {estado.contas.map((c) => {
          const ligados = estado.canais.filter((x) => x.conta_id === c.id && naEsteira.has(x.id)).length;
          const modo = mexendo?.id === c.id ? mexendo.modo : "";
          return (
            <li key={c.id} className={modo ? "is-alto" : ""}>
              <span className="min-w-0">
                <b className="block truncate">{c.nome}</b>
                <small className={c.erro ? "text-erro" : "num"}>{c.erro || `${c.chave}, ${c.canais === 1 ? "1 canal" : `${c.canais} canais`}, ${ligados} no funil`}</small>
              </span>
              {modo === "nome" ? (
                <form
                  className="lado"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (await acao("renomear_conta", { conta_id: c.id, nome }, "Nome trocado.")) fechar();
                  }}
                >
                  <input value={nome} onChange={(e) => setNome(e.target.value)} maxLength={40} autoFocus className="campo is-inteiro" aria-label="Nome da conta" />
                  <button type="submit" className="fn-bot is-forte" disabled={!!ocupado}>
                    Salvar
                  </button>
                  <button type="button" className="fn-bot" onClick={fechar}>
                    Cancelar
                  </button>
                </form>
              ) : modo === "chave" ? (
                <>
                  <FormChave acao={acao} ocupado={ocupado} conta={c} botao="Salvar chave" aoTerminar={fechar} />
                  <button type="button" className="fn-bot mx-auto" onClick={fechar}>
                    Cancelar
                  </button>
                </>
              ) : modo === "tirar" ? (
                <div className="text-center">
                  <p>{ligados ? `Tirar esta conta? ${ligados === 1 ? "O canal dela sai" : `Os ${ligados} canais dela saem`} do funil junto.` : "Tirar esta conta?"}</p>
                  <div className="botoes !mt-3">
                    <button type="button" className="fn-bot" onClick={fechar}>
                      Não
                    </button>
                    <button
                      type="button"
                      className="fn-bot is-perigo"
                      disabled={!!ocupado}
                      onClick={async () => {
                        await acao("remover_conta", { conta_id: c.id }, `${c.nome} desconectada.`);
                        fechar();
                      }}
                    >
                      Tirar
                    </button>
                  </div>
                </div>
              ) : (
                <span className="linhas-fim">
                  <button
                    type="button"
                    onClick={() => {
                      setNome(c.nome);
                      setMexendo({ id: c.id, modo: "nome" });
                    }}
                  >
                    Renomear
                  </button>
                  <button type="button" onClick={() => setMexendo({ id: c.id, modo: "chave" })}>
                    Trocar chave
                  </button>
                  <button type="button" className="is-perigo" onClick={() => setMexendo({ id: c.id, modo: "tirar" })}>
                    Tirar
                  </button>
                </span>
              )}
            </li>
          );
        })}
      </ul>
      <h3>Somar outra conta</h3>
      <p className="dica mt-2 mb-5">A conta grátis do Buffer liga 3 redes. Para mais, crie outra com outro e-mail e some aqui.</p>
      <div className="text-left">
        <FormChave acao={acao} ocupado={ocupado} botao="Somar conta" />
      </div>
    </div>
  );
}
