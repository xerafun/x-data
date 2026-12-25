// 指数估值与全球主要指数对比模块控制器
// 依赖: utils.js, api.js, charts.js

class ChartController {
    constructor() {
        this.currentValuationIndex = 'NDX';
        this.valuationTabsBound = false;
        window.chartController = this;

        // 全球指数对比模块状态
        this.indicesRawData = null;
        this.currentPeriod = '1y';
        this.selectedIndices = new Set(['NDX', 'SH000001', 'HSTECH', 'XAU']);
        this.comparisonEventsBound = false;

        // 自动重试轮询状态 (解决冷启动 warming_up 假死)
        this._comparisonRetryTimer = null;
        this._comparisonRetryCount = 0;
        this._valuationRetryTimer = null;
        this._valuationRetryCount = 0;
    }

    async loadData() {
        // 清理 URL 中可能残留的 index / code 参数，保持纯净的 ?tab=global
        const url = new URL(window.location.href);
        if (url.searchParams.has('index') || url.searchParams.has('code') || url.searchParams.has('symbol')) {
            url.searchParams.delete('index');
            url.searchParams.delete('code');
            url.searchParams.delete('symbol');
            window.history.replaceState({}, '', url.toString());
        }

        // 绑定估值 tab 事件与说明弹窗
        if (!this.valuationTabsBound) {
            this.bindValuationTabs();
            this.valuationTabsBound = true;
        } else {
            this.syncActiveTabButton();
        }

        // 绑定指数对比事件
        if (!this.comparisonEventsBound) {
            this.bindComparisonEvents();
            this.comparisonEventsBound = true;
        }

        // 并行加载全球指数对比与估值温度计
        const results = await Promise.allSettled([
            this.loadIndicesComparison(),
            this.loadValuation(this.currentValuationIndex)
        ]);

        const compOk = results[0].status === 'fulfilled' && results[0].value !== false;
        const valOk = results[1].status === 'fulfilled' && results[1].value !== false;
        return compOk && valOk;
    }

    // =========================================================================
    // 全球主要指数走势对比逻辑
    // =========================================================================

    async loadIndicesComparison() {
        const chartContainer = document.getElementById('indices-comparison-chart');
        if (!chartContainer) return;

        // 呈现加载态
        chartContainer.innerHTML = '<div class="loading">Loading...</div>';

        try {
            const res = await api.getIndicesComparison();
            if (res && res._warming_up) {
                const msg = (window.i18n && window.i18n.isEn()) ? 'Preparing global indices data...' : (res.message || '全球指数数据后台准备中，正在自动获取...');
                chartContainer.innerHTML = `<div class="loading">${msg}</div>`;
                this._comparisonRetryCount = (this._comparisonRetryCount || 0) + 1;
                if (this._comparisonRetryCount <= 12 && !this._comparisonRetryTimer) {
                    this._comparisonRetryTimer = setTimeout(() => {
                        this._comparisonRetryTimer = null;
                        this.loadIndicesComparison();
                    }, 3000);
                }
                return false;
            }
            this._comparisonRetryCount = 0;
            if (res && res._error) {
                const msg = (window.i18n && window.i18n.isEn()) ? 'Failed to load global indices' : (res.message || '全球指数数据获取失败');
                chartContainer.innerHTML = `<div class="loading error">${msg}</div>`;
                return false;
            }

            const indices = res && res.data ? res.data.indices : (res && res.indices ? res.indices : []);
            if (!indices || indices.length === 0) {
                chartContainer.innerHTML = `<div class="loading error">${i18n.pick('全球指数数据不可用', 'Global indices data unavailable')}</div>`;
                return false;
            }

            this.indicesRawData = indices;

            // 默认展示4大核心标的: 纳指100 (NDX), 上证指数 (SH000001), 恒生科技 (HSTECH), 黄金 (XAU)
            this.selectedIndices = new Set(['NDX', 'SH000001', 'HSTECH', 'XAU']);

            // 更新顶部最新数据日期角标
            let latestDateStr = '';
            indices.forEach(idx => {
                if (idx.latest_date && idx.latest_date > latestDateStr) {
                    latestDateStr = idx.latest_date;
                }
            });
            const dateBadge = document.getElementById('indices-latest-date');
            if (dateBadge && latestDateStr) {
                dateBadge.textContent = i18n.pick(`最新收盘: ${latestDateStr}`, `Latest: ${latestDateStr}`);
                dateBadge.style.display = 'inline-block';
            }

            // 渲染筛选标签
            this.renderIndexChips();

            // 绘制归一化对比折线图
            this.updateComparisonChart();
            return true;

        } catch (error) {
            this._comparisonRetryCount = 0;
            console.error('加载全球指数走势对比失败:', error);
            if (chartContainer) {
                chartContainer.innerHTML = `<div class="loading error">全球指数对比加载失败: ${error.message || error}</div>`;
            }
            return false;
        }
    }

