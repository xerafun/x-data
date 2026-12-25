# X-Data

[English](README.md) | **简体中文**

全球宏观周期与公开金融数据看板 (by [XeraFun](https://github.com/xerafun))，基于 [FastAPI](https://fastapi.tiangolo.com/)、原生 Web UI、[ECharts](https://echarts.apache.org/)、Redis 与 PostgreSQL 构建，聚合多国官方监管/央行及公开市场数据源。

- **线上访问**：[https://data.xerafun.com](https://data.xerafun.com)

> 本项目仅供公开数据可视化与学习研究使用，不构成任何投资建议。

---

## 核心功能

- **Global 全球宏观**：宏观财经日历、全球主要股指对比（含美元强弱联动）、10 年滚动 PE 估值温度计（覆盖纳指 100、标普 500、KRX KOSPI、沪深 300、恒生、恒生科技及中文模式下中证红利/中证消费）、美元基准主要汇率（含近 1 月相对强弱与点击弹窗 5 年日线走势）及 8 大经济体主权利率切换（美/中/欧/日/英/澳/加/韩政策利率、国债收益率与 FOMC 点阵图）
- **13F 公开持仓**：SEC EDGAR 13F-HR 季度公开持仓聚合、共同重仓分布与 5×20% 等权参考模型历史对比（仅作历史研究对照，非投资建议）
- **AI 产业周期**：覆盖 L0 能源电力至 L6 A 股核心标的的 7 层产业链动能监控、资本轮动监测、五维基准对比、泡沫温度计与云巨头 CapEx 晴雨表
- **Gold 贵金属与大宗**：现货/期货行情、技术热度、金银比、10Y 美债/DXY/CPI 联动、中国央行与 SPDR ETF 储备、以及全球官方黄金储备与海外美债持有（TIC）Top 10 对照
- **QDII 境外基金**（中文界面专属）：主动型/纳斯达克/标普分类透视、估值折溢价、限购状态与公开持仓拆解
- **多语言与区域配色**：默认英文（绿涨红跌），顶部导航栏提供可扩展的地球下拉菜单切换语言（切至中文自动切换为红涨绿跌并显示 `QDII`）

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

    Services -->|"按需低频拉取"| Sources["公开行情与监管数据源"]
    Services -->|"可选自定义代理"| Proxy["HTTP Forward Proxy"]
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

# 可选：自定义 HTTP 转发代理
CF_WORKER_PROXY_URL="https://your-proxy.example"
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

## 数据权利与合规提示

- **开源协议**：源代码采用 [MIT License](LICENSE) 许可；数据版权归各原始发布机构所有，详见 [NOTICE](NOTICE)。
- **Compliance & Disclaimer**：X-Data is an independent open-source financial data visualization and research project. It does not provide securities investment advisory, brokerage, asset management, or financial product distribution services. All data is provided for informational and educational purposes only. Users should independently verify data accuracy and make their own decisions.
- **权利问询 / 数据反馈**：`hi@xerafun.com`
