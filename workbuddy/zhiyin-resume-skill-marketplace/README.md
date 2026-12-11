# 职引简历优化 WorkBuddy 技能市场

这是可直接添加到 WorkBuddy 的本地技能市场分发包，内含“职引简历优化”技能及职引简历 MCP 连接配置。

## 安装

1. 保留下载的分发 ZIP，无需解压。
2. 在终端执行以下命令，将 `<分发 ZIP 绝对路径>` 替换为下载文件的实际绝对路径：

   ```bash
   WORKBUDDY_HOME="${HOME}/.workbuddy"
   WORKBUDDY_CLI="/Applications/WorkBuddy.app/Contents/Resources/app.asar.unpacked/cli/dist/codebuddy-lite-wb.mjs"

   CODEBUDDY_CONFIG_DIR="$WORKBUDDY_HOME" \
   WORKBUDDY_CONFIG_DIR="$WORKBUDDY_HOME" \
   WORKBUDDY_DATA_FOLDER_NAME=".workbuddy" \
     node "$WORKBUDDY_CLI" plugin marketplace add "<分发 ZIP 绝对路径>"

   CODEBUDDY_CONFIG_DIR="$WORKBUDDY_HOME" \
   WORKBUDDY_CONFIG_DIR="$WORKBUDDY_HOME" \
   WORKBUDDY_DATA_FOLDER_NAME=".workbuddy" \
     node "$WORKBUDDY_CLI" plugin install \
       zhiyin-resume-optimizer@zhiyin-resume-skills
   ```

   以上环境变量用于确保插件写入 WorkBuddy 的 `~/.workbuddy` 配置目录，而不是其他产品的配置目录。

3. 命令显示安装成功后，重启 WorkBuddy。在对话中提出简历优化、历史记录或额度查询请求。
4. 首次调用职引简历工具时，在浏览器授权页登录或注册并确认授权。

需要卸载时，在 WorkBuddy 插件管理中卸载 `zhiyin-resume-optimizer@zhiyin-resume-skills`。

## 使用示例

- “根据这份产品经理 JD 优化我的工作经历。”
- “把项目经历改得更适合前端开发岗位。”
- “查看我最近 5 次简历优化记录。”
- “查看我的职引简历套餐和剩余额度。”

优化写入会消耗职引简历账号额度。技能会在每次写入前确认本次材料的 AI 处理和保存同意；历史和额度查询不会消耗优化额度。

## 账号连接与权限

MCP 地址：`https://www.qiuzhijianli.xyz/api/mcp`

连接采用 OAuth 2.0 Authorization Code + PKCE S256。密码只在职引简历网站输入，不应在 WorkBuddy 对话中提供。用户可在职引简历个人中心撤销连接。

| 权限 | 用途 |
| --- | --- |
| `openid` | 确认当前登录账号 |
| `profile` | 读取昵称、套餐和额度摘要 |
| `resume.read` | 读取最近优化记录摘要 |
| `resume.write` | 优化简历并保存结果，会消耗账号额度 |

## 包结构

```text
zhiyin-resume-skill-marketplace/
  .codebuddy-plugin/marketplace.json
  README.md
  plugins/zhiyin-resume-optimizer/
    .codebuddy-plugin/plugin.json
    .mcp.json
    README.md
    avatars/skill.png
    skills/zhiyin-resume-optimizer/SKILL.md
```

版本：`1.0.1`
