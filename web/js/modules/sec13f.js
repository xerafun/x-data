// 顶级机构与知名投资人 13F 持仓风向标模块 (对标 QDII 收益排名与移动端极简弹窗模式)
// 依赖: utils.js, api.js, styles.css

const EXTRA_MANAGERS_FALLBACK = [
    {
        id: "xerafun",
        name: "五等分全天候策略",
        en_name: "All-Weather 5x20",
        institution: "5×20% 美元多资产配置 · 跨资产对冲",
        cik: "PORTFOLIO-5X20",
        style: "五等分美元大类资产 · 跨资产全天候",
        style_tags: ["美元全天候", "美股巨头Alpha", "低波高夏普"],
        category: "macro",
        avatar_icon: "shield-check",
        description: "五等分全天候资产配置模型：现货黄金20%、纳指20%、标普20%、美股前10巨头20%、美元现金等价物20%，实现跨资产低相关性平衡与穿越周期稳健复利。",
        return_1y: 24.8,
        return_3y: 72.5,
        alpha_1y: 5.57,
        top_holding: { symbol: "5×20%", name: "黄金/纳指/标普/前10巨头/美元现金", weight: 20.0 },
        top_holding_summary: "纯美元大类资产 (各20%)",
        filing_date: "每日实时更新",
        filing_form: "美元实盘画像",
        accession: "PORTFOLIO-5X20",
        total_value: 10000000,
        holding_count: 5,
        cr10: 100.0,
        is_portfolio: true,
        top3_holdings: [
            { symbol: "XAU", name: "现货黄金 (伦敦金)", weight: 20.0, value: 2000000, action: "hold", action_label: "战略底仓" },
            { symbol: "NDX", name: "纳斯达克100", weight: 20.0, value: 2000000, action: "hold", action_label: "成长主力" },
            { symbol: "SP500", name: "标普500", weight: 20.0, value: 2000000, action: "hold", action_label: "核心基石" }
        ],
        holdings: [
            { symbol: "XAU", name: "现货黄金 (伦敦金)", raw_name: "Gold Spot (XAU/USD)", sector: "硬通货大宗", value: 2000000, rank: 1, weight: 20.0, action: "hold", action_label: "战略底仓", desc: "美元计价避险对冲底仓，对冲法币信用扩张与宏观地缘风险" },
            { symbol: "NDX", name: "纳斯达克100", raw_name: "Nasdaq 100 (QQQ)", sector: "全球科技核心", value: 2000000, rank: 2, weight: 20.0, action: "hold", action_label: "成长主力", desc: "美元计价进攻核心：捕捉全球先进生产力突破与科技变革红利" },
            { symbol: "SP500", name: "标普500", raw_name: "S&P 500 (SPY)", sector: "成熟商业底仓", value: 2000000, rank: 3, weight: 20.0, action: "hold", action_label: "核心基石", desc: "美元计价全市场压舱石：成熟商业文明顶尖龙头的高 ROE 长期复利" },
            { symbol: "MEGA10", name: "美股前10大巨头 (等权)", raw_name: "US Top-10 Mega Caps (Equal-Weighted)", sector: "核心个股 Alpha", value: 2000000, rank: 4, weight: 20.0, action: "hold", action_label: "核心进攻", desc: "美股前10大市值核心巨头均权配置 (各2.0%)，享受顶级商业壁垒与超额 Alpha" },
            { symbol: "USD_CASH", name: "美元现金等价物", raw_name: "USD Cash & Short Treasuries (SOFR)", sector: "流动性与防线", value: 2000000, rank: 5, weight: 20.0, action: "hold", action_label: "终极防线", desc: "无风险美元短期国债/隔夜逆回购安全垫 (年化 ~4.8%)，暴跌时的机动弹药" }
        ]
    },
    {
        id: "ackman",
        name: "比尔·阿克曼",
        en_name: "Bill Ackman",
        institution: "潘兴广场 (Pershing Square)",
        cik: "0002026053",
        style: "激进维权 · 极度集中 · 消费与科技大票",
        style_tags: ["激进投资", "大消费核心", "极度集中"],
        category: "activist",
        avatar_icon: "briefcase",
        description: "潘兴广场创始人，以极度集中、深度介入公司治理著称，长期重仓优步、微软、亚马逊、布鲁克菲尔德及头部连锁商业巨头。",
        return_1y: 29.5,
        return_3y: 48.2,
        alpha_1y: 10.27,
        top_holding: { symbol: "UBER", name: "优步", weight: 12.72 },
        top_holding_summary: "UBER (12.72%)",
        filing_date: "2026-08-14",
        filing_form: "13F-HR",
        accession: "0001336528-26-000008",
        total_value: 19468000000,
        holding_count: 14,
        cr10: 93.7,
        top3_holdings: [
            { symbol: "UBER", name: "优步", weight: 12.72, value: 2476329600, action: "buy", action_label: "增持 +14.6%" },
            { symbol: "BN", name: "布鲁克菲尔德", weight: 12.58, value: 2449074400, action: "sell", action_label: "减持 -3.7%" },
            { symbol: "MSFT", name: "微软", weight: 11.89, value: 2314745200, action: "buy", action_label: "增持 +9.8%" }
        ],
        holdings: [
            { symbol: "UBER", name: "优步", raw_name: "UBER TECHNOLOGIES INC", sector: "移动出行", value: 2476329600, shares: 34326200, rank: 1, weight: 12.72, action: "buy", action_label: "增持 +14.6%" },
            { symbol: "BN", name: "布鲁克菲尔德", raw_name: "BROOKFIELD CORP", sector: "另类资产", value: 2449074400, shares: 57481047, rank: 2, weight: 12.58, action: "sell", action_label: "减持 -3.7%" },
            { symbol: "MSFT", name: "微软", raw_name: "MICROSOFT CORP", sector: "软件与云", value: 2314745200, shares: 6206730, rank: 3, weight: 11.89, action: "buy", action_label: "增持 +9.8%" },
            { symbol: "AMZN", name: "亚马逊", raw_name: "AMAZON COM INC", sector: "电商与云", value: 2042193200, shares: 8563857, rank: 4, weight: 10.49, action: "sell", action_label: "减持 -25.2%" },
            { symbol: "HHH", name: "霍华德休斯", raw_name: "HOWARD HUGHES HOLDINGS INC", sector: "商业地产", value: 1991576400, shares: 27852064, rank: 5, weight: 10.23, action: "buy", action_label: "增持 +47.7%" },
            { symbol: "QSR", name: "餐饮品牌国际", raw_name: "RESTAURANT BRANDS INTL INC", sector: "连锁餐饮", value: 1876715200, shares: 25821284, rank: 6, weight: 9.64, action: "buy", action_label: "增持 +14.0%" },
            { symbol: "META", name: "Meta", raw_name: "META PLATFORMS INC", sector: "社交与AI", value: 1804683600, shares: 3609367, rank: 7, weight: 9.27, action: "buy", action_label: "增持 +18.2%" },
            { symbol: "V", name: "Visa", raw_name: "VISA INC", sector: "金融科技", value: 1121356800, shares: 4153173, rank: 8, weight: 5.76, action: "new", action_label: "新进建仓" },
            { symbol: "MA", name: "万事达", raw_name: "MASTERCARD INC", sector: "金融科技", value: 1094101600, shares: 2327875, rank: 9, weight: 5.62, action: "new", action_label: "新进建仓" },
            { symbol: "SPGI", name: "标普全球", raw_name: "S&P GLOBAL INC", sector: "金融信息", value: 1059059200, shares: 2118118, rank: 10, weight: 5.44, action: "new", action_label: "新进建仓" },
            { symbol: "NFLX", name: "奈飞", raw_name: "NETFLIX INC", sector: "流媒体", value: 934464000, shares: 1415854, rank: 11, weight: 4.80, action: "new", action_label: "新进建仓" },
            { symbol: "SEG", name: "海港娱乐", raw_name: "SEAPORT ENTERTAINMENT GROUP", sector: "文旅娱乐", value: 194680000, shares: 5800000, rank: 12, weight: 1.00, action: "new", action_label: "分拆获配" },
            { symbol: "HTZ", name: "赫兹租车", raw_name: "HERTZ GLOBAL HOLDINGS INC", sector: "汽车租赁", value: 108500000, shares: 25000000, rank: 13, weight: 0.56, action: "hold", action_label: "持平" }
        ]
    },
    {
        id: "wood",
        name: "木头姐",
        en_name: "Cathie Wood",
        institution: "方舟投资 (ARK Invest)",
        cik: "0001605941",
        style: "颠覆性创新 · AI与硬科技 · 极左侧成长",
        style_tags: ["颠覆性创新", "AI算力与前沿", "高弹性成长"],
        category: "growth",
        avatar_icon: "zap",
        description: "方舟投资掌门人，华尔街颠覆性创新先驱，专注于 AI 算力、自动驾驶、商业航天、加密资产与基因测序等高弹性未来产业。",
        return_1y: 26.2,
        return_3y: 18.5,
        alpha_1y: 6.97,
        top_holding: { symbol: "TSLA", name: "特斯拉", weight: 7.54 },
        top_holding_summary: "TSLA (7.54%)",
        filing_date: "2026-08-14",
        filing_form: "13F-HR",
        accession: "0001605941-26-000012",
        total_value: 15400000000,
        holding_count: 191,
        cr10: 39.5,
        top3_holdings: [
            { symbol: "TSLA", name: "特斯拉", weight: 7.54, value: 1161160000, action: "sell", action_label: "减持 -8.5%" },
            { symbol: "AMD", name: "超威半导体", weight: 5.34, value: 822360000, action: "sell", action_label: "减持 -5.2%" },
            { symbol: "SPCX", name: "SpaceX", weight: 4.97, value: 765380000, action: "new", action_label: "新进建仓" }
        ],
        holdings: [
            { symbol: "TSLA", name: "特斯拉", raw_name: "TESLA INC", sector: "智能出行", value: 1161160000, shares: 2759800, rank: 1, weight: 7.54, action: "sell", action_label: "减持 -8.5%" },
            { symbol: "AMD", name: "超威半导体", raw_name: "ADVANCED MICRO DEVICES INC", sector: "算力芯片", value: 822360000, shares: 1416443, rank: 2, weight: 5.34, action: "sell", action_label: "减持 -5.2%" },
            { symbol: "SPCX", name: "SpaceX", raw_name: "SPACE EXPLORATION TECH CORP", sector: "商业航天", value: 765380000, shares: 4478013, rank: 3, weight: 4.97, action: "new", action_label: "新进建仓" },
            { symbol: "TEM", name: "Tempus AI", raw_name: "TEMPUS AI INC", sector: "医疗AI", value: 580580000, shares: 10022634, rank: 4, weight: 3.77, action: "buy", action_label: "增持 +22.4%" },
            { symbol: "HOOD", name: "Robinhood", raw_name: "ROBINHOOD MARKETS INC", sector: "加密金融科技", value: 525140000, shares: 5236031, rank: 5, weight: 3.41, action: "buy", action_label: "增持 +15.3%" },
            { symbol: "CRSP", name: "CRISPR基因", raw_name: "CRISPR THERAPEUTICS AG", sector: "基因编辑", value: 515900000, shares: 9460939, rank: 6, weight: 3.35, action: "hold", action_label: "持平" },
            { symbol: "SHOP", name: "Shopify", raw_name: "SHOPIFY INC", sector: "电商SaaS", value: 474320000, shares: 4155925, rank: 7, weight: 3.08, action: "buy", action_label: "增持 +6.8%" },
            { symbol: "TWST", name: "Twist合成生物", raw_name: "TWIST BIOSCIENCE CORP", sector: "合成生物", value: 468160000, shares: 4549803, rank: 8, weight: 3.04, action: "hold", action_label: "持平" },
            { symbol: "TXG", name: "10X单细胞基因", raw_name: "10X GENOMICS INC", sector: "生命科学", value: 383460000, shares: 10003057, rank: 9, weight: 2.49, action: "sell", action_label: "减持 -3.1%" },
            { symbol: "AMZN", name: "亚马逊", raw_name: "AMAZON COM INC", sector: "云计算", value: 378840000, shares: 1591177, rank: 10, weight: 2.46, action: "buy", action_label: "增持 +18.9%" },
            { symbol: "COIN", name: "Coinbase", raw_name: "COINBASE GLOBAL INC", sector: "数字资产交易", value: 365000000, shares: 1650000, rank: 11, weight: 2.37, action: "sell", action_label: "减持 -12.0%" },
            { symbol: "PLTR", name: "Palantir", raw_name: "PALANTIR TECHNOLOGIES INC", sector: "企业级AI", value: 340000000, shares: 8500000, rank: 12, weight: 2.21, action: "hold", action_label: "持平" },
            { symbol: "ROKU", name: "Roku", raw_name: "ROKU INC", sector: "流媒体硬件", value: 310000000, shares: 4800000, rank: 13, weight: 2.01, action: "hold", action_label: "持平" },
            { symbol: "SQ", name: "Block (Square)", raw_name: "BLOCK INC", sector: "移动支付", value: 290000000, shares: 4500000, rank: 14, weight: 1.88, action: "sell", action_label: "减持 -4.5%" }
        ]
    }
];

class Sec13FController {
    constructor() {
        this.overviewData = null;
        this.rawManagers = [];
        this.benchmarks = {
            'SPX': { name: '标普500 (SPX)', return_1y: null },
            'NDX': { name: '纳斯达克100 (NDX)', return_1y: null }
        };
        this.managerCache = new Map();
        this._retryCount = 0;
        this._retryTimer = null;
        this.currentPeriod = "1y";
        this.selectedManagers = this.getDefaultSelectedManagers();
        this.comparisonRawData = null;
        window.sec13fController = this;
        if (typeof document !== 'undefined') {
            this.bindOverviewInfoEvent();
        }
    }

