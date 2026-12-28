"use client";

import { Mic, Pause, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { mmss } from "./gravador";

/** Player de nota de voz no jeito do WhatsApp: play, barrinha, duração. */
export function PlayerAudio({ src, nossa }: { src: string; nossa: boolean }) {
  const ref = useRef<HTMLAudioElement>(null);
  const [tocando, setTocando] = useState(false);
  const [pos, setPos] = useState(0);
  const [dur, setDur] = useState(0);
  const [erro, setErro] = useState(false);
  const [vel, setVel] = useState(1);

  useEffect(() => {
    const a = ref.current;
    if (!a) return;
    const t = () => setPos(a.currentTime);
    const d = () => {
      // ogg às vezes chega com duração Infinity: força o navegador a medir.
      if (a.duration === Infinity) {
        a.currentTime = 1e9;
        a.ondurationchange = () => {
          a.ondurationchange = null;
          a.currentTime = 0;
          setDur(a.duration);
        };
      } else setDur(a.duration);
    };
    const fim = () => {
      setTocando(false);
      setPos(0);
    };
    a.addEventListener("timeupdate", t);
    a.addEventListener("loadedmetadata", d);
    // Metadados já carregados antes do efeito (cache): mede agora.
    if (a.readyState >= 1) d();
    a.addEventListener("ended", fim);
    a.addEventListener("error", () => setErro(true));
    return () => {
      a.removeEventListener("timeupdate", t);
      a.removeEventListener("loadedmetadata", d);
      a.removeEventListener("ended", fim);
    };
  }, []);

  const alternar = () => {
    const a = ref.current;
    if (!a) return;
    if (a.paused) void a.play().then(() => setTocando(true)).catch(() => setErro(true));
    else {
      a.pause();
      setTocando(false);
    }
  };
  const pct = dur > 0 ? Math.min(100, (pos / dur) * 100) : 0;

  return (
    <div className="flex w-[min(260px,62vw)] items-center gap-2.5 px-1 py-1">
      <audio ref={ref} src={src} preload="metadata" />
      <button type="button" onClick={alternar} disabled={erro} aria-label={tocando ? "Pausar áudio" : "Ouvir áudio"} className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-[var(--wa-selo-texto)] transition-transform active:scale-95 disabled:opacity-40">
        {tocando ? <Pause className="h-5 w-5 fill-current" /> : <Play className="h-5 w-5 translate-x-px fill-current" />}
      </button>
      <div className="min-w-0 flex-1">
        <div
          className="relative h-1 cursor-pointer rounded-full bg-[var(--wa-borda)]"
          onClick={(e) => {
            const a = ref.current;
            if (!a || !dur) return;
            const r = e.currentTarget.getBoundingClientRect();
            a.currentTime = ((e.clientX - r.left) / r.width) * dur;
          }}
        >
          <div className={`absolute inset-y-0 left-0 rounded-full ${nossa ? "bg-[var(--wa-check)]" : "bg-[var(--wa-ok)]"}`} style={{ width: `${pct}%` }} />
          <div className={`absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full ${nossa ? "bg-[var(--wa-check)]" : "bg-[var(--wa-ok)]"}`} style={{ left: `${pct}%` }} />
        </div>
        <p className="num mt-1.5 flex justify-between text-[13px] text-[var(--wa-meta)]">
          <span>{erro ? "arquivo indisponível" : mmss(Number.isFinite(dur) ? Math.floor(tocando || pos ? pos : dur) : 0)}</span>
          <button
            type="button"
            className="rounded px-1 font-semibold hover:bg-black/5"
            onClick={() => {
              const n = vel === 1 ? 1.5 : vel === 1.5 ? 2 : 1;
              setVel(n);
              if (ref.current) ref.current.playbackRate = n;
            }}
          >
            {vel}×
          </button>
        </p>
      </div>
      <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${nossa ? "bg-[var(--wa-ok)]/15 text-[var(--wa-ok)]" : "bg-[var(--wa-borda)]/40 text-[var(--wa-selo-texto)]"}`}>
        <Mic className="h-4 w-4" />
      </span>
    </div>
  );
}
