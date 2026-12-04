import type { ReactNode } from "react";

interface PageHeaderProps {
  /** Mantidos para as telas antigas: o nome da tela agora fica na barra do topo. */
  sobrelinha?: string;
  titulo?: string;
  subtitulo: string;
  acoes?: ReactNode;
}

/** Abertura da tela (no jeito do Garimpo): so o que ela faz e as acoes. O titulo esta na barra do topo. */
export function PageHeader({ subtitulo, acoes }: PageHeaderProps) {
  return (
    <header className="mb-7 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
      <p className="max-w-[72ch] text-[15px] leading-relaxed text-tinta-2">{subtitulo}</p>
      {acoes && <div className="flex flex-wrap items-center gap-2">{acoes}</div>}
    </header>
  );
}