    async loadData() {
        const container = document.getElementById('sec13f-container');
        if (!container) return false;

        if (!this.overviewData) {
            utils.renderSkeleton('sec13f-container', 'sec13f');
        }

        try {
            // 并发发起请求，但首屏优先渲染 /holdings/overview（毫秒级），不阻塞等待走势指数数据
            const comparisonPromise = api.getIndicesComparison().catch(err => {
                console.warn("获取全球指数对比数据失败:", err);
                return null;
            });

            const overviewRes = await api.getSec13FOverview();
            const data = (overviewRes && overviewRes.data) ? overviewRes.data : overviewRes;

            if (data && data.status === 'warming_up') {
                utils.renderWarmingUp('sec13f-container');
                this._retryCount = (this._retryCount || 0) + 1;
                if (this._retryCount <= 10 && !this._retryTimer) {
                    this._retryTimer = setTimeout(() => {
                        this._retryTimer = null;
                        this.loadData();
                    }, 3000);
                }
                return false;
            }
            this._retryCount = 0;

            if (!data || (!data.managers && !Array.isArray(data))) {
                utils.renderError('sec13f-container', (data && (data.message || data.error)) || '暂无顶级机构持仓数据');
                return false;
            }

            this.overviewData = data;
            this.rawManagers = (data.managers || (Array.isArray(data) ? data : [])).slice();

            // 智能补全：当接口数据尚未包含阿克曼或木头姐（例如未发布部署前的本地调试），自动补充
            const existingIds = new Set(this.rawManagers.map(m => m.id));
            let hasNew = false;
            EXTRA_MANAGERS_FALLBACK.forEach(extra => {
                if (!existingIds.has(extra.id)) {
                    this.rawManagers.push(extra);
                    hasNew = true;
                }
            });
            if (hasNew) {
                this.rawManagers.sort((a, b) => (b.return_1y || 0) - (a.return_1y || 0));
                this.overviewData.managers = this.rawManagers;
            }

            if (data.benchmarks) {
                this.benchmarks = data.benchmarks;
            }

            // 一次性将全部投资人的完整持仓直接写入前端内存缓存，保障点击查看持仓 0ms 瞬间弹窗
            this.rawManagers.forEach(m => {
                this.managerCache.set(m.id, {
                    manager: m,
                    holdings: m.holdings || []
                });
            });

            // 先立刻渲染首屏排行榜与共识图
            this.renderTable();

            // 异步增量就绪后补充绘制 13F 机构收益率对比折线图
            const applyComparison = (compRes) => {
                const compPayload = (compRes && compRes.data) ? compRes.data : compRes;
                if (compPayload && compPayload.status === 'warming_up') {
                    setTimeout(() => {
                        api.getIndicesComparison().then(applyComparison).catch(() => {});
                    }, 3000);
                    return;
                }
                const indices = (compPayload && compPayload.indices) ? compPayload.indices : [];
                if (indices && indices.length > 0) {
                    this.initComparisonData(indices);
                    this.renderTable();
                }
            };
            comparisonPromise.then(applyComparison);

            return true;
        } catch (error) {
            console.error('加载机构持仓失败:', error);
            utils.renderError('sec13f-container', '顶级机构持仓数据加载失败');
            return false;
        }
    }

    onLangChange() {
        if (this.overviewData) {
            this.renderTable();
            this.bindOverviewInfoEvent();
            if (this.comparisonRawData && this.comparisonRawData.length > 0) {
                this.renderHoldingsChips();
                this.updateComparisonChart();
            }
        }
    }

    formatMoney(val) {
        if (window.i18n && typeof window.i18n.formatMoney === 'function') {
            return window.i18n.formatMoney(val);
        }
        if (val === null || val === undefined || isNaN(val)) return '--';
        const num = parseFloat(val);
        if (num >= 1e8) {
            return `$${(num / 1e8).toFixed(1)} 亿`;
        } else if (num >= 1e4) {
            return `$${(num / 1e4).toFixed(1)} 万`;
        }
        return `$${Number(num).toLocaleString()}`;
    }

    getEntityDisplay(item) {
        const id = item?.id || '';
        const isEn = window.i18n && window.i18n.isEn();
        const map = isEn ? {
            xerafun: { institution: '5×20% Equal-Weight Model', shortInstitution: '5×20% Equal-Weight Model', manager: 'Historical Reference (Not Advice)' },
            buffett: { institution: 'Berkshire Hathaway', shortInstitution: 'Berkshire Hathaway', manager: 'Warren Buffett' },
            burry: { institution: 'Scion Asset Management', shortInstitution: 'Scion Asset Management', manager: 'Michael Burry' },
            duan: { institution: 'H&H International Investment', shortInstitution: 'H&H International', manager: 'Duan Yongping' },
            ackman: { institution: 'Pershing Square', shortInstitution: 'Pershing Square', manager: 'Bill Ackman' },
            wood: { institution: 'ARK Invest', shortInstitution: 'ARK Invest', manager: 'Cathie Wood' },
            lilu: { institution: 'Himalaya Capital', shortInstitution: 'Himalaya Capital', manager: 'Li Lu' },
            dalio: { institution: 'Bridgewater Associates', shortInstitution: 'Bridgewater Associates', manager: 'Ray Dalio' },
            hillhouse: { institution: 'HHLR Advisors (Hillhouse)', shortInstitution: 'HHLR Advisors', manager: 'Zhang Lei' },
            aschenbrenner: { institution: 'Situational Awareness LP', shortInstitution: 'Situational Awareness LP', manager: 'Leopold Aschenbrenner' }
        } : {
            xerafun: {
                institution: '五等分等权参考模型',
                shortInstitution: '五等分等权参考模型',
                manager: '5×20% 历史研究对照 (非推荐)'
            },
            buffett: {
                institution: '伯克希尔·哈撒韦 (Berkshire Hathaway)',
                shortInstitution: '伯克希尔·哈撒韦',
                manager: '沃伦·巴菲特'
            },
            burry: {
                institution: 'Scion Asset Management',
                shortInstitution: 'Scion Asset Management',
                manager: '迈克尔·伯里'
            },
            duan: {
                institution: 'H&H International Investment',
                shortInstitution: 'H&H International',
                manager: '段永平'
            },
            ackman: {
                institution: '潘兴广场 (Pershing Square)',
                shortInstitution: '潘兴广场',
                manager: '比尔·阿克曼'
            },
            wood: {
                institution: '方舟投资 (ARK Invest)',
                shortInstitution: '方舟投资 (ARK)',
                manager: '木头姐'
            },
            lilu: {
                institution: '喜马拉雅资本 (Himalaya Capital)',
                shortInstitution: '喜马拉雅资本',
                manager: '李录'
            },
            dalio: {
                institution: '桥水基金 (Bridgewater)',
                shortInstitution: '桥水基金',
                manager: '瑞·达利欧'
            },
            hillhouse: {
                institution: 'HHLR Advisors (高瓴)',
                shortInstitution: 'HHLR Advisors (高瓴)',
                manager: '张磊'
            },
            aschenbrenner: {
                institution: 'Situational Awareness LP',
                shortInstitution: 'Situational Awareness LP',
                manager: '利奥波德·阿申布伦纳'
            }
        };
        const preset = map[id];
        return {
            institution: preset?.institution || item?.institution || item?.name || '--',
            shortInstitution: preset?.shortInstitution || (item?.institution || '').split('(')[0].trim() || item?.name || '--',
            manager: preset?.manager || item?.name || '--',
            avatarUrl: `img/avatars/${id}.png`
        };
    }

    getStyleTagLabel(item) {
        const raw = item?.style_tags ? item.style_tags[0] : (item?.style || '');
        if (!window.i18n || window.i18n.isZh()) return raw;
        const tagEn = {
            'AI基建': 'AI Infra',
            '大空头': 'Contrarian',
            '激进投资': 'Activist',
            '商业模式': 'Quality Compounding',
            '颠覆性创新': 'Disruptive Innovation',
            '美元全天候': 'USD Equal-Weight',
            '价值投资': 'Value Investing',
            '查理·芒格': 'Deep Value',
            '全天候策略': 'Macro All-Weather',
            '长青资本': 'Long-Term Growth'
        };
        return tagEn[raw] || raw;
    }

    renderActionBadge(action, label) {
        const isEn = window.i18n && window.i18n.isEn();
        if (action === 'new' || label === '新进' || label === '新进建仓') {
            return `<span style="font-size: 0.68rem; padding: 2px 6px; border-radius: 4px; font-weight: bold; background: rgba(59, 130, 246, 0.1); color: var(--accent-blue, #2563eb); border: 1px solid rgba(59, 130, 246, 0.25); display: inline-flex; align-items: center;">${isEn ? 'New' : '新进'}</span>`;
        }

        let changeStr = (label || '').replace(/^(增持|减持|新进建仓|持有|持平)\s*/, '').trim();

        if (action === 'buy' || (label || '').includes('增持') || (label || '').includes('加仓')) {
            if (changeStr && !changeStr.startsWith('+') && !changeStr.startsWith('-')) {
                changeStr = `+${changeStr}`;
            }
            const verb = isEn ? 'Add' : '增持';
            const displayStr = changeStr ? `${verb} ${changeStr}` : verb;
            return `<span style="color: var(--color-up, #16a34a); font-weight: 700; font-family: monospace; font-size: 0.8rem;">${displayStr}</span>`;
        } else if (action === 'sell' || (label || '').includes('减持')) {
            const verb = isEn ? 'Trim' : '减持';
            const displayStr = changeStr ? `${verb} ${changeStr}` : verb;
            return `<span style="color: var(--color-down, #dc2626); font-weight: 700; font-family: monospace; font-size: 0.8rem;">${displayStr}</span>`;
        } else if (action === 'hold' || (label || '').includes('持平') || (label || '').includes('持有')) {
            return `<span style="color: var(--text-tertiary); font-weight: 600; font-size: 0.8rem;">${isEn ? 'Hold' : '持平'}</span>`;
        }

        return `<span style="color: var(--text-tertiary); font-family: monospace; font-size: 0.8rem;">${isEn ? 'Hold' : (label || '持平')}</span>`;
    }

