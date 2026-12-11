# 阿里云部署说明

## 首次配置

在服务器项目目录执行：

```bash
cp server/.env.example server/.env
```

编辑 `server/.env`，至少填写真实的数据库、安全密钥、AI 和阿里云短信配置。短信凭据建议使用只授予 `dysms:SendSms` 权限的 RAM 用户，不要使用主账号 AccessKey：

```dotenv
APP_RELEASE=<git-commit>
SMS_REQUIRED=true
ALIBABA_CLOUD_ACCESS_KEY_ID=<ram-access-key-id>
ALIBABA_CLOUD_ACCESS_KEY_SECRET=<ram-access-key-secret>
ALIBABA_CLOUD_SMS_SIGN_NAME=<已审核通过的短信签名>
ALIBABA_CLOUD_SMS_TEMPLATE_CODE=<已审核通过的验证码模板编号>
ALIBABA_CLOUD_SMS_ENDPOINT=dysmsapi.aliyuncs.com
AI_DEFAULT_MODEL=gpt-5.6-sol
AI_OCR_MODEL=gpt-6-astra
AI_OCR_FALLBACK_MODELS=gpt-4o
AI_FALLBACK_MODELS=gpt-5.5,gpt-4o
AI_RESUME_TIMEOUT_MS=300000
```

不要提交 `server/.env`。生产环境保持 `SMS_REQUIRED=true`；仅本地开发在不测试短信时可以设为 `false`。`AI_OCR_MODEL` 和 `AI_OCR_FALLBACK_MODELS` 必须只配置确认支持图片输入的视觉模型；普通文本模型不要放入 OCR 回退列表。

本地开发可使用仓库根目录的 `docker-compose.yml` 启动自带 PostgreSQL。生产部署不自动创建数据库，必须通过 `DATABASE_URL` 显式连接已备份、受监控的生产 PostgreSQL。发布脚本会在构建前检查数据库、安全密钥和短信变量是否存在，并使用 `/api/ready` 验证数据库连接、AI 密钥和短信配置状态。`/api/health` 仅表示 API 进程存活。实时网关连通性可在后端容器运行 `npm run doctor` 检查。

## 构建发布

从仓库根目录执行一键发布脚本：

```bash
./deploy/release.sh
```

Web 镜像同时包含 Nginx 配置，并将 `/api/` 转发到后端容器。后端启动时会自动应用
`database/schema.sql`。脚本会使用当前 Git commit 作为发布编号，并等待就绪接口确认数据库可连接且 AI、短信均已配置；验证不通过时会打印后端日志并返回失败。

生产 Compose 仅将 Web 容器发布到服务器本机的 `127.0.0.1:8080`，避免与宝塔 Nginx
占用的 80/443 端口冲突。在宝塔站点中将域名反向代理到 `http://127.0.0.1:8080`，
公网流量和 HTTPS 证书继续由宝塔 Nginx 处理。API 仅信任回环和私有网段代理提供的客户端 IP，请勿将后端容器端口直接暴露到公网。多页 PDF 的视觉识别可能持续数分钟，宝塔外层反向代理也必须将 `proxy_read_timeout` 和 `proxy_send_timeout` 设置为至少 `330s`，并将请求体上限设置为至少 `8m`。

## 发布验收

```bash
curl -fsS https://www.qiuzhijianli.xyz/api/ready
```

返回结果中必须满足（数据库可连接，AI 密钥和短信变量已配置；不代表外部供应商可达）：

```json
{
  "status": "ready",
  "database": { "ready": true },
  "ai": { "configured": true },
  "sms": { "configured": true }
}
```

模型和发布编号可另外通过 `/api/health` 查看。`/api/ready` 不调用 AI 供应商，不能用它证明真实模型请求已通过。

查看后端日志：

```bash
docker compose -f deploy/docker-compose.prod.yml logs --tail=200 server
```
