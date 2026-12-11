#!/bin/sh

set -eu

repo_dir=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$repo_dir"

if ! command -v docker >/dev/null 2>&1; then
  echo "错误：服务器未安装 Docker。" >&2
  exit 1
fi

if [ ! -f server/.env ]; then
  echo "错误：缺少 server/.env，请先从 server/.env.example 创建并填写生产配置。" >&2
  exit 1
fi

required_env='SMS_REQUIRED DATABASE_URL JWT_SECRET CORS_ORIGIN ADMIN_TOKEN ADMIN_ENCRYPTION_KEY ALIBABA_CLOUD_ACCESS_KEY_ID ALIBABA_CLOUD_ACCESS_KEY_SECRET ALIBABA_CLOUD_SMS_SIGN_NAME ALIBABA_CLOUD_SMS_TEMPLATE_CODE'
missing_env=''
for name in $required_env; do
  value=$(awk -F= -v key="$name" '$1 == key {sub(/^[^=]*=/, ""); print; exit}' server/.env)
  case "$value" in
    ''|replace-with-*|'<'*'>') missing_env="$missing_env $name" ;;
  esac
done
sms_required=$(awk -F= '$1 == "SMS_REQUIRED" {sub(/^[^=]*=/, ""); print; exit}' server/.env)
if [ "$sms_required" != "true" ]; then
  missing_env="$missing_env SMS_REQUIRED(true)"
fi
if [ -n "$missing_env" ]; then
  echo "错误：server/.env 缺少必填生产配置:$missing_env" >&2
  exit 1
fi

APP_RELEASE=${APP_RELEASE:-$(git rev-parse --short HEAD 2>/dev/null || echo unknown)}
export APP_RELEASE

docker compose -f deploy/docker-compose.prod.yml up -d --build --remove-orphans
docker compose -f deploy/docker-compose.prod.yml ps

health_url=${HEALTH_URL:-http://127.0.0.1:8080/api/ready}
attempt=1
while [ "$attempt" -le 20 ]; do
  health_response=$(curl -fsS "$health_url" 2>/dev/null || true)
  if printf '%s' "$health_response" | grep -q '"status":"ready"'; then
    echo "发布成功：release=$APP_RELEASE"
    printf '%s\n' "$health_response"
    exit 0
  fi
  attempt=$((attempt + 1))
  sleep 2
done

echo "错误：服务未在预期时间内通过健康检查。" >&2
docker compose -f deploy/docker-compose.prod.yml logs --tail=200 server >&2
exit 1