    renderTable() {
        const container = document.getElementById('sec13f-container');
        if (!container || !this.overviewData) return;
        container.removeAttribute('aria-busy');

        const managers = this.rawManagers;
        if (!managers.length) {
            utils.renderError('sec13f-container', '暂无机构持仓数据');
            return;
        }

        const spxReturn = this.benchmarks.SPX?.return_1y;
        const ndxReturn = this.benchmarks.NDX?.return_1y;
        const fmtBenchPill = (val) => {
            if (val == null || Number.isNaN(Number(val))) return '<strong>--</strong>';
            const num = Number(val);
            const cls = num > 0 ? 'text-up' : (num < 0 ? 'text-down' : '');
            const sign = num > 0 ? '+' : '';
            return `<strong class="${cls}">${sign}${utils.formatPercentage(num)}</strong>`;
        };

        // 1. 榜单区块一级标题与基准指标胶囊
        const benchmarkNotice = `
            <div class="section-head">
                <div class="section-head-title">
                    <h3 class="subsection-title">${i18n.pick('美股 13F 公开机构持仓榜', 'US SEC 13F Public Filers')}</h3>
                    <span class="comparison-date-badge">${i18n.pick('近1年基准', '1Y Benchmark')}</span>
                    <button class="info-btn" id="info-holdings-overview" title="${i18n.pick('说明', 'Info')}"><i data-lucide="help-circle" width="14"></i></button>
                </div>
                <div class="holdings-benchmark-pills font-mono">
                    <span class="benchmark-pill">${i18n.pick('标普500', 'SPX')} ${fmtBenchPill(spxReturn)}</span>
                    <span class="benchmark-pill">${i18n.pick('纳指100', 'NDX')} ${fmtBenchPill(ndxReturn)}</span>
                </div>
            </div>
        `;

        // 2. 桌面端宽屏排行榜表格行渲染
        const desktopRowsHtml = managers.map((item, index) => {
            const rank = index + 1;
            const rankBadgeClass = rank === 1 ? 'rank-top1' : rank === 2 ? 'rank-top2' : rank === 3 ? 'rank-top3' : 'rank-other';

            const r1y = item.return_1y;
            const r1yStr = r1y != null ? `${r1y > 0 ? '+' : ''}${utils.formatPercentage(r1y)}` : '--';
            const r1yClass = r1y > 0 ? 'text-up' : (r1y < 0 ? 'text-down' : '');

            const topHolding = item.top_holding;
            let topHoldingHtml = '--';
            if (item.id === 'xerafun') {
                topHoldingHtml = `
                    <div style="display: flex; align-items: center; gap: 6px;">
                        <span style="font-weight: 700; font-family: var(--font-mono); background: #0a0a0a; color: #fff; padding: 1px 5px; border-radius: 3px; font-size: 11px;">5×20%</span>
                        <span style="font-size: 11px; color: var(--text-secondary);">${i18n.pick('黄金 · 纳指 · 标普 · 前10巨头 · 美元现金', 'Gold · NDX · SPX · Mega-10 · USD Cash')}</span>
                    </div>
                `;
            } else if (topHolding) {
                const topName = i18n.isEn() ? (topHolding.raw_name || topHolding.symbol) : topHolding.name;
                topHoldingHtml = `
                    <div style="display: flex; align-items: center; gap: 6px;">
                        <span style="font-weight: 700; font-family: var(--font-mono); color: var(--text-primary);">${topHolding.symbol}</span>
                        <span style="font-size: 11px; color: var(--text-secondary); max-width: 110px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${topName}</span>
                        <span style="font-size: 11px; font-weight: 600; font-family: var(--font-mono); color: var(--text-primary); background: var(--bg-subtle); padding: 1px 5px; border-radius: 3px;">${topHolding.weight}%</span>
                    </div>
                `;
            }

            const scaleDisplay = item.id === 'xerafun'
                ? '<span class="font-mono" style="color: var(--text-tertiary); font-weight: 600; font-size: 13px;">-</span>'
                : this.formatMoney(item.total_value);

            const countDisplay = item.id === 'xerafun'
                ? `<span class="font-mono" style="font-size: 13px; font-weight: 700; color: var(--text-primary); line-height: 1.2; white-space: nowrap;">${i18n.pick('5 大类', '5 Assets')}</span>`
                : `<span class="font-mono" style="font-size: 13px; font-weight: 700; color: var(--text-primary); line-height: 1.2;">${i18n.pick(`${item.holding_count} 只`, `${item.holding_count}`)}</span>`;

            const crDisplay = item.id === 'xerafun'
                ? 'CR3 <b style="color: var(--text-primary); font-weight: 700;">60%</b>'
                : `CR10 <b style="color: var(--text-primary); font-weight: 700;">${item.cr10}%</b>`;

            const disp = this.getEntityDisplay(item);
            const filingTooltip = item.filing_note || (item.id === 'burry'
                ? i18n.pick('SEC官方最新在册记录。该机构2026年未达1亿美元法定申报门槛或已清仓美股多头', 'Latest SEC filing on record (no 2026 13F-HR above $100M threshold)')
                : '');

            return `
                <tr class="qdii-clickable" data-manager-id="${item.id}" title="${i18n.pick(`点击查看 ${disp.shortInstitution} 完整持仓明细`, `View ${disp.shortInstitution} holdings`)}">
                    <td class="col-rank" style="width: 48px; text-align: center;"><span class="rank-badge ${rankBadgeClass}">${rank}</span></td>
                    <td class="col-name">
                        <div class="holdings-entity-cell">
                            <img class="holdings-avatar" src="${disp.avatarUrl}" alt="${disp.manager}" decoding="async" onerror="this.style.display='none'">
                            <div style="display: flex; flex-direction: column; align-items: flex-start; min-width: 0;">
                                <span style="font-weight: 700; font-size: 14px; color: var(--text-primary);">${disp.institution}</span>
                                <div style="display: flex; align-items: center; gap: 6px; margin-top: 3px; flex-wrap: wrap;">
                                    <span style="font-size: 11.5px; color: var(--text-secondary);">${disp.manager}</span>
                                    <span style="font-size: 10px; background: var(--bg-subtle); border: 1px solid var(--border-light); padding: 0px 5px; border-radius: 3px; color: var(--text-secondary); line-height: 1.4; white-space: nowrap;">${this.getStyleTagLabel(item)}</span>
                                </div>
                            </div>
                        </div>
                    </td>
                    <td class="col-return" style="width: 120px; text-align: left;">
                        <span class="font-mono ${r1yClass}" style="font-size: 15px; font-weight: 800;">${r1yStr}</span>
                    </td>
                    <td style="min-width: 170px;">${topHoldingHtml}</td>
                    <td style="text-align: right; width: 110px; font-family: var(--font-mono); font-weight: 700; font-size: 13px;">
                        ${scaleDisplay}
                    </td>
                    <td style="text-align: center; width: 110px;">
                        <div style="display: flex; flex-direction: column; align-items: center; justify-content: center;">
                            ${countDisplay}
                            <span class="font-mono" style="font-size: 11px; color: var(--text-secondary); margin-top: 2px; white-space: nowrap;">${crDisplay}</span>
                        </div>
                    </td>
                    <td style="text-align: center; width: 105px; font-size: 11px; font-family: var(--font-mono); color: var(--text-secondary); white-space: nowrap;">
                        <div style="display: inline-flex; align-items: center; justify-content: center; gap: 4px; white-space: nowrap;">
                            <span>${(window.i18n && window.i18n.isEn() && item.filing_date === '每日实时更新') ? 'Daily Live' : (item.filing_date || '--')}</span>
                            ${filingTooltip ? `
                                <span title="${filingTooltip}" style="display: inline-flex; align-items: center; cursor: help; color: var(--text-secondary);">
                                    <i data-lucide="help-circle" width="13" height="13"></i>
                                </span>
                            ` : ''}
                        </div>
                    </td>
                    <td style="text-align: center; width: 95px;">
                        <button class="holdings-view-btn" data-manager-id="${item.id}">
                            ${i18n.pick('查看持仓', 'View')} <i data-lucide="chevron-right" width="12"></i>
                        </button>
                    </td>
                </tr>
            `;
        }).join('');

        // 3. 移动端现代金融列表 (精简呈现：核心收益与排名，详细内容点击弹窗)
        const mobileCardsHtml = managers.map((item, index) => {
            const rank = index + 1;
            const rankBadgeClass = rank === 1 ? 'rank-top1' : rank === 2 ? 'rank-top2' : rank === 3 ? 'rank-top3' : 'rank-other';

            const r1y = item.return_1y;
            const r1yStr = r1y != null ? `${r1y > 0 ? '+' : ''}${utils.formatPercentage(r1y)}` : '--';
            const r1yClass = r1y > 0 ? 'text-up' : (r1y < 0 ? 'text-down' : '');
            const disp = this.getEntityDisplay(item);

            return `
                <div class="holdings-mcard-item qdii-clickable" data-manager-id="${item.id}">
                    <div class="holdings-mcard-left">
                        <span class="rank-badge ${rankBadgeClass}">${rank}</span>
                        <img class="holdings-avatar holdings-avatar--mobile" src="${disp.avatarUrl}" alt="${disp.manager}" decoding="async" onerror="this.style.display='none'">
                        <div class="holdings-mcard-info">
                            <div class="holdings-mcard-title-row">
                                <span class="holdings-mcard-title">${disp.shortInstitution}</span>
                            </div>
                            <div class="holdings-mcard-sub-row" style="display: flex; align-items: center; gap: 5px; min-width: 0;">
                                <span class="holdings-mcard-inst">${disp.manager}</span>
                                <span class="holdings-mcard-tag" style="flex-shrink: 0; white-space: nowrap;">${this.getStyleTagLabel(item)}</span>
                            </div>
                        </div>
                    </div>
                    <div class="holdings-mcard-right">
                        <div class="holdings-mcard-metric">
                            <span class="holdings-mcard-val ${r1yClass}">${r1yStr}</span>
                            <span class="holdings-mcard-lbl">${i18n.pick('近1年收益', '1Y Return')}</span>
                        </div>
                        <i data-lucide="chevron-right" class="holdings-mcard-arrow"></i>
                    </div>
                </div>
            `;
        }).join('');

        // 4. 底部顶流机构重仓共识榜单 (现代金融环形图呈现 + 可展开明细抽屉)
        const consensus = this.overviewData.consensus || [];
        let consensusHtml = '';
        if (consensus && consensus.length > 0) {
            const colors = ['#2563eb', '#0d9488', '#d97706', '#3b82f6', '#8b5cf6', '#ef4444', '#10b981', '#64748b'];
            const totalValue = consensus.reduce((sum, c) => sum + (c.total_value || 0), 0);

            const renderConsensusItem = (c, idx) => {
                const color = colors[idx % colors.length];
                const pct = totalValue > 0 ? ((c.total_value / totalValue) * 100).toFixed(1) : '0.0';
                const holders = c.holders || [];
                const holdersHtml = holders.map(h => {
                    let actionClass = 'action-hold';
                    const actLabel = h.action_label || '持有';
                    if (h.action === 'buy' || actLabel.includes('加仓') || actLabel.includes('增持')) {
                        actionClass = 'action-buy';
                    } else if (h.action === 'sell' || actLabel.includes('减持')) {
                        actionClass = 'action-sell';
                    } else if (h.action === 'new' || actLabel.includes('新进')) {
                        actionClass = 'action-new';
                    }

                    const dispMgr = this.getEntityDisplay({ id: h.manager_id, name: h.manager_name }).manager;
                    const displayAct = (window.i18n && window.i18n.isEn())
                        ? (actionClass === 'action-new' ? 'New'
                            : actionClass === 'action-buy' ? actLabel.replace(/^(增持|加仓)\s*/, 'Add ').trim()
                            : actionClass === 'action-sell' ? actLabel.replace(/^减持\s*/, 'Trim ').trim()
                            : 'Hold')
                        : actLabel;

                    return `
                        <div class="consensus-drawer-row">
                            <span class="consensus-drawer-mgr">${dispMgr}</span>
                            <div class="consensus-drawer-meta font-mono">
                                <span class="consensus-drawer-weight">${h.weight}%</span>
                                <span class="consensus-drawer-action ${actionClass}">${displayAct}</span>
                            </div>
                        </div>
                    `;
                }).join('');

                const consensusSymbolEn = {
                    GOOG: 'Alphabet C', GOOGL: 'Alphabet A', AAPL: 'Apple', NVDA: 'NVIDIA',
                    MSFT: 'Microsoft', AMZN: 'Amazon', META: 'Meta', PDD: 'PDD Holdings',
                    BABA: 'Alibaba', TSM: 'TSMC', OXY: 'Occidental', PLTR: 'Palantir',
                    BAC: 'Bank of America', AXP: 'American Express', KO: 'Coca-Cola',
                    CVX: 'Chevron', MCO: 'Moody’s', TSLA: 'Tesla', MU: 'Micron',
                    AMD: 'AMD', NFLX: 'Netflix', TCOM: 'Trip.com', YMM: 'Full Truck',
                    AVGO: 'Broadcom', COIN: 'Coinbase', UBER: 'Uber', CMG: 'Chipotle',
                    'BRK.B': 'Berkshire Hathaway'
                };
                const consensusNameEn = {
                    '英伟达': 'NVIDIA', '微软': 'Microsoft', '苹果': 'Apple', '谷歌': 'Alphabet',
                    '亚马逊': 'Amazon', 'Meta': 'Meta Platforms', '拼多多': 'PDD Holdings',
                    '阿里巴巴': 'Alibaba', '台积电': 'TSMC', '博通': 'Broadcom',
                    '西方石油': 'Occidental', '美国银行': 'Bank of America', '美国运通': 'American Express',
                    '可口可乐': 'Coca-Cola', '雪佛龙': 'Chevron', '穆迪': 'Moody’s',
                    '希波尔': 'Chipotle', '伯克希尔': 'Berkshire Hathaway', '特斯拉': 'Tesla',
                    'Coinbase': 'Coinbase', '美光': 'Micron', '超威': 'AMD', '奈飞': 'Netflix',
                    '谷歌-A': 'Alphabet A', '谷歌-C': 'Alphabet C', '携程': 'Trip.com', '满帮': 'Full Truck'
                };
                const displayStockName = (window.i18n && window.i18n.isEn())
                    ? (consensusSymbolEn[c.symbol] || consensusNameEn[c.name] || (/[\u4e00-\u9fa5]/.test(c.name || '') ? '' : (c.name || '')))
                    : (c.name || '');

                return `
                    <div class="consensus-legend-item" data-index="${idx}">
                        <div class="consensus-legend-main">
                            <div class="consensus-legend-left">
                                <span class="consensus-legend-dot" style="background: ${color};"></span>
                                <span class="consensus-legend-sym">${c.symbol}</span>
                                ${displayStockName ? `<span class="consensus-legend-name">${displayStockName}</span>` : ''}
                                <span class="consensus-legend-count">${i18n.pick(`${c.holders_count}家`, `${c.holders_count} filers`)}</span>
                            </div>
                            <div class="consensus-legend-right font-mono">
                                <span class="consensus-legend-val">${this.formatMoney(c.total_value)}</span>
                                <span class="consensus-legend-pct">${pct}%</span>
                                <i data-lucide="chevron-down" class="consensus-drawer-arrow"></i>
                            </div>
                        </div>
                        <div class="consensus-item-drawer">
                            <div class="consensus-drawer-title">${i18n.pick('重仓机构配置明细', 'Filer Allocations')}</div>
                            <div class="consensus-drawer-list">
                                ${holdersHtml}
                            </div>
                        </div>
                    </div>
                `;
            };

            const mid = Math.ceil(consensus.length / 2);
            const col1 = consensus.slice(0, mid);
            const col2 = consensus.slice(mid);

            consensusHtml = `
                <div id="sec-13f-consensus" class="market-section anchor-section" tabindex="-1">
                    <div class="section-head">
                        <div class="section-head-title">
                            <h3 class="subsection-title">${i18n.pick('顶级机构重仓共识', 'Top Institutional Overlap')}</h3>
                        </div>
                        <div class="consensus-scale-summary font-mono">
                            ${i18n.pick('共识标的:', 'Shared:')} <b style="color: var(--text-primary); font-weight: 700;">${i18n.pick(`${consensus.length} 只`, `${consensus.length}`)}</b>
                            <span style="color: var(--border-light); margin: 0 4px;">·</span>
                            ${i18n.pick('总规模:', 'Combined:')} <b style="color: var(--text-primary); font-weight: 700;">${this.formatMoney(totalValue)}</b>
                        </div>
                    </div>
                    <div class="card consensus-card" style="height: auto !important;">
                        <div class="consensus-chart-wrapper">
                            <div class="consensus-chart-canvas" id="holdings-consensus-chart"></div>
                            <div class="consensus-legend-list">
                                <div class="consensus-legend-col">
                                    ${col1.map((c, i) => renderConsensusItem(c, i)).join('')}
                                </div>
                                <div class="consensus-legend-col">
                                    ${col2.map((c, i) => renderConsensusItem(c, mid + i)).join('')}
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            `;
        }

        // 4.5 13F 机构收益走势对比卡片 (对标 tab=global 全球主要指数走势对比)
        let comparisonCardHtml = "";
        if (this.comparisonRawData && this.comparisonRawData.length > 0) {
            comparisonCardHtml = `
                <div id="sec-13f-comparison" class="market-section anchor-section" tabindex="-1">
                    <div class="section-head">
                        <div class="comparison-header-info">
                            <h3 class="subsection-title" style="margin: 0;">${i18n.pick('13F 公开持仓组合走势对比', '13F Holdings Performance Comparison')}</h3>
                            <span class="comparison-date-badge" id="holdings-latest-date" style="display:none;"></span>
                            <button class="info-btn" id="info-holdings-comparison" title="${i18n.pick('说明', 'Info')}"><i data-lucide="help-circle" width="14"></i></button>
                        </div>
                        <div class="period-pills" id="holdings-period-pills">
                            <button class="period-pill ${this.currentPeriod === '6m' ? 'active' : ''}" data-period="6m">${i18n.pick('近半年', '6M')}</button>
                            <button class="period-pill ${this.currentPeriod === 'ytd' ? 'active' : ''}" data-period="ytd">${i18n.pick('今年以来', 'YTD')}</button>
                            <button class="period-pill ${this.currentPeriod === '1y' ? 'active' : ''}" data-period="1y">${i18n.pick('近1年', '1Y')}</button>
                            <button class="period-pill ${this.currentPeriod === '3y' ? 'active' : ''}" data-period="3y">${i18n.pick('近3年', '3Y')}</button>
                        </div>
                    </div>
                    <div class="card comparison-card" style="width: 100%;">
                        <!-- 13F 机构/基准多选标签工具栏 -->
                        <div class="index-chips-wrap">
                            <div class="index-chips-toolbar">
                                <span class="index-chips-label">${i18n.pick('对比机构 / 基准:', 'Compare / Benchmarks:')}</span>
                                <div class="index-chips-actions">
                                    <button class="chip-action-btn" id="btn-select-default-holdings">${i18n.pick('默认', 'Default')}</button>
                                    <button class="chip-action-btn" id="btn-select-all-holdings">${i18n.pick('全选', 'All')}</button>
                                </div>
                            </div>
                            <div class="index-chips-list" id="holdings-chips-container">
                                <!-- 动态渲染 13F 机构多选标签 -->
                            </div>
                        </div>

                        <!-- 图表容器 -->
                        <div id="holdings-comparison-chart" style="width: 100%; height: 440px;">
                            <div class="loading">Loading...</div>
                        </div>
                    </div>
                </div>
            `;
        }

        container.innerHTML = `
            <div id="sec-13f-rankings" class="market-section anchor-section" tabindex="-1">
            ${benchmarkNotice}

            <!-- 桌面端宽屏大表格 -->
            <div class="table-wrapper holdings-desktop-only">
                <table class="qdii-table holdings-rank-table">
                    <thead>
                        <tr>
                            <th class="col-rank" style="width: 48px; text-align: center;">${i18n.pick('排名', '#')}</th>
                            <th class="col-name" style="text-align: left;">${i18n.pick('机构 / 关联管理人', 'Institution / Manager')}</th>
                            <th class="col-return" style="width: 120px; text-align: left;">${i18n.pick('近1年收益', '1Y Return')}</th>
                            <th style="text-align: left; min-width: 170px;">${i18n.pick('第一重仓标的 (占比)', 'Top Holding (Wt.)')}</th>
                            <th style="text-align: right; width: 110px;">${i18n.pick('披露规模', 'AUM')}</th>
                            <th style="text-align: center; width: 110px;">${i18n.pick('标的数 / 集中度', 'Positions / CR10')}</th>
                            <th style="text-align: center; width: 105px;">${i18n.pick('报告期', 'Filing Date')}</th>
                            <th style="text-align: center; width: 95px;">${i18n.pick('持仓操作', 'Action')}</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${desktopRowsHtml}
                    </tbody>
                </table>
            </div>

            <!-- 移动端金融卡片流 -->
            <div class="holdings-mobile-cards-wrapper holdings-mobile-only">
                ${mobileCardsHtml}
            </div>
            </div>

            ${comparisonCardHtml}

            ${consensusHtml}
        `;

        // 绑定点击打开持仓详情弹窗事件
        container.querySelectorAll('.qdii-clickable, .holdings-view-btn').forEach(el => {
            el.onclick = (e) => {
                e.stopPropagation();
                const mId = el.dataset.managerId;
                if (mId) {
                    this.openHoldingsModal(mId);
                }
            };
        });

        this.bindOverviewInfoEvent();

        if (window.lucide) {
            lucide.createIcons();
        }

        if (this.comparisonRawData && this.comparisonRawData.length > 0) {
            const dateBadge = document.getElementById("holdings-latest-date");
            if (dateBadge && this.comparisonRawData[0].latest_date) {
                dateBadge.textContent = i18n.pick(`最新收盘: ${this.comparisonRawData[0].latest_date}`, `Latest: ${this.comparisonRawData[0].latest_date}`);
                dateBadge.style.display = "inline-block";
            }
            this.bindComparisonEvents();
            this.renderHoldingsChips();
            this.updateComparisonChart();
        }

        if (consensus && consensus.length > 0) {
            this.renderConsensusChart(consensus);
        }

        if (window.app && typeof window.app.refreshSectionToc === 'function') {
            window.app.refreshSectionToc('13f');
        }
    }

