/**
 * So para os testes: deixa o node importar os .tsx do projeto (transpila com o typescript)
 * e resolve "@/..." e imports sem extensao como o Next faz.
 */
import fs from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";

const SRC = new URL("../src/", import.meta.url);

function existe(url) {
  try {
    return fs.statSync(fileURLToPath(url)).isFile();
  } catch {
    return false;
  }
}

export function resolve(especificador, contexto, proximo) {
  const doProjeto = especificador.startsWith("@/") || (especificador.startsWith(".") && contexto.parentURL?.includes("/src/"));
  if (doProjeto && !/\.(ts|tsx|mjs|js|json)$/.test(especificador)) {
    const base = especificador.startsWith("@/") ? new URL(especificador.slice(2), SRC) : new URL(especificador, contexto.parentURL);
    for (const ext of [".ts", ".tsx"]) {
      const url = new URL(base.href + ext);
      if (existe(url)) return { url: url.href, shortCircuit: true };
    }
  }
  // O pacote next nao tem "exports": no ESM puro "next/og" precisa do .js
  if (/^next\/[\w/-]+$/.test(especificador) && !contexto.parentURL?.includes("/node_modules/")) return proximo(`${especificador}.js`, contexto);
  return proximo(especificador, contexto);
}

export function load(url, contexto, proximo) {
  if (url.endsWith(".tsx")) {
    const fonte = fs.readFileSync(fileURLToPath(url), "utf8");
    const { outputText } = ts.transpileModule(fonte, {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
      fileName: fileURLToPath(url),
    });
    return { format: "module", source: outputText, shortCircuit: true };
  }
  return proximo(url, contexto);
}

/** registerHooks (sincrono) onde existe; register no node mais antigo que o projeto ainda aceita. */
export async function registrar() {
  const m = await import("node:module");
  if (m.registerHooks) m.registerHooks({ resolve, load });
  else m.register(import.meta.url, pathToFileURL("./"));
}
