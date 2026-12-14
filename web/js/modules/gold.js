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
    }

    async loadData() {
        this._bindSovereignEvents();
        const promises = [
            api.getGoldSilverRatio().then(data => this.renderGoldSilver(data)),
            api.getMetalSpotPrices().then(data => this.renderMetalSpotPrices(data)),
            api.getGoldFearGreed().then(data => this.renderGoldFearGreed(data)),
            api.getGoldOverboughtOversold().then(data => utils.renderOverboughtOversold('gold-obo-signal', data)),
            api.getChinaGoldReserves().then(data => this.renderChinaReserves(data)),
            api.getSPDRGoldETF().then(data => this.renderSPDRGoldETF(data)),
            this.loadSovereignReserves(),
            api.getGoldDxyRelation().then(data => this.renderGoldDxySection(data)),
            this.loadUSDotPlot()
        ];

        await Promise.allSettled(promises);

        // Bind Info Button - Gold Heat
        const infoBtn = document.getElementById('info-gold-heat');
        if (infoBtn) {
            infoBtn.onclick = () => {
                utils.showInfoModal('黄金技术热度指标说明', `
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
</div>
                `);
            };
            infoBtn.style.display = 'flex';
        }

        // Bind China reserves Info Button
        const chinaBtn = document.getElementById('info-china-reserves');
        if (chinaBtn) {
            chinaBtn.onclick = () => {
                utils.showInfoModal('中国央行黄金储备说明', `
<div style="font-family: var(--font-sans); color: var(--text-primary); line-height: 1.4; white-space: normal;">
    <p style="font-size: 14px; margin-bottom: 8px;"><b>中国官方储备资产中的黄金持仓量：</b></p>
    <ul style="margin: 0 0 8px 20px; padding: 0;">
        <li style="margin-bottom: 4px;"><b>数据来源</b>：国家外汇管理局，按月度发布期末持有数据。</li>
        <li style="margin-bottom: 4px;"><b>换算单位</b>：1 万盎司 ≈ 0.311 吨。</li>
        <li style="margin-bottom: 4px;"><b>变动计算</b>：当前月份黄金储备 - 上一月份黄金储备 = 当月净买入量。</li>
        <li style="margin-bottom: 4px;"><b>核心逻辑</b>：央行增持黄金属于中长期主权级外汇储备多元化行为。由于央行买入往往具有极高的价格不敏感性和持续性，在历史上往往是黄金最坚实的长期价格地板支撑。</li>
    </ul>
    <p style="font-size: 11px; color: var(--text-secondary); font-style: italic; border-top: 1px solid var(--border-light); padding-top: 8px; margin: 0;">注：最新统计月度通常在每月 7 日左右披露。</p>
</div>
                `);
            };
            chinaBtn.style.display = 'flex';
        }

        // Bind Metal Prices Info Button
        const metalBtn = document.getElementById('info-metal-prices');
        if (metalBtn) {
            metalBtn.onclick = () => {
                utils.showInfoModal('现货黄金 vs COMEX 黄金期货定价说明', `
<div style="font-family: var(--font-sans); color: var(--text-primary); line-height: 1.5; white-space: normal;">
    <p style="font-size: 14px; margin-bottom: 10px;">国际贵金属市场同时存在<b>现货（Spot）</b>与<b>期货（Futures）</b>两大核心定价基准体系，价格因交割机制不同而存在正常价差：</p>
    
    <h4 style="font-size: 14px; font-weight: 700; margin-bottom: 4px; color: #d97706;">1. 现货黄金（伦敦金 XAU / XAUUSD）</h4>
    <ul style="margin: 0 0 10px 20px; padding: 0; font-size: 13px;">
        <li style="margin-bottom: 4px;"><b>交易机制</b>：即期实物交割，无交割月份或到期日限制。</li>
        <li style="margin-bottom: 4px;"><b>应用场景</b>：全球金店首饰、银行实物金条、外汇即期交易的最通用参考基准（如目前大约 $4656 左右）。</li>
    </ul>

    <h4 style="font-size: 14px; font-weight: 700; margin-bottom: 4px; color: #4f46e5;">2. COMEX 黄金期货（GC 主力连续）</h4>
    <ul style="margin: 0 0 10px 20px; padding: 0; font-size: 13px;">
        <li style="margin-bottom: 4px;"><b>交易机制</b>：纽约商品交易所（COMEX）集中撮合，具有未来固定月份交割（当前主力为 12 月交割的 GC26Z 合约）。</li>
        <li style="margin-bottom: 4px;"><b>远月升水（Contango）</b>：期货价格包含了未来数月的<b>资金利息成本（Cost of Carry）、实物仓储保管费与保险费</b>。因此在当前利率环境下，远期期货合约通常比即期现货高出数十美元（当前约溢价 $60~$70）。</li>
    </ul>

    <h4 style="font-size: 14px; font-weight: 700; margin-bottom: 4px; color: #16a34a;">3. 上金所黄金（Au99.99 / 上海金）</h4>
    <ul style="margin: 0 0 10px 20px; padding: 0; font-size: 13px;">
        <li style="margin-bottom: 4px;"><b>交易机制</b>：上海黄金交易所集中撮合，人民币计价（元/克），即期含税实物交割。</li>
        <li style="margin-bottom: 4px;"><b>应用场景</b>：国内商业银行积存金、投资金条、黄金首饰零售的最权威官方定价基准。</li>
    </ul>

    <p style="font-size: 11px; color: var(--text-secondary); font-style: italic; border-top: 1px solid var(--border-light); padding-top: 8px; margin: 0;">提示：系统同时呈现国际美元现货/期货与国内人民币现货三大标的，方便投资者全景对照参考。</p>
</div>
                `);
            };
            metalBtn.style.display = 'flex';
        }

        // Bind SPDR ETF Info Button
        const spdrBtn = document.getElementById('info-spdr-etf');
        if (spdrBtn) {
            spdrBtn.onclick = () => {
                utils.showInfoModal('SPDR Gold Trust ETF持仓说明', `
<div style="font-family: var(--font-sans); color: var(--text-primary); line-height: 1.4; white-space: normal;">
    <p style="font-size: 14px; margin-bottom: 8px;"><b>全球最大黄金 ETF (SPDR Gold Trust) 实物持仓量：</b></p>
    <ul style="margin: 0 0 8px 20px; padding: 0;">
        <li style="margin-bottom: 4px;"><b>数据来源</b>：SPDR 官方持仓每日披露，按美股交易日更新。</li>
        <li style="margin-bottom: 4px;"><b>指标属性</b>：衡量全球投机盘、公募基金、高净值个人实物买入/卖出黄金意愿的终极晴雨表。</li>
        <li style="margin-bottom: 4px;"><b>分位数逻辑</b>：持仓总量在 5 年历史中所处的水位百分比。分位数极高（>85%）通常代表多头市场极端狂热；分位数极低（<20%）通常代表抛压耗尽，容易形成中短期市场底部。</li>
    </ul>
    <p style="font-size: 11px; color: var(--text-secondary); font-style: italic; border-top: 1px solid var(--border-light); padding-top: 8px; margin: 0;">注：ETF 持仓与黄金主力价格呈现极强的同向正相关关系。</p>
</div>
                `);
            };
            spdrBtn.style.display = 'flex';
        }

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

        // Bind Global Gold Reserves Info Button
        const globalGoldBtn = document.getElementById('info-global-gold-reserves');
        if (globalGoldBtn) {
            globalGoldBtn.onclick = () => {
                utils.showInfoModal('官方黄金储备 Top 10 说明', `
<div style="font-family: var(--font-sans); color: var(--text-primary); line-height: 1.5; white-space: normal;">
    <p style="font-size: 14px; margin-bottom: 8px;">展示全球前十大官方黄金储备持有量（单位：吨），用于对照主要经济体“增金减债”的储备结构变化。</p>
    <ul style="margin: 0 0 8px 20px; padding: 0; font-size: 13px;">
        <li style="margin-bottom: 4px;"><b>基准数据</b>：采用世界黄金协会 (WGC) / 国际货币基金组织 (IMF IFS) 公开披露的官方黄金储备排行基准（美、德、意、法等传统储备大国持股量常年保持稳定）。</li>
        <li style="margin-bottom: 4px;"><b>中国实时联动</b>：中国央行黄金储备每月自动对接国家外汇管理局最新披露值（1 万盎司 ≈ 0.311 吨）并动态重排位次。</li>
    </ul>
    <p style="font-size: 11px; color: var(--text-secondary); border-top: 1px solid var(--border-light); padding-top: 8px; margin: 0;">提示：右卡“海外美债持有”可对照观察主要经济体增持黄金与减持美债的反向趋势。</p>
</div>
                `);
            };
            globalGoldBtn.style.display = 'flex';
        }

        // Bind Global TIC US Treasury Info Button
        const globalTicBtn = document.getElementById('info-global-tic');
        if (globalTicBtn) {
            globalTicBtn.onclick = () => {
                utils.showInfoModal('海外美债持有 Top 10 (TIC) 说明', `
<div style="font-family: var(--font-sans); color: var(--text-primary); line-height: 1.5; white-space: normal;">
    <p style="font-size: 14px; margin-bottom: 8px;">展示美国财政部国际资本流动报告（<b>TIC Table 5: Major Foreign Holders of Treasury Securities</b>）公布的海外主要美债持有国家与地区排行。</p>
    <ul style="margin: 0 0 8px 20px; padding: 0; font-size: 13px;">
        <li style="margin-bottom: 4px;"><b>数据单位</b>：十亿美元（Billions of USD），按月末持仓市值/面值口径统计。</li>
        <li style="margin-bottom: 4px;"><b>更新节奏</b>：美国财政部通常于每月月中旬滞后约 6 周公布前月数据，包含近 13 个月历史，支持切换查看<b>近 1 年</b>与<b>近 1 月</b>净增减。</li>
        <li style="margin-bottom: 4px;"><b>托管地说明</b>：比利时、卢森堡、开曼群岛、英国等同时承担国际金融托管中心职能，部分数值包含全球机构代持份额。</li>
    </ul>
</div>
                `);
            };
            globalTicBtn.style.display = 'flex';
        }

        if (window.lucide) {
            lucide.createIcons();
        }
    }

    renderGoldSilver(data) {
        const container = document.getElementById('gold-silver-ratio');
        if (!container) return;

        if (data.error) {
            if (data._warming_up) {
                utils.renderWarmingUp('gold-silver-ratio');
            } else {
                utils.renderError('gold-silver-ratio', data.message || data.error);
            }
            return;
        }

        // Clear warming up timer on successful data load
        utils.clearWarmingUpTimer('gold-silver-ratio');

        const ratio = data.ratio;
        // const gold = data.gold; // Unused
        // const silver = data.silver; // Unused

        // Bind Info Button
        const infoBtn = document.getElementById('info-gold-ratio');
        if (infoBtn && data.explanation) {
            infoBtn.onclick = () => utils.showInfoModal('金银比 (Gold/Silver Ratio)', data.explanation);
            infoBtn.style.display = 'flex';
        }

        const advice = ratio.investment_advice;

        const html = `
            <div style="display: flex; flex-direction: column; align-items: center; justify-content: center; height: 100%; width: 100%;">
                <div style="font-size: 48px; font-weight: 700; line-height: 1; margin-bottom: 8px;">${ratio.current || '--'}</div>
                
                <div style="font-size: 14px; color: var(--text-secondary); margin-bottom: ${advice ? '12px' : '24px'}; padding: 4px 12px; background: var(--bg-secondary); border-radius: 12px;">
                    ${ratio.analysis ? `${ratio.analysis.level} · ${ratio.analysis.comment}` : '--'}
                </div>

                ${advice ? `
                <div style="text-align: center; margin-bottom: 24px; padding: 0 16px;">
                    <div style="font-size: 13px; font-weight: 600; color: var(--text-primary); margin-bottom: 2px;">
                        ${advice.strategy}
                    </div>
                    <div style="font-size: 11px; color: var(--text-secondary);">
                        ${advice.reasoning}
                    </div>
                </div>
                ` : ''}
                
                <div style="display: grid; grid-template-columns: 1fr 1fr 1fr; width: 100%; text-align: center; gap: 8px; border-top: 1px solid var(--border-color); padding-top: 16px;">
                    <div>
                        <div style="font-size: 10px; color: var(--text-secondary); margin-bottom: 2px;">历史最高</div>
                        <div style="font-weight: 600;">${ratio.historical_high || '--'}</div>
                    </div>
                    <div>
                        <div style="font-size: 10px; color: var(--text-secondary); margin-bottom: 2px;">历史均值</div>
                        <div style="font-weight: 600;">${ratio.historical_avg || '--'}</div>
                    </div>
                    <div>
                        <div style="font-size: 10px; color: var(--text-secondary); margin-bottom: 2px;">历史最低</div>
                        <div style="font-weight: 600;">${ratio.historical_low || '--'}</div>
                    </div>
                </div>
            </div>
        `;

        container.innerHTML = html;
    }

    renderGoldFearGreed(data) {
        this.renderMetalFearGreed(data, 'gold');
    }

    renderMetalFearGreed(data, metal) {
        const container = document.getElementById(`${metal}-fear-greed`);
        if (!container) return;

        if (data.error) {
            const msg = data._warming_up ? '数据预热中，请稍后刷新' : data.message || data.error;
            utils.renderError(`${metal}-fear-greed`, msg);
            return;
        }

        const score = data.score != null ? Math.round(data.score) : 50;
        const percentile = data.percentile != null ? Math.round(data.percentile) : null;
        const level = data.level || '中性';
        const desc = data.description || '多因子技术面综合评估';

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
        const rsiState = indicators.rsi?.value != null ? (indicators.rsi.value < 30 ? ' (超卖)' : (indicators.rsi.value > 70 ? ' (超买)' : '')) : '';
        const rsiClass = indicators.rsi?.value != null ? (indicators.rsi.value < 30 ? 'val-oversold' : (indicators.rsi.value > 70 ? 'val-overbought' : '')) : '';

        const ma50Val = indicators.momentum?.value != null ? (indicators.momentum.value >= 0 ? `+${Number(indicators.momentum.value).toFixed(2)}%` : `${Number(indicators.momentum.value).toFixed(2)}%`) : '--';
        const ma50Class = indicators.momentum?.value != null ? (indicators.momentum.value >= 0 ? 'val-up' : 'val-down') : '';

        const volVal = indicators.volatility?.value != null ? `${Number(indicators.volatility.value).toFixed(1)}%` : '--';
        const volRatio = indicators.volatility?.ratio != null ? (indicators.volatility.ratio > 1.15 ? ' (偏高)' : (indicators.volatility.ratio < 0.85 ? ' (偏低)' : ' (正常)')) : '';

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
                        ${percentile != null ? `<span class="metal-percentile-pill">近一年分位 ${percentile}%</span>` : ''}
                    </div>
                </div>

                <!-- 研判说明 -->
                <div class="metal-heat-summary">${desc}</div>

                <!-- 水平热度光谱条 -->
                <div class="metal-spectrum-box">
                    <div class="metal-spectrum-bar">
                        <div class="metal-spectrum-pin" style="left: ${pinPos}%;">
                            <div class="metal-pin-tooltip">${score}分${percentile != null ? ` (${percentile}%分位)` : ''}</div>
                            <div class="metal-spectrum-dot"></div>
                        </div>
                    </div>
                    <div class="metal-scale-labels">
                        <span class="scale-item scale-ext-oversold ${score < 25 ? 'active' : ''}">极度超卖</span>
                        <span class="scale-item scale-oversold ${score >= 25 && score < 45 ? 'active' : ''}">超卖</span>
                        <span class="scale-item scale-neutral ${score >= 45 && score <= 55 ? 'active' : ''}">中性</span>
                        <span class="scale-item scale-overbought ${score > 55 && score <= 75 ? 'active' : ''}">超买</span>
                        <span class="scale-item scale-ext-overbought ${score > 75 ? 'active' : ''}">极度超买</span>
                    </div>
                </div>

                <!-- 4 大量化技术因子胶囊 -->
                <div class="metal-factors-grid">
                    <div class="metal-factor-item">
                        <span class="metal-factor-label">RSI (14)</span>
                        <span class="metal-factor-val ${rsiClass}">${rsiVal}${rsiState}</span>
                    </div>
                    <div class="metal-factor-item">
                        <span class="metal-factor-label">均线偏离 (MA50)</span>
                        <span class="metal-factor-val ${ma50Class}">${ma50Val}</span>
                    </div>
                    <div class="metal-factor-item">
                        <span class="metal-factor-label">波动率趋势</span>
                        <span class="metal-factor-val">${volVal}${volRatio}</span>
                    </div>
                    <div class="metal-factor-item">
                        <span class="metal-factor-label">当日涨跌</span>
                        <span class="metal-factor-val ${changeClass}">${changeVal}</span>
                    </div>
                </div>
            </div>
        `;
    }

    renderMetalSpotPrices(data) {
        const container = document.getElementById('metal-prices');
        if (!container) return;

        // Handle error/warming_up response
        if (data && data.error) {
            const msg = data._warming_up ? '数据预热中，请稍后刷新' : data.message || data.error;
            utils.renderError('metal-prices', msg);
            return;
        }

        if (!data || !Array.isArray(data) || data.length === 0) {
            utils.renderError('metal-prices', '暂无数据');
            return;
        }

        const html = data.map(item => {
            const change = utils.formatChange(item.change_pct);
            const badgeHtml = item.badge ? `<span class="metal-type-badge metal-badge-${item.category || 'futures'}">${item.badge}</span>` : '';
            const descHtml = item.desc ? `<span class="metal-desc">${item.desc}</span>` : '';
            const currencySymbol = item.currency_symbol || (item.unit && item.unit.startsWith('CNY') ? '¥' : '$');
            return `
                <div class="list-item">
                    <div class="item-main">
                        <div style="display: flex; align-items: center; gap: 6px;">
                            <span class="item-title">${item.name}</span>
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
            const msg = data._warming_up ? '数据预热中，请稍后刷新' : data.message || data.error;
            utils.renderError('china-reserves-stats', msg);
            return;
        }

        const netChangeText = data.net_change >= 0 ? `+${data.net_change_tonnes} 吨` : `${data.net_change_tonnes} 吨`;

        const html = `
            <div style="display: flex; flex-direction: column; align-items: center; justify-content: center; height: 100%; width: 100%; padding: 4px 0;">
                <div style="font-size: 32px; font-weight: 700; line-height: 1; margin-bottom: 6px; font-family: var(--font-mono);">${data.current_tonnes.toLocaleString()} <span style="font-size: 14px; font-weight: 600; color: var(--text-secondary);">吨</span></div>
                
                <div style="font-size: 13px; color: var(--text-secondary); margin-bottom: 12px; padding: 4px 12px; background: var(--bg-secondary); border-radius: 12px; font-weight: 600;">
                    折合约 ${data.current_value.toLocaleString()} 万盎司
                </div>

                <div style="text-align: center; margin-bottom: 16px; padding: 0 12px;">
                    <div style="font-size: 13px; font-weight: 600; color: var(--text-primary); margin-bottom: 2px;">
                        当月净增持：${netChangeText}
                    </div>
                    <div style="font-size: 11px; color: var(--text-secondary);">
                        近 5 年增持速度超越 ${data.percentile}% 的月份 · 数据截至 ${data.date}
                    </div>
                </div>
                
                <div style="display: grid; grid-template-columns: 1fr 1fr 1fr; width: 100%; text-align: center; gap: 8px; border-top: 1px solid var(--border-color); padding-top: 12px; margin-bottom: 8px;">
                    <div>
                        <div style="font-size: 10px; color: var(--text-secondary); margin-bottom: 2px;">10年最高(吨)</div>
                        <div style="font-weight: 600; font-size: 13px;">${data.historical_high.toLocaleString()}</div>
                    </div>
                    <div>
                        <div style="font-size: 10px; color: var(--text-secondary); margin-bottom: 2px;">10年均值(吨)</div>
                        <div style="font-weight: 600; font-size: 13px;">${data.historical_avg.toLocaleString()}</div>
                    </div>
                    <div>
                        <div style="font-size: 10px; color: var(--text-secondary); margin-bottom: 2px;">10年最低(吨)</div>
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
            const msg = data._warming_up ? '数据预热中，请稍后刷新' : data.message || data.error;
            utils.renderError('spdr-etf-stats', msg);
            return;
        }

        const netChangeText = data.change_tonnes >= 0 ? `+${data.change_tonnes} 吨` : `${data.change_tonnes} 吨`;
        const valueBillions = (data.total_value_usd / 1e9).toFixed(1);

        const html = `
            <div style="display: flex; flex-direction: column; align-items: center; justify-content: center; height: 100%; width: 100%; padding: 4px 0;">
                <div style="font-size: 32px; font-weight: 700; line-height: 1; margin-bottom: 6px; font-family: var(--font-mono);">${data.current_tonnes.toLocaleString()} <span style="font-size: 14px; font-weight: 600; color: var(--text-secondary);">吨</span></div>
                
                <div style="font-size: 13px; color: var(--text-secondary); margin-bottom: 12px; padding: 4px 12px; background: var(--bg-secondary); border-radius: 12px; font-weight: 600;">
                    持仓市值约 $${valueBillions} 亿
                </div>

                <div style="text-align: center; margin-bottom: 16px; padding: 0 12px;">
                    <div style="font-size: 13px; font-weight: 600; color: var(--text-primary); margin-bottom: 2px;">
                        今日净增仓：${netChangeText}
                    </div>
                    <div style="font-size: 11px; color: var(--text-secondary);">
                        持仓总量处于近 5 年 ${data.percentile}% 水位 · 数据截至 ${data.date}
                    </div>
                </div>
                
                <div style="display: grid; grid-template-columns: 1fr 1fr 1fr; width: 100%; text-align: center; gap: 8px; border-top: 1px solid var(--border-color); padding-top: 12px; margin-bottom: 8px;">
                    <div>
                        <div style="font-size: 10px; color: var(--text-secondary); margin-bottom: 2px;">5年最高</div>
                        <div style="font-weight: 600; font-size: 13px;">${data.historical_high}</div>
                    </div>
                    <div>
                        <div style="font-size: 10px; color: var(--text-secondary); margin-bottom: 2px;">5年均值</div>
                        <div style="font-weight: 600; font-size: 13px;">${data.historical_avg}</div>
                    </div>
                    <div>
                        <div style="font-size: 10px; color: var(--text-secondary); margin-bottom: 2px;">5年最低</div>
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
        if (!this.chinaReservesData) return;
        const history = period === 'annual' ? this.chinaReservesData.annual_history : this.chinaReservesData.monthly_history;
        if (window.charts && history) {
            charts.createChinaReservesChart('china-reserves-chart', history);
        }
        const subtitle = document.getElementById('china-chart-subtitle');
        if (subtitle) {
            subtitle.textContent = period === 'annual' ? '年度净增持量 (吨)' : '月度净增持量 (吨)';
        }
    }

    switchSPDRPeriod(period) {
        if (!this.spdrGoldETFData) return;
        const history = period === 'annual' ? this.spdrGoldETFData.annual_history : this.spdrGoldETFData.monthly_history;
        if (window.charts && history) {
            charts.createSPDRHoldingsChart('spdr-etf-chart', history);
        }
        const subtitle = document.getElementById('spdr-chart-subtitle');
        if (subtitle) {
            subtitle.textContent = period === 'annual' ? '年度期末持仓总量 (吨)' : '月度期末持仓总量 (吨)';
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
            const liveTag = item.is_live ? '<span class="sov-live-tag">实时</span>' : '';
            if (item.is_china) {
                if (item.mom_tonnes != null && !Number.isNaN(Number(item.mom_tonnes))) {
                    const mv = Number(item.mom_tonnes);
                    chinaMomText = ` · 近1月 ${mv > 0 ? '+' : ''}${mv.toFixed(1)}t`;
                }
                if (item.yoy_tonnes != null && !Number.isNaN(Number(item.yoy_tonnes))) {
                    const yv = Number(item.yoy_tonnes);
                    chinaYoyText = ` · 近1年 ${yv > 0 ? '+' : ''}${yv.toFixed(1)}t`;
                }
            }

            return `
                <div class="sov-row${chinaCls}">
                    <span class="sov-rank">${item.rank}</span>
                    <span class="sov-country">${this._escapeHtml(item.country)}${liveTag}</span>
                    <div class="sov-bar-track">
                        <div class="sov-bar-fill is-gold" style="width: ${pct}%;"></div>
                    </div>
                    <div class="sov-val-group">
                        <span class="sov-main-val">${tonnes.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} 吨</span>
                    </div>
                </div>
            `;
        }).join('');

        const footLeft = `基准口径：WGC/IMF (${this._escapeHtml(goldData.benchmark_date || '--')})`;
        const footRight = goldData.china_live_date
            ? `中国实时联动外汇局 (${this._escapeHtml(goldData.china_live_date)}${chinaMomText}${chinaYoyText})`
            : '单位：公吨';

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

            return `
                <div class="sov-row${chinaCls}">
                    <span class="sov-rank">${item.rank}</span>
                    <span class="sov-country">${this._escapeHtml(item.country)}</span>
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
        const periodTag = useMom ? '月变动' : '年变动';
        const totalDeltaStr = (totalDelta != null && !Number.isNaN(Number(totalDelta)))
            ? ` (${periodTag} ${Number(totalDelta) > 0 ? '+' : ''}${Number(totalDelta).toFixed(1)}B)`
            : '';

        container.innerHTML = `
            ${rowsHtml}
            <div class="sov-footnote">
                <span>${totalT ? `海外总持仓 $${totalT}T${totalDeltaStr}` : ''}</span>
                <span>截至 ${this._escapeHtml(ticData.date || '--')} · ${this._escapeHtml(ticData.source || '美国财政部 TIC')}</span>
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
            titleEl.textContent = isUs10y ? '10Y 美债与黄金联动' : '美元指数与黄金联动';
        }

        // 1. 更新顶部四象限脉冲状态胶囊
        const badgeEl = document.getElementById('gold-dxy-regime-badge');
        const badgeText = document.getElementById('gold-dxy-regime-text');
        if (badgeEl) {
            badgeEl.className = `liquidity-badge ${regime.badge_class || 'regime-info'}`;
        }
        if (badgeText) {
            badgeText.textContent = regime.badge || '联动监测中';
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

            if (isUs10y) {
                let extraChips = '';
                if (latest.real_rate != null) {
                    const rr = Number(latest.real_rate);
                    const rrSign = rr > 0 ? '+' : '';
                    const rrBpNote = rrChangeBp != null ? ` (${rrChangeBp > 0 ? '+' : ''}${rrChangeBp}bp)` : '';
                    extraChips += `
                        <div class="macro-asset-chip" title="实际利率 = 最新 10Y 美债收益率 - 美国 CPI 同比">
                            <span class="chip-dot" style="background-color: #10b981;"></span>
                            <span>实际利率</span>
                            <span class="chip-val">${rrSign}${rr.toFixed(2)}%${rrBpNote}</span>
                        </div>
                    `;
                }
                if (latest.cpi_yoy != null) {
                    const cpi = Number(latest.cpi_yoy);
                    const offCls = this.showCpiMarkers ? '' : 'is-off';
                    extraChips += `
                        <div class="macro-asset-chip is-toggle ${offCls}" id="gold-chip-cpi" title="点击显示/隐藏 CPI 公布日节点标注">
                            <span class="chip-dot" style="background-color: #f97316;"></span>
                            <span>美国 CPI</span>
                            <span class="chip-val">${cpi.toFixed(1)}%</span>
                        </div>
                    `;
                }
                legendEl.innerHTML = fmtPctChip('COMEX 黄金', '#EAB308', goldRet) +
                    fmtBpChip('10Y 美债', '#2563eb', changeBp) +
                    extraChips;

                const cpiChip = document.getElementById('gold-chip-cpi');
                if (cpiChip) {
                    cpiChip.onclick = () => {
                        this.showCpiMarkers = !this.showCpiMarkers;
                        this.updateGoldDxyView();
                    };
                }
            } else {
                legendEl.innerHTML = fmtPctChip('COMEX 黄金', '#EAB308', goldRet) +
                    fmtPctChip('美元指数 (DXY)', '#8B5CF6', dxyRet);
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
            const goldSign = goldRet > 0 ? '+' : '';
            const goldCls = goldRet > 0 ? 'text-up' : goldRet < 0 ? 'text-down' : '';
            const goldTagText = goldRet > 0 ? '黄金走强 (多头承接)' : '黄金承压 (阶段回调)';

            let leftSideHtml = '';
            if (isUs10y) {
                const bpSign = changeBp > 0 ? '+' : '';
                const bpCls = changeBp > 0 ? 'text-up' : changeBp < 0 ? 'text-down' : '';
                const rateTagText = changeBp > 0 ? '长端利率走高 (高息压制)' : '长端利率回落 (贴现率下降)';

                let macroPills = '';
                if (latest.real_rate != null) {
                    const rrVal = Number(latest.real_rate);
                    const rrSign = rrVal > 0 ? '+' : '';
                    const rrCls = rrVal >= 1.5 ? 'text-up' : rrVal < 0 ? 'text-down' : '';
                    macroPills += `
                        <div class="flow-asset-pill" style="border-color: rgba(16, 185, 129, 0.35);">
                            <span class="pill-dot" style="background-color: #10b981;"></span>
                            <span class="pill-name">实际利率(10Y-CPI)</span>
                            <span class="pill-ret ${rrCls}">${rrSign}${rrVal.toFixed(2)}%</span>
                        </div>
                    `;
                }
                if (latest.cpi_yoy != null) {
                    macroPills += `
                        <div class="flow-asset-pill" style="border-color: rgba(249, 115, 22, 0.35);">
                            <span class="pill-dot" style="background-color: #f97316;"></span>
                            <span class="pill-name">美国 CPI 同比</span>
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
                                <span class="pill-name">10Y 美债收益率</span>
                                <span class="pill-ret ${bpCls}">${bpSign}${changeBp}bp</span>
                            </div>
                            ${macroPills}
                        </div>
                    </div>
                `;
            } else {
                const dxySign = dxyRet > 0 ? '+' : '';
                const dxyCls = dxyRet > 0 ? 'text-up' : dxyRet < 0 ? 'text-down' : '';
                const dxyTagText = dxyRet > 0 ? '美元走强 (资金回流现金)' : '美元走弱 (汇率顺风释放)';
                leftSideHtml = `
                    <div class="flow-side">
                        <div class="flow-header">
                            <span class="flow-tag ${dxyRet > 0 ? 'inflow' : 'outflow'}">${dxyTagText}</span>
                        </div>
                        <div class="flow-asset-list">
                            <div class="flow-asset-pill" style="border-color: rgba(139, 92, 246, 0.35);">
                                <span class="pill-dot" style="background-color: #8B5CF6;"></span>
                                <span class="pill-name">美元指数 DXY</span>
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
                        <span class="action-badge">${regime.title || '宏观联动'}</span>
                        <div class="bridge-arrows">
                            <span>●</span>
                            <span style="letter-spacing: 2px;">┈┈►</span>
                        </div>
                        <span class="bridge-desc">${regime.desc || ''}</span>
                    </div>
                </div>

                <div class="flow-side">
                    <div class="flow-header">
                        <span class="flow-tag ${goldRet > 0 ? 'inflow' : 'outflow'}">${goldTagText}</span>
                    </div>
                    <div class="flow-asset-list">
                        <div class="flow-asset-pill" style="border-color: rgba(234, 179, 8, 0.4);">
                            <span class="pill-dot" style="background-color: #EAB308;"></span>
                            <span class="pill-name">COMEX 黄金</span>
                            <span class="pill-ret ${goldCls}">${goldSign}${goldRet.toFixed(2)}%</span>
                        </div>
                    </div>
                </div>
            `;
        }

        // 5. 渲染底座 4 项微型核心指标 (.liquidity-metrics-row)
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

        if (m2Val) m2Val.textContent = latest.gold_close != null ? `$${Number(latest.gold_close).toFixed(1)}` : '--';
        if (m2Sub) {
            const gSign = goldRet > 0 ? '+' : '';
            m2Sub.textContent = `区间 ${gSign}${goldRet.toFixed(2)}%`;
        }

        const corr = periodInfo.correlation;
        if (m3Label) m3Label.textContent = isUs10y ? '金债相关系数 (r)' : '金元相关系数 (r)';
        if (m3Val) {
            m3Val.textContent = corr != null ? `${corr > 0 ? '+' : ''}${corr.toFixed(2)}` : '--';
            m3Val.style.color = corr != null ? (corr >= 0.25 ? 'var(--color-up, #ef4444)' : corr <= -0.35 ? 'var(--color-down, #10b981)' : '') : '';
        }
        if (m3Sub) {
            if (isUs10y && periodInfo.real_rate_corr != null) {
                const rc = Number(periodInfo.real_rate_corr);
                m3Sub.textContent = `${periodInfo.corr_label || '日相关性'} · 实际利率r ${rc > 0 ? '+' : ''}${rc.toFixed(2)}`;
            } else {
                m3Sub.textContent = periodInfo.corr_label || '日相关性';
            }
        }

        if (isUs10y) {
            if (m1Label) m1Label.textContent = '10Y 美债收益率';
            if (m1Val) m1Val.textContent = latest.us10y_close != null ? `${Number(latest.us10y_close).toFixed(2)}%` : '--';
            if (m1Sub) m1Sub.textContent = `${latest.us10y_level || '水位监测'} · 截至 ${latest.us10y_date || latest.date || '--'}`;

            if (latest.real_rate != null || latest.cpi_yoy != null) {
                const rrVal = latest.real_rate != null ? Number(latest.real_rate) : null;
                const cpiVal = latest.cpi_yoy != null ? Number(latest.cpi_yoy) : null;
                if (m4Label) m4Label.textContent = '实际利率 (10Y-CPI)';
                if (m4Val) {
                    m4Val.textContent = rrVal != null ? `${rrVal > 0 ? '+' : ''}${rrVal.toFixed(2)}%` : '--';
                    m4Val.style.color = rrVal != null
                        ? (rrVal >= 1.5 ? 'var(--color-up, #ef4444)' : rrVal < 0 ? 'var(--color-down, #10b981)' : '')
                        : '';
                }
                if (m4Sub) {
                    const cpiMonth = latest.cpi_month ? ` (${latest.cpi_month})` : '';
                    const cpiText = cpiVal != null ? `CPI ${cpiVal.toFixed(1)}%${cpiMonth}` : 'CPI 暂缺';
                    m4Sub.textContent = `${cpiText} · ${latest.real_rate_level || '实时监测'}`;
                }
            } else {
                if (m4Label) m4Label.textContent = '美元指数 (DXY)';
                if (m4Val) {
                    m4Val.textContent = latest.dxy_close != null ? Number(latest.dxy_close).toFixed(2) : '--';
                    m4Val.style.color = '';
                }
                if (m4Sub) m4Sub.textContent = `${latest.dxy_level || '汇率参考'} · 比值 ${latest.gold_dxy_ratio ?? '--'}`;
            }
        } else {
            if (m1Label) m1Label.textContent = '美元指数 (DXY)';
            if (m1Val) m1Val.textContent = latest.dxy_close != null ? Number(latest.dxy_close).toFixed(2) : '--';
            if (m1Sub) m1Sub.textContent = `${latest.dxy_level || '水位监测'} · 截至 ${latest.date || '--'}`;

            if (m4Label) m4Label.textContent = '金/美元比值 (Gold/DXY)';
            const ratioRet = Number(periodInfo.ratio_ret ?? 0);
            if (m4Val) {
                m4Val.textContent = latest.gold_dxy_ratio != null ? Number(latest.gold_dxy_ratio).toFixed(2) : '--';
                m4Val.style.color = '';
            }
            if (m4Sub) {
                const rSign = ratioRet > 0 ? '+' : '';
                m4Sub.textContent = `区间强度 ${rSign}${ratioRet.toFixed(2)}%`;
            }
        }
    }

    renderGoldDxyChart(sliced) {
        const container = document.getElementById('gold-dxy-chart');
        if (!container || typeof echarts === 'undefined' || !sliced || !sliced.length) return;

        const isUs10y = this.currentDxyAnchor === 'us10y';
        const rows = isUs10y ? sliced.filter(r => r[3] != null) : sliced;
        if (!rows.length) {
            container.innerHTML = `<div class="loading">当前周期 10Y 美债收益率样本不足</div>`;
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
        const anchorName = isUs10y ? '10Y 美债收益率' : '美元指数 DXY';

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
                name: 'COMEX 黄金 ($)',
                position: 'left',
                scale: true,
                nameTextStyle: { color: '#ca8a04', fontSize: 11 },
                axisLabel: { color: axisTextColor, fontSize: 11 },
                splitLine: { lineStyle: { color: splitLineColor } }
            },
            {
                type: 'value',
                name: isUs10y ? '10Y 美债 (倒置%)' : '美元指数 (倒置)',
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
            name: 'COMEX 黄金',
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
            name: isNorm ? anchorName : `${anchorName} (倒置)`,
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
                                    <span><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:#10b981;margin-right:6px;"></span>实际利率 (10Y-CPI)</span>
                                    <span style="font-family: monospace; font-weight: 700;">${rrSign}${rr.toFixed(2)}%${rrBpStr}</span>
                                </div>
                            `;
                        }
                        if (cpi != null) {
                            const evBadge = cpiEv
                                ? `<span style="font-size:10px;padding:0 4px;border-radius:3px;background:rgba(249,115,22,0.15);color:#ea580c;margin-left:4px;">${cpiEv.obs_month}公布日</span>`
                                : '';
                            extraRows += `
                                <div style="display: flex; justify-content: space-between; align-items: center; gap: 12px;">
                                    <span><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:#f97316;margin-right:6px;"></span>美国 CPI 同比${evBadge}</span>
                                    <span style="font-family: monospace; font-weight: 700;">${cpi.toFixed(1)}%</span>
                                </div>
                            `;
                        }
                    }

                    return `
                        <div style="font-weight: 600; font-size: 12px; margin-bottom: 6px; border-bottom: 1px solid ${isDark ? '#333' : '#eee'}; padding-bottom: 3px;">${dateStr}</div>
                        <div style="display: flex; flex-direction: column; gap: 4px; min-width: 220px;">
                            <div style="display: flex; justify-content: space-between; align-items: center; gap: 12px;">
                                <span><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:#EAB308;margin-right:6px;"></span>COMEX 黄金</span>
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

    async loadUSDotPlot() {
        try {
            const data = await api.getUSDotPlot();
            this.renderUSDotPlot(data);
        } catch (error) {
            console.error('加载美联储点阵图失败:', error);
            utils.renderError('western-dot-plot-chart', '美联储点阵图加载失败');
        }
    }

    renderUSDotPlot(data) {
        const chartEl = document.getElementById('western-dot-plot-chart');
        const summaryEl = document.getElementById('western-dot-plot-summary');
        const badgeEl = document.getElementById('dot-plot-date-badge');
        if (!chartEl) return;

        if (data && data._warming_up) {
            utils.renderWarmingUp('western-dot-plot-chart');
            this._dotPlotRetryCount = (this._dotPlotRetryCount || 0) + 1;
            if (this._dotPlotRetryCount <= 6 && !this._dotPlotRetryTimer) {
                this._dotPlotRetryTimer = setTimeout(() => {
                    this._dotPlotRetryTimer = null;
                    this.loadUSDotPlot();
                }, 5000);
            }
            return;
        }
        this._dotPlotRetryCount = 0;

        if (!data || data.error || !Array.isArray(data.dots) || !Array.isArray(data.columns)) {
            if (summaryEl) summaryEl.innerHTML = '';
            utils.renderError('western-dot-plot-chart', (data && (data.error || data.message)) || '暂无美联储点阵图数据');
            return;
        }

        if (badgeEl && data.meeting_date) {
            badgeEl.textContent = `FOMC ${data.meeting_date}`;
            badgeEl.style.display = 'inline-flex';
        }

        const infoBtn = document.getElementById('info-western-dot-plot');
        if (infoBtn) {
            infoBtn.onclick = () => utils.showInfoModal(
                '美联储利率预测点阵图 (FOMC Dot Plot)',
                `<p>点阵图来自美联储每季度公布一次的《经济预测摘要》(SEP, Figure 2)。</p>
                 <ul style="margin:8px 0 0 18px; line-height:1.7;">
                   <li><strong>每个圆点</strong>代表 1 位 FOMC 与会委员对该年底联邦基金利率目标区间<strong>中值</strong>的预测。</li>
                   <li><strong>蓝色实线</strong>为最新议息会议 (${data.meeting_date || '--'}) 各期预测中位数，<strong>橙色虚线</strong>为上次会议 (${data.previous_meeting_date || '--'}) 中位数，便于直观判断政策路径偏鹰或偏鸽变化。</li>
                 </ul>`
            );
        }

        const columns = data.columns;
        const formatCol = (col) => (col.toLowerCase() === 'longer run' ? '长期中性' : col);

        if (summaryEl) {
            const medians = data.medians || {};
            const prevMedians = data.previous_medians || {};
            summaryEl.innerHTML = columns.map((col) => {
                const med = medians[col];
                const prev = prevMedians[col];
                const medText = med != null ? `${Number(med).toFixed(2)}%` : '--';
                let diffHtml = '';
                if (med != null && prev != null) {
                    const diffBp = Math.round((Number(med) - Number(prev)) * 100);
                    if (diffBp !== 0) {
                        const cls = diffBp > 0 ? 'dot-shift-up' : 'dot-shift-down';
                        const sign = diffBp > 0 ? '+' : '';
                        diffHtml = `<span class="dot-plot-shift ${cls}">${sign}${diffBp}bp</span>`;
                    } else {
                        diffHtml = `<span class="dot-plot-shift">持平</span>`;
                    }
                }
                return `
                    <div class="dot-plot-chip">
                        <span class="dot-plot-chip-year">${formatCol(col)} 中位数</span>
                        <span class="dot-plot-chip-val">${medText}${diffHtml}</span>
                    </div>
                `;
            }).join('');
        }

        if (typeof echarts === 'undefined') return;
        chartEl.innerHTML = '';

        let chart = echarts.getInstanceByDom(chartEl);
        if (!chart) {
            chart = echarts.init(chartEl);
            window.addEventListener('resize', () => chart && chart.resize());
        }

        const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
        const scatterData = [];
        let minRate = 99;
        let maxRate = 0;

        data.dots.forEach((item) => {
            const colIdx = columns.indexOf(item.year);
            const count = Number(item.count || 0);
            const rate = Number(item.rate);
            if (colIdx < 0 || count <= 0 || !isFinite(rate)) return;
            minRate = Math.min(minRate, rate);
            maxRate = Math.max(maxRate, rate);

            const step = Math.min(0.052, 0.56 / Math.max(count, 1));
            const start = -((count - 1) / 2) * step;
            for (let i = 0; i < count; i++) {
                scatterData.push([
                    Number((colIdx + start + i * step).toFixed(4)),
                    rate,
                    formatCol(item.year),
                    count
                ]);
            }
        });

        const curLine = columns.map((col, idx) => [idx, data.medians ? data.medians[col] : null]).filter((p) => p[1] != null);
        const prevLine = columns.map((col, idx) => [idx, data.previous_medians ? data.previous_medians[col] : null]).filter((p) => p[1] != null);
        curLine.forEach((p) => { minRate = Math.min(minRate, p[1]); maxRate = Math.max(maxRate, p[1]); });
        prevLine.forEach((p) => { minRate = Math.min(minRate, p[1]); maxRate = Math.max(maxRate, p[1]); });

        const yMin = Math.max(0, Math.floor((minRate - 0.35) * 4) / 4);
        const yMax = Math.ceil((maxRate + 0.35) * 4) / 4;

        const series = [
            {
                name: '委员预测点',
                type: 'scatter',
                symbolSize: window.innerWidth <= 640 ? 7 : 8,
                itemStyle: {
                    color: isDark ? '#60a5fa' : '#2563eb',
                    opacity: 0.9
                },
                data: scatterData
            },
            {
                name: `本次中位数 (${data.meeting_date || ''})`,
                type: 'line',
                symbol: 'diamond',
                symbolSize: 8,
                smooth: false,
                z: 5,
                lineStyle: { width: 2, color: isDark ? '#93c5fd' : '#1d4ed8' },
                itemStyle: { color: isDark ? '#93c5fd' : '#1d4ed8' },
                data: curLine
            }
        ];

        if (prevLine.length > 0) {
            series.push({
                name: `上次中位数 (${data.previous_meeting_date || ''})`,
                type: 'line',
                symbol: 'circle',
                symbolSize: 6,
                smooth: false,
                z: 4,
                lineStyle: { width: 1.5, type: 'dashed', color: '#f59e0b' },
                itemStyle: { color: '#f59e0b' },
                data: prevLine
            });
        }

        const option = {
            backgroundColor: 'transparent',
            animationDuration: 300,
            legend: {
                top: 0,
                right: 4,
                textStyle: { color: isDark ? '#a1a1aa' : '#6b7280', fontSize: 11 },
                itemWidth: 14,
                itemHeight: 8
            },
            grid: {
                left: '3%',
                right: '3%',
                top: 34,
                bottom: 12,
                containLabel: true
            },
            tooltip: {
                trigger: 'item',
                confine: true,
                backgroundColor: isDark ? 'rgba(24, 24, 27, 0.95)' : 'rgba(255, 255, 255, 0.98)',
                borderColor: isDark ? 'rgba(255,255,255,0.1)' : '#e5e7eb',
                borderWidth: 1,
                textStyle: { color: isDark ? '#f4f4f5' : '#1f2937', fontSize: 12 },
                formatter: (p) => {
                    if (p.seriesName === '委员预测点') {
                        const [, rate, yearLabel, cnt] = p.data;
                        return `<div style="font-weight:600;margin-bottom:4px;">${yearLabel} 年底预测</div>` +
                               `<div>利率中值：<strong>${Number(rate).toFixed(3)}%</strong></div>` +
                               `<div>该档人数：<strong>${cnt} 位委员</strong></div>`;
                    }
                    const idx = Math.round(p.data[0]);
                    const label = formatCol(columns[idx] || '');
                    return `<div style="font-weight:600;margin-bottom:4px;">${label}</div>` +
                           `<div>${p.seriesName}：<strong>${Number(p.data[1]).toFixed(2)}%</strong></div>`;
                }
            },
            xAxis: {
                type: 'value',
                min: -0.5,
                max: columns.length - 0.5,
                interval: 0.5,
                axisLine: { onZero: false, lineStyle: { color: isDark ? 'rgba(255,255,255,0.15)' : '#e5e7eb' } },
                splitLine: { show: false },
                axisTick: { show: false },
                axisLabel: {
                    color: isDark ? '#d4d4d8' : '#374151',
                    fontSize: 11,
                    fontWeight: 600,
                    formatter: (val) => {
                        const idx = Math.round(val);
                        if (Math.abs(val - idx) > 0.01 || idx < 0 || idx >= columns.length) return '';
                        return formatCol(columns[idx]);
                    }
                }
            },
            yAxis: {
                type: 'value',
                min: yMin,
                max: yMax,
                axisLine: { show: false, onZero: false },
                axisTick: { show: false },
                splitLine: { lineStyle: { color: isDark ? 'rgba(255,255,255,0.06)' : '#f3f4f6' } },
                axisLabel: {
                    color: isDark ? '#a1a1aa' : '#6b7280',
                    fontSize: 11,
                    formatter: (val) => `${Number(val).toFixed(2)}%`
                }
            },
            series
        };

        chart.setOption(option, true);
    }
}