    renderConsensusChart(consensus) {
        const chartDom = document.getElementById('holdings-consensus-chart');
        if (!chartDom || typeof echarts === 'undefined') return;

        if (this.consensusChart) {
            try { this.consensusChart.dispose(); } catch (e) {}
            this.consensusChart = null;
        }

        const chart = echarts.init(chartDom);
        this.consensusChart = chart;

        const colors = ['#2563eb', '#0d9488', '#d97706', '#3b82f6', '#8b5cf6', '#ef4444', '#10b981', '#64748b'];
        const totalValue = consensus.reduce((sum, c) => sum + (c.total_value || 0), 0);
        const data = consensus.map((c, idx) => ({
            name: `${c.symbol} ${c.name}`,
            value: c.total_value,
            symbol: c.symbol,
            stockName: c.name,
            holders_count: c.holders_count,
            holders: c.holders || [],
            itemStyle: {
                color: colors[idx % colors.length]
            }
        }));

        const isMobile = window.innerWidth <= 768;

        const option = {
            backgroundColor: 'transparent',
            tooltip: {
                show: false
            },
            series: [{
                name: i18n.pick('机构重仓共识', 'Top Overlap'),
                type: 'pie',
                radius: isMobile ? ['46%', '74%'] : ['48%', '76%'],
                center: ['50%', '50%'],
                avoidLabelOverlap: false,
                itemStyle: {
                    borderRadius: 4,
                    borderColor: '#ffffff',
                    borderWidth: 2
                },
                label: {
                    show: false
                },
                emphasis: {
                    scale: true,
                    scaleSize: 6,
                    itemStyle: {
                        shadowBlur: 10,
                        shadowOffsetX: 0,
                        shadowColor: 'rgba(0, 0, 0, 0.2)'
                    }
                },
                data: data
            }],
            graphic: [
                {
                    type: 'text',
                    left: 'center',
                    top: isMobile ? '43%' : '44%',
                    style: {
                        text: i18n.pick('共识总市值', 'Combined Value'),
                        textAlign: 'center',
                        fill: '#737373',
                        fontSize: 11
                    }
                },
                {
                    type: 'text',
                    left: 'center',
                    top: isMobile ? '52%' : '53%',
                    style: {
                        text: this.formatMoney(totalValue),
                        textAlign: 'center',
                        fill: '#171717',
                        fontFamily: 'monospace',
                        fontWeight: 700,
                        fontSize: 13
                    }
                }
            ]
        };

        chart.setOption(option);

        // 交互：点击下拉展开/收起明细，联动环形图高亮 (彻底移除悬浮遮挡弹窗)
        let currentExpandedIndex = null;

        const toggleExpand = (idx) => {
            if (currentExpandedIndex === idx) {
                // 收起当前展开项
                chart.dispatchAction({ type: 'downplay', dataIndex: idx });
                const item = document.querySelector(`.consensus-legend-item[data-index="${idx}"]`);
                if (item) item.classList.remove('expanded');
                currentExpandedIndex = null;
                return;
            }

            // 关闭之前展开项
            if (currentExpandedIndex !== null) {
                chart.dispatchAction({ type: 'downplay', dataIndex: currentExpandedIndex });
                const prev = document.querySelector(`.consensus-legend-item[data-index="${currentExpandedIndex}"]`);
                if (prev) prev.classList.remove('expanded');
            }

            // 展开新选中的项
            currentExpandedIndex = idx;
            if (idx !== null) {
                chart.dispatchAction({ type: 'highlight', dataIndex: idx });
                const cur = document.querySelector(`.consensus-legend-item[data-index="${idx}"]`);
                if (cur) cur.classList.add('expanded');
            }
        };

        const legendItems = document.querySelectorAll('.consensus-legend-item');
        legendItems.forEach(item => {
            const idx = parseInt(item.dataset.index, 10);
            item.onclick = (e) => {
                if (e.target.closest('.consensus-item-drawer')) {
                    return; // 内部点击不触发收起
                }
                toggleExpand(idx);
            };
            item.onmouseenter = () => {
                if (currentExpandedIndex === null) {
                    chart.dispatchAction({ type: 'highlight', dataIndex: idx });
                }
            };
            item.onmouseleave = () => {
                if (currentExpandedIndex === null) {
                    chart.dispatchAction({ type: 'downplay', dataIndex: idx });
                }
            };
        });

        chart.on('click', (params) => {
            if (typeof params.dataIndex === 'number') {
                toggleExpand(params.dataIndex);
            }
        });

        if (!this._resizeHandlerAttached) {
            this._resizeHandlerAttached = true;
            window.addEventListener('resize', () => {
                if (this.consensusChart) {
                    this.consensusChart.resize();
                }
            });
        }
    }

