// Tudo que roda sozinho passa por aqui. Cada tarefa tem prazo: se uma prende, ela e largada e a proxima volta comeca do zero,
// sem segurar as outras. Quem cai aparece em Para arrumar.

interface Relogio {
  nome: string;
  desde: number;
  vez: number;
  falhas: number;
  erro: string;
}

const g = globalThis as typeof globalThis & { __pegaRelogios?: Map<string, Relogio> };
const todos = (g.__pegaRelogios ??= new Map());

/** Uma volta por vez. `prazo` e bem mais que a volta normal: passou dele, travou. */
export function ligarRelogio(nome: string, cada: number, prazo: number, tarefa: () => Promise<unknown>) {
  if (todos.has(nome)) return;
  const r: Relogio = { nome, desde: 0, vez: 0, falhas: 0, erro: "" };
  todos.set(nome, r);
  const falhou = (erro: string) => {
    r.falhas++;
    r.erro = erro;
    r.desde = 0;
    // A mesma falha a cada volta encheria o registro
    if (r.falhas === 1 || r.falhas % 50 === 0) console.error(`[${nome}] ${erro}${r.falhas > 1 ? ` (${r.falhas} seguidas)` : ""}`);
  };
  setInterval(() => {
    if (r.desde && Date.now() - r.desde < prazo) return;
    if (r.desde) falhou(`passou de ${Math.round(prazo / 1000)}s e foi largada`);
    const vez = ++r.vez;
    r.desde = Date.now();
    // Dentro de then: erro na hora e erro depois caem no mesmo lugar
    Promise.resolve()
      .then(tarefa)
      .then(
        () => {
          if (r.vez !== vez) return;
          r.desde = 0;
          r.falhas = 0;
          r.erro = "";
        },
        (e) => {
          if (r.vez === vez) falhou(e instanceof Error ? e.message : String(e));
        }
      );
  }, cada);
}

/** Tarefas que falharam 3 voltas seguidas ou mais. */
export const relogiosParados = () => [...todos.values()].filter((r) => r.falhas >= 3).map(({ nome, erro }) => ({ nome, erro }));
