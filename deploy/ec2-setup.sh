#!/usr/bin/env bash
# Single-instance Ubuntu EC2 setup for MediBridge AI (FastAPI + built React SPA behind Nginx).
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APP_USER="$(id -un)"

echo "==> Installing OS packages (git, curl, nginx)..."
sudo apt-get update -y
sudo apt-get install -y curl ca-certificates git nginx

if ! command -v node >/dev/null 2>&1 || [ "$(node -v | sed 's/v\([0-9]*\).*/\1/')" -lt 20 ]; then
  echo "==> Installing Node.js 22 LTS..."
  curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
  sudo apt-get install -y nodejs
fi

if ! command -v uv >/dev/null 2>&1; then
  echo "==> Installing uv..."
  curl -LsSf https://astral.sh/uv/install.sh | sh
fi
export PATH="$HOME/.local/bin:$PATH"

if [ ! -f "$APP_DIR/backend/.env" ]; then
  cp "$APP_DIR/backend/.env.example" "$APP_DIR/backend/.env"
  echo "WARNING: Created $APP_DIR/backend/.env from .env.example."
  echo "         Add HINDSIGHT_API_KEY, GROQ_API_KEY, DATABASE_URL, and set ALLOWED_HOSTS=* (or EC2 IP/DNS)."
fi

echo "==> Setting up Python 3.11 virtualenv and backend dependencies..."
uv python install 3.11
uv venv "$APP_DIR/.venv" --python 3.11 --allow-existing
uv pip install --python "$APP_DIR/.venv/bin/python" -r "$APP_DIR/backend/requirements.txt"

echo "==> Building frontend production bundle..."
npm ci --prefix "$APP_DIR/frontend"
npm run build --prefix "$APP_DIR/frontend"

echo "==> Installing systemd service (medibridge.service)..."
sudo tee /etc/systemd/system/medibridge.service >/dev/null <<EOF
[Unit]
Description=MediBridge AI FastAPI + React App
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=$APP_USER
WorkingDirectory=$APP_DIR
ExecStart=$APP_DIR/.venv/bin/uvicorn backend.app:app --host 127.0.0.1 --port 8766
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
EOF

echo "==> Configuring Nginx reverse proxy on port 80..."
sudo tee /etc/nginx/sites-available/medibridge >/dev/null <<'EOF'
server {
    listen 80 default_server;
    listen [::]:80 default_server;
    server_name _;

    client_max_body_size 5m;

    location / {
        proxy_pass http://127.0.0.1:8766;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 120s;
        proxy_send_timeout 120s;
    }
}
EOF

sudo rm -f /etc/nginx/sites-enabled/default
sudo ln -sf /etc/nginx/sites-available/medibridge /etc/nginx/sites-enabled/medibridge
sudo nginx -t

sudo systemctl daemon-reload
sudo systemctl enable --now medibridge
sudo systemctl restart medibridge
sudo systemctl enable --now nginx
sudo systemctl restart nginx

echo ""
echo "==> MediBridge AI is running behind Nginx on port 80."
echo "    Health check: curl -s http://127.0.0.1/api/health"
echo "    Config check: curl -s http://127.0.0.1/api/config"