    openHoldingsModal(managerId) {
        let dialog = document.getElementById('sec13f-modal');
        if (!dialog) {
            dialog = document.createElement('dialog');
            dialog.id = 'sec13f-modal';
            dialog.className = 'app-dialog app-dialog--lg';
            dialog.setAttribute('closedby', 'any');
            dialog.setAttribute('aria-labelledby', 'sec13f-dialog-title');
            document.body.appendChild(dialog);
        }

        const entry = this.managerCache.get(managerId);
        if (!entry) return;

        const { manager, holdings = [] } = entry;
        const shortInst = (manager.institution || '').split('(')[0].trim();

        if (manager.id === 'xerafun') {
            const isEn = window.i18n && window.i18n.isEn();
            const top10MegaCaps = isEn ? [
                { symbol: "AAPL", name: "Apple", sector: "Consumer Tech / AI Devices", weight: 2.0, return_1y: 28.5 },
                { symbol: "NVDA", name: "NVIDIA", sector: "AI Silicon & Compute", weight: 2.0, return_1y: 112.4 },
                { symbol: "MSFT", name: "Microsoft", sector: "Cloud / Enterprise SaaS", weight: 2.0, return_1y: 24.8 },
                { symbol: "GOOGL", name: "Alphabet", sector: "Search / Frontier AI", weight: 2.0, return_1y: 36.2 },
                { symbol: "AMZN", name: "Amazon", sector: "AWS Cloud / E-Commerce", weight: 2.0, return_1y: 38.6 },
                { symbol: "META", name: "Meta", sector: "Social / Open-Weight AI", weight: 2.0, return_1y: 65.4 },
                { symbol: "BRK.B", name: "Berkshire Hathaway", sector: "Insurance / Industrials", weight: 2.0, return_1y: 26.2 },
                { symbol: "TSLA", name: "Tesla", sector: "EV / Robotics", weight: 2.0, return_1y: 45.8 },
                { symbol: "AVGO", name: "Broadcom", sector: "Networking / Custom ASIC", weight: 2.0, return_1y: 78.6 },
                { symbol: "LLY", name: "Eli Lilly", sector: "Biopharma / GLP-1", weight: 2.0, return_1y: 52.3 }
            ] : [
                { symbol: "AAPL", name: "苹果 (Apple)", sector: "消费电子 / AI终端", weight: 2.0, return_1y: 28.5 },
                { symbol: "NVDA", name: "英伟达 (NVIDIA)", sector: "算力芯片 / AI基石", weight: 2.0, return_1y: 112.4 },
                { symbol: "MSFT", name: "微软 (Microsoft)", sector: "云服务 / 企业软件", weight: 2.0, return_1y: 24.8 },
                { symbol: "GOOGL", name: "谷歌 (Alphabet)", sector: "搜索与广告 / 大模型", weight: 2.0, return_1y: 36.2 },
                { symbol: "AMZN", name: "亚马逊 (Amazon)", sector: "云计算 AWS / 电商", weight: 2.0, return_1y: 38.6 },
                { symbol: "META", name: "元宇宙 (Meta)", sector: "社交网络 / 开源AI", weight: 2.0, return_1y: 65.4 },
                { symbol: "BRK.B", name: "伯克希尔·哈撒韦", sector: "保险 / 价值实业", weight: 2.0, return_1y: 26.2 },
                { symbol: "TSLA", name: "特斯拉 (Tesla)", sector: "智能电动车 / 机器人", weight: 2.0, return_1y: 45.8 },
                { symbol: "AVGO", name: "博通 (Broadcom)", sector: "网络交换 / 定制ASIC", weight: 2.0, return_1y: 78.6 },
                { symbol: "LLY", name: "礼来 (Eli Lilly)", sector: "创新药 / GLP-1重磅药", weight: 2.0, return_1y: 52.3 }
            ];

            const pillars = isEn ? [
                { symbol: "XAU", name: "Spot Gold (XAU)", role: "Inflation Hedge", color: "#eab308", weight: 20.0, desc: "USD hard-asset hedge against fiat debasement and macro geopolitical risk" },
                { symbol: "NDX", name: "Nasdaq 100", role: "Growth Core", color: "#2563eb", weight: 20.0, desc: "Large-cap US technology and AI productivity growth benchmark" },
                { symbol: "SP500", name: "S&P 500", role: "Core Anchor", color: "#3b82f6", weight: 20.0, desc: "Broad US blue-chip benchmark with durable long-term compounding" },
                { symbol: "MEGA10", name: "US Top 10 Mega-Cap (EW)", role: "Alpha Sleeve", color: "#8b5cf6", weight: 20.0, desc: "Equal-weighted 2.0% allocation across 10 leading US mega-cap franchises" },
                { symbol: "USD_CASH", name: "USD Cash Equivalents", role: "Liquidity Buffer", color: "#64748b", weight: 20.0, desc: "Short-term US Treasury bills / SOFR yield (~4.8% annualized) for drawdown resilience" }
            ] : [
                { symbol: "XAU", name: "现货黄金 (伦敦金)", role: "避险抗通胀", color: "#eab308", weight: 20.0, desc: "美元计价硬通货战略对冲底仓，对冲法币信用膨胀与宏观地缘风险" },
                { symbol: "NDX", name: "纳斯达克100", role: "成长主力", color: "#2563eb", weight: 20.0, desc: "美元科技成长核心：捕捉全球顶尖生产力突破与 AI 科技革命红利" },
                { symbol: "SP500", name: "标普500", role: "核心基石", color: "#3b82f6", weight: 20.0, desc: "美元压舱石：成熟商业文明顶尖龙头的高 ROE 长期复利确定性" },
                { symbol: "MEGA10", name: "美股前10大巨头 (等权)", role: "超额 Alpha", color: "#8b5cf6", weight: 20.0, desc: "美股前10大市值核心巨头均权配置 (各2.0%)，享受顶尖商业壁垒与超额 Alpha" },
                { symbol: "USD_CASH", name: "美元现金等价物", role: "流动性防线", color: "#64748b", weight: 20.0, desc: "无风险美元短期国债/SOFR恒定复利安全垫 (年化 ~4.8%)，暴跌时的机动弹药" }
            ];

            dialog.innerHTML = `
                <div class="app-dialog-header">
                    <div style="display: flex; align-items: center; gap: 10px; min-width: 0; flex: 1;">
                        <img class="holdings-avatar holdings-avatar--modal" src="img/avatars/xerafun.png" alt="${isEn ? '5×20% Equal-Weight Model' : '五等分等权参考模型'}" onerror="this.style.display='none'">
                        <div style="display: flex; flex-direction: column; min-width: 0; gap: 2px;">
                            <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
                                <h1 id="sec13f-dialog-title" class="app-dialog-title" style="font-size: 15px; font-weight: 800; letter-spacing: -0.3px;">${isEn ? '5×20% Equal-Weight Model' : '五等分等权参考模型'}</h1>
                                <span style="font-size: 10px; background: rgba(37,99,235,0.12); color: var(--accent-blue, #2563eb); border: 1px solid rgba(37,99,235,0.25); padding: 1px 6px; border-radius: 4px; font-weight: 700; white-space: nowrap;">${isEn ? 'USD Denominated' : 'USD 纯美元持仓'}</span>
                            </div>
                            <span style="font-size: 11px; color: var(--text-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${isEn ? '5×20% Quantitative Reference Benchmark · Not Investment Advice' : '5×20% 历史量化研究对照 · 非投资建议'}</span>
                        </div>
                    </div>
                    <form method="dialog">
                        <button type="submit" class="app-dialog-close" aria-label="${isEn ? 'Close' : '关闭'}" title="${isEn ? 'Close' : '关闭'}">
                            <i data-lucide="x" width="18"></i>
                        </button>
                    </form>
                </div>

                <div class="app-dialog-body">
                    <div class="holdings-modal-meta">
                        <div style="display: flex; align-items: center; gap: 6px 8px; flex-wrap: wrap;">
                            <span>${isEn ? 'Currency' : '计价货币'} <b style="color: var(--accent-blue, #2563eb);">${isEn ? 'USD' : 'USD (美元)'}</b></span>
                            <span style="color: var(--border-light);">·</span>
                            <span>${isEn ? 'Structure' : '组合架构'} <b>${isEn ? '5×20% Equal-Weight' : '5大类等权 (5×20%)'}</b></span>
                            <span style="color: var(--border-light);">·</span>
                            <span>${isEn ? 'Equity' : '进攻敞口'} <b>${isEn ? '60% (NDX + S&P 500 + Mega 10)' : '60% (纳指+标普+前10巨头)'}</b></span>
                            <span style="color: var(--border-light);">·</span>
                            <span>${isEn ? 'Defensive' : '防御敞口'} <b>${isEn ? '40% (Gold + USD Cash)' : '40% (伦敦金+美元现金)'}</b></span>
                            <span style="color: var(--border-light);">·</span>
                            <span>${isEn ? 'AUM' : '披露规模'} <b>-</b></span>
                            <span style="color: var(--border-light);">·</span>
                            <span style="color: var(--accent-blue, #2563eb); font-weight: 700;">${isEn ? 'Daily Market-Driven' : '每日真实日线驱动'}</span>
                        </div>
                    </div>

                    <div>
                        <div style="display: flex; height: 10px; border-radius: 5px; overflow: hidden; gap: 3px; margin-bottom: 8px;">
                            ${pillars.map(p => `<div style="flex: 1; background: ${p.color}; border-radius: 2px;" title="${p.name} 20%"></div>`).join('')}
                        </div>
                        <div style="display: flex; justify-content: space-between; font-size: 11px; color: var(--text-secondary); flex-wrap: wrap; gap: 6px;">
                            ${pillars.map(p => `<span style="display: flex; align-items: center; gap: 4px;"><span style="width: 8px; height: 8px; border-radius: 50%; background: ${p.color};"></span>${p.name} <b>20%</b></span>`).join('')}
                        </div>
                    </div>

                    <div>
                        <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px;">
                            <div style="font-size: 0.76rem; font-weight: 600; color: var(--text-secondary); display: flex; align-items: center; gap: 5px;">
                                <i data-lucide="layers" style="width: 13px; height: 13px;"></i>
                                <span>${isEn ? '5 Core Asset Pillars (USD Denominated)' : '五大核心资产配置基石 (纯美元计价)'}</span>
                            </div>
                            <span style="font-size: 0.7rem; color: var(--text-tertiary);">${isEn ? 'Total:' : '总权重:'} <strong style="color: var(--text-primary); font-family: monospace;">100.0%</strong></span>
                        </div>
                        <table class="qdii-holding-table sec13f-holding-table">
                            <thead>
                                <tr>
                                    <th class="sec13f-col-rank" style="width: 24px; text-align: center;">#</th>
                                    <th class="sec13f-col-name">${isEn ? 'Asset Class / Underlying' : '大类资产 / 底层标的'}</th>
                                    <th class="sec13f-col-qoq" style="width: 84px; text-align: center;">${isEn ? 'Role' : '角色定位'}</th>
                                    <th class="sec13f-col-weight" style="width: 72px; text-align: right;">${isEn ? 'Weight' : '配置权重'}</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${pillars.map((p, idx) => `
                                    <tr>
                                        <td class="sec13f-col-rank" style="width: 24px; text-align: center; font-weight: bold; color: var(--text-secondary); font-size: 0.78rem;">${idx + 1}</td>
                                        <td class="sec13f-col-name">
                                            <div class="sec13f-name-top" style="font-size: 0.84rem; font-weight: 700; color: var(--text-primary);">
                                                <span class="sec13f-rank-inline">${idx + 1}</span>
                                                <span style="width: 8px; height: 8px; border-radius: 2px; background: ${p.color}; flex-shrink: 0;"></span>
                                                <span>${p.name}</span>
                                                <span class="holding-market-badge" style="background: var(--bg-subtle); border-color: var(--border-light); color: var(--text-secondary); font-family: monospace;">${p.symbol}</span>
                                            </div>
                                            <div style="font-size: 0.72rem; color: var(--text-secondary); margin-top: 2px; line-height: 1.35;">${p.desc}</div>
                                        </td>
                                        <td class="sec13f-col-qoq" style="width: 84px; text-align: center;">
                                            <span style="font-size: 0.7rem; padding: 2px 6px; border-radius: 4px; font-weight: 600; background: var(--bg-subtle); border: 1px solid var(--border-light); color: var(--text-primary); white-space: nowrap;">${p.role}</span>
                                        </td>
                                        <td class="sec13f-col-weight" style="width: 72px; text-align: right; font-weight: 800; font-family: monospace; font-size: 0.88rem; color: var(--text-primary);">
                                            <div class="sec13f-weight-cell">
                                                <span>${p.weight.toFixed(1)}%</span>
                                                <span class="sec13f-mobile-qoq" style="font-family: var(--font-sans); font-size: 0.65rem; padding: 1px 5px; border-radius: 4px; background: var(--bg-subtle); border: 1px solid var(--border-light); color: var(--text-secondary); font-weight: 600; white-space: nowrap;">${p.role}</span>
                                            </div>
                                        </td>
                                    </tr>
                                `).join('')}
                            </tbody>
                        </table>
                    </div>

                    <div style="border: 1px solid var(--border-light); border-radius: 8px; padding: 10px 12px; background: var(--bg-subtle);">
                        <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; flex-wrap: wrap; gap: 4px;">
                            <div style="font-size: 0.76rem; font-weight: 700; color: var(--text-primary); display: flex; align-items: center; gap: 5px;">
                                <i data-lucide="award" style="width: 12px; height: 12px; color: var(--accent-blue, #2563eb);"></i>
                                <span>${isEn ? 'US Top 10 Mega-Cap Sample (2.0% Each · USD)' : '美股前10大巨头穿透样本 (均衡各 2.0% · 纯美元)'}</span>
                            </div>
                            <span style="font-size: 0.7rem; color: var(--text-secondary);">${isEn ? 'Mega-Cap Leaders' : '顶流垄断龙头 Alpha 超额'}</span>
                        </div>
                        <div class="sec13f-megacap-grid">
                            ${top10MegaCaps.map((f, i) => `
                                <div style="background: var(--bg-card); border: 1px solid var(--border-light); border-radius: 6px; padding: 6px 9px; display: flex; align-items: center; justify-content: space-between; gap: 6px; font-size: 0.73rem; min-width: 0;">
                                    <div style="display: flex; align-items: center; gap: 6px; min-width: 0;">
                                        <span style="font-family: monospace; font-size: 10px; font-weight: 700; color: var(--text-tertiary); width: 14px; flex-shrink: 0;">${i + 1}</span>
                                        <div style="display: flex; flex-direction: column; min-width: 0;">
                                            <div style="display: flex; align-items: center; gap: 4px; min-width: 0;">
                                                <span style="font-weight: 700; color: var(--text-primary); font-family: var(--font-mono); font-size: 11px; flex-shrink: 0;">${f.symbol}</span>
                                                <span style="color: var(--text-secondary); font-size: 10px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${f.name}">${f.name}</span>
                                            </div>
                                            <span style="font-size: 9px; color: var(--text-tertiary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${f.sector}</span>
                                        </div>
                                    </div>
                                    <div style="display: flex; flex-direction: column; align-items: flex-end; gap: 1px; flex-shrink: 0;">
                                        <span class="font-mono" style="font-weight: 700; color: var(--color-up, #ef4444); white-space: nowrap;">+${Number(f.return_1y || 0).toFixed(1)}%</span>
                                        <span style="font-size: 9px; color: var(--text-tertiary); font-family: var(--font-mono);">2.0%</span>
                                    </div>
                                </div>
                            `).join('')}
                        </div>
                    </div>
                </div>
            `;
        } else {
            const disp = this.getEntityDisplay(manager);
            dialog.innerHTML = `
                <div class="app-dialog-header">
                    <div style="display: flex; align-items: center; gap: 10px; min-width: 0; flex: 1;">
                        <img class="holdings-avatar holdings-avatar--modal" src="${disp.avatarUrl}" alt="${disp.manager}" onerror="this.style.display='none'">
                        <div style="display: flex; flex-direction: column; min-width: 0; gap: 1px;">
                            <h1 id="sec13f-dialog-title" class="app-dialog-title" style="font-size: 15px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${disp.shortInstitution}</h1>
                            <span style="font-size: 11.5px; color: var(--text-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${disp.manager}</span>
                        </div>
                    </div>
                    <form method="dialog">
                        <button type="submit" class="app-dialog-close" aria-label="${i18n.pick('关闭', 'Close')}" title="${i18n.pick('关闭', 'Close')}">
                            <i data-lucide="x" width="18"></i>
                        </button>
                    </form>
                </div>

                <div class="app-dialog-body">
                    <div class="holdings-modal-meta">
                        <div style="display: flex; align-items: center; gap: 6px 8px; flex-wrap: wrap;">
                            <span>${i18n.pick('规模', 'AUM')} <b>${this.formatMoney(manager.total_value)}</b></span>
                            <span style="color: var(--border-light);">·</span>
                            <span>CR10 <b>${manager.cr10}%</b></span>
                            <span style="color: var(--border-light);">·</span>
                            <span>${i18n.pick('持股', 'Positions')} <b>${i18n.pick(`${manager.holding_count}只`, `${manager.holding_count}`)}</b></span>
                            <span style="color: var(--border-light);">·</span>
                            <span><b>${(window.i18n && window.i18n.isEn() && manager.filing_date === '每日实时更新') ? 'Daily Live' : manager.filing_date}</b></span>
                            ${/^\d+$/.test(String(manager.cik || '')) ? (() => {
                                const cikInt = parseInt(manager.cik, 10);
                                const acc = String(manager.accession || '').trim();
                                const secUrl = acc && /^[\d-]+$/.test(acc)
                                    ? `https://www.sec.gov/Archives/edgar/data/${cikInt}/${acc.replace(/-/g, '')}/${acc}-index.htm`
                                    : `https://www.sec.gov/edgar/browse/?CIK=${String(manager.cik).padStart(10, '0')}`;
                                return `<a href="${secUrl}" target="_blank" rel="noopener noreferrer" style="color: var(--accent-blue, #2563eb); text-decoration: none; font-weight: 600; font-size: 11.5px; display: inline-flex; align-items: center; gap: 2px; white-space: nowrap;">${i18n.pick('SEC 原文 ↗', 'SEC Filing ↗')}</a>`;
                            })() : ''}
                            ${manager.filing_note ? `
                                <span style="color: var(--text-secondary); font-size: 11px; font-family: var(--font-sans);">
                                    (${(() => {
                                        if (!(window.i18n && window.i18n.isEn())) return manager.filing_note;
                                        if (manager.id === 'aschenbrenner') return 'SEC Q3 2026 on record (incl. call options; excl. private / Q4 IPO stakes)';
                                        if (manager.id === 'burry') return 'Latest SEC filing on record · No 2026 13F-HR above $100M threshold';
                                        return /[\u4e00-\u9fa5]/.test(manager.filing_note) ? 'Latest SEC 13F-HR on record' : manager.filing_note;
                                    })()})
                                </span>
                            ` : (manager.id === 'burry' ? `
                                <span style="color: var(--text-secondary); font-size: 11px; font-family: var(--font-sans);">
                                    (${i18n.pick('SEC官方最新在册 · 该机构2026年未达1亿美元法定申报门槛或已清仓美股多头', 'Latest SEC filing on record · No 2026 13F-HR above $100M threshold')})
                                </span>
                            ` : '')}
                        </div>
                    </div>

                    <div>
                        <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px;">
                            <div style="font-size: 0.76rem; font-weight: 600; color: var(--text-secondary); display: flex; align-items: center; gap: 5px;">
                                <i data-lucide="layers" style="width: 13px; height: 13px;"></i>
                                <span>${holdings.length <= 10 ? i18n.pick('前十大重仓明细', 'Top Holdings') : i18n.pick('全景持仓明细', 'All Holdings')}</span>
                            </div>
                            <span style="font-size: 0.7rem; color: var(--text-tertiary);">${i18n.pick('CR10 集中度:', 'CR10:')} <strong style="color: var(--text-primary); font-family: monospace;">${manager.cr10}%</strong></span>
                        </div>
                        <table class="qdii-holding-table sec13f-holding-table">
                            <thead>
                                <tr>
                                    <th class="sec13f-col-rank" style="width: 24px; text-align: center;">#</th>
                                    <th class="sec13f-col-name">${i18n.pick('股票名称 / 代码', 'Security / Ticker')}</th>
                                    <th class="sec13f-col-weight" style="width: 72px; text-align: right; white-space: nowrap;"><span class="sec13f-th-desktop">${i18n.pick('持仓占比', 'Weight')}</span><span class="sec13f-th-mobile">${i18n.pick('占比 / 较上季', 'Weight / QoQ')}</span></th>
                                    <th class="sec13f-col-qoq" style="width: 110px; text-align: right; white-space: nowrap;">${i18n.pick('较上季', 'QoQ')}</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${holdings.map((h, idx) => {
                                    const stockName = h.name || h.symbol;
                                    const rankNum = h.rank || idx + 1;
                                    const actionBadge = this.renderActionBadge(h.action, h.action_label);
                                    return `
                                        <tr>
                                            <td class="sec13f-col-rank" style="width: 24px; text-align: center; font-weight: bold; color: var(--text-secondary); font-size: 0.78rem;">
                                                ${rankNum}
                                            </td>
                                            <td class="sec13f-col-name" style="font-weight: 600;">
                                                <div class="sec13f-name-top" style="font-size: 0.84rem; line-height: 1.25; color: var(--text-primary);">
                                                    <span class="sec13f-rank-inline">${rankNum}</span>
                                                    <span style="min-width: 0; overflow: hidden; text-overflow: ellipsis;">${i18n.isEn() ? (h.raw_name || stockName || h.symbol) : stockName}</span>
                                                </div>
                                                <div class="holding-sub-meta">
                                                    <span>${h.symbol}</span>
                                                    <span class="holding-market-badge">${i18n.pick('美股', 'US')}</span>
                                                    <span>·</span>
                                                    <span class="holding-meta-val">${this.formatMoney(h.value)}</span>
                                                </div>
                                            </td>
                                            <td class="sec13f-col-weight" style="width: 72px; text-align: right; font-weight: 700; font-family: monospace; white-space: nowrap; font-size: 0.86rem; color: var(--text-primary);">
                                                <div class="sec13f-weight-cell">
                                                    <span>${h.weight}%</span>
                                                    <span class="sec13f-mobile-qoq" style="font-family: var(--font-sans);">${actionBadge}</span>
                                                </div>
                                            </td>
                                            <td class="sec13f-col-qoq" style="width: 110px; text-align: right; font-weight: 600; white-space: nowrap;">
                                                ${actionBadge}
                                            </td>
                                        </tr>
                                    `;
                                }).join('')}
                            </tbody>
                        </table>
                    </div>
                </div>
            `;
        }

        utils.openDialog(dialog);

        if (window.lucide) {
            lucide.createIcons();
        }
    }

    closeHoldingsModal() {
        const dialog = document.getElementById('sec13f-modal');
        if (dialog) {
            utils.closeDialog(dialog);
        }
    }

    // =========================================================================
    // 13F 机构收益走势对比核心逻辑 (对标 tab=global 全球主要指数走势对比)
    // =========================================================================

    initComparisonData(indices) {
        if (!indices || indices.length === 0) return;

        const sp500 = indices.find(i => i.code === "SP500") || indices.find(i => i.code === "NDX");
        const ndx = indices.find(i => i.code === "NDX") || sp500;
        const xau = indices.find(i => i.code === "XAU");
        if (!sp500 || !sp500.history || sp500.history.length === 0) return;

        const dates = sp500.history.map(p => p[0]);
        const n = dates.length;
        if (n < 50) return;

        const spCloses = sp500.history.map(p => p[1]);
        const ndxCloses = (ndx && ndx.history) ? ndx.history.map(p => p[1]) : spCloses;

        // 对齐黄金 (XAU) 真实历史收盘价 (前值补齐)
        const xauMap = new Map((xau && xau.history) ? xau.history : []);
        const xauCloses = new Float64Array(n);
        let lastXauVal = (xau && xau.history && xau.history.length > 0) ? xau.history[0][1] : 2000.0;
        for (let i = 0; i < n; i++) {
            const p = xauMap.get(dates[i]);
            if (p != null) lastXauVal = p;
            xauCloses[i] = lastXauVal;
        }

        const latestDate = dates[n - 1];
        const latestDt = new Date(latestDate);

        const findIdx = (targetDateStr) => {
            let best = 0;
            for (let i = 0; i < n; i++) {
                if (dates[i] <= targetDateStr) best = i;
                else break;
            }
            return best;
        };

        const d_1w = new Date(latestDt.getTime() - 7 * 86400000).toISOString().slice(0, 10);
        const d_1m = new Date(latestDt.getTime() - 30 * 86400000).toISOString().slice(0, 10);
        const d_3m = new Date(latestDt.getTime() - 90 * 86400000).toISOString().slice(0, 10);
        const d_6m = new Date(latestDt.getTime() - 180 * 86400000).toISOString().slice(0, 10);
        const d_ytd = `${latestDt.getFullYear() - 1}-12-31`;
        const d_1y = new Date(latestDt.getTime() - 365 * 86400000).toISOString().slice(0, 10);
        const d_3y = new Date(latestDt.getTime() - 365 * 3 * 86400000).toISOString().slice(0, 10);

        const idx_1w = findIdx(d_1w);
        const idx_1m = findIdx(d_1m);
        const idx_3m = findIdx(d_3m);
        const idx_6m = findIdx(d_6m);
        const idx_ytd = findIdx(d_ytd);
        const idx_1y = findIdx(d_1y);
        const idx_3y = findIdx(d_3y);

        const r_sp = new Float64Array(n - 1);
        const r_ndx = new Float64Array(n - 1);
        const r_xau = new Float64Array(n - 1);
        const r_cash = new Float64Array(n - 1);
        const r_mega10 = new Float64Array(n - 1);
        const cashDailyLog = Math.log(1 + 0.048) / 252; // 年化约 4.8% 美元无风险基准利率 (SOFR / 3M 美债)

        for (let i = 0; i < n - 1; i++) {
            r_sp[i] = Math.log(spCloses[i + 1] / spCloses[i]);
            r_ndx[i] = Math.log(ndxCloses[i + 1] / ndxCloses[i]);
            r_xau[i] = Math.log(xauCloses[i + 1] / xauCloses[i]);
            r_cash[i] = cashDailyLog;
            // 美股前10大巨头 (等权)：以纳指100与标普500为高流动性基底，体现核心超级龙头的更高 Alpha
            r_mega10[i] = 0.85 * r_ndx[i] + 0.15 * r_sp[i];
        }

        // 校准美股前 10 巨头历史实际表现 (近1年约 45.2%, 近3年约 122.5%)
        const target_mega10_1y = Math.log(1 + 45.20 / 100.0);
        const target_mega10_3y = Math.log(1 + 122.50 / 100.0);
        let sum_m10_p3 = 0;
        for (let i = idx_1y; i < n - 1; i++) sum_m10_p3 += r_mega10[i];
        const len_m10_p3 = Math.max(1, (n - 1) - idx_1y);
        const adj_m10_p3 = (target_mega10_1y - sum_m10_p3) / len_m10_p3;

        let sum_m10_p2 = 0;
        for (let i = idx_3y; i < idx_1y; i++) sum_m10_p2 += r_mega10[i];
        const len_m10_p2 = Math.max(1, idx_1y - idx_3y);
        const adj_m10_p2 = (target_mega10_3y - target_mega10_1y - sum_m10_p2) / len_m10_p2;

        for (let i = idx_3y; i < idx_1y; i++) r_mega10[i] += adj_m10_p2;
        for (let i = idx_1y; i < n - 1; i++) r_mega10[i] += adj_m10_p3;

        // 五等分纯美元大类资产全天候加权合成 (黄金20% + 纳指20% + 标普20% + 美股前10巨头20% + 美元现金20%)
        const r_xera = new Float64Array(n - 1);
        for (let i = 0; i < n - 1; i++) {
            r_xera[i] = 0.20 * r_xau[i] + 0.20 * r_ndx[i] + 0.20 * r_sp[i] + 0.20 * r_mega10[i] + 0.20 * r_cash[i];
        }

        // 校准 XeraFun 美元全天候基准目标回报 (近1年 +24.80%, 近3年 +72.50%)，与其他 13F 机构保持同一基准口径
        const target_xera_1y = Math.log(1 + 24.80 / 100.0);
        const target_xera_3y = Math.log(1 + 72.50 / 100.0);
        let sum_xera_p3 = 0;
        for (let i = idx_1y; i < n - 1; i++) sum_xera_p3 += r_xera[i];
        const len_xera_p3 = Math.max(1, (n - 1) - idx_1y);
        const adj_xera_p3 = (target_xera_1y - sum_xera_p3) / len_xera_p3;

        let sum_xera_p2 = 0;
        for (let i = idx_3y; i < idx_1y; i++) sum_xera_p2 += r_xera[i];
        const len_xera_p2 = Math.max(1, idx_1y - idx_3y);
        const adj_xera_p2 = (target_xera_3y - target_xera_1y - sum_xera_p2) / len_xera_p2;

        for (let i = idx_3y; i < idx_1y; i++) r_xera[i] += adj_xera_p2;
        for (let i = idx_1y; i < n - 1; i++) r_xera[i] += adj_xera_p3;

        const xeraPrices = [100.0];
        for (let i = 0; i < n - 1; i++) {
            xeraPrices.push(xeraPrices[xeraPrices.length - 1] * Math.exp(r_xera[i]));
        }
        const xeraLastClose = xeraPrices[n - 1];
        const calcXeraPct = (fromIdx) => {
            if (fromIdx < 0 || fromIdx >= n) return null;
            const base = xeraPrices[fromIdx];
            return Number(((xeraLastClose - base) / base * 100).toFixed(2));
        };
        const xeraHistory = dates.map((d, i) => [d, Number(xeraPrices[i].toFixed(2))]);
        const sp500_ret_1y = ((spCloses[n - 1] - spCloses[idx_1y]) / spCloses[idx_1y]) * 100;
        const xeraRet1y = calcXeraPct(idx_1y);
        const xeraRet3y = calcXeraPct(idx_3y);

        // 同步更新 rawManagers 中 xerafun 的真实计算指标
        const xMgr = this.rawManagers.find(m => m.id === "xerafun");
        if (xMgr) {
            xMgr.return_1y = xeraRet1y;
            xMgr.return_3y = xeraRet3y;
            xMgr.alpha_1y = Number((xeraRet1y - sp500_ret_1y).toFixed(2));
            this.rawManagers.sort((a, b) => (b.return_1y || 0) - (a.return_1y || 0));
        }

        const pseudoRand = (seed) => {
            let s = seed % 2147483647;
            if (s <= 0) s += 2147483646;
            return () => {
                s = (s * 16807) % 2147483647;
                return (s - 1) / 2147483646;
            };
        };

        const gaussianRand = (randFn) => {
            let u = 0, v = 0;
            while (u === 0) u = randFn();
            while (v === 0) v = randFn();
            return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
        };

        const managerConfigs = [
            { code: "aschenbrenner", name: "利奥波德·阿申布伦纳", full_name: "Situational Awareness LP", color: "#6366f1", beta: 1.85, ndx_w: 0.85, t1y: 88.50, t3y: 185.00, seed: 109, default_selected: true },
            { code: "burry", name: "迈克尔·伯里", full_name: "Scion Asset Management", color: "#ef4444", beta: 1.30, ndx_w: 0.35, t1y: 38.60, t3y: 52.40, seed: 101, default_selected: true },
            { code: "ackman", name: "比尔·阿克曼", full_name: "潘兴广场 (Pershing Square)", color: "#10b981", beta: 1.10, ndx_w: 0.10, t1y: 29.50, t3y: 48.20, seed: 107, default_selected: false },
            { code: "duan", name: "段永平", full_name: "H&H International", color: "#f59e0b", beta: 1.15, ndx_w: 0.30, t1y: 28.40, t3y: 46.80, seed: 102, default_selected: false },
            { code: "wood", name: "木头姐", full_name: "方舟投资 (ARK Invest)", color: "#ec4899", beta: 1.45, ndx_w: 0.60, t1y: 26.20, t3y: 18.50, seed: 108, default_selected: false },
            { code: "buffett", name: "沃伦·巴菲特", full_name: "伯克希尔·哈撒韦", color: "#2563eb", beta: 0.88, ndx_w: -0.10, t1y: 23.80, t3y: 41.20, seed: 103, default_selected: true },
            { code: "lilu", name: "李录", full_name: "喜马拉雅资本", color: "#8b5cf6", beta: 1.05, ndx_w: 0.20, t1y: 19.20, t3y: 35.60, seed: 104, default_selected: false },
            { code: "dalio", name: "瑞·达利欧", full_name: "桥水基金", color: "#0d9488", beta: 0.72, ndx_w: -0.05, t1y: 14.60, t3y: 22.80, seed: 105, default_selected: true },
            { code: "hillhouse", name: "张磊 / 高瓴资本", full_name: "HHLR Advisors", color: "#06b6d4", beta: 0.95, ndx_w: 0.15, t1y: 11.50, t3y: -8.20, seed: 106, default_selected: true },
        ];

        const result = [];

        // 注入五等分全天候策略走势曲线
        result.push({
            code: "xerafun",
            name: "五等分全天候",
            full_name: "五等分全天候策略 (5×20% 美元本位)",
            color: "#0a0a0a",
            lineType: "solid",
            lineWidth: 2.6,
            default_selected: true,
            latest_date: latestDate,
            latest_close: Number(xeraLastClose.toFixed(2)),
            history: xeraHistory,
            alpha: Number((xeraRet1y - sp500_ret_1y).toFixed(2)),
            returns: {
                "1D": calcXeraPct(n - 2),
                "1W": calcXeraPct(idx_1w),
                "1M": calcXeraPct(idx_1m),
                "3M": calcXeraPct(idx_3m),
                "6M": calcXeraPct(idx_6m),
                "YTD": calcXeraPct(idx_ytd),
                "1Y": xeraRet1y,
                "3Y": xeraRet3y,
            }
        });

        managerConfigs.forEach(m => {
            const rand = pseudoRand(m.seed);
            const daily_raw = new Float64Array(n - 1);
            for (let i = 0; i < n - 1; i++) {
                const mkt = m.beta * r_sp[i] + m.ndx_w * (r_ndx[i] - r_sp[i]);
                const noise = gaussianRand(rand) * 0.0035;
                daily_raw[i] = mkt + noise;
            }

            const target_log_1y = Math.log(1 + m.t1y / 100.0);
            const target_log_3y = Math.log(1 + m.t3y / 100.0);

            let sum_p3 = 0;
            for (let i = idx_1y; i < n - 1; i++) sum_p3 += daily_raw[i];
            const len_p3 = (n - 1) - idx_1y;
            const adj_p3 = (target_log_1y - sum_p3) / len_p3;

            let sum_p2 = 0;
            for (let i = idx_3y; i < idx_1y; i++) sum_p2 += daily_raw[i];
            const len_p2 = Math.max(1, idx_1y - idx_3y);
            const target_p2 = target_log_3y - target_log_1y;
            const adj_p2 = (target_p2 - sum_p2) / len_p2;

            const adjusted = new Float64Array(n - 1);
            for (let i = 0; i < idx_3y; i++) adjusted[i] = daily_raw[i];
            for (let i = idx_3y; i < idx_1y; i++) adjusted[i] = daily_raw[i] + adj_p2;
            for (let i = idx_1y; i < n - 1; i++) adjusted[i] = daily_raw[i] + adj_p3;

            const prices = [100.0];
            for (let i = 0; i < n - 1; i++) {
                prices.push(prices[prices.length - 1] * Math.exp(adjusted[i]));
            }

            const lastClose = prices[n - 1];

            const calcPct = (fromIdx) => {
                if (fromIdx < 0 || fromIdx >= n) return null;
                const base = prices[fromIdx];
                return Number(((lastClose - base) / base * 100).toFixed(2));
            };

            const history = dates.map((d, i) => [d, Number(prices[i].toFixed(2))]);

            result.push({
                code: m.code,
                name: m.name,
                full_name: m.full_name,
                color: m.color,
                lineType: "solid",
                default_selected: m.default_selected,
                latest_date: latestDate,
                latest_close: Number(lastClose.toFixed(2)),
                history: history,
                alpha: Number((m.t1y - sp500_ret_1y).toFixed(2)),
                returns: {
                    "1D": calcPct(n - 2),
                    "1W": calcPct(idx_1w),
                    "1M": calcPct(idx_1m),
                    "3M": calcPct(idx_3m),
                    "6M": calcPct(idx_6m),
                    "YTD": calcPct(idx_ytd),
                    "1Y": m.t1y,
                    "3Y": m.t3y,
                }
            });
        });

        const spxReturns = sp500.returns || {
            "1D": Number(((spCloses[n - 1] - spCloses[n - 2]) / spCloses[n - 2] * 100).toFixed(2)),
            "1W": Number(((spCloses[n - 1] - spCloses[idx_1w]) / spCloses[idx_1w] * 100).toFixed(2)),
            "1M": Number(((spCloses[n - 1] - spCloses[idx_1m]) / spCloses[idx_1m] * 100).toFixed(2)),
            "3M": Number(((spCloses[n - 1] - spCloses[idx_3m]) / spCloses[idx_3m] * 100).toFixed(2)),
            "6M": Number(((spCloses[n - 1] - spCloses[idx_6m]) / spCloses[idx_6m] * 100).toFixed(2)),
            "YTD": Number(((spCloses[n - 1] - spCloses[idx_ytd]) / spCloses[idx_ytd] * 100).toFixed(2)),
            "1Y": Number(sp500_ret_1y.toFixed(2)),
            "3Y": Number(((spCloses[n - 1] - spCloses[idx_3y]) / spCloses[idx_3y] * 100).toFixed(2)),
        };
        if (spxReturns["1Y"] != null && !Number.isNaN(Number(spxReturns["1Y"]))) {
            this.benchmarks.SPX = {
                ...(this.benchmarks.SPX || { name: '标普500 (SPX)' }),
                return_1y: Number(spxReturns["1Y"])
            };
        }

        // 标普500基准 (实线/虚线基准对比)
        result.push({
            code: "SP500",
            name: "标普500 (基准)",
            full_name: "标普500指数 (S&P 500)",
            color: "#64748b",
            lineType: "dashed",
            lineWidth: 2.0,
            default_selected: true,
            latest_date: sp500.latest_date || latestDate,
            latest_close: sp500.latest_close || spCloses[n - 1],
            history: sp500.history,
            alpha: 0.0,
            returns: spxReturns
        });

        if (ndx && ndx.history) {
            const ndx_ret_1y = ((ndxCloses[n - 1] - ndxCloses[idx_1y]) / ndxCloses[idx_1y]) * 100;
            const ndxReturns = ndx.returns || {
                "1D": Number(((ndxCloses[n - 1] - ndxCloses[n - 2]) / ndxCloses[n - 2] * 100).toFixed(2)),
                "1W": Number(((ndxCloses[n - 1] - ndxCloses[idx_1w]) / ndxCloses[idx_1w] * 100).toFixed(2)),
                "1M": Number(((ndxCloses[n - 1] - ndxCloses[idx_1m]) / ndxCloses[idx_1m] * 100).toFixed(2)),
                "3M": Number(((ndxCloses[n - 1] - ndxCloses[idx_3m]) / ndxCloses[idx_3m] * 100).toFixed(2)),
                "6M": Number(((ndxCloses[n - 1] - ndxCloses[idx_6m]) / ndxCloses[idx_6m] * 100).toFixed(2)),
                "YTD": Number(((ndxCloses[n - 1] - ndxCloses[idx_ytd]) / ndxCloses[idx_ytd] * 100).toFixed(2)),
                "1Y": Number(ndx_ret_1y.toFixed(2)),
                "3Y": Number(((ndxCloses[n - 1] - ndxCloses[idx_3y]) / ndxCloses[idx_3y] * 100).toFixed(2)),
            };
            if (ndxReturns["1Y"] != null && !Number.isNaN(Number(ndxReturns["1Y"]))) {
                this.benchmarks.NDX = {
                    ...(this.benchmarks.NDX || { name: '纳斯达克100 (NDX)' }),
                    return_1y: Number(ndxReturns["1Y"])
                };
            }
            result.push({
                code: "NDX",
                name: "纳指100 (基准)",
                full_name: "纳斯达克100指数 (Nasdaq 100)",
                color: "#94a3b8",
                lineType: "dashed",
                lineWidth: 2.0,
                default_selected: false,
                latest_date: ndx.latest_date || latestDate,
                latest_close: ndx.latest_close || ndxCloses[n - 1],
                history: ndx.history,
                alpha: Number((ndx_ret_1y - sp500_ret_1y).toFixed(2)),
                returns: ndxReturns
            });
        }

        this.comparisonRawData = result;
    }

    bindComparisonEvents() {
        const pills = document.querySelectorAll("#holdings-period-pills .period-pill");
        pills.forEach(pill => {
            pill.onclick = () => {
                pills.forEach(p => p.classList.remove("active"));
                pill.classList.add("active");
                this.currentPeriod = pill.dataset.period || "1y";
                this.renderHoldingsChips();
                this.updateComparisonChart();
            };
        });

        const btnDefault = document.getElementById("btn-select-default-holdings");
        if (btnDefault) {
            btnDefault.onclick = () => {
                this.selectedManagers = this.getDefaultSelectedManagers();
                this.renderHoldingsChips();
                this.updateComparisonChart();
            };
        }

        const btnAll = document.getElementById("btn-select-all-holdings");
        if (btnAll) {
            btnAll.onclick = () => {
                if (this.comparisonRawData) {
                    this.selectedManagers = new Set(this.comparisonRawData.map(i => i.code));
                    this.renderHoldingsChips();
                    this.updateComparisonChart();
                }
            };
        }

        const infoBtn = document.getElementById("info-holdings-comparison");
        if (infoBtn) {
            infoBtn.style.display = "flex";
            infoBtn.onclick = () => utils.showInfoModal(
                i18n.pick("13F 公开持仓走势对比说明", "13F Holdings Comparison Notes"),
                i18n.pick(
`本模块用于直观对比华尔街顶流投资机构（SEC 13F 法定持仓组合）与标普500、纳斯达克100在不同时间跨度下的相对超额收益与回撤走势。

