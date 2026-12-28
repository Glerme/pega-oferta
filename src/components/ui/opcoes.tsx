/** Escolhas soltas lado a lado, que ligam e desligam no clique. */
export function Opcoes({ rotulo, opcoes, ligada, trocar }: { rotulo: string; opcoes: Array<{ id: string; nome: string }>; ligada: (id: string) => boolean; trocar: (id: string) => void }) {
  return (
    <div role="group" aria-label={rotulo} className="opcoes">
      {opcoes.map((o) => (
        <button key={o.id} type="button" aria-pressed={ligada(o.id)} onClick={() => trocar(o.id)}>
          {o.nome}
        </button>
      ))}
    </div>
  );
}
