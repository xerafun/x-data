# X-Data

全球宏观周期与金融数据看板 (by [XeraFun](https://github.com/xerafun))，基于 [FastAPI](https://fastapi.tiangolo.com/) 与 [AKShare](https://github.com/akfamily/akshare) 构建。

- **线上访问**：[https://data.xerafun.com](https://data.xerafun.com)

> 本项目仅供技术交流与学习研究使用，不构成任何投资建议。

---

## 核心功能

- **Global 全球宏观**：全球宏观流动性与大类资产资金风向（10Y TIPS 实际利率、美联储净流动性、跨资产轮动）、亚洲市场（A股指数与情绪、LPR、中国国有大行存款挂牌利率、国债收益率曲线）、欧美市场（标普/纳指/道指/欧股、自研恐慌贪婪指数、美联储 FOMC 联邦基金目标区间、美债收益率曲线）
- **Holdings 顶级机构与舵手 13F 持仓**：追踪 SEC 13F 法定申报（巴菲特、段永平、阿克曼、木头姐、伯里等），支持 XeraFun 自定策略组合参与顶级舵手收益对比、机构重仓共识挖掘与穿透明细
- **Chart 周期图表与指数估值**：全球大类资产与核心股指多周期走势对比、主要指数 PE/PB 估值分位点温度计
- **AI 产业周期**：六层 AI 产业链热力与估值联动（算力芯片/架构、存储与代工、数据中心基建、云巨头、软件与 Agent 应用、A股 AI 核心龙头）
- **Gold 贵金属与大宗**：现货与期货价格对照、黄金技术热度与超买超卖信号、金银比价追踪、美联储 FOMC 利率预测点阵图（含各年委员分布与上次会议中位数对比）、10Y 美债 / 美元指数与黄金联动（含美国 CPI 同比与实际利率 `10Y - CPI` 节点对照）、中国央行黄金储备与 SPDR 黄金 ETF 持仓追踪
- **QDII 境外基金透视**：支持主动型 / 纳斯达克 / 标普分类筛选、实时估值与折溢价测算、限购状态追踪与季报重仓持仓拆解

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

- **四级高可用容灾**：Redis 内存热缓存（<5ms）➔ 进程内 LocalCache 兜底 ➔ 容器本地 JSON 快照优先秒开 ➔ PostgreSQL 非阻塞异步持久化（`DataSnapshot`）。
- **多源兜底与代理熔断**：支持新浪 / Yahoo Finance / 美联储与央行官方源等多级平滑回退；通过配套开源项目 [x-worker](https://github.com/xerafun/x-worker)（基于 Cloudflare Workers）进行边缘分流加速，并内置按域名熔断机制与 30 分钟冷却保护，避免异常上游持续超时或重试刷屏。

---

## 本地开发

### 依赖安装

```bash
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

### 环境变量 (`.env.local`)

首次使用可从示例复制后填写：

```bash
cp .env.example .env.local
```

```env
REDIS_URL="redis://:password@127.0.0.1:6379/0"
DATABASE_URL="postgres://postgres:password@127.0.0.1:5432/xdata"
DEPLOY_SSH_ALIAS="remote-server"

# 本地 Docker Compose 专用环境变量（配置独立运行的 PostgreSQL/Redis 容器）
REDIS_PASSWORD="password"
POSTGRES_PASSWORD="password"
POSTGRES_DB="xdata"

# Cloudflare Worker 边缘中继代理配置 (对应配套开源项目: https://github.com/xerafun/x-worker)
CF_WORKER_PROXY_URL="https://your-worker-proxy.domain"
CF_WORKER_SECRET_KEY="your-secret-key"
```

### 运行

```bash
python server.py

# 或使用 Docker
docker compose --env-file .env.local up -d --build
```

Compose 会启动独立的 Redis 和 PostgreSQL 容器，应用通过容器网络连接它们；不会把 `.env.local` 中供本机 Python 使用的 `DATABASE_URL`（通常指向本机 SSH 隧道）传给容器。Worker 配置会从该文件传入应用容器。若不需要 Worker，可留空对应变量。以上密码仅为本地开发示例，不应复用于生产环境。

- 仪表盘：`http://localhost:8080/`
- API 文档：`http://localhost:8080/docs`（生产环境默认关闭，通过 `DOCS_ENABLED=true` 按需开启）

---

## 部署与生产运维

本项目专注于业务逻辑与容器化交付。支持容器化跨平台多节点部署：
- **容器构建**：标准 Docker 多阶段构建，支持 ARM64 / AMD64 双架构。
- **自动化发布**：通过专用运维流水线执行容器滚动更新、配置热重载与在线健康检查。
- **线上访问**：[https://data.xerafun.com](https://data.xerafun.com)

---

## 配套组件

- **[x-worker](https://github.com/xerafun/x-worker)**：基于 Cloudflare Workers 的高性能 HTTP API 代理中继服务。专为境外云服务器请求国内金融数据源设计，具备访问密钥鉴权、CORS 预检与受信域名白名单防护，与 X-Data 无缝协同，彻底消除海外节点的网络丢包与假死风险。

---

## 免责声明与开源协议

- **免责声明**：本项目展示的所有金融市场行情、指数估值、基金持仓及量化数据均来源于公开合法信息渠道，仅供技术研究与学习交流参考，不构成任何形式的投资建议或买卖依据。作者不对任何因依赖本项目信息而导致的投资决策或直接/间接损失承担责任。市场有风险，投资需谨慎。
- **开源协议**：本项目基于 [MIT License](LICENSE) 协议发布。