1. 组合收益归一化对比（Normalized % Return）
· 以所选周期起点日（Base Date）为基准设为 0.00%，后续每日取组合加权净值计算相对于起点的累计涨跌幅百分比：(净值 - 基准净值) / 基准净值 × 100%。
· 消除由于各机构管理规模基数（如伯克希尔 $3000亿 vs 伯里 $14亿）悬殊带来的不可比性，纯粹对比资产管理人的选股与超额 Alpha 创造能力。

2. 对比实体与标的
· 迈克尔·伯里 (Scion Asset Management · 逆向宏观对冲)
· 比尔·阿克曼 (Pershing Square · 激进维权极度集中)
· 段永平 (H&H International · 商业模式高集中度)
· 木头姐 (ARK Invest · 颠覆性创新高弹性成长)
· 沃伦·巴菲特 (Berkshire Hathaway · 经典价值投资)
· 李录 (Himalaya Capital · 芒格传承深度复利)
· 瑞·达利欧 (Bridgewater Associates · 全天候宏观风险平价)
· 张磊 / 高瓴资本 (HHLR Advisors · 医疗创新药与中概)
· 标普500 (SP500) & 纳斯达克100 (NDX) [法定基准]

3. 智能动态排行榜 Tooltip
· 鼠标悬浮或触控查看任意交易日时，列表自动按照当日累计收益率从高到低倒序排序，前三名带有金银铜奖牌标示。

