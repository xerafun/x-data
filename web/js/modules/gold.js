class GoldController {
    constructor() {
        this.chinaReservesData = null;
        this.spdrGoldETFData = null;
        this.sovereignData = null;
        this.ticChangeMode = 'yoy';
        this._ticEventsBound = false;
        this._sovRetryCount = 0;
        this._sovRetryTimer = null;
        this.goldDxyData = null;
        this.currentDxyAnchor = 'us10y';
        this.currentDxyPeriod = '1y';
        this.currentDxyMode = 'norm';
        this.showCpiMarkers = true;
        this.goldDxyChartInstance = null;
        this._dxyResizeBound = false;
        this._dxyEventsBound = false;
        this._lastGoldSilverData = null;
        this._lastMetalPrices = null;
        this._lastGoldFearGreed = null;
        this._lastGoldObo = null;
        this._chinaPeriod = 'annual';
        this._spdrPeriod = 'annual';
        window.goldController = this;
    }

    onLangChange() {
        this._bindInfoButtons();
        if (this._lastGoldSilverData) this.renderGoldSilver(this._lastGoldSilverData);
        if (this._lastMetalPrices) this.renderMetalSpotPrices(this._lastMetalPrices);
        if (this._lastGoldFearGreed) this.renderGoldFearGreed(this._lastGoldFearGreed);
        if (this._lastGoldObo) utils.renderOverboughtOversold('gold-obo-signal', this._lastGoldObo);
        if (this.chinaReservesData) {
            this.renderChinaReserves(this.chinaReservesData);
            const sub = document.getElementById('china-chart-subtitle');
            if (sub) sub.textContent = this._chinaPeriod === 'annual'
                ? i18n.pick('年度净增持量 (吨)', 'Annual Net Change (t)')
                : i18n.pick('月度净增持量 (吨)', 'Monthly Net Change (t)');
        }
        if (this.spdrGoldETFData) {
            this.renderSPDRGoldETF(this.spdrGoldETFData);
            const sub = document.getElementById('spdr-chart-subtitle');
            if (sub) sub.textContent = this._spdrPeriod === 'annual'
                ? i18n.pick('年度期末持仓总量 (吨)', 'Year-End Holdings (t)')
                : i18n.pick('月度期末持仓总量 (吨)', 'Month-End Holdings (t)');
        }
        if (this.sovereignData) {
            this._renderGlobalGoldReserves(this.sovereignData.gold_reserves);
            this._renderGlobalUSTreasury(this.sovereignData.us_treasury);
        }
        if (this.goldDxyData) this.updateGoldDxyView();
    }

    async loadData() {
        this._bindSovereignEvents();
        const promises = [
            api.getGoldSilverRatio().then(data => this.renderGoldSilver(data)),
            api.getMetalSpotPrices().then(data => this.renderMetalSpotPrices(data)),
            api.getGoldFearGreed().then(data => this.renderGoldFearGreed(data)),
            api.getGoldOverboughtOversold().then(data => {
                this._lastGoldObo = data;
                utils.renderOverboughtOversold('gold-obo-signal', data);
            }),
            api.getChinaGoldReserves().then(data => this.renderChinaReserves(data)),
            api.getSPDRGoldETF().then(data => this.renderSPDRGoldETF(data)),
            this.loadSovereignReserves(),
            api.getGoldDxyRelation().then(data => this.renderGoldDxySection(data))
        ];

        await Promise.allSettled(promises);

        this._bindInfoButtons();

        // Bind China reserves period toggle
        const chinaToggle = document.getElementById('china-reserves-toggle');
        if (chinaToggle) {
            chinaToggle.querySelectorAll('span').forEach(btn => {
                btn.onclick = (e) => {
                    const period = e.target.dataset.period;
                    chinaToggle.querySelectorAll('span').forEach(s => s.classList.remove('active'));
                    e.target.classList.add('active');
                    this.switchChinaReservesPeriod(period);
                };
            });
        }

        // Bind SPDR ETF period toggle
        const spdrToggle = document.getElementById('spdr-etf-toggle');
        if (spdrToggle) {
            spdrToggle.querySelectorAll('span').forEach(btn => {
                btn.onclick = (e) => {
                    const period = e.target.dataset.period;
                    spdrToggle.querySelectorAll('span').forEach(s => s.classList.remove('active'));
                    e.target.classList.add('active');
                    this.switchSPDRPeriod(period);
                };
            });
        }

        if (window.lucide) {
            lucide.createIcons();
        }
    }

    _bindInfoButtons() {
        const isEn = window.i18n && window.i18n.isEn();

        // Bind Info Button - Gold Heat
        const infoBtn = document.getElementById('info-gold-heat');
        if (infoBtn) {
            infoBtn.onclick = () => {
                utils.showInfoModal(
                    isEn ? 'Gold Technical Heat Guide' : '黄金技术热度指标说明',
                    isEn ? `
<div style="font-family: var(--font-sans); color: var(--text-primary); line-height: 1.45; white-space: normal;">
    <p style="font-size: 13px; margin-bottom: 8px;">Composite technical score (0–100) gauging short-term overbought/oversold positioning for gold. Higher scores indicate hotter/overbought conditions; lower scores indicate cooler/oversold conditions.</p>
    <h4 style="font-size: 13px; font-weight: 700; margin-bottom: 4px;">1. Core Factors & Weights</h4>
    <ul style="margin: 0 0 8px 20px; padding: 0; font-size: 12.5px;">
        <li style="margin-bottom: 4px;"><b>RSI (30%)</b>: 14-day Relative Strength Index.</li>
        <li style="margin-bottom: 4px;"><b>MA50 Deviation (30%)</b>: Percentage distance from the 50-day moving average.</li>
        <li style="margin-bottom: 4px;"><b>Volatility Trend (20%)</b>: 20-day realized volatility vs 60-day baseline.</li>
        <li style="margin-bottom: 4px;"><b>Daily Change (20%)</b>: Latest session percentage move.</li>
    </ul>
    <p style="font-size: 12px; color: var(--text-secondary); margin-bottom: 8px;">The <b>1Y Percentile</b> compares today’s score against the trailing 250 trading days. The <b>Tech Signal</b> bar below combines MACD, KDJ, and Bollinger Bands independently.</p>
    <p style="font-size: 11px; color: var(--text-secondary); font-style: italic; border-top: 1px solid var(--border-light); padding-top: 8px; margin: 0;">Disclaimer: For informational and research purposes only. Not investment advice.</p>
</div>` : `
<div style="font-family: var(--font-sans); color: var(--text-primary); line-height: 1.4; white-space: normal;">
    <p style="font-size: 14px; margin-bottom: 8px;">黄金技术热度指数（0-100）是一个综合技术面指标，评估黄金当前在技术面上的超买/超卖热度。数值越高代表市场越偏向超买（高热），越低代表越偏向超卖（低热）。</p>
    <h4 style="font-size: 14px; font-weight: 700; margin-bottom: 4px;">1. 核心计算因子与权重</h4>
    <ul style="margin: 0 0 8px 20px; padding: 0;">
        <li style="margin-bottom: 4px;"><b>RSI (30%)</b>：14 日相对强弱指标，反映短期价格超买超卖强弱。</li>
        <li style="margin-bottom: 4px;"><b>均线偏离度 (30%)</b>：当前价格相对 50 日均线 (MA50) 的偏离百分比，衡量趋势偏离度。</li>
        <li style="margin-bottom: 4px;"><b>波动率趋势 (20%)</b>：当前 20 日波动率对比历史 60 日波动均值，反映波动率变化。</li>
        <li style="margin-bottom: 4px;"><b>当日涨跌 (20%)</b>：当日价格的百分比变动幅度。</li>
    </ul>
    <h4 style="font-size: 14px; font-weight: 700; margin-bottom: 4px;">2. 计算与归一化逻辑</h4>
    <ul style="margin: 0 0 8px 20px; padding: 0;">
        <li style="margin-bottom: 4px;">每个因子通过公式映射转换为 0-100 的“因子得分”后，按权重加权求和得出仪表盘的<b>综合热度分（0-100）</b>。</li>
        <li style="margin-bottom: 4px;"><b>“近一年分位数”</b>是通过回溯过去 250 个交易日的历史综合热度序列，计算当前分数处于历史水位的百分比（例如 89% 表示当前比过去 89% 的时间都更热）。</li>
    </ul>
    <h4 style="font-size: 14px; font-weight: 700; margin-bottom: 4px;">3. 下方“技术信号”强弱条</h4>
    <p style="font-size: 13px; color: var(--text-secondary); margin-bottom: 8px;">技术信号条（如“强烈超买 76.8”）为另一个独立的<b>多因子强弱模型</b>，融合了 MACD、KDJ、布林带等更广泛的技术因子判定，提供更敏捷的对照验证。</p>
    <p style="font-size: 11px; color: var(--text-secondary); font-style: italic; border-top: 1px solid var(--border-light); padding-top: 8px; margin: 0;">免责声明：本数据仅供参考，不构成任何投资买卖建议。</p>
</div>`
                );
            };
            infoBtn.style.display = 'flex';
        }

        // Bind China reserves Info Button
        const chinaBtn = document.getElementById('info-china-reserves');
        if (chinaBtn) {
            chinaBtn.onclick = () => {
                utils.showInfoModal(
                    isEn ? 'PBOC Official Gold Reserves Notes' : '中国央行黄金储备说明',
                    isEn ? `
<div style="font-family: var(--font-sans); color: var(--text-primary); line-height: 1.45; white-space: normal;">
    <p style="font-size: 13px; margin-bottom: 8px;"><b>Official gold holdings reported in China’s reserve assets:</b></p>
    <ul style="margin: 0 0 8px 20px; padding: 0; font-size: 12.5px;">
        <li style="margin-bottom: 4px;"><b>Source</b>: State Administration of Foreign Exchange (SAFE), published monthly.</li>
        <li style="margin-bottom: 4px;"><b>Conversion</b>: 10,000 troy oz ≈ 0.311 metric tonnes.</li>
        <li style="margin-bottom: 4px;"><b>Net Change</b>: Current month holdings minus prior month holdings.</li>
    </ul>
    <p style="font-size: 11px; color: var(--text-secondary); font-style: italic; border-top: 1px solid var(--border-light); padding-top: 8px; margin: 0;">Note: Typically released around the 7th of each month.</p>
</div>` : `
<div style="font-family: var(--font-sans); color: var(--text-primary); line-height: 1.4; white-space: normal;">
    <p style="font-size: 14px; margin-bottom: 8px;"><b>中国官方储备资产中的黄金持仓量：</b></p>
    <ul style="margin: 0 0 8px 20px; padding: 0;">
        <li style="margin-bottom: 4px;"><b>数据来源</b>：国家外汇管理局，按月度发布期末持有数据。</li>
        <li style="margin-bottom: 4px;"><b>换算单位</b>：1 万盎司 ≈ 0.311 吨。</li>
        <li style="margin-bottom: 4px;"><b>变动计算</b>：当前月份黄金储备 - 上一月份黄金储备 = 当月净买入量。</li>
        <li style="margin-bottom: 4px;"><b>核心逻辑</b>：央行增持黄金属于中长期主权级外汇储备多元化行为。由于央行买入往往具有极高的价格不敏感性和持续性，在历史上往往是黄金最坚实的长期价格地板支撑。</li>
    </ul>
    <p style="font-size: 11px; color: var(--text-secondary); font-style: italic; border-top: 1px solid var(--border-light); padding-top: 8px; margin: 0;">注：最新统计月度通常在每月 7 日左右披露。</p>
</div>`
                );
            };
            chinaBtn.style.display = 'flex';
        }

        // Bind Metal Prices Info Button
        const metalBtn = document.getElementById('info-metal-prices');
        if (metalBtn) {
            metalBtn.onclick = () => {
                utils.showInfoModal(
                    isEn ? 'Spot Gold vs COMEX Futures Pricing' : '现货黄金 vs COMEX 黄金期货定价说明',
                    isEn ? `
<div style="font-family: var(--font-sans); color: var(--text-primary); line-height: 1.5; white-space: normal;">
    <p style="font-size: 13px; margin-bottom: 8px;">Precious metals trade across both <b>Spot</b> and <b>Futures</b> benchmarks with normal spread differences:</p>
    <ul style="margin: 0 0 8px 20px; padding: 0; font-size: 12.5px;">
        <li style="margin-bottom: 4px;"><b>Spot Gold (XAU / London)</b>: Immediate settlement with no expiry. Global reference for physical bullion and FX spot markets.</li>
        <li style="margin-bottom: 4px;"><b>COMEX Gold Futures (GC)</b>: Standardized exchange futures with future delivery dates; typically trades at a carry premium (contango) reflecting financing, storage, and insurance.</li>
        <li style="margin-bottom: 4px;"><b>Shanghai Gold (Au99.99)</b>: CNY-denominated spot physical benchmark on the Shanghai Gold Exchange (CNY/g).</li>
    </ul>
</div>` : `
<div style="font-family: var(--font-sans); color: var(--text-primary); line-height: 1.5; white-space: normal;">
    <p style="font-size: 14px; margin-bottom: 10px;">国际贵金属市场同时存在<b>现货（Spot）</b>与<b>期货（Futures）</b>两大核心定价基准体系，价格因交割机制不同而存在正常价差：</p>
    <h4 style="font-size: 14px; font-weight: 700; margin-bottom: 4px; color: #d97706;">1. 现货黄金（伦敦金 XAU / XAUUSD）</h4>
    <ul style="margin: 0 0 10px 20px; padding: 0; font-size: 13px;">
        <li style="margin-bottom: 4px;"><b>交易机制</b>：即期实物交割，无交割月份或到期日限制。</li>
        <li style="margin-bottom: 4px;"><b>应用场景</b>：全球金店首饰、银行实物金条、外汇即期交易的最通用参考基准。</li>
    </ul>
    <h4 style="font-size: 14px; font-weight: 700; margin-bottom: 4px; color: #4f46e5;">2. COMEX 黄金期货（GC 主力连续）</h4>
    <ul style="margin: 0 0 10px 20px; padding: 0; font-size: 13px;">
        <li style="margin-bottom: 4px;"><b>交易机制</b>：纽约商品交易所（COMEX）集中撮合，具有未来固定月份交割。</li>
        <li style="margin-bottom: 4px;"><b>远月升水（Contango）</b>：期货价格包含了未来数月的<b>资金利息成本（Cost of Carry）、实物仓储保管费与保险费</b>。</li>
    </ul>
    <h4 style="font-size: 14px; font-weight: 700; margin-bottom: 4px; color: #16a34a;">3. 上金所黄金（Au99.99 / 上海金）</h4>
    <ul style="margin: 0 0 10px 20px; padding: 0; font-size: 13px;">
        <li style="margin-bottom: 4px;"><b>交易机制</b>：上海黄金交易所集中撮合，人民币计价（元/克），即期含税实物交割。</li>
        <li style="margin-bottom: 4px;"><b>应用场景</b>：国内商业银行积存金、投资金条、黄金首饰零售的核心官方定价基准。</li>
    </ul>
</div>`
                );
            };
            metalBtn.style.display = 'flex';
        }

        // Bind SPDR ETF Info Button
        const spdrBtn = document.getElementById('info-spdr-etf');
        if (spdrBtn) {
            spdrBtn.onclick = () => {
                utils.showInfoModal(
                    isEn ? 'SPDR Gold Trust ETF Holdings Notes' : 'SPDR Gold Trust ETF持仓说明',
                    isEn ? `
<div style="font-family: var(--font-sans); color: var(--text-primary); line-height: 1.45; white-space: normal;">
    <p style="font-size: 13px; margin-bottom: 8px;"><b>Physical gold holdings of the world’s largest gold ETF (GLD):</b></p>
    <ul style="margin: 0 0 8px 20px; padding: 0; font-size: 12.5px;">
        <li style="margin-bottom: 4px;"><b>Source</b>: Published daily by SPDR following US market close.</li>
        <li style="margin-bottom: 4px;"><b>Signal</b>: Tracks institutional and retail investor physical bullion demand.</li>
        <li style="margin-bottom: 4px;"><b>5Y Percentile</b>: Current holdings level ranked against the trailing 5-year range.</li>
    </ul>
</div>` : `
<div style="font-family: var(--font-sans); color: var(--text-primary); line-height: 1.4; white-space: normal;">
    <p style="font-size: 14px; margin-bottom: 8px;"><b>全球最大黄金 ETF (SPDR Gold Trust) 实物持仓量：</b></p>
    <ul style="margin: 0 0 8px 20px; padding: 0;">
        <li style="margin-bottom: 4px;"><b>数据来源</b>：SPDR 官方持仓每日披露，按美股交易日更新。</li>
        <li style="margin-bottom: 4px;"><b>指标属性</b>：衡量全球投机盘、公募基金、高净值个人实物买入/卖出黄金意愿的终极晴雨表。</li>
        <li style="margin-bottom: 4px;"><b>分位数逻辑</b>：持仓总量在 5 年历史中所处的水位百分比。分位数极高（>85%）通常代表多头市场极端狂热；分位数极低（<20%）通常代表抛压耗尽，容易形成中短期市场底部。</li>
    </ul>
    <p style="font-size: 11px; color: var(--text-secondary); font-style: italic; border-top: 1px solid var(--border-light); padding-top: 8px; margin: 0;">注：ETF 持仓与黄金主力价格呈现极强的同向正相关关系。</p>
</div>`
                );
            };
            spdrBtn.style.display = 'flex';
        }

        // Bind Global Gold Reserves Info Button
        const globalGoldBtn = document.getElementById('info-global-gold-reserves');
        if (globalGoldBtn) {
            globalGoldBtn.onclick = () => {
                utils.showInfoModal(
                    isEn ? 'Official Gold Reserves Top 10 Notes' : '官方黄金储备 Top 10 说明',
                    isEn ? `
<div style="font-family: var(--font-sans); color: var(--text-primary); line-height: 1.5; white-space: normal;">
    <p style="font-size: 13px; margin-bottom: 8px;">Top 10 official sovereign gold reserve holders (metric tonnes), paired with foreign US Treasury holdings to illustrate reserve diversification.</p>
    <ul style="margin: 0 0 8px 20px; padding: 0; font-size: 12.5px;">
        <li style="margin-bottom: 4px;"><b>Baseline</b>: World Gold Council (WGC) / IMF IFS official gold holdings data.</li>
        <li style="margin-bottom: 4px;"><b>China Live Sync</b>: China’s line syncs monthly from SAFE filings (10k oz ≈ 0.311t) and dynamically re-ranks.</li>
    </ul>
</div>` : `
<div style="font-family: var(--font-sans); color: var(--text-primary); line-height: 1.5; white-space: normal;">
    <p style="font-size: 14px; margin-bottom: 8px;">展示全球前十大官方黄金储备持有量（单位：吨），用于对照主要经济体“增金减债”的储备结构变化。</p>
    <ul style="margin: 0 0 8px 20px; padding: 0; font-size: 13px;">
        <li style="margin-bottom: 4px;"><b>基准数据</b>：采用世界黄金协会 (WGC) / 国际货币基金组织 (IMF IFS) 公开披露的官方黄金储备排行基准（美、德、意、法等传统储备大国持股量常年保持稳定）。</li>
        <li style="margin-bottom: 4px;"><b>中国实时联动</b>：中国央行黄金储备每月自动对接国家外汇管理局最新披露值（1 万盎司 ≈ 0.311 吨）并动态重排位次。</li>
    </ul>
    <p style="font-size: 11px; color: var(--text-secondary); border-top: 1px solid var(--border-light); padding-top: 8px; margin: 0;">提示：右卡“海外美债持有”可对照观察主要经济体增持黄金与减持美债的反向趋势。</p>
</div>`
                );
            };
            globalGoldBtn.style.display = 'flex';
        }

        // Bind Global TIC US Treasury Info Button
        const globalTicBtn = document.getElementById('info-global-tic');
        if (globalTicBtn) {
            globalTicBtn.onclick = () => {
                utils.showInfoModal(
                    isEn ? 'Foreign US Treasury Holders Top 10 (TIC)' : '海外美债持有 Top 10 (TIC) 说明',
                    isEn ? `
<div style="font-family: var(--font-sans); color: var(--text-primary); line-height: 1.5; white-space: normal;">
    <p style="font-size: 13px; margin-bottom: 8px;">US Treasury International Capital (<b>TIC Table 5: Major Foreign Holders of Treasury Securities</b>).</p>
    <ul style="margin: 0 0 8px 20px; padding: 0; font-size: 12.5px;">
        <li style="margin-bottom: 4px;"><b>Unit</b>: Billions of USD, month-end holdings.</li>
        <li style="margin-bottom: 4px;"><b>Cadence</b>: Released monthly by the US Treasury (~6-week lag). Toggle <b>1Y</b> vs <b>1M</b> net change.</li>
        <li style="margin-bottom: 4px;"><b>Custody Note</b>: Belgium, Luxembourg, Cayman Islands, and the UK act as global custodial hubs and include third-party institutional holdings.</li>
    </ul>
</div>` : `
<div style="font-family: var(--font-sans); color: var(--text-primary); line-height: 1.5; white-space: normal;">
    <p style="font-size: 14px; margin-bottom: 8px;">展示美国财政部国际资本流动报告（<b>TIC Table 5: Major Foreign Holders of Treasury Securities</b>）公布的海外主要美债持有国家与地区排行。</p>
    <ul style="margin: 0 0 8px 20px; padding: 0; font-size: 13px;">
        <li style="margin-bottom: 4px;"><b>数据单位</b>：十亿美元（Billions of USD），按月末持仓市值/面值口径统计。</li>
        <li style="margin-bottom: 4px;"><b>更新节奏</b>：美国财政部通常于每月月中旬滞后约 6 周公布前月数据，包含近 13 个月历史，支持切换查看<b>近 1 年</b>与<b>近 1 月</b>净增减。</li>
        <li style="margin-bottom: 4px;"><b>托管地说明</b>：比利时、卢森堡、开曼群岛、英国等同时承担国际金融托管中心职能，部分数值包含全球机构代持份额。</li>
    </ul>
</div>`
                );
            };
            globalTicBtn.style.display = 'flex';
        }
    }

    renderGoldSilver(data) {
        this._lastGoldSilverData = data;
        const container = document.getElementById('gold-silver-ratio');
        if (!container) return;
        const isEn = window.i18n && window.i18n.isEn();

        if (data.error) {
            if (data._warming_up) {
                utils.renderWarmingUp('gold-silver-ratio');
            } else {
                utils.renderError('gold-silver-ratio', data.message || data.error);
            }
            return;
        }

        utils.clearWarmingUpTimer('gold-silver-ratio');

        const ratio = data.ratio;

        // Bind Info Button
        const infoBtn = document.getElementById('info-gold-ratio');
        if (infoBtn && data.explanation) {
            infoBtn.onclick = () => utils.showInfoModal(
                isEn ? 'Gold / Silver Ratio' : '金银比 (Gold/Silver Ratio)',
                isEn ? 'Gold/Silver Ratio = Spot Gold Price ÷ Spot Silver Price. It measures how many ounces of silver are needed to buy one ounce of gold. Historically averages around 60–70; elevated readings indicate silver is relatively inexpensive vs gold, while low readings indicate silver is relatively rich.\n\nDisclaimer: For informational and research purposes only. Not investment advice.' : data.explanation
            );
            infoBtn.style.display = 'flex';
        }

        const advice = ratio.investment_advice;
        const mapLevel = (lv) => {
            if (!isEn || !lv) return lv;
            if (lv.includes('极高')) return 'Very High';
            if (lv.includes('偏高')) return 'Elevated';
            if (lv.includes('极低')) return 'Very Low';
            if (lv.includes('偏低')) return 'Low';
            if (lv.includes('正常') || lv.includes('适中') || lv.includes('中性')) return 'Normal';
            return lv;
        };
        const mapComment = (cm) => {
            if (!isEn || !cm) return cm;
            if (cm.includes('高于历史均值')) return 'Above historical average';
            if (cm.includes('低于历史均值')) return 'Below historical average';
            if (cm.includes('历史高位')) return 'Near historical highs';
            if (cm.includes('历史低位')) return 'Near historical lows';
            if (cm.includes('合理') || cm.includes('均值附近')) return 'Near historical average';
            return cm;
        };
        const mapStrategy = (st) => {
            if (!isEn || !st) return st;
            if (st.includes('白银') && st.includes('关注')) return 'Silver relatively cheap vs gold';
            if (st.includes('黄金') && st.includes('关注')) return 'Gold relatively cheap vs silver';
            if (st.includes('均衡') || st.includes('观望')) return 'Balanced historical range';
            return st;
        };
        const mapReasoning = (rs) => {
            if (!isEn || !rs) return rs;
            if (rs.includes('白银') && (rs.includes('低估') || rs.includes('便宜'))) return 'Ratio is elevated vs long-term average; silver trades at a relative discount.';
            if (rs.includes('黄金') && (rs.includes('低估') || rs.includes('便宜'))) return 'Ratio is low vs long-term average; gold trades at a relative discount.';
            return 'Compare against long-term mean and macro industrial demand.';
        };

        const html = `
            <div style="display: flex; flex-direction: column; align-items: center; justify-content: center; height: 100%; width: 100%;">
                <div style="font-size: 48px; font-weight: 700; line-height: 1; margin-bottom: 8px;">${ratio.current || '--'}</div>
                
                <div style="font-size: 14px; color: var(--text-secondary); margin-bottom: ${advice ? '12px' : '24px'}; padding: 4px 12px; background: var(--bg-secondary); border-radius: 12px;">
                    ${ratio.analysis ? `${mapLevel(ratio.analysis.level)} · ${mapComment(ratio.analysis.comment)}` : '--'}
                </div>

                ${advice ? `
                <div style="text-align: center; margin-bottom: 24px; padding: 0 16px;">
                    <div style="font-size: 13px; font-weight: 600; color: var(--text-primary); margin-bottom: 2px;">
                        ${mapStrategy(advice.strategy)}
                    </div>
                    <div style="font-size: 11px; color: var(--text-secondary);">
                        ${mapReasoning(advice.reasoning)}
                    </div>
                </div>
                ` : ''}
                
                <div style="display: grid; grid-template-columns: 1fr 1fr 1fr; width: 100%; text-align: center; gap: 8px; border-top: 1px solid var(--border-color); padding-top: 16px;">
                    <div>
                        <div style="font-size: 10px; color: var(--text-secondary); margin-bottom: 2px;">${isEn ? 'Hist. High' : '历史最高'}</div>
                        <div style="font-weight: 600;">${ratio.historical_high || '--'}</div>
                    </div>
                    <div>
                        <div style="font-size: 10px; color: var(--text-secondary); margin-bottom: 2px;">${isEn ? 'Hist. Avg' : '历史均值'}</div>
                        <div style="font-weight: 600;">${ratio.historical_avg || '--'}</div>
                    </div>
                    <div>
                        <div style="font-size: 10px; color: var(--text-secondary); margin-bottom: 2px;">${isEn ? 'Hist. Low' : '历史最低'}</div>
                        <div style="font-weight: 600;">${ratio.historical_low || '--'}</div>
                    </div>
                </div>
            </div>
        `;

        container.innerHTML = html;
    }

    renderGoldFearGreed(data) {
        this._lastGoldFearGreed = data;
        this.renderMetalFearGreed(data, 'gold');
    }

    renderMetalFearGreed(data, metal) {
        const container = document.getElementById(`${metal}-fear-greed`);
        if (!container) return;
        const isEn = window.i18n && window.i18n.isEn();

        if (data.error) {
            const msg = data._warming_up ? (isEn ? 'Warming up, please refresh shortly' : '数据预热中，请稍后刷新') : data.message || data.error;
            utils.renderError(`${metal}-fear-greed`, msg);
            return;
        }

        const score = data.score != null ? Math.round(data.score) : 50;
        const percentile = data.percentile != null ? Math.round(data.percentile) : null;
        const rawLevel = data.level || '中性';
        const levelEnMap = {
            '极度超卖': 'Extreme Oversold',
            '超卖': 'Oversold',
            '偏冷': 'Oversold',
            '中性': 'Neutral',
            '偏热': 'Overbought',
            '超买': 'Overbought',
            '极度超买': 'Extreme Overbought',
            '极度恐慌': 'Extreme Oversold',
            '恐慌': 'Oversold',
            '贪婪': 'Overbought',
            '极度贪婪': 'Extreme Overbought'
        };
        const level = isEn ? (levelEnMap[rawLevel] || rawLevel) : rawLevel;
        const desc = isEn
            ? 'Composite score from RSI (14), MA50 deviation, volatility trend, and daily move.'
            : (data.description || '多因子技术面综合评估');

        // 色彩阶梯判断（超卖/恐慌 ➔ 中性 ➔ 超买/贪婪，完全与项目红绿统一）
        const isGreenUp = typeof APP_CONFIG !== 'undefined' && APP_CONFIG.colorMode === 'green-up-red-down';
        const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
        const neutralColor = isDark ? '#facc15' : '#ca8a04';
        const neutralBg = isDark ? 'rgba(202, 138, 4, 0.22)' : 'rgba(202, 138, 4, 0.12)';

        let themeColor = neutralColor;
        let bgTint = neutralBg;

        if (isGreenUp) {
            if (score < 25) {
                themeColor = '#dc2626';
                bgTint = 'rgba(220, 38, 38, 0.12)';
            } else if (score < 45) {
                themeColor = '#ef4444';
                bgTint = 'rgba(239, 68, 68, 0.12)';
            } else if (score <= 55) {
                themeColor = neutralColor;
                bgTint = neutralBg;
            } else if (score <= 75) {
                themeColor = '#22c55e';
                bgTint = 'rgba(34, 197, 94, 0.12)';
            } else {
                themeColor = '#16a34a';
                bgTint = 'rgba(22, 163, 74, 0.12)';
            }
        } else {
            if (score < 25) {
                themeColor = '#16a34a';
                bgTint = 'rgba(22, 163, 74, 0.12)';
            } else if (score < 45) {
                themeColor = '#22c55e';
                bgTint = 'rgba(34, 197, 94, 0.12)';
            } else if (score <= 55) {
                themeColor = neutralColor;
                bgTint = neutralBg;
            } else if (score <= 75) {
                themeColor = '#ea580c';
                bgTint = 'rgba(234, 88, 12, 0.12)';
            } else {
                themeColor = '#dc2626';
                bgTint = 'rgba(220, 38, 38, 0.12)';
            }
        }

        // 因子解析与格式化
        const indicators = data.indicators || {};
        const rsiVal = indicators.rsi?.value != null ? Number(indicators.rsi.value).toFixed(1) : '--';
        const rsiState = indicators.rsi?.value != null
            ? (indicators.rsi.value < 30 ? (isEn ? ' (OS)' : ' (超卖)') : (indicators.rsi.value > 70 ? (isEn ? ' (OB)' : ' (超买)') : ''))
            : '';
        const rsiClass = indicators.rsi?.value != null ? (indicators.rsi.value < 30 ? 'val-oversold' : (indicators.rsi.value > 70 ? 'val-overbought' : '')) : '';

        const ma50Val = indicators.momentum?.value != null ? (indicators.momentum.value >= 0 ? `+${Number(indicators.momentum.value).toFixed(2)}%` : `${Number(indicators.momentum.value).toFixed(2)}%`) : '--';
        const ma50Class = indicators.momentum?.value != null ? (indicators.momentum.value >= 0 ? 'val-up' : 'val-down') : '';

        const volVal = indicators.volatility?.value != null ? `${Number(indicators.volatility.value).toFixed(1)}%` : '--';
        const volRatio = indicators.volatility?.ratio != null
            ? (indicators.volatility.ratio > 1.15 ? (isEn ? ' (High)' : ' (偏高)') : (indicators.volatility.ratio < 0.85 ? (isEn ? ' (Low)' : ' (偏低)') : (isEn ? ' (Norm)' : ' (正常)')))
            : '';

        const changeVal = indicators.daily_change?.value != null ? (indicators.daily_change.value >= 0 ? `+${Number(indicators.daily_change.value).toFixed(2)}%` : `${Number(indicators.daily_change.value).toFixed(2)}%`) : '--';
        const changeClass = indicators.daily_change?.value != null ? (indicators.daily_change.value >= 0 ? 'val-up' : 'val-down') : '';

        // 限制游标在安全百分比内 (4% ~ 96%) 避免左右端溢出
        const pinPos = Math.max(4, Math.min(96, score));

        container.innerHTML = `
            <div class="metal-heat-wrapper">
                <!-- 头部数值与分位数 -->
                <div class="metal-score-row">
                    <div class="metal-score-main">
                        <span class="metal-score-val" style="color: ${themeColor}">${score}</span>
                        <span class="metal-score-max">/ 100</span>
                    </div>
                    <div class="metal-badge-group">
                        <span class="metal-level-pill" style="color: ${themeColor}; background: ${bgTint}">${level}</span>
                        ${percentile != null ? `<span class="metal-percentile-pill">${isEn ? `1Y Pct ${percentile}%` : `近一年分位 ${percentile}%`}</span>` : ''}
                    </div>
                </div>

                <!-- 研判说明 -->
                <div class="metal-heat-summary">${desc}</div>

                <!-- 水平热度光谱条 -->
                <div class="metal-spectrum-box">
                    <div class="metal-spectrum-bar">
                        <div class="metal-spectrum-pin" style="left: ${pinPos}%;">
                            <div class="metal-pin-tooltip">${isEn ? `${score}${percentile != null ? ` (${percentile}% pct)` : ''}` : `${score}分${percentile != null ? ` (${percentile}%分位)` : ''}`}</div>
                            <div class="metal-spectrum-dot"></div>
                        </div>
                    </div>
                    <div class="metal-scale-labels">
                        <span class="scale-item scale-ext-oversold ${score < 25 ? 'active' : ''}">${isEn ? 'Ext. OS' : '极度超卖'}</span>
                        <span class="scale-item scale-oversold ${score >= 25 && score < 45 ? 'active' : ''}">${isEn ? 'Oversold' : '超卖'}</span>
                        <span class="scale-item scale-neutral ${score >= 45 && score <= 55 ? 'active' : ''}">${isEn ? 'Neutral' : '中性'}</span>
                        <span class="scale-item scale-overbought ${score > 55 && score <= 75 ? 'active' : ''}">${isEn ? 'Overbought' : '超买'}</span>
                        <span class="scale-item scale-ext-overbought ${score > 75 ? 'active' : ''}">${isEn ? 'Ext. OB' : '极度超买'}</span>
                    </div>
                </div>

                <!-- 4 大量化技术因子胶囊 -->
                <div class="metal-factors-grid">
                    <div class="metal-factor-item">
                        <span class="metal-factor-label">RSI (14)</span>
                        <span class="metal-factor-val ${rsiClass}">${rsiVal}${rsiState}</span>
                    </div>
                    <div class="metal-factor-item">
                        <span class="metal-factor-label">${isEn ? 'MA50 Dev.' : '均线偏离 (MA50)'}</span>
                        <span class="metal-factor-val ${ma50Class}">${ma50Val}</span>
                    </div>
                    <div class="metal-factor-item">
                        <span class="metal-factor-label">${isEn ? 'Vol Trend' : '波动率趋势'}</span>
                        <span class="metal-factor-val">${volVal}${volRatio}</span>
                    </div>
                    <div class="metal-factor-item">
                        <span class="metal-factor-label">${isEn ? 'Daily Chg' : '当日涨跌'}</span>
                        <span class="metal-factor-val ${changeClass}">${changeVal}</span>
                    </div>
                </div>
            </div>
        `;
    }

    renderMetalSpotPrices(data) {
        this._lastMetalPrices = data;
        const container = document.getElementById('metal-prices');
        if (!container) return;
        const isEn = window.i18n && window.i18n.isEn();

        // Handle error/warming_up response
        if (data && data.error) {
            const msg = data._warming_up ? (isEn ? 'Warming up, please refresh shortly' : '数据预热中，请稍后刷新') : data.message || data.error;
            utils.renderError('metal-prices', msg);
            return;
        }

        if (!data || !Array.isArray(data) || data.length === 0) {
            utils.renderError('metal-prices', isEn ? 'No data available' : '暂无数据');
            return;
        }

        const nameEnMap = {
            '伦敦现货黄金': 'Spot Gold (XAU)',
            '现货黄金 (伦敦金)': 'Spot Gold (XAU)',
            '伦敦金': 'Spot Gold (XAU)',
            '现货黄金': 'Spot Gold (XAU)',
            '上海黄金(Au99.99)': 'Shanghai Gold (Au99.99)',
            '上金所黄金 (Au99.99)': 'Shanghai Gold (Au99.99)',
            '上海黄金': 'Shanghai Gold (Au99.99)',
            '上金所黄金': 'Shanghai Gold (Au99.99)',
            'COMEX 黄金': 'COMEX Gold',
            'COMEX黄金': 'COMEX Gold',
            '伦敦现货白银': 'Spot Silver (XAG)',
            '现货白银 (伦敦银)': 'Spot Silver (XAG)',
            '伦敦银': 'Spot Silver (XAG)',
            '现货白银': 'Spot Silver (XAG)',
            'COMEX 白银': 'COMEX Silver',
            'COMEX白银': 'COMEX Silver',
            'COMEX 铜': 'COMEX Copper',
            'COMEX铜': 'COMEX Copper',
            '铂金': 'Platinum',
            '纽约铂金': 'Platinum (NYMEX)',
            '钯金': 'Palladium',
            '纽约钯金': 'Palladium (NYMEX)'
        };
        const badgeEnMap = {
            '现货': 'Spot',
            '人民币现货': 'CNY Spot',
            '期货主力': 'Futures',
            '期货': 'Futures'
        };
        const descEnMap = {
            '国际基准': 'Global Benchmark',
            '国际现货基准': 'Global Spot',
            '伦敦金基准': 'LBMA Spot',
            '国内现货': 'SGE Physical',
            '上金所现货': 'SGE Physical',
            '纽约期金': 'NY Futures',
            '纽约期银': 'NY Futures',
            '纽约期铜': 'NY Futures',
            '工业金属': 'Industrial Metal',
            '贵金属': 'Precious Metal'
        };

        const html = data.map(item => {
            const change = utils.formatChange(item.change_pct);
            const dispName = isEn ? (nameEnMap[item.name] || item.name) : item.name;
            const dispBadge = isEn && item.badge ? (badgeEnMap[item.badge] || item.badge) : item.badge;
            const dispDesc = isEn && item.desc ? (descEnMap[item.desc] || (/[\u4e00-\u9fa5]/.test(item.desc) ? '' : item.desc)) : item.desc;
            const badgeHtml = dispBadge ? `<span class="metal-type-badge metal-badge-${item.category || 'futures'}">${dispBadge}</span>` : '';
            const descHtml = dispDesc ? `<span class="metal-desc">${dispDesc}</span>` : '';
            const currencySymbol = item.currency_symbol || (item.unit && item.unit.startsWith('CNY') ? '¥' : '$');
            return `
                <div class="list-item">
                    <div class="item-main">
                        <div style="display: flex; align-items: center; gap: 6px;">
                            <span class="item-title">${dispName}</span>
                            ${badgeHtml}
                        </div>
                        <div class="item-sub" style="display: flex; gap: 6px; align-items: center; margin-top: 3px;">
                            <span>${item.unit}</span>
                            ${descHtml ? `<span style="color: var(--text-tertiary);">·</span>${descHtml}` : ''}
                        </div>
                    </div>
                    <div style="text-align: right;">
                        <div class="item-value">${currencySymbol}${utils.formatNumber(item.price)}</div>
                        <div class="item-change ${change.class}">${change.text}</div>
                    </div>
                </div>
            `;
        }).join('');

        container.innerHTML = html;
    }

    renderChinaReserves(data) {
        this.chinaReservesData = data;
        const container = document.getElementById('china-reserves-stats');
        if (!container) return;

        if (data.error) {
            const isEn = window.i18n && window.i18n.isEn();
            const msg = data._warming_up ? (isEn ? 'Warming up, please refresh shortly' : '数据预热中，请稍后刷新') : data.message || data.error;
            utils.renderError('china-reserves-stats', msg);
            return;
        }

        const isEn = window.i18n && window.i18n.isEn();
        const netChangeText = data.net_change >= 0
            ? `+${data.net_change_tonnes} ${isEn ? 't' : '吨'}`
            : `${data.net_change_tonnes} ${isEn ? 't' : '吨'}`;

        const html = `
            <div style="display: flex; flex-direction: column; align-items: center; justify-content: center; height: 100%; width: 100%; padding: 4px 0;">
                <div style="font-size: 32px; font-weight: 700; line-height: 1; margin-bottom: 6px; font-family: var(--font-mono);">${data.current_tonnes.toLocaleString()} <span style="font-size: 14px; font-weight: 600; color: var(--text-secondary);">${isEn ? 't' : '吨'}</span></div>
                
                <div style="font-size: 13px; color: var(--text-secondary); margin-bottom: 12px; padding: 4px 12px; background: var(--bg-secondary); border-radius: 12px; font-weight: 600;">
                    ${isEn ? `≈ ${(data.current_value / 100).toFixed(2)}M troy oz` : `折合约 ${data.current_value.toLocaleString()} 万盎司`}
                </div>

                <div style="text-align: center; margin-bottom: 16px; padding: 0 12px;">
                    <div style="font-size: 13px; font-weight: 600; color: var(--text-primary); margin-bottom: 2px;">
                        ${isEn ? `Monthly Net Change: ${netChangeText}` : `当月净增持：${netChangeText}`}
                    </div>
                    <div style="font-size: 11px; color: var(--text-secondary);">
                        ${isEn ? `5Y pace percentile: ${data.percentile}% · As of ${data.date}` : `近 5 年增持速度超越 ${data.percentile}% 的月份 · 数据截至 ${data.date}`}
                    </div>
                </div>
                
                <div style="display: grid; grid-template-columns: 1fr 1fr 1fr; width: 100%; text-align: center; gap: 8px; border-top: 1px solid var(--border-color); padding-top: 12px; margin-bottom: 8px;">
                    <div>
                        <div style="font-size: 10px; color: var(--text-secondary); margin-bottom: 2px;">${isEn ? '10Y High (t)' : '10年最高(吨)'}</div>
                        <div style="font-weight: 600; font-size: 13px;">${data.historical_high.toLocaleString()}</div>
                    </div>
                    <div>
                        <div style="font-size: 10px; color: var(--text-secondary); margin-bottom: 2px;">${isEn ? '10Y Avg (t)' : '10年均值(吨)'}</div>
                        <div style="font-weight: 600; font-size: 13px;">${data.historical_avg.toLocaleString()}</div>
                    </div>
                    <div>
                        <div style="font-size: 10px; color: var(--text-secondary); margin-bottom: 2px;">${isEn ? '10Y Low (t)' : '10年最低(吨)'}</div>
                        <div style="font-weight: 600; font-size: 13px;">${data.historical_low.toLocaleString()}</div>
                    </div>
                </div>
            </div>
        `;

        container.innerHTML = html;

        // Reset toggle UI to annual view by default
        const toggle = document.getElementById('china-reserves-toggle');
        if (toggle) {
            toggle.querySelectorAll('span').forEach(s => {
                if (s.dataset.period === 'annual') s.classList.add('active');
                else s.classList.remove('active');
            });
        }

        // Render annual purchases chart initially
        if (window.charts && data.annual_history) {
            setTimeout(() => {
                charts.createChinaReservesChart('china-reserves-chart', data.annual_history);
            }, 100);
        }
    }

    renderSPDRGoldETF(data) {
        this.spdrGoldETFData = data;
        const container = document.getElementById('spdr-etf-stats');
        if (!container) return;

        if (data.error) {
            const isEn = window.i18n && window.i18n.isEn();
            const msg = data._warming_up ? (isEn ? 'Warming up, please refresh shortly' : '数据预热中，请稍后刷新') : data.message || data.error;
            utils.renderError('spdr-etf-stats', msg);
            return;
        }

        const isEn = window.i18n && window.i18n.isEn();
        const netChangeText = data.change_tonnes >= 0
            ? `+${data.change_tonnes} ${isEn ? 't' : '吨'}`
            : `${data.change_tonnes} ${isEn ? 't' : '吨'}`;
        const valueBillions = (data.total_value_usd / 1e9).toFixed(1);
        const valueYi = (data.total_value_usd / 1e8).toLocaleString('en-US', {
            minimumFractionDigits: 1,
            maximumFractionDigits: 1
        });

        const html = `
            <div style="display: flex; flex-direction: column; align-items: center; justify-content: center; height: 100%; width: 100%; padding: 4px 0;">
                <div style="font-size: 32px; font-weight: 700; line-height: 1; margin-bottom: 6px; font-family: var(--font-mono);">${data.current_tonnes.toLocaleString()} <span style="font-size: 14px; font-weight: 600; color: var(--text-secondary);">${isEn ? 't' : '吨'}</span></div>
                
                <div style="font-size: 13px; color: var(--text-secondary); margin-bottom: 12px; padding: 4px 12px; background: var(--bg-secondary); border-radius: 12px; font-weight: 600;">
                    ${isEn ? `AUM ≈ $${valueBillions}B` : `持仓市值约 $${valueYi} 亿`}
                </div>

                <div style="text-align: center; margin-bottom: 16px; padding: 0 12px;">
                    <div style="font-size: 13px; font-weight: 600; color: var(--text-primary); margin-bottom: 2px;">
                        ${isEn ? `Daily Net Change: ${netChangeText}` : `今日净增仓：${netChangeText}`}
                    </div>
                    <div style="font-size: 11px; color: var(--text-secondary);">
                        ${isEn ? `5Y holdings percentile: ${data.percentile}% · As of ${data.date}` : `持仓总量处于近 5 年 ${data.percentile}% 水位 · 数据截至 ${data.date}`}
                    </div>
                </div>
                
                <div style="display: grid; grid-template-columns: 1fr 1fr 1fr; width: 100%; text-align: center; gap: 8px; border-top: 1px solid var(--border-color); padding-top: 12px; margin-bottom: 8px;">
                    <div>
                        <div style="font-size: 10px; color: var(--text-secondary); margin-bottom: 2px;">${isEn ? '5Y High' : '5年最高'}</div>
                        <div style="font-weight: 600; font-size: 13px;">${data.historical_high}</div>
                    </div>
                    <div>
                        <div style="font-size: 10px; color: var(--text-secondary); margin-bottom: 2px;">${isEn ? '5Y Avg' : '5年均值'}</div>
                        <div style="font-weight: 600; font-size: 13px;">${data.historical_avg}</div>
                    </div>
                    <div>
                        <div style="font-size: 10px; color: var(--text-secondary); margin-bottom: 2px;">${isEn ? '5Y Low' : '5年最低'}</div>
                        <div style="font-weight: 600; font-size: 13px;">${data.historical_low}</div>
                    </div>
                </div>
            </div>
        `;

        container.innerHTML = html;

        // Reset toggle UI to annual view by default
        const toggleSpdr = document.getElementById('spdr-etf-toggle');
        if (toggleSpdr) {
            toggleSpdr.querySelectorAll('span').forEach(s => {
                if (s.dataset.period === 'annual') s.classList.add('active');
                else s.classList.remove('active');
            });
        }

        // Render SPDR holdings trend chart initially (defaults to annual)
        if (window.charts && data.annual_history) {
            setTimeout(() => {
                charts.createSPDRHoldingsChart('spdr-etf-chart', data.annual_history);
            }, 100);
        }
    }

    switchChinaReservesPeriod(period) {
        this._chinaPeriod = period;
        if (!this.chinaReservesData) return;
        const history = period === 'annual' ? this.chinaReservesData.annual_history : this.chinaReservesData.monthly_history;
        if (window.charts && history) {
            charts.createChinaReservesChart('china-reserves-chart', history);
        }
        const subtitle = document.getElementById('china-chart-subtitle');
        if (subtitle) {
            subtitle.textContent = period === 'annual'
                ? i18n.pick('年度净增持量 (吨)', 'Annual Net Change (t)')
                : i18n.pick('月度净增持量 (吨)', 'Monthly Net Change (t)');
        }
    }

    switchSPDRPeriod(period) {
        this._spdrPeriod = period;
        if (!this.spdrGoldETFData) return;
        const history = period === 'annual' ? this.spdrGoldETFData.annual_history : this.spdrGoldETFData.monthly_history;
        if (window.charts && history) {
            charts.createSPDRHoldingsChart('spdr-etf-chart', history);
        }
        const subtitle = document.getElementById('spdr-chart-subtitle');
        if (subtitle) {
            subtitle.textContent = period === 'annual'
                ? i18n.pick('年度期末持仓总量 (吨)', 'Year-End Holdings (t)')
                : i18n.pick('月度期末持仓总量 (吨)', 'Month-End Holdings (t)');
        }
    }

    _bindSovereignEvents() {
        if (this._ticEventsBound) return;
        this._ticEventsBound = true;

        const toggle = document.getElementById('tic-change-toggle');
        if (toggle) {
            toggle.querySelectorAll('span[data-mode]').forEach((btn) => {
                btn.addEventListener('click', () => {
                    const mode = btn.dataset.mode;
                    if (!mode || mode === this.ticChangeMode) return;
                    this.ticChangeMode = mode;
                    toggle.querySelectorAll('span[data-mode]').forEach((s) => {
                        s.classList.toggle('active', s === btn);
                    });
                    if (this.sovereignData) {
                        this._renderGlobalUSTreasury(this.sovereignData.us_treasury);
                    }
                });
            });
        }
    }

    async loadSovereignReserves() {
        try {
            const data = await api.getSovereignReserves();
            if (data && data._warming_up) {
                utils.renderWarmingUp('global-gold-reserves');
                utils.renderWarmingUp('global-us-treasury');
                this._sovRetryCount += 1;
                if (this._sovRetryCount <= 6 && !this._sovRetryTimer) {
                    this._sovRetryTimer = setTimeout(() => {
                        this._sovRetryTimer = null;
                        this.loadSovereignReserves();
                    }, 5000);
                }
                return;
            }
            this._sovRetryCount = 0;
            this.renderSovereignReserves(data);
        } catch (error) {
            console.error('加载全球黄金与美债持有对照失败:', error);
            utils.renderError('global-gold-reserves', '官方黄金储备加载失败');
            utils.renderError('global-us-treasury', '海外美债持有加载失败');
        }
    }

    renderSovereignReserves(data) {
        if (!data || data._error || data.error) {
            const msg = (data && (data.message || data.error)) || '暂无主权储备数据';
            utils.renderError('global-gold-reserves', msg);
            utils.renderError('global-us-treasury', msg);
            return;
        }
        this.sovereignData = data;
        this._renderGlobalGoldReserves(data.gold_reserves);
        this._renderGlobalUSTreasury(data.us_treasury);
    }

    _escapeHtml(str) {
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    _renderGlobalGoldReserves(goldData) {
        const container = document.getElementById('global-gold-reserves');
        if (!container) return;

        if (!goldData || goldData.error || !Array.isArray(goldData.items) || goldData.items.length === 0) {
            utils.renderError('global-gold-reserves', (goldData && goldData.error) || '暂无官方黄金储备数据');
            return;
        }

        const items = goldData.items;
        const maxTonnes = Math.max(...items.map((x) => Number(x.tonnes) || 0), 1);

        let chinaMomText = '';
        let chinaYoyText = '';
        const rowsHtml = items.map((item) => {
            const tonnes = Number(item.tonnes) || 0;
            const pct = Math.max(4, (tonnes / maxTonnes) * 100).toFixed(1);
            const chinaCls = item.is_china ? ' is-china' : '';
            const liveTag = item.is_live ? `<span class="sov-live-tag">${i18n.pick('实时', 'LIVE')}</span>` : '';
            if (item.is_china) {
                if (item.mom_tonnes != null && !Number.isNaN(Number(item.mom_tonnes))) {
                    const mv = Number(item.mom_tonnes);
                    chinaMomText = ` · ${i18n.pick('近1月', '1M')} ${mv > 0 ? '+' : ''}${mv.toFixed(1)}t`;
                }
                if (item.yoy_tonnes != null && !Number.isNaN(Number(item.yoy_tonnes))) {
                    const yv = Number(item.yoy_tonnes);
                    chinaYoyText = ` · ${i18n.pick('近1年', '1Y')} ${yv > 0 ? '+' : ''}${yv.toFixed(1)}t`;
                }
            }

            const dispCountry = (window.i18n && window.i18n.isEn())
                ? i18n.translateRegion(item.en || item.country)
                : item.country;

            return `
                <div class="sov-row${chinaCls}">
                    <span class="sov-rank">${item.rank}</span>
                    <span class="sov-country">${this._escapeHtml(dispCountry)}${liveTag}</span>
                    <div class="sov-bar-track">
                        <div class="sov-bar-fill is-gold" style="width: ${pct}%;"></div>
                    </div>
                    <div class="sov-val-group">
                        <span class="sov-main-val">${tonnes.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} ${i18n.pick('吨', 't')}</span>
                    </div>
                </div>
            `;
        }).join('');

        const footLeft = `${i18n.pick('基准口径：', 'Source: ')}WGC/IMF (${this._escapeHtml(goldData.benchmark_date || '--')})`;
        const footRight = goldData.china_live_date
            ? `${i18n.pick('中国实时联动外汇局', 'PBOC live via SAFE')} (${this._escapeHtml(goldData.china_live_date)}${chinaMomText}${chinaYoyText})`
            : i18n.pick('单位：公吨', 'Unit: metric tonnes');

        container.innerHTML = `
            ${rowsHtml}
            <div class="sov-footnote">
                <span>${footLeft}</span>
                <span>${footRight}</span>
            </div>
        `;
    }

    _renderGlobalUSTreasury(ticData) {
        const container = document.getElementById('global-us-treasury');
        if (!container) return;

        if (!ticData || ticData.error || !Array.isArray(ticData.items) || ticData.items.length === 0) {
            utils.renderError('global-us-treasury', (ticData && ticData.error) || '暂无海外美债持有数据');
            return;
        }

        const items = ticData.items;
        const maxHoldings = Math.max(...items.map((x) => Number(x.holdings_b) || 0), 1);
        const useMom = this.ticChangeMode === 'mom';

        const rowsHtml = items.map((item) => {
            const holdings = Number(item.holdings_b) || 0;
            const pct = Math.max(4, (holdings / maxHoldings) * 100).toFixed(1);
            const chinaCls = item.is_china ? ' is-china' : '';
            const deltaRaw = useMom ? item.mom_b : item.yoy_b;
            let deltaHtml = '<span class="sov-delta">--</span>';
            if (deltaRaw != null && !Number.isNaN(Number(deltaRaw))) {
                const d = Number(deltaRaw);
                const sign = d > 0 ? '+' : '';
                const cls = d > 0 ? 'is-pos' : d < 0 ? 'is-neg' : '';
                deltaHtml = `<span class="sov-delta ${cls}">${sign}${d.toFixed(1)}B</span>`;
            }

            const dispCountry = (window.i18n && window.i18n.isEn())
                ? i18n.translateRegion(item.en || item.country)
                : item.country;

            return `
                <div class="sov-row${chinaCls}">
                    <span class="sov-rank">${item.rank}</span>
                    <span class="sov-country">${this._escapeHtml(dispCountry)}</span>
                    <div class="sov-bar-track">
                        <div class="sov-bar-fill is-tic" style="width: ${pct}%;"></div>
                    </div>
                    <div class="sov-val-group">
                        <span class="sov-main-val">$${holdings.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}B</span>
                        ${deltaHtml}
                    </div>
                </div>
            `;
        }).join('');

        const totalT = ticData.foreign_total_b != null ? (Number(ticData.foreign_total_b) / 1000).toFixed(2) : null;
        const totalDelta = useMom ? ticData.foreign_total_mom_b : ticData.foreign_total_yoy_b;
        const periodTag = useMom ? i18n.pick('月变动', 'MoM') : i18n.pick('年变动', 'YoY');
        const totalDeltaStr = (totalDelta != null && !Number.isNaN(Number(totalDelta)))
            ? ` (${periodTag} ${Number(totalDelta) > 0 ? '+' : ''}${Number(totalDelta).toFixed(1)}B)`
            : '';

        container.innerHTML = `
            ${rowsHtml}
            <div class="sov-footnote">
                <span>${totalT ? `${i18n.pick('海外总持仓', 'Foreign Total')} $${totalT}T${totalDeltaStr}` : ''}</span>
                <span>${i18n.pick('截至', 'As of')} ${this._escapeHtml(ticData.date || '--')} · ${this._escapeHtml(i18n.pick(ticData.source || '美国财政部 TIC', 'U.S. Treasury TIC'))}</span>
            </div>
        `;
    }

    // =========================================================================
    // 美元指数与黄金联动 (复刻 Global 全球资金风向与大类资产样式)
    // =========================================================================

    renderGoldDxySection(res) {
        const data = (res && res.data) ? res.data : res;
        if (!data || data.error || !Array.isArray(data.history) || data.history.length < 10) {
            const chartEl = document.getElementById('gold-dxy-chart');
            if (chartEl) {
                chartEl.innerHTML = `<div class="loading">美元指数与黄金数据暂未就绪，请稍后刷新</div>`;
            }
            return;
        }
        this.goldDxyData = data;
        this.bindGoldDxyEvents();
        this.updateGoldDxyView();
    }

    bindGoldDxyEvents() {
        if (!this._dxyEventsBound) {
            const pills = document.getElementById('gold-dxy-period-pills');
            if (pills) {
                pills.querySelectorAll('.period-pill').forEach(btn => {
                    btn.onclick = () => {
                        pills.querySelectorAll('.period-pill').forEach(b => b.classList.remove('active'));
                        btn.classList.add('active');
                        this.currentDxyPeriod = btn.dataset.period || '60d';
                        this.updateGoldDxyView();
                    };
                });
            }

            const anchorToggle = document.getElementById('gold-anchor-toggle');
            if (anchorToggle) {
                anchorToggle.querySelectorAll('span').forEach(btn => {
                    btn.onclick = () => {
                        anchorToggle.querySelectorAll('span').forEach(s => s.classList.remove('active'));
                        btn.classList.add('active');
                        this.currentDxyAnchor = btn.dataset.anchor || 'dxy';
                        this.updateGoldDxyView();
                    };
                });
            }

            const modeToggle = document.getElementById('gold-dxy-mode-toggle');
            if (modeToggle) {
                modeToggle.querySelectorAll('span').forEach(btn => {
                    btn.onclick = () => {
                        modeToggle.querySelectorAll('span').forEach(s => s.classList.remove('active'));
                        btn.classList.add('active');
                        this.currentDxyMode = btn.dataset.mode || 'norm';
                        this.updateGoldDxyView();
                    };
                });
            }

            const infoBtn = document.getElementById('info-gold-dxy');
            if (infoBtn) {
                infoBtn.onclick = () => {
                    utils.showInfoModal('美元指数 & 10Y 美债 (含 CPI 实际利率) 与黄金联动说明', `
<div style="font-family: var(--font-sans); color: var(--text-primary); line-height: 1.5; white-space: normal;">
    <p style="font-size: 14px; margin-bottom: 8px;">提供黄金定价的两大核心宏观基准一键切换：</p>
    <ul style="margin: 0 0 8px 20px; padding: 0;">
        <li style="margin-bottom: 4px;"><b>美元指数 (DXY) · 汇率与短中期波段锚</b>：擅长观察 20日/60日波段。通常美元走强压制金价（负相关），若强美元下黄金依然上涨则属“脱锚共振”。</li>
        <li style="margin-bottom: 4px;"><b>10Y 美债收益率 (US10Y) & CPI 实际利率 · 长周期真锚</b>：切换到「10Y 美债」后在指标卡、中间研判及悬停提示中同步展示<b>美国 CPI 同比</b>与<b>实际利率 (10Y - CPI)</b>；主图保持双线清晰对比，并用橙色节点标出每次 CPI 公布时点。</li>
        <li style="margin-bottom: 4px;"><b>图例芯片交互</b>：在「10Y 美债」视图下，可点击图例栏的「美国 CPI」标签快速开关公布日节点标注；开启「价格对照(倒置)」时，右轴倒置绘制，贴合代表负相关、张开代表宏观脱锚。</li>
    </ul>
    <p style="font-size: 11px; color: var(--text-secondary); border-top: 1px solid var(--border-light); padding-top: 8px; margin: 0;">数据来源：COMEX 黄金连续、美元指数 (DXY)、美国 10 年期国债收益率及美国未季调 CPI 年率（按公布日向后对齐）。</p>
</div>`);
                };
                infoBtn.style.display = 'flex';
            }
            this._dxyEventsBound = true;
        }
    }

    updateGoldDxyView() {
        if (!this.goldDxyData) return;
        const { latest = {}, periods = {}, periods_us10y = {}, history = [] } = this.goldDxyData;
        const periodKey = this.currentDxyPeriod || '1y';
        const isUs10y = this.currentDxyAnchor === 'us10y';

        const activeMap = isUs10y ? periods_us10y : periods;
        const periodInfo = activeMap[periodKey] || activeMap['1y'] || Object.values(activeMap)[0] || {};
        const regime = periodInfo.regime || {};

        // 0. 动态标题
        const titleEl = document.getElementById('gold-dxy-section-title');
        if (titleEl) {
            titleEl.textContent = isUs10y
                ? i18n.pick('10Y 美债与黄金联动', '10Y Yield vs Gold')
                : i18n.pick('美元指数与黄金联动', 'DXY vs Gold');
        }

        // 1. 更新顶部四象限脉冲状态胶囊
        const badgeEl = document.getElementById('gold-dxy-regime-badge');
        const badgeText = document.getElementById('gold-dxy-regime-text');
        if (badgeEl) {
            badgeEl.className = `liquidity-badge ${regime.badge_class || 'regime-info'}`;
        }
        const regimeFallbackEn = {
            classic_tailwind: { badge: 'Classic Tailwind · Weak USD', title: 'Weak USD · Classic Tailwind', desc: 'A softer USD supports gold under its classic inverse regime.' },
            decoupled_rally: { badge: 'Decoupled Rally · Safe-Haven Bid', title: 'Gold & USD Up · Decoupling', desc: 'Gold climbs with a stronger USD, signaling safe-haven demand.' },
            dxy_headwind: { badge: 'USD Headwind · Liquidity Drain', title: 'Strong USD · Headwind', desc: 'Dollar strength raises the opportunity cost of holding gold.' },
            rate_tailwind: { badge: 'Rate Tailwind · Falling Yields', title: 'Falling Yields · Lower Cost', desc: 'Lower 10Y yields reduce the opportunity cost of holding gold.' },
            credit_decoupling: { badge: 'Decoupled Rally · Fiscal Hedge', title: 'Gold & Yields Up · Decoupling', desc: 'Gold climbs despite higher yields, reflecting inflation/fiscal hedging.' },
            rate_headwind: { badge: 'Rate Headwind · High Real Yields', title: 'Higher Yields · Headwind', desc: 'Higher yields lift the risk-free hurdle rate, weighing on gold.' },
            dual_pullback: { badge: 'Dual Pullback · Cooling Hedge', title: 'Pullback · Cooling Demand', desc: 'Both anchor and gold ease as defensive positioning cools.' }
        };
        const fb = regimeFallbackEn[regime.code] || {};
        if (badgeText) {
            badgeText.textContent = (window.i18n && window.i18n.isEn())
                ? (regime.badge_en || fb.badge || 'Monitoring Regime')
                : (regime.badge || '联动监测中');
        }

        // 2. 更新图例表现条 (.macro-chart-chips)
        const legendEl = document.getElementById('gold-dxy-legend');
        const goldRet = Number(periodInfo.gold_ret ?? 0);
        const dxyRet = Number(periodInfo.dxy_ret ?? 0);
        const changeBp = Number(periodInfo.us10y_change_bp ?? 0);
        const rrChangeBp = periodInfo.real_rate_change_bp != null ? Number(periodInfo.real_rate_change_bp) : null;

        if (legendEl) {
            const fmtPctChip = (name, color, ret) => {
                const sign = ret > 0 ? '+' : '';
                const cls = ret > 0 ? 'text-up' : ret < 0 ? 'text-down' : '';
                return `
                    <div class="macro-asset-chip">
                        <span class="chip-dot" style="background-color: ${color};"></span>
                        <span>${name}</span>
                        <span class="chip-val ${cls}">${sign}${ret.toFixed(2)}%</span>
                    </div>
                `;
            };
            const fmtBpChip = (name, color, bp) => {
                const sign = bp > 0 ? '+' : '';
                const cls = bp > 0 ? 'text-up' : bp < 0 ? 'text-down' : '';
                return `
                    <div class="macro-asset-chip">
                        <span class="chip-dot" style="background-color: ${color};"></span>
                        <span>${name}</span>
                        <span class="chip-val ${cls}">${sign}${bp}bp</span>
                    </div>
                `;
            };

            const isEn = window.i18n && window.i18n.isEn();
            if (isUs10y) {
                let extraChips = '';
                if (latest.real_rate != null) {
                    const rr = Number(latest.real_rate);
                    const rrSign = rr > 0 ? '+' : '';
                    const rrBpNote = rrChangeBp != null ? ` (${rrChangeBp > 0 ? '+' : ''}${rrChangeBp}bp)` : '';
                    extraChips += `
                        <div class="macro-asset-chip" title="${isEn ? 'Real Yield = Latest 10Y Treasury Yield − US CPI YoY' : '实际利率 = 最新 10Y 美债收益率 - 美国 CPI 同比'}">
                            <span class="chip-dot" style="background-color: #10b981;"></span>
                            <span>${isEn ? 'Real Yield' : '实际利率'}</span>
                            <span class="chip-val">${rrSign}${rr.toFixed(2)}%${rrBpNote}</span>
                        </div>
                    `;
                }
                if (latest.cpi_yoy != null) {
                    const cpi = Number(latest.cpi_yoy);
                    const offCls = this.showCpiMarkers ? '' : 'is-off';
                    extraChips += `
                        <div class="macro-asset-chip is-toggle ${offCls}" id="gold-chip-cpi" title="${isEn ? 'Click to toggle CPI release date markers' : '点击显示/隐藏 CPI 公布日节点标注'}">
                            <span class="chip-dot" style="background-color: #f97316;"></span>
                            <span>${isEn ? 'US CPI' : '美国 CPI'}</span>
                            <span class="chip-val">${cpi.toFixed(1)}%</span>
                        </div>
                    `;
                }
                legendEl.innerHTML = fmtPctChip(isEn ? 'COMEX Gold' : 'COMEX 黄金', '#EAB308', goldRet) +
                    fmtBpChip(isEn ? '10Y Yield' : '10Y 美债', '#2563eb', changeBp) +
                    extraChips;

                const cpiChip = document.getElementById('gold-chip-cpi');
                if (cpiChip) {
                    cpiChip.onclick = () => {
                        this.showCpiMarkers = !this.showCpiMarkers;
                        this.updateGoldDxyView();
                    };
                }
            } else {
                legendEl.innerHTML = fmtPctChip(isEn ? 'COMEX Gold' : 'COMEX 黄金', '#EAB308', goldRet) +
                    fmtPctChip('DXY', '#8B5CF6', dxyRet);
            }
        }

        // 3. 按周期切片历史序列并渲染 ECharts
        const lenMap = { '20d': 21, '60d': 61, '1y': 253, '3y': 757 };
        const nPts = Math.min(lenMap[periodKey] || 61, history.length);
        const sliced = history.slice(history.length - nPts);
        this.renderGoldDxyChart(sliced);

        // 4. 渲染中间联动研判桥接管道 (.capital-flow-pipeline)
        const pipelineEl = document.getElementById('gold-dxy-pipeline');
        if (pipelineEl) {
            const isEn = window.i18n && window.i18n.isEn();
            const goldSign = goldRet > 0 ? '+' : '';
            const goldCls = goldRet > 0 ? 'text-up' : goldRet < 0 ? 'text-down' : '';
            const goldTagText = isEn
                ? (goldRet > 0 ? 'Gold Stronger' : 'Gold Under Pressure')
                : (goldRet > 0 ? '黄金走强 (多头承接)' : '黄金承压 (阶段回调)');

            let leftSideHtml = '';
            if (isUs10y) {
                const bpSign = changeBp > 0 ? '+' : '';
                const bpCls = changeBp > 0 ? 'text-up' : changeBp < 0 ? 'text-down' : '';
                const rateTagText = isEn
                    ? (changeBp > 0 ? 'Long Yields Higher' : 'Long Yields Lower')
                    : (changeBp > 0 ? '长端利率走高 (高息压制)' : '长端利率回落 (贴现率下降)');

                let macroPills = '';
                if (latest.real_rate != null) {
                    const rrVal = Number(latest.real_rate);
                    const rrSign = rrVal > 0 ? '+' : '';
                    const rrCls = rrVal >= 1.5 ? 'text-up' : rrVal < 0 ? 'text-down' : '';
                    macroPills += `
                        <div class="flow-asset-pill" style="border-color: rgba(16, 185, 129, 0.35);">
                            <span class="pill-dot" style="background-color: #10b981;"></span>
                            <span class="pill-name">${isEn ? 'Real Yield (10Y-CPI)' : '实际利率(10Y-CPI)'}</span>
                            <span class="pill-ret ${rrCls}">${rrSign}${rrVal.toFixed(2)}%</span>
                        </div>
                    `;
                }
                if (latest.cpi_yoy != null) {
                    macroPills += `
                        <div class="flow-asset-pill" style="border-color: rgba(249, 115, 22, 0.35);">
                            <span class="pill-dot" style="background-color: #f97316;"></span>
                            <span class="pill-name">${isEn ? 'US CPI YoY' : '美国 CPI 同比'}</span>
                            <span class="pill-ret">${Number(latest.cpi_yoy).toFixed(1)}%</span>
                        </div>
                    `;
                }

                leftSideHtml = `
                    <div class="flow-side">
                        <div class="flow-header">
                            <span class="flow-tag ${changeBp > 0 ? 'inflow' : 'outflow'}">${rateTagText}</span>
                        </div>
                        <div class="flow-asset-list">
                            <div class="flow-asset-pill" style="border-color: rgba(37, 99, 235, 0.35);">
                                <span class="pill-dot" style="background-color: #2563eb;"></span>
                                <span class="pill-name">${isEn ? '10Y Treasury Yield' : '10Y 美债收益率'}</span>
                                <span class="pill-ret ${bpCls}">${bpSign}${changeBp}bp</span>
                            </div>
                            ${macroPills}
                        </div>
                    </div>
                `;
            } else {
                const dxySign = dxyRet > 0 ? '+' : '';
                const dxyCls = dxyRet > 0 ? 'text-up' : dxyRet < 0 ? 'text-down' : '';
                const dxyTagText = isEn
                    ? (dxyRet > 0 ? 'Stronger USD' : 'Weaker USD')
                    : (dxyRet > 0 ? '美元走强 (资金回流现金)' : '美元走弱 (汇率顺风释放)');
                leftSideHtml = `
                    <div class="flow-side">
                        <div class="flow-header">
                            <span class="flow-tag ${dxyRet > 0 ? 'inflow' : 'outflow'}">${dxyTagText}</span>
                        </div>
                        <div class="flow-asset-list">
                            <div class="flow-asset-pill" style="border-color: rgba(139, 92, 246, 0.35);">
                                <span class="pill-dot" style="background-color: #8B5CF6;"></span>
                                <span class="pill-name">${isEn ? 'DXY Index' : '美元指数 DXY'}</span>
                                <span class="pill-ret ${dxyCls}">${dxySign}${dxyRet.toFixed(2)}%</span>
                            </div>
                        </div>
                    </div>
                `;
            }

            pipelineEl.innerHTML = `
                ${leftSideHtml}

                <div class="flow-dynamic-bridge">
                    <div class="bridge-action">
                        <span class="action-badge">${isEn ? (regime.title_en || fb.title || 'Macro Regime') : (regime.title || '宏观联动')}</span>
                        <div class="bridge-arrows">
                            <span>●</span>
                            <span style="letter-spacing: 2px;">┈┈►</span>
                        </div>
                        <span class="bridge-desc">${isEn ? (regime.desc_en || fb.desc || '') : (regime.desc || '')}</span>
                    </div>
                </div>

                <div class="flow-side">
                    <div class="flow-header">
                        <span class="flow-tag ${goldRet > 0 ? 'inflow' : 'outflow'}">${goldTagText}</span>
                    </div>
                    <div class="flow-asset-list">
                        <div class="flow-asset-pill" style="border-color: rgba(234, 179, 8, 0.4);">
                            <span class="pill-dot" style="background-color: #EAB308;"></span>
                            <span class="pill-name">${isEn ? 'COMEX Gold' : 'COMEX 黄金'}</span>
                            <span class="pill-ret ${goldCls}">${goldSign}${goldRet.toFixed(2)}%</span>
                        </div>
                    </div>
                </div>
            `;
        }

        // 5. 渲染底座 4 项微型核心指标 (.liquidity-metrics-row)
        const isEnM = window.i18n && window.i18n.isEn();
        const m1Label = document.getElementById('gold-metric-1-label');
        const m1Val = document.getElementById('gold-dxy-val');
        const m1Sub = document.getElementById('gold-dxy-status');

        const m2Val = document.getElementById('gold-comex-val');
        const m2Sub = document.getElementById('gold-comex-status');

        const m3Label = document.getElementById('gold-metric-3-label');
        const m3Val = document.getElementById('gold-dxy-corr-val');
        const m3Sub = document.getElementById('gold-dxy-corr-status');

        const m4Label = document.getElementById('gold-metric-4-label');
        const m4Val = document.getElementById('gold-dxy-ratio-val');
        const m4Sub = document.getElementById('gold-dxy-ratio-status');

        const mapCorrLabel = (lbl) => {
            if (!isEnM || !lbl) return isEnM ? 'Daily corr.' : (lbl || '日相关性');
            if (lbl.includes('强负')) return 'Strong inverse';
            if (lbl.includes('负相关')) return 'Inverse corr.';
            if (lbl.includes('强正')) return 'Strong positive';
            if (lbl.includes('正相关')) return 'Positive corr.';
            if (lbl.includes('弱') || lbl.includes('脱钩') || lbl.includes('无明显')) return 'Weak / decoupled';
            return 'Daily corr.';
        };
        const mapLevelLabel = (lbl, fallbackZh, fallbackEn) => {
            if (!isEnM) return lbl || fallbackZh;
            if (!lbl) return fallbackEn;
            if (lbl.includes('偏高') || lbl.includes('高位') || lbl.includes('强')) return 'Elevated';
            if (lbl.includes('偏低') || lbl.includes('低位') || lbl.includes('弱')) return 'Low';
            if (lbl.includes('负')) return 'Negative';
            if (lbl.includes('适中') || lbl.includes('中性') || lbl.includes('正常')) return 'Moderate';
            return fallbackEn;
        };

        if (m2Val) m2Val.textContent = latest.gold_close != null ? `$${Number(latest.gold_close).toFixed(1)}` : '--';
        if (m2Sub) {
            const gSign = goldRet > 0 ? '+' : '';
            m2Sub.textContent = isEnM ? `Range ${gSign}${goldRet.toFixed(2)}%` : `区间 ${gSign}${goldRet.toFixed(2)}%`;
        }

        const corr = periodInfo.correlation;
        if (m3Label) m3Label.textContent = isEnM ? 'Correlation (r)' : (isUs10y ? '金债相关系数 (r)' : '金元相关系数 (r)');
        if (m3Val) {
            m3Val.textContent = corr != null ? `${corr > 0 ? '+' : ''}${corr.toFixed(2)}` : '--';
            m3Val.style.color = corr != null ? (corr >= 0.25 ? 'var(--color-up, #ef4444)' : corr <= -0.35 ? 'var(--color-down, #10b981)' : '') : '';
        }
        if (m3Sub) {
            if (isUs10y && periodInfo.real_rate_corr != null) {
                const rc = Number(periodInfo.real_rate_corr);
                m3Sub.textContent = isEnM
                    ? `${mapCorrLabel(periodInfo.corr_label)} · Real r ${rc > 0 ? '+' : ''}${rc.toFixed(2)}`
                    : `${periodInfo.corr_label || '日相关性'} · 实际利率r ${rc > 0 ? '+' : ''}${rc.toFixed(2)}`;
            } else {
                m3Sub.textContent = mapCorrLabel(periodInfo.corr_label);
            }
        }

        if (isUs10y) {
            if (m1Label) m1Label.textContent = isEnM ? '10Y Treasury Yield' : '10Y 美债收益率';
            if (m1Val) m1Val.textContent = latest.us10y_close != null ? `${Number(latest.us10y_close).toFixed(2)}%` : '--';
            if (m1Sub) m1Sub.textContent = isEnM
                ? `${mapLevelLabel(latest.us10y_level, '水位监测', 'Level')} · As of ${latest.us10y_date || latest.date || '--'}`
                : `${latest.us10y_level || '水位监测'} · 截至 ${latest.us10y_date || latest.date || '--'}`;

            if (latest.real_rate != null || latest.cpi_yoy != null) {
                const rrVal = latest.real_rate != null ? Number(latest.real_rate) : null;
                const cpiVal = latest.cpi_yoy != null ? Number(latest.cpi_yoy) : null;
                if (m4Label) m4Label.textContent = isEnM ? 'Real Yield (10Y-CPI)' : '实际利率 (10Y-CPI)';
                if (m4Val) {
                    m4Val.textContent = rrVal != null ? `${rrVal > 0 ? '+' : ''}${rrVal.toFixed(2)}%` : '--';
                    m4Val.style.color = rrVal != null
                        ? (rrVal >= 1.5 ? 'var(--color-up, #ef4444)' : rrVal < 0 ? 'var(--color-down, #10b981)' : '')
                        : '';
                }
                if (m4Sub) {
                    const cpiMonth = latest.cpi_month ? ` (${latest.cpi_month})` : '';
                    const cpiText = cpiVal != null ? `CPI ${cpiVal.toFixed(1)}%${cpiMonth}` : (isEnM ? 'CPI N/A' : 'CPI 暂缺');
                    m4Sub.textContent = isEnM
                        ? `${cpiText} · ${mapLevelLabel(latest.real_rate_level, '实时监测', 'Live')}`
                        : `${cpiText} · ${latest.real_rate_level || '实时监测'}`;
                }
            } else {
                if (m4Label) m4Label.textContent = isEnM ? 'DXY Index' : '美元指数 (DXY)';
                if (m4Val) {
                    m4Val.textContent = latest.dxy_close != null ? Number(latest.dxy_close).toFixed(2) : '--';
                    m4Val.style.color = '';
                }
                if (m4Sub) m4Sub.textContent = isEnM
                    ? `${mapLevelLabel(latest.dxy_level, '汇率参考', 'FX')} · Ratio ${latest.gold_dxy_ratio ?? '--'}`
                    : `${latest.dxy_level || '汇率参考'} · 比值 ${latest.gold_dxy_ratio ?? '--'}`;
            }
        } else {
            if (m1Label) m1Label.textContent = isEnM ? 'DXY Index' : '美元指数 (DXY)';
            if (m1Val) m1Val.textContent = latest.dxy_close != null ? Number(latest.dxy_close).toFixed(2) : '--';
            if (m1Sub) m1Sub.textContent = isEnM
                ? `${mapLevelLabel(latest.dxy_level, '水位监测', 'Level')} · As of ${latest.date || '--'}`
                : `${latest.dxy_level || '水位监测'} · 截至 ${latest.date || '--'}`;

            if (m4Label) m4Label.textContent = isEnM ? 'Gold / DXY Ratio' : '金/美元比值 (Gold/DXY)';
            const ratioRet = Number(periodInfo.ratio_ret ?? 0);
            if (m4Val) {
                m4Val.textContent = latest.gold_dxy_ratio != null ? Number(latest.gold_dxy_ratio).toFixed(2) : '--';
                m4Val.style.color = '';
            }
            if (m4Sub) {
                const rSign = ratioRet > 0 ? '+' : '';
                m4Sub.textContent = isEnM ? `Range Strength ${rSign}${ratioRet.toFixed(2)}%` : `区间强度 ${rSign}${ratioRet.toFixed(2)}%`;
            }
        }
    }

    renderGoldDxyChart(sliced) {
        const container = document.getElementById('gold-dxy-chart');
        if (!container || typeof echarts === 'undefined' || !sliced || !sliced.length) return;
        const isEn = window.i18n && window.i18n.isEn();

        const isUs10y = this.currentDxyAnchor === 'us10y';
        const rows = isUs10y ? sliced.filter(r => r[3] != null) : sliced;
        if (!rows.length) {
            container.innerHTML = `<div class="loading">${isEn ? 'Insufficient 10Y Treasury data for this horizon' : '当前周期 10Y 美债收益率样本不足'}</div>`;
            return;
        }

        let chart = echarts.getInstanceByDom(container);
        if (!chart) {
            chart = echarts.init(container);
            this.goldDxyChartInstance = chart;
            if (!this._dxyResizeBound) {
                window.addEventListener('resize', () => {
                    if (this.goldDxyChartInstance) this.goldDxyChartInstance.resize();
                });
                this._dxyResizeBound = true;
            }
        }

        const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
        const axisTextColor = isDark ? '#a1a1aa' : '#6b7280';
        const splitLineColor = isDark ? 'rgba(255,255,255,0.06)' : '#f1f5f9';
        const axisLineColor = isDark ? 'rgba(255,255,255,0.15)' : '#e5e7eb';

        const dates = rows.map(row => row[0]);
        const goldRaw = rows.map(row => row[1]);
        const anchorRaw = rows.map(row => isUs10y ? row[3] : row[2]);
        const cpiRaw = rows.map(row => (row.length > 4 && row[4] != null ? Number(row[4]) : null));
        const realRateRaw = rows.map(row => (row.length > 5 && row[5] != null ? Number(row[5]) : null));

        const isNorm = this.currentDxyMode !== 'dual';
        const baseGold = goldRaw[0] || 1;
        const baseAnchor = anchorRaw[0] || 1;

        const goldNorm = goldRaw.map(v => Number((((v - baseGold) / baseGold) * 100).toFixed(2)));
        const anchorNorm = anchorRaw.map(v => Number((((v - baseAnchor) / baseAnchor) * 100).toFixed(2)));
        const anchorColor = isUs10y ? '#2563eb' : '#8B5CF6';
        const anchorName = isUs10y
            ? (isEn ? '10Y Treasury Yield' : '10Y 美债收益率')
            : (isEn ? 'DXY Index' : '美元指数 DXY');
        const goldName = isEn ? 'COMEX Gold' : 'COMEX 黄金';

        const firstValidRr = realRateRaw.find(v => v != null);

        const dateIndexMap = new Map(dates.map((d, idx) => [d, idx]));
        const allCpiEvents = Array.isArray(this.goldDxyData?.cpi_events) ? this.goldDxyData.cpi_events : [];
        const cpiEventMap = new Map();
        allCpiEvents.forEach(ev => {
            if (ev && ev.trade_date && dateIndexMap.has(ev.trade_date)) {
                cpiEventMap.set(ev.trade_date, ev);
            }
        });
        const activeCpiEvents = isUs10y && this.showCpiMarkers ? Array.from(cpiEventMap.values()) : [];

        const goldMarkLineData = isNorm ? [{ yAxis: 0 }] : [];
        if (activeCpiEvents.length > 0 && activeCpiEvents.length <= 14) {
            activeCpiEvents.forEach(ev => {
                goldMarkLineData.push({
                    xAxis: ev.trade_date,
                    lineStyle: { color: 'rgba(249, 115, 22, 0.28)', type: 'dashed', width: 1 },
                    label: { show: false }
                });
            });
        }

        const goldMarkPoints = activeCpiEvents.map((ev, evIdx) => {
            const dIdx = dateIndexMap.get(ev.trade_date);
            const yVal = isNorm ? goldNorm[dIdx] : goldRaw[dIdx];
            const showLabel = activeCpiEvents.length <= 13 || evIdx === activeCpiEvents.length - 1;
            const cpiTxt = `${Number(ev.cpi_yoy).toFixed(1)}%`;
            return {
                name: `CPI ${cpiTxt}`,
                coord: [ev.trade_date, yVal],
                value: cpiTxt,
                itemStyle: {
                    color: '#f97316',
                    borderColor: isDark ? '#18181b' : '#ffffff',
                    borderWidth: 1.5
                },
                label: showLabel ? {
                    show: true,
                    position: 'top',
                    distance: 5,
                    formatter: activeCpiEvents.length <= 4 ? `CPI ${cpiTxt}` : cpiTxt,
                    fontSize: 9.5,
                    fontWeight: 600,
                    color: '#ea580c',
                    backgroundColor: isDark ? 'rgba(24,24,27,0.78)' : 'rgba(255,255,255,0.85)',
                    padding: [1, 4],
                    borderRadius: 3
                } : { show: false }
            };
        });

        const isNarrow = window.innerWidth <= 640;
        const normYAxis = {
            type: 'value',
            axisLine: { show: false },
            splitLine: { lineStyle: { color: splitLineColor } },
            axisLabel: { color: axisTextColor, fontSize: 11, formatter: '{value}%' }
        };

        const dualYAxis = [
            {
                type: 'value',
                name: isEn ? 'COMEX Gold ($)' : 'COMEX 黄金 ($)',
                position: 'left',
                scale: true,
                nameTextStyle: { color: '#ca8a04', fontSize: 11 },
                axisLabel: { color: axisTextColor, fontSize: 11 },
                splitLine: { lineStyle: { color: splitLineColor } }
            },
            {
                type: 'value',
                name: isUs10y ? (isEn ? '10Y Yield (Inv. %)' : '10Y 美债 (倒置%)') : (isEn ? 'DXY (Inv.)' : '美元指数 (倒置)'),
                nameLocation: 'start',
                position: 'right',
                inverse: true,
                scale: true,
                nameTextStyle: { color: anchorColor, fontSize: 11 },
                axisLabel: {
                    color: anchorColor,
                    fontSize: 11,
                    formatter: isUs10y ? '{value}%' : '{value}'
                },
                splitLine: { show: false }
            }
        ];

        const goldSeries = {
            name: goldName,
            type: 'line',
            yAxisIndex: 0,
            data: isNorm ? goldNorm : goldRaw,
            showSymbol: false,
            smooth: 0.25,
            lineStyle: { width: 2.5, color: '#EAB308' },
            itemStyle: { color: '#EAB308' },
            labelLayout: { hideOverlap: true },
            ...(goldMarkLineData.length ? {
                markLine: {
                    silent: true,
                    symbol: 'none',
                    label: { show: true, position: 'end', formatter: ' 0.00%', color: '#9ca3af', fontSize: 10 },
                    lineStyle: { color: '#9ca3af', type: 'dashed', width: 1.2 },
                    data: goldMarkLineData
                }
            } : {}),
            ...(goldMarkPoints.length ? {
                markPoint: {
                    symbol: 'circle',
                    symbolSize: activeCpiEvents.length <= 4 ? 8 : 6,
                    silent: true,
                    data: goldMarkPoints
                }
            } : {})
        };

        const anchorSeries = {
            name: isNorm ? anchorName : (isEn ? `${anchorName} (Inv.)` : `${anchorName} (倒置)`),
            type: 'line',
            yAxisIndex: isNorm ? 0 : 1,
            data: isNorm ? anchorNorm : anchorRaw,
            showSymbol: false,
            smooth: 0.25,
            lineStyle: { width: 2.2, color: anchorColor, type: isNorm ? 'solid' : 'dashed' },
            itemStyle: { color: anchorColor }
        };

        const chartSeries = [goldSeries, anchorSeries];

        const option = {
            backgroundColor: 'transparent',
            animationDuration: 300,
            grid: {
                left: isNarrow ? 6 : '3%',
                right: isNarrow ? 8 : '4%',
                top: isNorm ? (isNarrow ? 20 : '12%') : (isNarrow ? 28 : '15%'),
                bottom: 8,
                containLabel: true
            },
            tooltip: {
                trigger: 'axis',
                confine: true,
                axisPointer: {
                    type: 'cross',
                    lineStyle: {
                        color: isDark ? 'rgba(255,255,255,0.2)' : '#cbd5e1',
                        type: 'dashed'
                    }
                },
                backgroundColor: isDark ? 'rgba(24, 24, 27, 0.95)' : 'rgba(255, 255, 255, 0.98)',
                borderColor: isDark ? 'rgba(255,255,255,0.1)' : '#e5e7eb',
                borderWidth: 1,
                padding: [8, 12],
                textStyle: {
                    color: isDark ? '#f4f4f5' : '#1f2937',
                    fontSize: 12
                },
                formatter: (params) => {
                    if (!params || !params.length) return '';
                    const idx = params[0].dataIndex;
                    const dateStr = dates[idx] || '';
                    const gPrice = goldRaw[idx];
                    const aVal = anchorRaw[idx];
                    const gPct = goldNorm[idx];
                    const aPct = anchorNorm[idx];
                    const gSign = gPct > 0 ? '+' : '';
                    let anchorStr = '';
                    if (isUs10y) {
                        const bpDiff = Math.round((aVal - baseAnchor) * 100);
                        const bpSign = bpDiff > 0 ? '+' : '';
                        anchorStr = `${Number(aVal).toFixed(2)}% (${bpSign}${bpDiff}bp)`;
                    } else {
                        const aSign = aPct > 0 ? '+' : '';
                        anchorStr = `${aVal} (${aSign}${aPct}%)`;
                    }

                    let extraRows = '';
                    if (isUs10y) {
                        const rr = realRateRaw[idx];
                        const cpi = cpiRaw[idx];
                        const cpiEv = cpiEventMap.get(dateStr);
                        if (rr != null) {
                            const rrBp = firstValidRr != null ? Math.round((rr - firstValidRr) * 100) : null;
                            const rrSign = rr > 0 ? '+' : '';
                            const rrBpStr = rrBp != null ? ` (${rrBp > 0 ? '+' : ''}${rrBp}bp)` : '';
                            extraRows += `
                                <div style="display: flex; justify-content: space-between; align-items: center; gap: 12px;">
                                    <span><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:#10b981;margin-right:6px;"></span>${isEn ? 'Real Yield (10Y-CPI)' : '实际利率 (10Y-CPI)'}</span>
                                    <span style="font-family: monospace; font-weight: 700;">${rrSign}${rr.toFixed(2)}%${rrBpStr}</span>
                                </div>
                            `;
                        }
                        if (cpi != null) {
                            const evBadge = cpiEv
                                ? `<span style="font-size:10px;padding:0 4px;border-radius:3px;background:rgba(249,115,22,0.15);color:#ea580c;margin-left:4px;">${isEn ? `${cpiEv.obs_month} Release` : `${cpiEv.obs_month}公布日`}</span>`
                                : '';
                            extraRows += `
                                <div style="display: flex; justify-content: space-between; align-items: center; gap: 12px;">
                                    <span><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:#f97316;margin-right:6px;"></span>${isEn ? 'US CPI YoY' : '美国 CPI 同比'}${evBadge}</span>
                                    <span style="font-family: monospace; font-weight: 700;">${cpi.toFixed(1)}%</span>
                                </div>
                            `;
                        }
                    }

                    return `
                        <div style="font-weight: 600; font-size: 12px; margin-bottom: 6px; border-bottom: 1px solid ${isDark ? '#333' : '#eee'}; padding-bottom: 3px;">${dateStr}</div>
                        <div style="display: flex; flex-direction: column; gap: 4px; min-width: 220px;">
                            <div style="display: flex; justify-content: space-between; align-items: center; gap: 12px;">
                                <span><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:#EAB308;margin-right:6px;"></span>${goldName}</span>
                                <span style="font-family: monospace; font-weight: 700;">$${gPrice} (${gSign}${gPct}%)</span>
                            </div>
                            <div style="display: flex; justify-content: space-between; align-items: center; gap: 12px;">
                                <span><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${anchorColor};margin-right:6px;"></span>${anchorName}</span>
                                <span style="font-family: monospace; font-weight: 700;">${anchorStr}</span>
                            </div>
                            ${extraRows}
                        </div>
                    `;
                }
            },
            xAxis: {
                type: 'category',
                data: dates,
                axisLine: { lineStyle: { color: axisLineColor } },
                axisLabel: {
                    color: axisTextColor,
                    fontSize: 11,
                    formatter: v => v ? (this.currentDxyPeriod === '3y' ? v.substring(0, 7) : v.substring(5)) : ''
                },
                axisTick: { show: false }
            },
            yAxis: isNorm ? normYAxis : dualYAxis,
            series: chartSeries
        };

        chart.setOption(option, true);
    }
}