    bindComparisonEvents() {
        // 1. 周期切换 Pills
        const pills = document.querySelectorAll('#indices-period-pills .period-pill');
        pills.forEach(pill => {
            pill.onclick = () => {
                pills.forEach(p => p.classList.remove('active'));
                pill.classList.add('active');
                this.currentPeriod = pill.dataset.period || '1y';
                this.renderIndexChips();
                this.updateComparisonChart();
            };
        });

        // 2. 工具栏快捷按钮 (默认、全选)
        const btnDefault = document.getElementById('btn-select-default-indices');
        if (btnDefault) {
            btnDefault.onclick = () => {
                this.selectedIndices = new Set(['NDX', 'SH000001', 'HSTECH', 'XAU']);
                this.renderIndexChips();
                this.updateComparisonChart();
            };
        }

        const btnAll = document.getElementById('btn-select-all-indices');
        if (btnAll) {
            btnAll.onclick = () => {
                if (this.indicesRawData) {
                    this.selectedIndices = new Set(this.indicesRawData.map(i => i.code));
                    this.renderIndexChips();
                    this.updateComparisonChart();
                }
            };
        }

        this._bindIndexInfoModal();
        this._bindValuationInfoModal();
    }

    onLangChange() {
        this._bindIndexInfoModal();
        this._bindValuationInfoModal();
        if (this.indicesRawData) {
            const dateBadge = document.getElementById('indices-latest-date');
            if (dateBadge && this.indicesRawData[0]?.latest_date) {
                dateBadge.textContent = i18n.pick(`最新收盘: ${this.indicesRawData[0].latest_date}`, `Latest: ${this.indicesRawData[0].latest_date}`);
            }
            this.renderIndexChips();
            this.updateComparisonChart();
        }
        if (this._lastValuationRes && this._lastValuationCode) {
            this._renderValuationSummary(this._lastValuationCode, this._lastValuationRes);
            charts.createValuationChart('valuation-chart', this._lastValuationRes);
        }
    }

    _bindIndexInfoModal() {
        const infoBtn = document.getElementById('info-indices-comparison');
        if (!infoBtn) return;
        infoBtn.style.display = 'flex';
        infoBtn.onclick = () => utils.showInfoModal(
            i18n.pick('全球主要指数对比说明', 'Global Indices Comparison Notes'),
            i18n.pick(
`本模块用于直观对比全球各国家/地区核心股票市场在不同时间跨度下的相对涨跌强弱与联动节奏。

1. 基准归一化累计走势（Normalized % Return）
· 以所选周期起点日（Base Date）为基准设为 0.00%，后续每日取收盘价计算相对于起点的累计涨跌幅百分比：(收盘价 - 基准价) / 基准价 × 100%。
· 消除由于纳指(30,000+)、日经(68,000+)、沪深300(4,000+)等点位基数悬殊带来的不可比性。

2. 国家/地区交易日历自适应对齐（Calendar Alignment）
· 自动汇总中国内地、中国香港、中国台湾以及美、欧、日、韩、印等各市场及交易所的全部有效交易日。
· 针对各国家/地区不同法定节假日休市，采用前向填充（Forward Fill）算法沿用最新收盘价，确保跨市场走势曲线平滑连贯无断点。

3. 智能动态排行榜 Tooltip
· 鼠标悬浮查看任意交易日时，列表自动按照当日累计收益率从高到低倒序排序，前三名带有金银铜奖牌标示。

4. 颜色与涨跌规则
· 中文模式遵循红涨绿跌，英文模式自动切换绿涨红跌。

5. 顺畅页面滚动与快捷缩放
· 滚轮穿透：在图表区域内滑动滚轮不会阻断网页正常上下滚动；
· 精细缩放：如需局部放大缩小图表，按住 Ctrl（Mac 用户按 Command ⌘）滚动滚轮即可，亦可直接拖拽底部时间轴滑块。

免责声明：本数据仅供参考，不构成任何投资买卖建议。`,
`Compare relative cumulative returns across major global equity markets and spot gold over multiple horizons.

1. Normalized % Return
· Sets the selected period start date to 0.00% and computes daily cumulative return: (Close - Base) / Base × 100%.

2. Calendar Alignment
· Unions trading days across US, Europe, Japan, Korea, India, Mainland China, Hong Kong (China), and Taiwan (China) using forward-fill on holidays.

3. Dynamic Ranked Tooltip & Zoom
· Hovering ranks all selected indices by return on that date. Hold Ctrl/Cmd while scrolling to zoom, or drag the bottom slider.

4. Color Convention
· Green-up / Red-down in English mode; Red-up / Green-down in Chinese mode.

Disclaimer: For informational and research purposes only. Not investment advice.`
            )
        );
    }