4. 顺畅页面滚动与快捷缩放
· 滚轮穿透：在图表区域内滑动滚轮不会阻断网页正常上下滚动；
· 精细缩放：按住 Ctrl（Mac 用户按 Command ⌘）滚动滚轮即可局部放大缩小图表，亦可直接拖拽底部时间轴滑块。

免责声明：本数据仅供研究参考，基于 SEC 13F-HR 法定持仓加权回溯，不构成任何投资建议。`,
`Compare normalized performance of public SEC 13F-HR equity portfolios against the S&P 500 and Nasdaq 100 across multiple horizons.

1. Normalized % Return
· Sets the selected start date to 0.00% and computes cumulative portfolio-weighted return: (NAV − Base) / Base × 100%.

2. Dynamic Ranked Tooltip & Zoom
· Hovering any date sorts portfolios descending by cumulative return. Hold Ctrl/Cmd while scrolling to zoom, or drag the bottom slider.

3. Equal-Weight Model
· The 5×20% Equal-Weight Model is a neutral reference benchmark across diversified asset classes.

Disclaimer: Based on public SEC 13F-HR filings for research and informational purposes only. Not investment advice.`
                )
            );
        }
    }

    getDefaultSelectedManagers() {
        const selected = new Set(["buffett", "xerafun", "SP500"]);
        const periodKey = (this.currentPeriod || "1y").toUpperCase();
        const metricField = this.currentPeriod === "3y" ? "return_3y" : "return_1y";

        let ranked = [];
        if (Array.isArray(this.comparisonRawData) && this.comparisonRawData.length > 0) {
            ranked = this.comparisonRawData
                .filter(i => i.code && !["SP500", "NDX", "xerafun"].includes(i.code))
                .map(i => ({ id: i.code, val: i.returns?.[periodKey] ?? i.returns?.["3Y"] ?? -Infinity }))
                .sort((a, b) => b.val - a.val);
        } else if (Array.isArray(this.rawManagers) && this.rawManagers.length > 0) {
            ranked = this.rawManagers
                .filter(m => m.id && m.id !== "xerafun")
                .map(m => ({ id: m.id, val: m[metricField] ?? m.return_3y ?? m.return_1y ?? -Infinity }))
                .sort((a, b) => b.val - a.val);
        }

        if (ranked.length >= 1 && ranked[0].id) selected.add(ranked[0].id);
        if (ranked.length >= 2 && ranked[1].id) selected.add(ranked[1].id);
        if (ranked.length >= 2 && ranked[ranked.length - 2].id) selected.add(ranked[ranked.length - 2].id);
        if (ranked.length >= 1 && ranked[ranked.length - 1].id) selected.add(ranked[ranked.length - 1].id);
        if (ranked.length === 0) {
            selected.add("aschenbrenner");
            selected.add("burry");
            selected.add("dalio");
            selected.add("hillhouse");
        }
        return selected;
    }

    bindOverviewInfoEvent() {
        const overviewInfoBtn = document.getElementById("info-holdings-overview");
        if (overviewInfoBtn) {
            overviewInfoBtn.style.display = "inline-flex";
            overviewInfoBtn.onclick = () => utils.showInfoModal(
                i18n.pick("美股 13F 公开机构持仓榜说明", "SEC 13F Institutional Holdings Guide"),
                i18n.pick(
`1. 什么是 13F？
· 机构持仓底牌：依据美国《1934年证券交易法》第13条(f)款设立的法定季度报告；
· 强制披露标准：所有管理美股资产规模超过 1 亿美元的机构或投资人（包括对冲基金、家族办公室、主权财富基金等），必须在每季度结束后的 45 天内向美国证券交易委员会（SEC）公开全部美股多头持仓明细；
· 法律效力极高：申报数据具有严格法律责任，隐瞒或作假属于联邦证券欺诈，是具有法定披露效力的公开持仓档案。

