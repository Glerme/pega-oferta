"use client";

import { useEffect, useState } from "react";
import { ImagePlus } from "lucide-react";

export function IdentidadeMarca() {
  const [arroba, setArroba] = useState("@pegaoferta");
  const [logoUrl, setLogoUrl] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [recado, setRecado] = useState("");

  useEffect(() => {
    fetch("/api/config")
      .then((r) => r.json())
      .then((d: { config?: { arroba_marca?: string; logo_data_url?: string } }) => {
        if (d.config?.arroba_marca) setArroba(d.config.arroba_marca);
        if (d.config?.logo_data_url) setLogoUrl(d.config.logo_data_url);
      })
      .catch(() => {});
  }, []);

  function aoEscolherArquivo(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 800_000) {
      setRecado("Escolha uma imagem com menos de 800 KB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") setLogoUrl(reader.result);
    };
    reader.readAsDataURL(file);
  }

  async function salvar() {
    setSalvando(true);
    setRecado("");
    try {
      const res = await fetch("/api/config", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ arroba_marca: arroba.trim() || "@pegaoferta", logo_data_url: logoUrl }),
      });
      setRecado(res.ok ? "Salvo." : "Não consegui salvar.");
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="formu">
      <div className="produto">
        <span className="foto">{logoUrl && <img src={logoUrl} alt="Sua logo" />}</span>
        <div className="botoes">
          <label className="fn-bot cursor-pointer">
            <span className="flex items-center gap-2">
              <ImagePlus className="h-4 w-4" /> {logoUrl ? "Trocar logo" : "Escolher logo"}
            </span>
            <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" onChange={aoEscolherArquivo} className="sr-only" />
          </label>
          {logoUrl && (
            <button type="button" onClick={() => setLogoUrl("")} className="fn-bot is-perigo">
              Tirar
            </button>
          )}
        </div>
      </div>
      <label>
        Seu @
        <input value={arroba} onChange={(e) => setArroba(e.target.value)} placeholder="@seugrupo" className="campo" />
      </label>
      <button type="button" onClick={salvar} disabled={salvando} className="fn-bot is-forte">
        {salvando ? "Salvando" : "Salvar"}
      </button>
      {recado && (
        <p role="status" className="dica">
          {recado}
        </p>
      )}
    </div>
  );
}