    _bindValuationInfoModal() {
        const infoBtn = document.getElementById('info-index-valuation');
        if (!infoBtn) return;
        infoBtn.style.display = 'flex';
        infoBtn.onclick = () => utils.showInfoModal(
            i18n.pick('指数估值温度计说明', 'Index Valuation Thermometer Notes'),
            i18n.pick(
`通过对比市盈率 PE (TTM) 与自身历史百分位，评估指数估值性价比。

1. 滚动统计窗口
基于近 10 年滚动历史数据计算，避免跨行业横向比较的偏差。

2. 曲线与分位线
· 黑色曲线：市盈率 PE (TTM)（对应左轴）
· 蓝色曲线：指数收盘点位（对应右轴）
· 80% 警戒线：代表估值偏贵，警惕回调风险。
· 50% 中位线：估值处于历史中位数合理中枢。
· 20% 安全线：代表性价比高，进入低估区。

3. 评级标准
· 低估 (<20%) / 适中 (20%~80%) / 高估 (>=80%)

免责声明：本数据仅供参考，不构成任何投资买卖建议。`,
`Evaluates historical valuation positioning using PE (TTM) against a 10-year rolling percentile window.

1. Chart Lines
· Black line: PE (TTM) (left axis)
· Blue line: Index Close Price (right axis)
· 80% / 50% / 20%: Elevated / Median / Lower historical bands.

2. Bands
· Low (<20%) / Neutral (20%–80%) / High (≥80%)

Disclaimer: For informational and research purposes only. Not investment advice.`
            )
        );
    }

