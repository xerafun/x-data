class GoldController {
    constructor() {
        this.chinaReservesData = null;
        this.spdrGoldETFData = null;
        this.sovereignCreditData = null;
        this.decouplingMode = 'tips';
        this.decouplingChartInstance = null;
        this.seesawChartInstance = null;
    }

    async loadData() {
        console.log('📊 加载黄金市场数据...');

        const promises = [
            api.getGoldSilverRatio().then(data => this.renderGoldSilver(data)),
            api.getMetalSpotPrices().then(data => this.renderMetalSpotPrices(data)),
            api.getGoldFearGreed().then(data => this.renderGoldFearGreed(data)),
            api.getGoldOverboughtOversold().then(data => utils.renderOverboughtOversold('gold-obo-signal', data)),
            api.getChinaGoldReserves().then(data => this.renderChinaReserves(data)),
            api.getSPDRGoldETF().then(data => this.renderSPDRGoldETF(data)),
            api.getSovereignCredit().then(data => this.renderSovereignCredit(data))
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

    // =========================================================================
    // 主权债务与信用锚 (双锚定价、TIC 储备翘翘板、全球长债雷达)
    // =========================================================================

    renderSovereignCredit(res) {
        const data = (res && res.data) ? res.data : res;
        if (!data || data.error) {
            const kpiEl = document.getElementById('gold-credit-kpis');
            if (kpiEl) {
                kpiEl.innerHTML = `<div class="card" style="grid-column: 1 / -1;"><div class="loading">主权信用数据加载中，请稍后刷新...</div></div>`;
            }
            return;
        }
        this.sovereignCreditData = data;
        this.renderCreditKPIs(data.kpis || {});
        this.renderDecouplingChart(data.decoupling_series || {}, this.decouplingMode === 'tp');
        this.renderReservesSeesawChart(data.reserves_seesaw || {});
        this.renderBondRadar(data.bond_radar || []);
        this.bindSovereignCreditEvents();
    }

    renderCreditKPIs(kpis) {
        const container = document.getElementById('gold-credit-kpis');
        if (!container) return;

        const ir = kpis.interest_to_revenue || {};
        const tp = kpis.term_premium_10y || {};
        const ust = kpis.ust_10y_30y || {};
        const tic = kpis.tic_buyers || {};

        const irRatio = ir.ratio_pct != null ? `${ir.ratio_pct}%` : '--';
        const irWarn = ir.ratio_pct != null && ir.ratio_pct >= 20;
        const irColor = irWarn ? 'var(--color-up, #ef4444)' : 'var(--text-primary)';
        const irYoy = ir.yoy_delta_pct != null ? `${ir.yoy_delta_pct >= 0 ? '+' : ''}${ir.yoy_delta_pct}pp` : '--';

        const tpVal = tp.value != null ? `${tp.value >= 0 ? '+' : ''}${tp.value}%` : '--';
        const tpBp = tp.change_1m_bp != null ? `${tp.change_1m_bp >= 0 ? '+' : ''}${tp.change_1m_bp}bp` : '--';
        const ustStr = (ust.y10 != null && ust.y30 != null) ? `${ust.y10}% / ${ust.y30}%` : '--';

        const cnB = tic.china_b != null ? `$${tic.china_b}B` : '--';
        const cnYoy = tic.china_yoy_b != null ? `${tic.china_yoy_b >= 0 ? '+' : ''}${tic.china_yoy_b}B` : '--';
        const cyB = tic.cayman_b != null ? `$${tic.cayman_b}B` : '--';
        const cyYoy = tic.cayman_yoy_b != null ? `${tic.cayman_yoy_b >= 0 ? '+' : ''}${tic.cayman_yoy_b}B` : '--';

        container.innerHTML = `
            <div class="card">
                <div class="card-header">
                    <div class="card-title">美国债务利息 / 财政收入</div>
                    <span class="badge ${irWarn ? 'badge-danger' : ''}" style="font-size: 11px;">${ir.status || '监测中'}</span>
                </div>
                <div style="display: flex; align-items: baseline; justify-content: space-between; margin: 8px 0;">
                    <span class="font-mono" style="font-size: 28px; font-weight: 800; color: ${irColor};">${irRatio}</span>
                    <span style="font-size: 12px; color: var(--text-secondary);">警戒线 20.0% · 同比 ${irYoy}</span>
                </div>
                <div style="font-size: 12px; color: var(--text-secondary); border-top: 1px solid var(--border-color); padding-top: 8px;">
                    年化利息 <b>$${ir.interest_b ?? '--'}B</b> / 税收 <b>$${ir.revenue_b ?? '--'}B</b> · 截至 ${ir.date || '--'}
                </div>
            </div>

            <div class="card">
                <div class="card-header">
                    <div class="card-title">ACM 10Y 期限溢价 & 美债长端</div>
                    <span class="badge" style="font-size: 11px;">${tp.status || '监测中'}</span>
                </div>
                <div style="display: flex; align-items: baseline; justify-content: space-between; margin: 8px 0;">
                    <span class="font-mono" style="font-size: 28px; font-weight: 800; color: ${(tp.value || 0) > 0.5 ? 'var(--color-up, #ef4444)' : 'var(--text-primary)'};">${tpVal}</span>
                    <span style="font-size: 12px; color: var(--text-secondary);">近1月 ${tpBp}</span>
                </div>
                <div style="font-size: 12px; color: var(--text-secondary); border-top: 1px solid var(--border-color); padding-top: 8px;">
                    美债 10Y / 30Y：<b>${ustStr}</b> · 截至 ${ust.date || tp.date || '--'}
                </div>
            </div>

            <div class="card">
                <div class="card-header">
                    <div class="card-title">美债买家结构切换 (TIC)</div>
                    <span class="badge" style="font-size: 11px;">官方减持 · 杠杆接盘</span>
                </div>
                <div style="display: flex; align-items: baseline; justify-content: space-between; margin: 8px 0; gap: 12px;">
                    <div>
                        <div style="font-size: 11px; color: var(--text-secondary);">中国持仓</div>
                        <div class="font-mono" style="font-size: 20px; font-weight: 800; color: var(--color-down, #10b981);">${cnB} <span style="font-size: 11px; font-weight: 600;">(${cnYoy})</span></div>
                    </div>
                    <div style="text-align: right;">
                        <div style="font-size: 11px; color: var(--text-secondary);">开曼对冲基金</div>
                        <div class="font-mono" style="font-size: 20px; font-weight: 800; color: #8b5cf6;">${cyB} <span style="font-size: 11px; font-weight: 600;">(${cyYoy})</span></div>
                    </div>
                </div>
                <div style="font-size: 12px; color: var(--text-secondary); border-top: 1px solid var(--border-color); padding-top: 8px;">
                    外国官方占比 <b>${tic.official_share_pct != null ? tic.official_share_pct + '%' : '--'}</b> · 截至 ${tic.date || '--'}
                </div>
            </div>
        `;
    }

    renderDecouplingChart(series, showTermPremium = false) {
        const el = document.getElementById('gold-decoupling-chart');
        if (!el || !window.echarts) return;
        const dates = series.dates || [];
        if (!dates.length) {
            el.innerHTML = `<div class="loading">暂无历史序列数据</div>`;
            return;
        }

        if (this.decouplingChartInstance) {
            this.decouplingChartInstance.dispose();
        }
        const chart = echarts.init(el);
        this.decouplingChartInstance = chart;

        const cs = getComputedStyle(document.documentElement);
        const textSecondary = cs.getPropertyValue('--text-secondary').trim() || '#64748b';
        const borderColor = cs.getPropertyValue('--border-color').trim() || '#e2e8f0';

        // 查找 2022-01 起点用于标注主权信用重定价区间
        const start2022 = dates.find(d => d >= '2022-01-01') || dates[0];
        const latestDate = dates[dates.length - 1];

        const yAxes = [
            {
                type: 'value',
                name: '伦敦金 ($/oz)',
                position: 'left',
                scale: true,
                nameTextStyle: { color: '#ca8a04', fontSize: 11 },
                axisLabel: { color: textSecondary, fontSize: 11 },
                splitLine: { lineStyle: { color: borderColor, type: 'dashed', opacity: 0.5 } }
            },
            {
                type: 'value',
                name: '10Y TIPS (倒置%)',
                position: 'right',
                inverse: true,
                scale: true,
                nameTextStyle: { color: '#2563eb', fontSize: 11 },
                axisLabel: { color: textSecondary, fontSize: 11, formatter: '{value}%' },
                splitLine: { show: false }
            }
        ];

        const chartSeries = [
            {
                name: '伦敦金 (XAU)',
                type: 'line',
                yAxisIndex: 0,
                data: series.gold || [],
                showSymbol: false,
                smooth: true,
                lineStyle: { width: 2.4, color: '#EAB308' },
                itemStyle: { color: '#EAB308' },
                markArea: {
                    silent: true,
                    itemStyle: { color: 'rgba(234, 179, 8, 0.08)' },
                    label: {
                        show: true,
                        position: 'insideTop',
                        formatter: '2022+ 主权信用重定价区间（脱锚同涨）',
                        color: '#b45309',
                        fontSize: 11,
                        fontWeight: 600
                    },
                    data: [[{ xAxis: start2022 }, { xAxis: latestDate }]]
                }
            },
            {
                name: '10Y TIPS 实际利率 (倒置)',
                type: 'line',
                yAxisIndex: 1,
                data: series.tips_10y || [],
                showSymbol: false,
                smooth: true,
                lineStyle: { width: 2, color: '#2563eb' },
                itemStyle: { color: '#2563eb' }
            }
        ];

        if (showTermPremium && series.term_premium) {
            yAxes.push({
                type: 'value',
                name: '期限溢价 (%)',
                position: 'right',
                offset: 54,
                scale: true,
                nameTextStyle: { color: '#ef4444', fontSize: 11 },
                axisLabel: { color: '#ef4444', fontSize: 10, formatter: '{value}%' },
                splitLine: { show: false }
            });
            chartSeries.push({
                name: 'ACM 10Y 期限溢价',
                type: 'line',
                yAxisIndex: 2,
                data: series.term_premium,
                showSymbol: false,
                smooth: true,
                lineStyle: { width: 1.8, type: 'dashed', color: '#ef4444' },
                itemStyle: { color: '#ef4444' }
            });
        }

        chart.setOption({
            tooltip: { trigger: 'axis' },
            legend: { top: 0, textStyle: { color: textSecondary, fontSize: 11 } },
            grid: { left: 52, right: showTermPremium ? 105 : 54, top: 34, bottom: 26 },
            xAxis: {
                type: 'category',
                data: dates,
                axisLabel: { color: textSecondary, fontSize: 10, formatter: v => v.slice(0, 7) }
            },
            yAxis: yAxes,
            series: chartSeries
        });
        window.addEventListener('resize', () => chart.resize());
    }

    renderReservesSeesawChart(seesaw) {
        const el = document.getElementById('gold-reserves-seesaw-chart');
        if (!el || !window.echarts) return;
        const dates = seesaw.dates || [];
        if (!dates.length) {
            el.innerHTML = `<div class="loading">暂无 TIC 储备对比数据</div>`;
            return;
        }

        if (this.seesawChartInstance) {
            this.seesawChartInstance.dispose();
        }
        const chart = echarts.init(el);
        this.seesawChartInstance = chart;

        const cs = getComputedStyle(document.documentElement);
        const textSecondary = cs.getPropertyValue('--text-secondary').trim() || '#64748b';
        const borderColor = cs.getPropertyValue('--border-color').trim() || '#e2e8f0';

        chart.setOption({
            tooltip: { trigger: 'axis' },
            legend: { top: 0, textStyle: { color: textSecondary, fontSize: 11 } },
            grid: { left: 48, right: 50, top: 34, bottom: 24 },
            xAxis: {
                type: 'category',
                data: dates,
                axisLabel: { color: textSecondary, fontSize: 10 }
            },
            yAxis: [
                {
                    type: 'value',
                    name: '美债 ($B)',
                    position: 'left',
                    scale: true,
                    nameTextStyle: { color: textSecondary, fontSize: 10 },
                    axisLabel: { color: textSecondary, fontSize: 10 },
                    splitLine: { lineStyle: { color: borderColor, type: 'dashed', opacity: 0.5 } }
                },
                {
                    type: 'value',
                    name: '黄金 (吨)',
                    position: 'right',
                    scale: true,
                    nameTextStyle: { color: '#ca8a04', fontSize: 10 },
                    axisLabel: { color: '#ca8a04', fontSize: 10 },
                    splitLine: { show: false }
                }
            ],
            series: [
                {
                    name: '中国美债持仓 ($B)',
                    type: 'line',
                    yAxisIndex: 0,
                    data: seesaw.china_ust_b || [],
                    smooth: true,
                    lineStyle: { width: 2.2, color: '#ef4444' },
                    itemStyle: { color: '#ef4444' }
                },
                {
                    name: '开曼对冲基金 ($B)',
                    type: 'line',
                    yAxisIndex: 0,
                    data: seesaw.cayman_ust_b || [],
                    smooth: true,
                    lineStyle: { width: 1.8, type: 'dashed', color: '#8b5cf6' },
                    itemStyle: { color: '#8b5cf6' }
                },
                {
                    name: '中国央行黄金 (吨)',
                    type: 'line',
                    yAxisIndex: 1,
                    data: seesaw.china_gold_tonnes || [],
                    smooth: true,
                    connectNulls: true,
                    lineStyle: { width: 2.4, color: '#EAB308' },
                    itemStyle: { color: '#EAB308' }
                }
            ]
        });
        window.addEventListener('resize', () => chart.resize());
    }

    renderBondRadar(radar) {
        const container = document.getElementById('gold-bond-radar');
        if (!container) return;
        if (!radar || !radar.length) {
            container.innerHTML = `<div class="loading">暂无长债雷达数据</div>`;
            return;
        }

        const rowsHtml = radar.map(item => {
            const isCN = item.code === 'CN';
            const y10Color = isCN ? 'var(--color-down, #10b981)' : ((item.yield_10y >= 4.8) ? 'var(--color-up, #ef4444)' : 'var(--text-primary)');
            const y30Str = item.yield_30y != null ? `${item.yield_30y}%` : '--';
            return `
                <div style="display: flex; align-items: center; justify-content: space-between; padding: 10px 4px; border-bottom: 1px solid var(--border-color); gap: 8px;">
                    <div style="min-width: 0;">
                        <div style="font-weight: 700; font-size: 13px; color: var(--text-primary);">${item.country} <span style="font-size: 11px; font-weight: 500; color: var(--text-secondary);">· ${item.role}</span></div>
                        <div style="font-size: 11px; color: var(--text-secondary); margin-top: 2px;">${item.status} · ${item.date || '--'}</div>
                    </div>
                    <div style="text-align: right; white-space: nowrap;">
                        <div class="font-mono" style="font-size: 15px; font-weight: 800; color: ${y10Color};">10Y ${item.yield_10y}%</div>
                        <div class="font-mono" style="font-size: 11px; color: var(--text-secondary);">30Y ${y30Str}</div>
                    </div>
                </div>
            `;
        }).join('');

        container.innerHTML = `<div style="display: flex; flex-direction: column;">${rowsHtml}</div>`;
    }

    bindSovereignCreditEvents() {
        const toggle = document.getElementById('gold-tp-toggle');
        if (toggle) {
            toggle.querySelectorAll('span').forEach(btn => {
                btn.onclick = () => {
                    toggle.querySelectorAll('span').forEach(s => s.classList.remove('active'));
                    btn.classList.add('active');
                    this.decouplingMode = btn.dataset.mode || 'tips';
                    if (this.sovereignCreditData) {
                        this.renderDecouplingChart(this.sovereignCreditData.decoupling_series || {}, this.decouplingMode === 'tp');
                    }
                };
            });
        }

        const decouplingBtn = document.getElementById('info-gold-decoupling');
        if (decouplingBtn) {
            decouplingBtn.onclick = () => {
                utils.showInfoModal('黄金“双锚定价”逻辑说明', `
<div style="font-family: var(--font-sans); color: var(--text-primary); line-height: 1.5; white-space: normal;">
    <p style="font-size: 14px; margin-bottom: 8px;"><b>1. 传统实际利率锚（2022 前）：</b>图中蓝色 10Y TIPS 实际利率采用<b>倒置坐标</b>。过去只要实际利率走高（蓝线向下），黄金持有机会成本上升，金价同步下跌。</p>
    <p style="font-size: 14px; margin-bottom: 8px;"><b>2. 主权信用重定价（2022+）：</b>当发达国家债务利息占财政收入突破 20% 警戒线、叠加缩表与高赤字时，长债本身开始包含更高的<b>主权信用与期限溢价</b>（可切换叠加红色虚线 <code>THREEFYTP10</code>）。此时即便实际利率维持高位，黄金仍因“去美元化与主权信用对冲”而走出独立上涨行情。</p>
</div>`);
            };
            decouplingBtn.style.display = 'flex';
        }

        const seesawBtn = document.getElementById('info-reserves-seesaw');
        if (seesawBtn) {
            seesawBtn.onclick = () => {
                utils.showInfoModal('央行购金 vs 美债持仓“翘翘板”说明', `
<div style="font-family: var(--font-sans); color: var(--text-primary); line-height: 1.5; white-space: normal;">
    <p style="font-size: 14px; margin-bottom: 8px;">数据整合自<b>美国财政部 TIC Table 5</b>（月度主要外国美债持有者）与<b>国家外汇管理局</b>黄金储备数据：</p>
    <ul style="margin: 0 0 8px 20px; padding: 0;">
        <li style="margin-bottom: 4px;"><b>储备逆转</b>：中国官方持续减持美债、同步增持黄金储备，形成典型的“卖美债 → 买黄金”剪刀差。</li>
        <li style="margin-bottom: 4px;"><b>买家结构恶化</b>：以开曼群岛为代表的对冲基金杠杆买盘占比上升，放大美债长端波动率，进一步强化黄金的避险配置价值。</li>
    </ul>
</div>`);
            };
            seesawBtn.style.display = 'flex';
        }

        const radarBtn = document.getElementById('info-bond-radar');
        if (radarBtn) {
            radarBtn.onclick = () => {
                utils.showInfoModal('全球长债共振雷达说明', `
<div style="font-family: var(--font-sans); color: var(--text-primary); line-height: 1.5; white-space: normal;">
    <p style="font-size: 14px; margin-bottom: 8px;">对照美、英、法、日四大发达经济体与中国长端国债收益率（数据源自 FRED 与中债收益率曲线）：</p>
    <p style="font-size: 13px; color: var(--text-secondary);">发达经济体受财政赤字与去央行化影响，长债收益率集体处于高位；中国因逆周期宽松与国内储蓄承接，长端利率保持低位，形成鲜明对照。</p>
</div>`);
            };
            radarBtn.style.display = 'flex';
        }
    }
}
