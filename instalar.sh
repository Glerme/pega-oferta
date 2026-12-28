#!/usr/bin/env bash
set -euo pipefail

echo ""
echo "========================================================="
echo "   PEGA-OFERTA | Ofertas com controle total"
echo "   Projeto aberto (MIT) · Grátis para sempre"
echo "========================================================="
echo ""

if ! command -v node >/dev/null 2>&1; then
  echo "[ERRO] Node.js não encontrado. Instale o Node.js 22.19+ em https://nodejs.org"
  exit 1
fi

NODE_VER=$(node -v | sed 's/^v//')
NODE_MAJOR=$(echo "$NODE_VER" | cut -d. -f1)
NODE_MINOR=$(echo "$NODE_VER" | cut -d. -f2)
if [ "$NODE_MAJOR" -lt 22 ] || { [ "$NODE_MAJOR" -eq 22 ] && [ "$NODE_MINOR" -lt 19 ]; }; then
  echo "[ERRO] Node.js v$NODE_VER detectado. É necessário Node.js 22.19 ou superior."
  exit 1
fi

echo "[1/4] Instalando dependências do painel..."
npm install

echo ""
echo "[2/4] Instalando motor do WhatsApp (Multi-Instância QR)..."
(cd servicos/whatsapp && npm install)

echo ""
echo "[3/4] Preparando o painel (um ou dois minutos, só na primeira vez)..."
npm run build

echo ""
echo "[4/4] Subindo Pega Oferta (Painel + WhatsApp)..."
echo "Abra http://localhost:3000/instalar no navegador."
echo ""

(sleep 4 && (open "http://localhost:3000/instalar" 2>/dev/null || xdg-open "http://localhost:3000/instalar" 2>/dev/null || true)) &
npm run tudo