    _renderValuationSummary(indexCode, res) {
        const summaryContainer = document.getElementById('valuation-summary');
        if (!summaryContainer) return;
        const rawName = res.name || indexCode;
        const name = i18n.indexName(indexCode.toUpperCase(), rawName);
        const date = res.data_date || '';
        const peVal = res.current_pe != null ? Number(res.current_pe).toFixed(2) : '--';
        const pct = res.percentile != null ? (Number(res.percentile) * 100).toFixed(1) : '--';
        const level = res.eval_level || 'medium';

        let levelName = i18n.pick('历史中位', 'Neutral');
        let badgeClass = 'medium';
        if (level === 'low') {
            levelName = i18n.pick('历史低位', 'Low');
            badgeClass = 'low';
        } else if (level === 'high') {
            levelName = i18n.pick('历史高位', 'High');
            badgeClass = 'high';
        }

        const headerTitle = document.getElementById('val-header-title');
        const headerBadge = document.getElementById('val-header-badge');
        if (headerTitle) headerTitle.textContent = i18n.pick(`${name} 估值概览`, `${name} Valuation`);
        if (headerBadge) {
            headerBadge.textContent = levelName;
            headerBadge.className = `status-badge ${badgeClass}`;
        }

        const descZh = {
            'NDX': '纳斯达克100指数由纳斯达克市场中100家最具创新力的非金融大企业组成，是全球科技股和成长股的黄金标杆。',
            'SP500': '标普500指数代表美国最具影响力的500家行业龙头企业，被视为衡量美国股市大盘整体健康状况的最佳基准。',
            'HSI': '恒生指数由中国香港交易所最大、流动性最好的蓝筹股组成，综合反映了中国香港及海外中概核心资产的整体表现。',
            'HSTECH': '恒生科技指数追踪在香港上市的30家最大型科技及互联网龙头企业，反映中国离岸科技板块估值周期。',
            'KOSPI': '韩国综合股价指数（KOSPI）涵盖韩国交易所主板上市的全体核心企业，是观察韩国股市及半导体出口周期的重要基准（数据来源：KRX 韩国交易所）。',
            'SH000300': '沪深300指数精选沪深市场中规模大、流动性好的最具代表性的300只龙头股票，是中国A股大盘走势的晴雨表。',
            'SH000015': '中证红利指数挑选沪深市场中分红高、股息率稳定、规模居前的100只股票，反映高股息资产在市场震荡下的稳健表现。',
            'SH000688': '科创50指数由科创板中市值大、流动性好的50只硬科技证券组成，涵盖半导体、生物医药、高端制造等关键前沿科技。',
            'SZ399006': '创业板指代表深交所创业板中市值与流动性排名前100的企业，聚焦新能源、生物医药、TMT等战略性高成长新兴产业。',
            'SH000905': '中证500指数扣除大盘蓝筹后，选取沪深市场中日均总市值排名前500的中小市值企业，反映成长型中盘骨干企业的整体面貌。',
            'SH000016': '上证50指数挑选沪市最具市场影响力的50只超大型核心蓝筹，集中分布于金融、消费等传统实体行业巨头。',
            'SH000932': '中证消费指数精选主要消费行业中实力雄厚的代表性股票（如高端白酒、食品饮料），是长期收益优异的刚需消费赛道。'
        };
        const descEn = {
            'NDX': 'Tracks 100 of the largest non-financial companies listed on Nasdaq, serving as the flagship benchmark for global technology and growth equities.',
            'SP500': 'Measures 500 leading U.S. large-cap companies and serves as the primary benchmark for overall U.S. equity market performance.',
            'HSI': 'Tracks the largest and most liquid blue-chip stocks listed in Hong Kong, China, reflecting major Hong Kong and offshore Chinese equities.',
            'HSTECH': 'Tracks the 30 largest technology and internet companies listed in Hong Kong, China, capturing offshore Chinese tech valuation cycles.',
            'KOSPI': 'Tracks all common stocks traded on the Korea Exchange (KRX) main board, serving as the primary benchmark for South Korean equities and Asia’s semiconductor cycle (Source: KRX).',
            'SH000300': 'Tracks the 300 largest and most liquid A-share stocks across Shanghai and Shenzhen, widely used as the core Mainland China equity benchmark.',
            'SH000015': 'Selects 100 high-dividend, liquid A-share stocks with consistent payout histories, tracking defensive income-oriented equities.',
            'SH000688': 'Tracks the 50 largest, most liquid hard-tech companies on the Shanghai STAR Market (semiconductors, biotech, advanced manufacturing).',
            'SZ399006': 'Tracks the top 100 companies on Shenzhen’s ChiNext board, concentrated in EVs, clean energy, biotech, and TMT growth sectors.',
            'SH000905': 'Tracks 500 mid-cap A-share companies ranked immediately below the CSI 300, reflecting domestic mid-cap growth momentum.',
            'SH000016': 'Tracks the 50 largest, most liquid mega-cap stocks in Shanghai, weighted heavily toward financials and traditional industry leaders.',
            'SH000932': 'Tracks leading Mainland China consumer staples companies including food, beverages, and household essentials.'
        };
        const map = i18n.isEn() ? descEn : descZh;
        const desc = map[indexCode.toUpperCase()] || i18n.pick('该指数用于评估特定市场或行业的估值性价比。', 'Tracks historical PE valuation percentile for this equity benchmark.');

        summaryContainer.innerHTML = `
            <div class="val-summary-stats">
                <div class="val-stats-group">
                    <div class="val-stat-item">
                        <span class="val-stat-label">${i18n.pick('当前 PE (TTM)', 'Current PE (TTM)')}</span>
                        <span class="val-stat-value">${peVal}</span>
                    </div>
                    <div class="val-stat-item">
                        <span class="val-stat-label">${i18n.pick('历史估值百分位', '10Y Percentile')}</span>
                        <span class="val-stat-value">${pct}%</span>
                    </div>
                    <div class="val-stat-item val-stat-date">
                        <span class="val-stat-label">${i18n.pick('数据截止日期', 'As of Date')}</span>
                        <span class="val-stat-value">${date}</span>
                    </div>
                </div>
                <div class="val-desc-group">
                    <span class="val-desc-text">${desc}</span>
                </div>
            </div>
        `;
    }

