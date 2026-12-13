# X-Data

全球宏观周期与金融数据看板 (by [XeraFun](https://github.com/xerafun))，基于 [FastAPI](https://fastapi.tiangolo.com/) 与 [AKShare](https://github.com/akfamily/akshare) 构建。

- **线上访问**：[https://data.xerafun.com](https://data.xerafun.com)

> 本项目仅供技术交流与学习研究使用，不构成任何投资建议。

---

## 核心功能

- **Global 全球宏观**：宏观财经日历、全球流动性与 TIPS 实际利率、亚洲与欧美股债及存款/政策利率
- **Holdings 13F 持仓**：美股顶级机构季度持仓追踪、共识重仓与 XeraFun 策略组合对标
- **Chart 指数估值**：全球主要股指多周期走势对比与 PE/PB 历史分位温度计
- **AI 产业周期**：算力、光模块、数据中心、云巨头与软件应用六层产业链监控
- **Gold 贵金属与大宗**：现货/期货行情、技术热度、金银比、FOMC 点阵图、10Y 美债/DXY/CPI 联动与央行/ETF 持仓
- **QDII 境外基金**：主动型/纳斯达克/标普分类透视、实时估值折溢价、限购状态与重仓拆解

---

## 架构

```mermaid
graph TD
    Client["用户端 (Web / 移动端)"] -->|"HTTPS (data.xerafun.com)"| Nginx["Nginx 网关反向代理"]
    Nginx -->|"转发至 :8080"| App["FastAPI + 原生 Web UI"]

    App --> Services["业务分析模块"]
    Scheduler["后台调度任务"] -->|"定时预热"| Services

    Services <--> Redis["Redis 内存热缓存"]
    Services <--> LocalCache["进程内缓存兜底"]
    Services <--> Snapshot["快照持久化层"]
    Snapshot --> Postgres["PostgreSQL 数据库"]
    Snapshot --> LocalJSON["本地 JSON 容灾备份"]

    Services -->|"直连请求"| Sources["公开行情与金融数据源"]
    Services -->|"边缘多链路分流"| Worker["边缘中继代理 (x-worker)"] --> FundSources["跨境与多市场金融数据源"]
```

---

## 本地开发

```bash
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env.local
```

`.env.local` 示例：

```env
REDIS_URL="redis://:password@127.0.0.1:6379/0"
DATABASE_URL="postgres://postgres:password@127.0.0.1:5432/xdata"
DEPLOY_SSH_ALIAS="remote-server"

# 本地 Docker Compose 专用
REDIS_PASSWORD="password"
POSTGRES_PASSWORD="password"
POSTGRES_DB="xdata"

# 可选：Cloudflare Worker 边缘中继 (https://github.com/xerafun/x-worker)
CF_WORKER_PROXY_URL="https://your-worker-proxy.domain"
CF_WORKER_SECRET_KEY="your-secret-key"
```

启动服务：

```bash
python server.py
# 或使用 Docker
docker compose --env-file .env.local up -d --build
```

- 仪表盘：`http://localhost:8080/`
- API 文档：`http://localhost:8080/docs`（默认关闭，需设 `DOCS_ENABLED=true`）

---

## 部署与配套

- **容器化部署**：支持 ARM64 / AMD64 多阶段 Docker 构建与多节点滚动发布
- **配套中继**：[x-worker](https://github.com/xerafun/x-worker)（Cloudflare Workers 跨境数据源代理）

---

## 免责声明与协议

- **免责声明**：所有数据均来自公开渠道，仅供技术研究与学习交流，不构成任何投资建议。
- **开源协议**：[MIT License](LICENSE)
