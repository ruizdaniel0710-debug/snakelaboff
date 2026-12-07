#!/usr/bin/env bash
set -euo pipefail

echo "=== 1. Instalando Docker y Docker Compose ==="
sudo apt-get update -y
sudo apt-get install -y ca-certificates curl gnupg git ufw
if ! command -v docker >/dev/null 2>&1; then
  curl -fsSL https://get.docker.com | sudo sh
  sudo usermod -aG docker "$USER"
fi

echo "=== 2. Abriendo puertos 80 y 443 en UFW / iptables ==="
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT || true
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT || true
sudo netfilter-persistent save || true

echo "=== 3. Preparando carpetas persistentes ==="
mkdir -p data uploads
if [ ! -f .env ]; then
  cp .env.example .env
  echo "IMPORTANTE: Edita .env con tu dominio de GoDaddy y tus claves antes de iniciar."
  exit 0
fi

echo "=== 4. Construyendo y levantando SNAKELAB ==="
sudo docker compose up -d --build
echo "¡Listo! Tu tienda está corriendo."