    renderIndexChips() {
        const container = document.getElementById('index-chips-container');
        if (!container || !this.indicesRawData) return;

        const currentPeriodKey = (this.currentPeriod || '1y').toUpperCase();
        const sortedItems = [...this.indicesRawData].sort((a, b) => {
            const va = a.returns?.[currentPeriodKey] ?? -Infinity;
            const vb = b.returns?.[currentPeriodKey] ?? -Infinity;
            return vb - va;
        });

        container.innerHTML = sortedItems.map(item => {
            const isSelected = this.selectedIndices.has(item.code);
            const activeStyle = isSelected
                ? `background-color: ${item.color}; border-color: ${item.color}; color: #ffffff; font-weight: 600; box-shadow: 0 2px 6px ${item.color}45;`
                : `background-color: var(--bg-subtle, #f3f4f6); border-color: var(--border-light, #e5e7eb); color: var(--text-secondary, #4b5563);`;
            const dotStyle = isSelected
                ? `background-color: #ffffff;`
                : `background-color: ${item.color};`;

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
                <button class="index-chip ${isSelected ? 'active' : ''}" data-code="${item.code}" style="${activeStyle}">
                    <span class="chip-color-dot" style="${dotStyle}"></span>
                    <span class="chip-name">${i18n.indexName(item.code, item.name)}</span>
                    ${retHtml}
                </button>
            `;
        }).join('');

        // 绑定点击事件
        container.querySelectorAll('.index-chip').forEach(btn => {
            btn.onclick = () => {
                const code = btn.dataset.code;
                if (!code) return;

                if (this.selectedIndices.has(code)) {
                    if (this.selectedIndices.size <= 1) return; // 至少保留 1 个
                    this.selectedIndices.delete(code);
                } else {
                    this.selectedIndices.add(code);
                }

                this.renderIndexChips();
                this.updateComparisonChart();
            };
        });
    }

    getStartDateForPeriod(period, latestDateStr) {
        const refDate = latestDateStr ? new Date(latestDateStr) : new Date();
        const d = new Date(refDate.getTime());
        switch ((period || 'ytd').toLowerCase()) {
            case '1m':
                d.setDate(d.getDate() - 30);
                break;
            case '3m':
                d.setDate(d.getDate() - 90);
                break;
            case '6m':
                d.setDate(d.getDate() - 180);
                break;
            case 'ytd':
                return `${refDate.getFullYear() - 1}-12-31`;
            case '1y':
                d.setFullYear(d.getFullYear() - 1);
                break;
            case '3y':
                d.setFullYear(d.getFullYear() - 3);
                break;
            default:
                return `${refDate.getFullYear() - 1}-12-31`;
        }
        const year = d.getFullYear();
        const month = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
    }

    updateComparisonChart() {
        if (!this.indicesRawData || this.indicesRawData.length === 0) return;

        // 找出所有选中指数的数据
        const selectedItems = this.indicesRawData.filter(i => this.selectedIndices.has(i.code));
        if (selectedItems.length === 0) return;

        // 找到最新日期作为周期参考点
        let globalLatestDate = '';
        selectedItems.forEach(item => {
            if (item.latest_date && item.latest_date > globalLatestDate) {
                globalLatestDate = item.latest_date;
            }
        });

        const startDate = this.getStartDateForPeriod(this.currentPeriod, globalLatestDate);

        // 收集所有选中指数在 startDate 之后的交易日并集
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

        // 对每个选中指数计算归一化累计涨跌幅，并使用 ffill 填充休市日
        const series = selectedItems.map(item => {
            const hist = item.history || [];
            const dateToClose = new Map();
            hist.forEach(h => {
                if (h[1] != null && h[1] > 0) {
                    dateToClose.set(h[0], h[1]);
                }
            });

            // 确定起点基准价格 (在 startDate 当天或之前的最近一个有效正收盘价)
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
                // 计算相对于基准价格的累计收益率
                if (basePrice && basePrice > 0 && lastClose != null && lastClose > 0) {
                    const ret = ((lastClose - basePrice) / basePrice) * 100;
                    returns.push(Number(ret.toFixed(2)));
                } else {
                    returns.push(0);
                }
            });

            return {
                code: item.code,
                name: i18n.indexName(item.code, item.name),
                fullName: item.full_name,
                flag: item.flag,
                color: item.color,
                data: returns
            };
        });

        // 调用 ECharts 渲染
        charts.createMultiIndexComparisonChart('indices-comparison-chart', {
            dates: unifiedDates,
            series: series
        });
    }

    // =========================================================================
    // 原有指数估值温度计逻辑 (保持完全兼容与稳定)
    // =========================================================================

    syncActiveTabButton() {
        const tabs = document.querySelectorAll('.valuation-tabs .val-tab');
        tabs.forEach(tab => {
            const code = (tab.dataset.code || '').toUpperCase();
            tab.classList.toggle('active', code === this.currentValuationIndex);
        });
    }

    bindValuationTabs() {
        const tabs = document.querySelectorAll('.valuation-tabs .val-tab');
        
        // 初始高亮检查
        tabs.forEach(tab => {
            const code = (tab.dataset.code || '').toUpperCase();
            tab.classList.toggle('active', code === this.currentValuationIndex);
            
            tab.onclick = () => {
                tabs.forEach(t => t.classList.remove('active'));
                tab.classList.add('active');
                this.currentValuationIndex = (tab.dataset.code || 'NDX').toUpperCase();

                // 清理可能残留的 index 参数，保持纯净的 ?tab=global
                const url = new URL(window.location.href);
                if (url.searchParams.has('index')) {
                    url.searchParams.delete('index');
                    window.history.replaceState({}, '', url.toString());
                }

                this.loadValuation(this.currentValuationIndex);
            };
        });

        // 绑定指数估值问号说明弹窗
        this._bindValuationInfoModal();
    }

    async loadValuation(indexCode) {
        const container = document.getElementById('valuation-chart');
        const summaryContainer = document.getElementById('valuation-summary');
        if (!container) return;

        // 1. 先安全销毁 ECharts 实例，再清空 innerHTML (避免 removeChild 报错)
        if (typeof echarts !== 'undefined') {
            const oldInstance = echarts.getInstanceByDom(container);
            if (oldInstance) {
                try {
                    oldInstance.dispose();
                } catch (e) {
                    console.warn('Safe dispose failed:', e);
                }
            }
        }
        if (window.charts && window.charts.charts && window.charts.charts.has('valuation-chart')) {
            try {
                window.charts.charts.get('valuation-chart').dispose();
            } catch (e) {
                console.warn('Safe registry dispose failed:', e);
            }
            window.charts.charts.delete('valuation-chart');
        }

        // 2. 呈现加载状态
        container.innerHTML = '<div class="loading">Loading...</div>';
        if (summaryContainer) {
            summaryContainer.innerHTML = `<span style="color: var(--text-secondary);">${i18n.pick('正在获取估值数据...', 'Loading valuation data...')}</span>`;
        }

        try {
            const res = await api.getIndexValuation(indexCode);
            if (res._warming_up) {
                const isEn = window.i18n && window.i18n.isEn();
                container.innerHTML = `<div class="loading">${isEn ? 'Preparing valuation data...' : (res.message || '指数估值数据后台准备中，正在自动获取...')}</div>`;
                if (summaryContainer) {
                    summaryContainer.innerHTML = `<span style="color: var(--text-secondary);">${isEn ? 'Warming up, fetching...' : (res.message || '数据预热中，正在自动获取...')}</span>`;
                }
                this._valuationRetryCount = (this._valuationRetryCount || 0) + 1;
                if (this._valuationRetryCount <= 12 && !this._valuationRetryTimer) {
                    this._valuationRetryTimer = setTimeout(() => {
                        this._valuationRetryTimer = null;
                        this.loadValuation(indexCode);
                    }, 3000);
                }
                return false;
            }
            this._valuationRetryCount = 0;
            if (res._error) {
                const isEn = window.i18n && window.i18n.isEn();
                container.innerHTML = `<div class="loading error">${isEn ? 'Failed to load data' : (res.message || '数据获取失败')}</div>`;
                if (summaryContainer) summaryContainer.innerHTML = '';
                return false;
            }
            if (!res.pe_series || res.pe_series.length === 0) {
                container.innerHTML = `<div class="loading error">${i18n.pick('数据不可用', 'Data unavailable')}</div>`;
                if (summaryContainer) summaryContainer.innerHTML = '';
                return false;
            }

            // 上报时间
            if (res.data_date && window.app && typeof window.app.reportDataTime === 'function') {
                window.app.reportDataTime(res.data_date);
            }

            // 更新估值摘要
            this._lastValuationCode = indexCode;
            this._lastValuationRes = res;
            this._renderValuationSummary(indexCode, res);

            // 渲染折线图
            charts.createValuationChart('valuation-chart', res);
            return true;

        } catch (error) {
            this._valuationRetryCount = 0;
            console.error('加载指数估值失败:', error);
            container.innerHTML = `<div class="loading error">指数估值数据加载失败: ${error.message || error}</div>`;
            if (summaryContainer) summaryContainer.innerHTML = '';
            return false;
        }
    }
}