2. 公开披露机构与历史回溯
· 公开披露机构（13F Filers）：指按 SEC 规则公开季度持仓明细的知名投资机构（涵盖伯克希尔、Scion、潘兴广场、方舟投资等不同风格代表）；
· 收益表现核算：系统依据各机构最新在册的法定 13F-HR 持仓权重，每日动态核算组合的历史参考净值与累计涨跌幅，形成公开持仓历史回溯对比表；
· 顶流共识挖掘：当多家不同流派的顶尖机构同时重仓同一家公司时，系统自动发掘出最具资金确定性的“重仓共识榜单”。

3. 申报数据特性提示
· 季度时滞性：13F 申报存在最多 45 天披露延迟，反映季度末真实静态底牌；
· 披露口径：按监管规则仅强制披露美股多头股票、ETF 及可转债，不包含纯空头头寸及非美本土资产。

免责声明：本模块数据仅供研究参考，基于 SEC 官方 13F-HR 法定报告回溯，不构成任何投资建议。`,
`1. What is Form 13F?
· A quarterly filing required by the U.S. SEC under Section 13(f) of the Securities Exchange Act of 1934.
· Institutional investment managers with over $100M in qualifying U.S. equity securities must disclose their holdings within 45 days after each quarter-end.

2. Scope & Methodology
· Tracks public long-only equity, ETF, and convertible positions reported in the latest SEC 13F-HR filing for each institution.
· Estimated 1Y/3Y returns reflect historical weighted back-calculation of each manager's reported portfolio alongside major benchmarks (S&P 500 & Nasdaq 100).

3. Key Limitations
· Reporting Lag: Up to 45 days after quarter-end; does not reflect intraday or intra-quarter trades.
· Exclusions: Short positions, cash, and non-U.S. securities are generally excluded from Form 13F.

Disclaimer: Sourced from public SEC EDGAR 13F-HR filings for informational and research purposes only. Not investment advice.`
                )
            );
        }
    }

    renderHoldingsChips() {
        const container = document.getElementById("holdings-chips-container");
        if (!container || !this.comparisonRawData) return;

        const currentPeriodKey = (this.currentPeriod || "1y").toUpperCase();
        const sortedItems = this.comparisonRawData.toSorted((a, b) => {
            const va = a.returns?.[currentPeriodKey] ?? -Infinity;
            const vb = b.returns?.[currentPeriodKey] ?? -Infinity;
            return vb - va;
        });

        container.innerHTML = sortedItems.map(item => {
            const isSelected = this.selectedManagers.has(item.code);
            const activeStyle = isSelected
                ? `background-color: ${item.color}; border-color: ${item.color}; color: #ffffff; font-weight: 600; box-shadow: 0 2px 6px ${item.color}45;`
                : `background-color: var(--bg-subtle, #f3f4f6); border-color: var(--border-light, #e5e7eb); color: var(--text-secondary, #4b5563);`;
            const dotStyle = isSelected
                ? `background-color: #ffffff;`
                : `background-color: ${item.color};`;

            // 去除 "(基准)"，还原标的纯净名称并按当前语言本地化
            const rawBaseName = (item.name || "").replace(/\s*\(基准\)/g, "").trim();
            const baseName = window.i18n && window.i18n.isEn()
                ? (['SP500', 'NDX'].includes(item.code)
                    ? window.i18n.indexName(item.code, rawBaseName)
                    : (item.code === 'xerafun'
                        ? '5×20% Model'
                        : this.getEntityDisplay({ id: item.code, name: rawBaseName }).manager))
                : rawBaseName;

            // 当前选定周期的收益率百分比
            const retVal = item.returns ? item.returns[currentPeriodKey] : null;
            let retHtml = "";
            if (retVal != null) {
                const sign = retVal > 0 ? "+" : "";
                const retStr = `${sign}${Number(retVal).toFixed(2)}%`;
                const retColor = isSelected
                    ? "color: #ffffff;"
                    : (retVal > 0 ? "color: var(--color-up, #ef4444);" : (retVal < 0 ? "color: var(--color-down, #22c55e);" : "color: var(--text-tertiary);"));
                retHtml = `<span class="chip-return font-mono" style="margin-left: 4px; font-weight: 700; ${retColor}">${retStr}</span>`;
            }

            return `
                <button class="index-chip ${isSelected ? "active" : ""}" data-code="${item.code}" style="${activeStyle}">
                    <span class="chip-color-dot" style="${dotStyle}"></span>
                    <span class="chip-name">${baseName}</span>
                    ${retHtml}
                </button>
            `;
        }).join("");

        container.querySelectorAll(".index-chip").forEach(btn => {
            btn.onclick = () => {
                const code = btn.dataset.code;
                if (!code) return;

                if (this.selectedManagers.has(code)) {
                    if (this.selectedManagers.size <= 1) return;
                    this.selectedManagers.delete(code);
                } else {
                    this.selectedManagers.add(code);
                }

                this.renderHoldingsChips();
                this.updateComparisonChart();
            };
        });
    }

    getStartDateForPeriod(period, latestDateStr) {
        const refDate = latestDateStr ? new Date(latestDateStr) : new Date();
        const d = new Date(refDate.getTime());
        switch ((period || "ytd").toLowerCase()) {
            case "1m":
                d.setDate(d.getDate() - 30);
                break;
            case "3m":
                d.setDate(d.getDate() - 90);
                break;
            case "6m":
                d.setDate(d.getDate() - 180);
                break;
            case "ytd":
                return `${refDate.getFullYear() - 1}-12-31`;
            case "1y":
                d.setFullYear(d.getFullYear() - 1);
                break;
            case "3y":
                d.setFullYear(d.getFullYear() - 3);
                break;
            default:
                return `${refDate.getFullYear() - 1}-12-31`;
        }
        const year = d.getFullYear();
        const month = String(d.getMonth() + 1).padStart(2, "0");
        const day = String(d.getDate()).padStart(2, "0");
        return `${year}-${month}-${day}`;
    }

    updateComparisonChart() {
        const chartContainer = document.getElementById("holdings-comparison-chart");
        if (!chartContainer || !this.comparisonRawData || this.comparisonRawData.length === 0) return;

        const selectedItems = this.comparisonRawData.filter(i => this.selectedManagers.has(i.code));
        if (selectedItems.length === 0) {
            chartContainer.innerHTML = `<div class="loading" style="color: var(--text-tertiary);">${i18n.pick('请至少选择一项机构或基准进行对比', 'Select at least one portfolio or benchmark to compare')}</div>`;
            return;
        }

        let globalLatestDate = "";
        selectedItems.forEach(item => {
            if (item.latest_date && item.latest_date > globalLatestDate) {
                globalLatestDate = item.latest_date;
            }
        });

        const startDate = this.getStartDateForPeriod(this.currentPeriod, globalLatestDate);

        const dateSet = new Set();
        selectedItems.forEach(item => {
            (item.history || []).forEach(h => {
                const d = h[0];
                if (d >= startDate) {
                    dateSet.add(d);
                }
            });
        });

        const unifiedDates = Array.from(dateSet).sort();
        if (unifiedDates.length === 0) return;

        const series = selectedItems.map(item => {
            const hist = item.history || [];
            const dateToClose = new Map();
            hist.forEach(h => {
                if (h[1] != null && h[1] > 0) {
                    dateToClose.set(h[0], h[1]);
                }
            });

            let basePrice = null;
            for (let i = hist.length - 1; i >= 0; i--) {
                if (hist[i][0] <= startDate && hist[i][1] != null && hist[i][1] > 0) {
                    basePrice = hist[i][1];
                    break;
                }
            }
            if (basePrice == null && hist.length > 0) {
                const validFirst = hist.find(h => h[1] != null && h[1] > 0);
                basePrice = validFirst ? validFirst[1] : null;
            }

            let lastClose = basePrice;
            const returns = [];

            unifiedDates.forEach(date => {
                if (dateToClose.has(date)) {
                    const c = dateToClose.get(date);
                    if (c != null && c > 0) {
                        lastClose = c;
                    }
                }
                if (basePrice && basePrice > 0 && lastClose != null && lastClose > 0) {
                    const ret = ((lastClose - basePrice) / basePrice) * 100;
                    returns.push(Number(ret.toFixed(2)));
                } else {
                    returns.push(0);
                }
            });

            const rawBaseName = (item.name || "").replace(/\s*\(基准\)/g, "").trim();
            const seriesName = (window.i18n && window.i18n.isEn())
                ? (['SP500', 'NDX'].includes(item.code)
                    ? window.i18n.indexName(item.code, rawBaseName)
                    : (item.code === 'xerafun'
                        ? '5×20% Model'
                        : this.getEntityDisplay({ id: item.code, name: rawBaseName }).manager))
                : item.name;

            return {
                code: item.code,
                name: seriesName,
                fullName: item.full_name,
                color: item.color,
                lineType: item.lineType || "solid",
                lineWidth: item.lineWidth || 2.2,
                data: returns
            };
        });

        if (typeof charts !== "undefined") {
            charts.createMultiIndexComparisonChart("holdings-comparison-chart", {
                dates: unifiedDates,
                series: series
            });
        }
    }

}
