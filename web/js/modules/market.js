// 全球市场模块 (整合亚洲市场与欧美市场)
// 依赖: utils.js, api.js, charts.js

class AsiaMarketController {
    constructor() {
    }

    async loadData() {
        const promises = [
            this.loadCNBonds(),
            this.loadLPR(),
            this.loadCNDepositRates()
        ];
        await Promise.allSettled(promises);
    }

    async loadCNDepositRates() {
        try {
            const data = await api.getCNDepositRates();
            this.renderCNDepositRates(data);
        } catch (error) {
            console.error('加载存款基准利率失败:', error);
            this.renderCNDepositRates(null);
        }
    }

    renderCNDepositRates(data) {
        const container = document.getElementById('asia-deposit-rates');
        if (!container) return;

        if (data && data._warming_up) {
            utils.renderWarmingUp('asia-deposit-rates');
            this._depositRetryCount = (this._depositRetryCount || 0) + 1;
            if (this._depositRetryCount <= 6 && !this._depositRetryTimer) {
                this._depositRetryTimer = setTimeout(() => {
                    this._depositRetryTimer = null;
                    this.loadCNDepositRates();
                }, 4000);
            }
            return;
        }
        this._depositRetryCount = 0;

        const items = (data && !data.error && Array.isArray(data.items)) ? data.items : [];
        if (!items.length) {
            container.innerHTML = '';
            return;
        }
        this._lastDepositData = data;
        if (window.marketController?.updateRatesSwitcherBadges) {
            window.marketController.updateRatesSwitcherBadges();
        }

        const fmt = (value) => Number(value).toFixed(2);
        const oneYear = items.find(item => item.tenor === '1年') || items[items.length - 1];
        const effectiveDate = data.effective_date || oneYear.effective_date || '--';
        const tenorMap = { '活期': 'Demand', '3个月': '3M', '6个月': '6M', '1年': '1Y', '2年': '2Y', '3年': '3Y', '5年': '5Y' };

        const rowsHtml = items.map(item => `
            <div class="deposit-rate-item">
                <span class="deposit-rate-name">${i18n.isEn() ? (tenorMap[item.tenor] || item.tenor) : item.tenor}</span>
                <span class="deposit-rate-value">${fmt(item.rate)}%</span>
            </div>
        `).join('');

        container.innerHTML = `
            <div class="deposit-rate-block">
                <div class="deposit-rate-head">
                    <span class="deposit-rate-title">${i18n.pick('国有大行存款挂牌利率', 'China Major Bank Deposit Rates')}</span>
                    <span class="deposit-rate-date">${i18n.pick(`自 ${effectiveDate} 起执行`, `Effective ${effectiveDate}`)}</span>
                </div>
                <div class="deposit-rate-grid">${rowsHtml}</div>
                <div class="deposit-rate-note">${i18n.isEn() ? 'Benchmark posted rates at major state banks' : (data.note || '')}</div>
            </div>
        `;
    }

    async loadCNIndices() {
        try {
            const data = await api.getCNIndices();
            this.renderCNIndices(data);
        } catch (error) {
            console.error('加载亚洲指数失败:', error);
            utils.renderError('asia-indices', '亚洲指数加载失败');
        }
    }

    renderCNIndices(data) {
        const container = document.getElementById('asia-indices');
        if (!container) return;

        if (data.error || !data.indices) {
            utils.renderError('asia-indices', data.error || '暂无数据');
            return;
        }

        const indices = data.indices || [];
        const formatIndexPoint = (value) => {
            if (value === null || value === undefined || isNaN(value)) return '--';
            return Number(value).toFixed(2);
        };

        let html = indices.map(item => {
            const changeVal = item.change_pct;
            const changeClass = changeVal > 0 ? 'text-up' : changeVal < 0 ? 'text-down' : '';
            const sign = changeVal > 0 ? '+' : '';
            const volHtml = (item.amount && item.amount > 0) 
                ? `<div class="index-vol">成交 ${utils.formatNumber(item.amount / 100000000)}亿</div>` 
                : `<div class="index-vol" style="visibility: hidden;">&nbsp;</div>`;

            return `
                <div class="index-item">
                    <div class="index-name">${item.name}</div>
                    <div class="index-price ${changeClass}">${formatIndexPoint(item.price)}</div>
                    <div class="index-change ${changeClass}">
                        ${sign}${formatIndexPoint(item.change_amount)} 
                        (${sign}${utils.formatPercentage(changeVal)})
                    </div>
                    ${volHtml}
                </div>
            `;
        }).join('');

        if (indices.length % 2 !== 0) {
            html += `<div class="index-item"></div>`;
        }

        container.innerHTML = html;
        container.classList.remove('loading');
    }

    async loadLPR() {
        try {
            const data = await api.getLPR();
            this.renderLPR(data);
        } catch (error) {
            console.error('加载 LPR 失败:', error);
            utils.renderError('macro-lpr', 'LPR 数据加载失败');
        }
    }

    renderLPR(data) {
        const container = document.getElementById('macro-lpr');
        if (!container) return;

        if (data.error || !data.current) {
            utils.renderError('macro-lpr', data.error || '暂无数据');
            return;
        }

        this._lastLPRData = data;
        if (window.marketController?.updateRatesSwitcherBadges) {
            window.marketController.updateRatesSwitcherBadges();
        }
        // Bind info button
        const infoBtn = document.getElementById('info-lpr');
        if (infoBtn) {
            infoBtn.onclick = () => utils.showInfoModal(
                i18n.pick('LPR 利率', 'China LPR (Loan Prime Rate)'),
                i18n.isEn()
                    ? 'Loan Prime Rate (LPR) published on the 20th of each month by the National Interbank Funding Center.'
                    : (data.description || 'LPR 贷款市场报价利率，每月 20 日公布')
            );
            infoBtn.style.display = 'flex';
        }

        const { current } = data;
        const change1y = current.lpr_1y_change;
        const change5y = current.lpr_5y_change;

        const fmtChg = (chg) => {
            const num = Number(chg);
            if (!Number.isFinite(num) || num === 0) {
                return `<span class="lpr-rate-chg">${i18n.pick('持平', 'Unch')}</span>`;
            }
            const sign = num > 0 ? '+' : '';
            const cls = num > 0 ? 'text-up' : 'text-down';
            return `<span class="lpr-rate-chg ${cls}">${sign}${num}bp</span>`;
        };

        container.innerHTML = `
            <div class="policy-rate-block lpr-rate-block">
                <div class="policy-rate-head">
                    <span class="policy-rate-title">${i18n.pick('LPR 贷款市场报价利率', 'Loan Prime Rate (LPR)')}</span>
                    <span class="policy-rate-date">${i18n.pick(`报价日期 ${current.date}`, `As of ${current.date}`)}</span>
                </div>
                <div class="lpr-rate-grid">
                    <div class="lpr-rate-item">
                        <span class="lpr-rate-label">${i18n.pick('1年期 LPR', '1Y LPR')}</span>
                        <div class="lpr-rate-val-row">
                            <span class="lpr-rate-val">${current.lpr_1y}%</span>
                            ${fmtChg(change1y)}
                        </div>
                    </div>
                    <div class="lpr-rate-item">
                        <span class="lpr-rate-label">${i18n.pick('5年期 LPR', '5Y LPR')}</span>
                        <div class="lpr-rate-val-row">
                            <span class="lpr-rate-val">${current.lpr_5y}%</span>
                            ${fmtChg(change5y)}
                        </div>
                    </div>
                </div>
            </div>
        `;
    }

    async loadCNFearGreed() {
        try {
            const data = await api.getCNFearGreed();
            this.renderCNFearGreed(data);
        } catch (error) {
            console.error('加载恐慌贪婪指数失败:', error);
            utils.renderError('asia-fear-greed', '恐慌贪婪指数加载失败');
        }
    }

    async loadCNOverboughtOversold() {
        try {
            const data = await api.getCNOverboughtOversold();
            utils.renderOverboughtOversold('asia-obo-signal', data);
        } catch (error) {
            console.error('加载超买超卖信号失败:', error);
        }
    }

    async loadCNBonds() {
        try {
            const data = await api.getCNTreasuryYields();
            this.renderCNBonds(data);
        } catch (error) {
            console.error('加载国债数据失败:', error);
            utils.renderError('asia-bonds', '国债数据加载失败');
        }
    }

    renderCNFearGreed(data) {
        const container = document.getElementById('asia-fear-greed');
        if (!container) return;

        if (data.error) {
            utils.renderError('asia-fear-greed', data.error);
            return;
        }

        // Bind Info Button
        const infoBtn = document.getElementById('info-asia-fear');
        if (infoBtn && data.explanation) {
            infoBtn.onclick = () => utils.showInfoModal('亚洲市场情绪指数 (上证指数)', utils.buildFearGreedModalBody(data));
            infoBtn.style.display = 'flex';
        }

        // Center content
        container.style.justifyContent = 'center';

        const factorsHtml = this.renderFearGreedFactors(data.indicators, false);

        container.innerHTML = `
            <div class="fg-gauge" id="asia-fear-greed-gauge"></div>
            <div class="fg-info" style="flex: 0 1 auto;">
                <div class="fg-level">${data.level}</div>
                <div class="fg-desc">${data.description || ''}</div>
                <div class="fg-sub-badge">
                    <span>多因子量化合成</span>
                    <span>·</span>
                    <span>A股行情与技术面</span>
                </div>
                ${factorsHtml}
            </div>
        `;

        if (window.charts) {
            setTimeout(() => {
                charts.createFearGreedGauge('asia-fear-greed-gauge', data);
            }, 100);
        }
    }

    renderFearGreedFactors(indicators, isUS = false) {
        if (!indicators || typeof indicators !== 'object') return '';
        const fallbackNames = {
            volatility: isUS ? 'VIX波动' : '年化波动',
            momentum: isUS ? '标普动量' : '价格动量',
            breadth: isUS ? '市场广度' : '价格区间',
            flow: '成交资金',
            rsi: 'RSI(14)',
            daily_change: '当日涨跌',
            price_position: '价格区间',
            vix: 'VIX波动',
            sp500_momentum: '标普动量',
            market_breadth: '市场广度'
        };
        let chipsHtml = '';
        for (const [key, val] of Object.entries(indicators)) {
            if (!val || typeof val !== 'object' || val.score == null) continue;
            const label = val.label || fallbackNames[key] || key;
            const score = Math.round(val.score);

            let chipClass = 'chip-neutral';
            if (score >= 58) chipClass = 'chip-up';
            else if (score <= 42) chipClass = 'chip-down';

            const weightStr = val.weight ? ` · 权重 ${Math.round(val.weight * 100)}%` : '';
            const valStr = val.value != null ? ` · 当前值: ${val.value}` : '';
            const noteStr = val.note ? `\n说明: ${val.note}` : '';
            const tooltip = `${label}\n因子分: ${score}分${weightStr}${valStr}${noteStr}`;

            chipsHtml += `
                <span class="fg-factor-chip ${chipClass}" title="${tooltip}">
                    ${label} ${score}
                </span>
            `;
        }
        return chipsHtml ? `<div class="fg-factors-grid">${chipsHtml}</div>` : '';
    }

    renderCNBonds(data) {
        this._lastCNBondsData = data;
        if (window.marketController?.updateRatesSwitcherBadges) {
            window.marketController.updateRatesSwitcherBadges();
        }
        const container = document.getElementById('asia-bonds');
        if (!container) return;

        if (!data || data.error) {
            utils.renderError('asia-bonds', data && data.error ? data.error : i18n.pick('暂无数据', 'No data available'));
            return;
        }

        if (data.status === 'warming_up') {
            utils.renderWarmingUp('asia-bonds');
            return;
        }

        const yieldCurve = data.yield_curve || {};
        const keyRates = data.key_rates;

        let curveItems = [];
        if (Array.isArray(yieldCurve)) {
            curveItems = yieldCurve;
        } else {
            curveItems = Object.entries(yieldCurve).map(([period, rate]) => ({
                period: period.toUpperCase(),
                yield: rate,
                change_bp: data.yield_changes ? (data.yield_changes[period] || 0) : 0
            }));
        }

        if (keyRates) {
            const rawComment = data.curve_analysis?.comment || '';
            const mapCNBondComment = (txt) => {
                if (!txt || !i18n.isEn()) return txt;
                if (txt.includes('倒挂')) return 'Yield curve inverted';
                if (txt.includes('陡峭')) return 'Steep upward-sloping yield curve';
                if (txt.includes('平坦') || txt.includes('趋平')) return 'Flattening yield curve';
                if (txt.includes('正常') || txt.includes('正斜率')) return 'Normal upward-sloping yield curve';
                return txt;
            };
            const html = `
                <div class="bond-scroll">
                    ${curveItems.map(item => `
                        <div class="bond-item">
                            <span class="bond-name">${item.period}</span>
                            <span class="bond-rate">${utils.formatPercentage(item.yield)}</span>
                             <span class="bond-change ${utils.formatChange(item.change_bp).class}" style="font-size: 10px; display: block;">
                                ${item.change_bp > 0 ? '+' : ''}${item.change_bp}bp
                            </span>
                        </div>
                    `).join('')}
                </div>
                <div style="font-size: 12px; padding: 8px; color: var(--text-secondary); border-top: 1px solid var(--border-light); text-align: center;">
                    <div>${i18n.pick('10年期-2年期 = 期限利差:', '10Y–2Y Term Spread:')} <span style="font-weight: 600;">${utils.formatNumber(keyRates.spread_10y_2y, 3)}%</span></div>
                    <div style="margin-top: 4px; color: ${keyRates.spread_10y_2y < 0 ? 'var(--accent-red)' : 'var(--text-primary)'}">
                        ${mapCNBondComment(rawComment)}
                    </div>
                </div>
            `;
            container.innerHTML = html;
        } else {
            const html = curveItems.map(item => `
                <div class="bond-item">
                    <span class="bond-name">${item.period || item.name}</span>
                    <span class="bond-rate">${item.yield || item.value}%</span>
                </div>
            `).join('');
            container.innerHTML = html;
        }
    }
}

class WesternMarketController {
    constructor() {
        this.calendarData = null;
        this.calendarSelectedDate = null;
        this.calendarExpanded = false;
        this._calendarEventsBound = false;
        this._fxRetryCount = 0;
        this._fxRetryTimer = null;
    }

    async loadData() {
        this._bindFXInfo();
        const promises = [
            this.loadEconomicCalendar(),
            this.loadFXRates(),
            this.loadUSBondYields(),
            this.loadUSPolicyRate(),
            this.loadUSDotPlot()
        ];
        await Promise.allSettled(promises);
    }

    _escapeHtml(str) {
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    async loadEconomicCalendar() {
        this._bindCalendarEvents();
        try {
            const data = await api.getEconomicCalendar();
            if (data && data._warming_up) {
                utils.renderWarmingUp('global-economic-calendar');
                this._calRetryCount = (this._calRetryCount || 0) + 1;
                if (this._calRetryCount <= 6 && !this._calRetryTimer) {
                    this._calRetryTimer = setTimeout(() => {
                        this._calRetryTimer = null;
                        this.loadEconomicCalendar();
                    }, 5000);
                }
                return;
            }
            this._calRetryCount = 0;
            this.calendarData = data;
            this.renderEconomicCalendar();
        } catch (error) {
            console.error('加载宏观财经日历失败:', error);
            utils.renderError('global-economic-calendar', '宏观财经日历加载失败');
        }
    }

    _bindCalendarEvents() {
        if (this._calendarEventsBound) return;
        this._calendarEventsBound = true;

        const container = document.getElementById('global-economic-calendar');
        if (container) {
            container.addEventListener('click', (e) => {
                const dayBtn = e.target.closest('.cal-a-day-btn[data-date]');
                if (dayBtn) {
                    this.calendarSelectedDate = dayBtn.dataset.date;
                    this.renderEconomicCalendar();
                    return;
                }
                if (e.target.closest('.cal-c-toggle')) {
                    this.calendarExpanded = !this.calendarExpanded;
                    this.renderEconomicCalendar();
                }
            });
            container.addEventListener('keydown', (e) => {
                if (e.key !== 'Enter' && e.key !== ' ') return;
                if (!e.target.closest('.cal-c-toggle')) return;
                e.preventDefault();
                this.calendarExpanded = !this.calendarExpanded;
                this.renderEconomicCalendar();
            });
        }
    }

    _formatShortDay(dateStr, todayDate, tomorrowDate) {
        const weekdaysZh = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
        const weekdaysEn = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
        const [y, m, d] = String(dateStr || '').split('-').map(Number);
        const dt = (y && m && d) ? new Date(y, m - 1, d) : null;
        const weekday = dt && !Number.isNaN(dt.getTime()) ? (i18n.isEn() ? weekdaysEn[dt.getDay()] : weekdaysZh[dt.getDay()]) : '';
        const isToday = dateStr === todayDate;
        const name = isToday
            ? i18n.pick('今天', 'Today')
            : (dateStr === tomorrowDate ? i18n.pick('明天', 'Tomorrow') : weekday || String(dateStr || '').slice(5));
        const md = String(dateStr || '').slice(5);
        return { name, md, isToday };
    }

    _formatRegionLabel(region) {
        const raw = String(region || '全球').trim();
        const complianceMap = {
            '台湾': '中国台湾',
            '中国台湾': '中国台湾',
            '香港': '中国香港',
            '中国香港': '中国香港',
            '澳门': '中国澳门',
            '中国澳门': '中国澳门',
        };
        if (complianceMap[raw]) {
            return i18n.isEn() ? i18n.translateRegion(complianceMap[raw]) : complianceMap[raw];
        }

        const flagMap = {
            '美国': i18n.pick('🇺🇸 美国', '🇺🇸 US'),
            '中国': i18n.pick('🇨🇳 中国', '🇨🇳 China'),
            '欧元区': i18n.pick('🇪🇺 欧元区', '🇪🇺 Eurozone'),
            '英国': i18n.pick('🇬🇧 英国', '🇬🇧 UK'),
            '日本': i18n.pick('🇯🇵 日本', '🇯🇵 Japan'),
            '加拿大': i18n.pick('🇨🇦 加拿大', '🇨🇦 Canada'),
            '澳大利亚': i18n.pick('🇦🇺 澳大利亚', '🇦🇺 Australia'),
            '新西兰': i18n.pick('🇳🇿 新西兰', '🇳🇿 New Zealand'),
            '瑞士': i18n.pick('🇨🇭 瑞士', '🇨🇭 Switzerland'),
        };
        return flagMap[raw] || (i18n.isEn() ? i18n.translateRegion(raw) : raw);
    }

    _regionBadgeClass(region) {
        if (region === '美国') return 'is-us';
        if (region === '中国') return 'is-cn';
        return '';
    }

    _compactCalendarTitle(title, region) {
        const raw = String(title || '').trim();
        if (!raw) return '';
        let base = raw;
        if (!/^(欧洲央行|日本央行|美联储)/.test(raw) && region && raw.startsWith(region)) {
            base = raw.slice(region.length).trim() || raw;
        }
        return i18n.isEn() ? i18n.translateCalendarEvent(base) : base;
    }

    _renderCalendarMetrics(item) {
        const parts = [];
        if (item.previous != null) {
            parts.push(`<span class="calendar-metric"><span class="cal-metric-label">${i18n.pick('前值', 'Prior')}</span> <b>${this._escapeHtml(item.previous)}</b></span>`);
        }
        if (item.forecast != null) {
            parts.push(`<span class="calendar-metric"><span class="cal-metric-label">${i18n.pick('预期', 'Fcst')}</span> <b>${this._escapeHtml(item.forecast)}</b></span>`);
        }
        if (item.actual != null) {
            parts.push(`<span class="calendar-metric cal-actual-ready"><span class="cal-metric-label">${i18n.pick('公布', 'Actual')}</span> <b>${this._escapeHtml(item.actual)}</b></span>`);
        }
        return parts.length > 0
            ? parts.join('')
            : `<span class="calendar-metric cal-actual-pending">${i18n.pick('事件日程', 'Scheduled')}</span>`;
    }

    _renderDayScheduleInner(grouped, data) {
        if (!this.calendarSelectedDate || !grouped.has(this.calendarSelectedDate)) {
            this.calendarSelectedDate = grouped.has(data.today_date)
                ? data.today_date
                : grouped.keys().next().value;
        }

        const dayButtonsHtml = [];
        grouped.forEach((dayItems, dateStr) => {
            const { name, md } = this._formatShortDay(dateStr, data.today_date, data.tomorrow_date);
            const activeCls = dateStr === this.calendarSelectedDate ? ' active' : '';
            dayButtonsHtml.push(`
                <button type="button" class="cal-a-day-btn${activeCls}" data-date="${this._escapeHtml(dateStr)}">
                    <span class="cal-a-day-name">${this._escapeHtml(name)}</span>
                    <span class="cal-a-day-md">${this._escapeHtml(md)}</span>
                    <span class="cal-a-day-count">${dayItems.length}</span>
                </button>
            `);
        });

        const selectedItems = grouped.get(this.calendarSelectedDate) || [];
        const itemsHtml = selectedItems.map((item) => {
            const fullRegion = item.region || '全球';
            const regionLabel = this._formatRegionLabel(fullRegion);
            const regionTooltip = i18n.translateRegion(fullRegion);
            const regionCls = this._regionBadgeClass(fullRegion);
            const fullTitle = item.title || '';
            const compactTitle = this._compactCalendarTitle(fullTitle, fullRegion);
            const titleTooltip = i18n.isEn() ? i18n.translateCalendarEvent(fullTitle) : fullTitle;
            const releasedCls = item.actual != null ? ' is-released' : '';

            return `
                <div class="cal-a-item${releasedCls}">
                    <div class="calendar-item-top">
                        <span class="calendar-time">${this._escapeHtml(item.time || '--:--')}</span>
                        <span class="calendar-region${regionCls ? ` ${regionCls}` : ''}" title="${this._escapeHtml(regionTooltip)}">${this._escapeHtml(regionLabel)}</span>
                        <span class="calendar-item-title" title="${this._escapeHtml(titleTooltip)}">${this._escapeHtml(compactTitle)}</span>
                    </div>
                    <div class="calendar-item-metrics">${this._renderCalendarMetrics(item)}</div>
                </div>
            `;
        }).join('');

        return `
            <div class="cal-a-days">${dayButtonsHtml.join('')}</div>
            <div class="cal-a-grid">${itemsHtml}</div>
        `;
    }

    _getWeekKey(dateStr) {
        const [y, m, d] = String(dateStr || '').split('-').map(Number);
        if (!y || !m || !d) return null;
        const dt = new Date(y, m - 1, d);
        if (Number.isNaN(dt.getTime())) return null;
        // 以周一为一周起点，生成可按字典序比较的 YYYY-MM-DD 周标识
        const offset = (dt.getDay() + 6) % 7;
        dt.setDate(dt.getDate() - offset);
        return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    }

    _renderCalendarLayoutC(sorted, grouped, data) {
        const todayItems = grouped.get(data.today_date) || [];
        const previewSource = todayItems.length > 0 ? todayItems : sorted;
        const todayWeek = this._getWeekKey(data.today_date);
        const firstItemWeek = previewSource.length > 0 ? this._getWeekKey(previewSource[0].date) : todayWeek;
        const hasNextWeek = Boolean(todayWeek && sorted.some((item) => {
            const w = this._getWeekKey(item.date);
            return w && w > todayWeek;
        }));
        const allNextWeek = Boolean(todayWeek && sorted.length > 0 && sorted.every((item) => {
            const w = this._getWeekKey(item.date);
            return w && w > todayWeek;
        }));
        const focusLabel = todayItems.length > 0
            ? i18n.pick('今日焦点', "Today's Focus")
            : (firstItemWeek && todayWeek && firstItemWeek > todayWeek ? i18n.pick('下周焦点', 'Next Week') : i18n.pick('本周焦点', 'This Week'));
        const expandPrefix = allNextWeek
            ? i18n.pick('展开下周', 'Show Next Week')
            : (hasNextWeek ? i18n.pick('展开日程', 'Show Schedule') : i18n.pick('展开本周', 'Show Week'));
        const chipsHtml = previewSource.slice(0, 3).map((item) => {
            const fullRegion = item.region || '全球';
            const regionLabel = this._formatRegionLabel(fullRegion);
            const regionCls = this._regionBadgeClass(fullRegion);
            const fullTitle = item.title || '';
            const compactTitle = this._compactCalendarTitle(fullTitle, fullRegion);
            const titleTooltip = i18n.isEn() ? i18n.translateCalendarEvent(fullTitle) : fullTitle;
            const dayTag = todayItems.length > 0 ? '' : `${this._formatShortDay(item.date, data.today_date, data.tomorrow_date).name} `;

            return `
                <span class="cal-c-chip" title="${this._escapeHtml(titleTooltip)}">
                    <span class="calendar-region${regionCls ? ` ${regionCls}` : ''}">${this._escapeHtml(regionLabel)}</span>
                    <span class="calendar-time">${this._escapeHtml(dayTag)}${this._escapeHtml(item.time || '--:--')}</span>
                    <span class="cal-c-chip-title">${this._escapeHtml(compactTitle)}</span>
                </span>
            `;
        }).join('');

        const expandLabel = this.calendarExpanded ? i18n.pick('收起 ▴', 'Hide ▴') : `${expandPrefix} (${sorted.length}) ▾`;
        const drawerHtml = this.calendarExpanded
            ? `<div class="cal-c-drawer">${this._renderDayScheduleInner(grouped, data)}</div>`
            : '';

        return `
            <div class="cal-c-panel">
                <div class="cal-c-bar cal-c-toggle" role="button" tabindex="0" aria-expanded="${this.calendarExpanded}">
                    <span class="cal-c-label">${focusLabel}</span>
                    <div class="cal-c-digest">${chipsHtml}</div>
                    <span class="cal-c-expand-btn">${expandLabel}</span>
                </div>
                ${drawerHtml}
            </div>
        `;
    }

    renderEconomicCalendar() {
        const container = document.getElementById('global-economic-calendar');
        const badgeEl = document.getElementById('calendar-date-badge');
        if (!container) return;

        const data = this.calendarData;
        if (!data || data.error || !Array.isArray(data.events)) {
            utils.renderError('global-economic-calendar', (data && (data.error || data.message)) || '暂无宏观财经日历数据');
            return;
        }

        const upcomingEvents = data.events.filter((item) => item.date >= data.today_date);
        if (badgeEl) {
            const uniqueDates = [...new Set(upcomingEvents.map((e) => e.date).filter(Boolean))].sort();
            let label = data.today_date || '';
            if (uniqueDates.length >= 2) {
                label = `${uniqueDates[0].slice(5)} ~ ${uniqueDates[uniqueDates.length - 1].slice(5)}`;
            } else if (uniqueDates.length === 1) {
                label = uniqueDates[0];
            }
            badgeEl.textContent = label;
            badgeEl.style.display = label ? 'inline-flex' : 'none';
        }

        if (upcomingEvents.length === 0) {
            container.innerHTML = `<div class="calendar-empty">${i18n.pick('本周暂无精选重磅宏观数据', 'No major macro releases scheduled this week')}</div>`;
            return;
        }

        const sorted = [...upcomingEvents].sort((a, b) => {
            if (a.date !== b.date) return a.date.localeCompare(b.date);
            if ((a.time || '') !== (b.time || '')) return (a.time || '').localeCompare(b.time || '');
            return Number(Boolean(b.is_core)) - Number(Boolean(a.is_core));
        });

        const grouped = new Map();
        sorted.forEach((item) => {
            if (!grouped.has(item.date)) grouped.set(item.date, []);
            grouped.get(item.date).push(item);
        });

        container.innerHTML = this._renderCalendarLayoutC(sorted, grouped, data);
    }

    _bindFXInfo() {
        const btn = document.getElementById('info-global-fx');
        if (!btn) return;
        btn.onclick = () => {
            utils.showInfoModal(i18n.pick('全球主要汇率说明', 'Global FX Rates Notes'), i18n.pick(`
<div style="font-family: var(--font-sans); color: var(--text-primary); line-height: 1.5; white-space: normal;">
    <p style="font-size: 14px; margin-bottom: 8px;">与下方 8 大经济体一一对应，统一以美元为基准报价（数据源：公开外汇行情，约每 3–5 分钟刷新）：</p>
    <ul style="margin: 0 0 8px 20px; padding: 0; font-size: 13px;">
        <li style="margin-bottom: 4px;"><b>美元指数 (DXY)</b>：衡量美元相对一篮子主要发达货币的强弱，是全球大类资产定价总锚。</li>
        <li style="margin-bottom: 4px;"><b>统一以 1 美元兑换各国货币报价 (USD/XXX)</b>：覆盖中国 (CNY)、欧元区 (EUR)、日本 (JPY)、英国 (GBP)、澳大利亚 (AUD)、加拿大 (CAD) 与韩国 (KRW)，与下方 8 个经济体利率一一对应。</li>
        <li style="margin-bottom: 4px;"><b>涨跌方向解读</b>：数值上升代表美元走强、对应货币走弱；数值下降代表对应货币相对美元升值。</li>
        <li style="margin-bottom: 4px;"><b>近 1 月强弱趋势</b>：基于近 20 个交易日日线计算各货币相对美元的实际升贬值幅度（±0.3% 内视为基本持平）；悬停卡片可同时查看今年以来（YTD）相对美元表现。</li>
    </ul>
    <p style="font-size: 11px; color: var(--text-secondary); border-top: 1px solid var(--border-light); padding-top: 8px; margin: 0;">提示：悬停卡片可查看当日最高、最低及昨收参考价。</p>
</div>`, `
<div style="font-family: var(--font-sans); color: var(--text-primary); line-height: 1.5; white-space: normal;">
    <p style="font-size: 14px; margin-bottom: 8px;">Aligned 1-to-1 with the 8 economies below, using a unified USD base (refreshed every ~3–5 min):</p>
    <ul style="margin: 0 0 8px 20px; padding: 0; font-size: 13px;">
        <li style="margin-bottom: 4px;"><b>US Dollar Index (DXY)</b>: Measures USD strength against major developed currencies.</li>
        <li style="margin-bottom: 4px;"><b>All pairs are quoted per 1 USD (USD/XXX)</b>: Covers China (CNY), Eurozone (EUR), Japan (JPY), UK (GBP), Australia (AUD), Canada (CAD), and South Korea (KRW), matching the 8 economies below.</li>
        <li style="margin-bottom: 4px;"><b>Direction guide</b>: Higher values mean USD strengthens (local currency weakens); lower values indicate local currency appreciation against USD.</li>
        <li style="margin-bottom: 4px;"><b>1M Strength vs USD</b>: Computed from 20-trading-day daily closes as each currency’s actual return vs USD (within ±0.3% shown as Flat). Hover any card for YTD vs USD.</li>
    </ul>
    <p style="font-size: 11px; color: var(--text-secondary); border-top: 1px solid var(--border-light); padding-top: 8px; margin: 0;">Tip: Hover any card to view intraday high, low, and previous close.</p>
</div>`));
        };
        btn.style.display = 'flex';
    }

    async loadFXRates() {
        try {
            const data = await api.getFXRates();
            if (data && data._warming_up) {
                utils.renderWarmingUp('global-fx-rates');
                this._fxRetryCount += 1;
                if (this._fxRetryCount <= 6 && !this._fxRetryTimer) {
                    this._fxRetryTimer = setTimeout(() => {
                        this._fxRetryTimer = null;
                        this.loadFXRates();
                    }, 5000);
                }
                return;
            }
            this._fxRetryCount = 0;
            this.renderFXRates(data);
        } catch (error) {
            console.error('加载全球主要汇率失败:', error);
            utils.renderError('global-fx-rates', '全球主要汇率加载失败');
        }
    }

    renderFXRates(data) {
        const container = document.getElementById('global-fx-rates');
        const badgeEl = document.getElementById('fx-update-badge');
        if (!container) return;

        if (!data || data.error || data._error || !Array.isArray(data.items) || data.items.length === 0) {
            utils.renderError('global-fx-rates', (data && (data.message || data.error)) || '暂无外汇汇率数据');
            return;
        }

        this._lastFXData = data;
        const firstTime = data.items.find((x) => x.quote_time)?.quote_time;
        if (badgeEl && firstTime) {
            badgeEl.textContent = i18n.pick(`${firstTime.slice(0, 5)} 更新`, `Updated ${firstTime.slice(0, 5)}`);
            badgeEl.style.display = 'inline-flex';
        }

        const fxNameEn = {
            'DXY': 'US Dollar Index',
            'USD/CNY': 'USD / CNY',
            'USD/EUR': 'USD / EUR',
            'USD/JPY': 'USD / JPY',
            'USD/GBP': 'USD / GBP',
            'USD/AUD': 'USD / AUD',
            'USD/CAD': 'USD / CAD',
            'USD/KRW': 'USD / KRW'
        };

        const fxCcyZh = {
            'DXY': '美元',
            'USD/CNY': '人民币',
            'USD/EUR': '欧元',
            'USD/JPY': '日元',
            'USD/GBP': '英镑',
            'USD/AUD': '澳元',
            'USD/CAD': '加元',
            'USD/KRW': '韩元'
        };
        const fxCcyEn = {
            'DXY': 'USD',
            'USD/CNY': 'CNY',
            'USD/EUR': 'EUR',
            'USD/JPY': 'JPY',
            'USD/GBP': 'GBP',
            'USD/AUD': 'AUD',
            'USD/CAD': 'CAD',
            'USD/KRW': 'KRW'
        };

        container.innerHTML = data.items.map((item) => {
            const decimals = Number(item.decimals ?? 4);
            const priceText = item.price != null ? Number(item.price).toFixed(decimals) : '--';
            const pct = item.change_pct != null ? Number(item.change_pct) : null;
            let pctHtml = '<span class="fx-change">--</span>';
            if (pct != null && !Number.isNaN(pct)) {
                const sign = pct > 0 ? '+' : '';
                const cls = pct > 0 ? 'text-up' : pct < 0 ? 'text-down' : '';
                pctHtml = `<span class="fx-change ${cls}">${sign}${pct.toFixed(2)}%</span>`;
            }

            let trendHtml = '';
            const v20 = item.vs_usd_20d_pct != null ? Number(item.vs_usd_20d_pct) : null;
            const t20 = item.trend_20d;
            if (v20 != null && !Number.isNaN(v20) && t20) {
                const ccyLabel = i18n.isEn() ? (fxCcyEn[item.pair] || '') : (fxCcyZh[item.pair] || '');
                const vSign = v20 > 0 ? '+' : '';
                let badgeText = '';
                if (t20 === 'strong') {
                    badgeText = i18n.pick(`${ccyLabel}走强 ${vSign}${v20.toFixed(1)}%`, `${ccyLabel} Strong ${vSign}${v20.toFixed(1)}%`);
                } else if (t20 === 'weak') {
                    badgeText = i18n.pick(`${ccyLabel}走弱 ${v20.toFixed(1)}%`, `${ccyLabel} Weak ${v20.toFixed(1)}%`);
                } else {
                    badgeText = i18n.pick(`基本持平 ${vSign}${v20.toFixed(1)}%`, `Flat ${vSign}${v20.toFixed(1)}%`);
                }
                trendHtml = `
                    <div class="fx-card-trend">
                        <span class="fx-trend-window">${i18n.pick('近1月', '1M')}</span>
                        <span class="fx-trend-badge is-${this._escapeHtml(t20)}">${this._escapeHtml(badgeText)}</span>
                    </div>
                `;
            }

            const tipParts = [];
            if (item.high != null) tipParts.push(`${i18n.pick('高', 'H')} ${Number(item.high).toFixed(decimals)}`);
            if (item.low != null) tipParts.push(`${i18n.pick('低', 'L')} ${Number(item.low).toFixed(decimals)}`);
            if (item.prev_close != null) tipParts.push(`${i18n.pick('昨收', 'Prev')} ${Number(item.prev_close).toFixed(decimals)}`);
            if (item.vs_usd_ytd_pct != null && !Number.isNaN(Number(item.vs_usd_ytd_pct))) {
                const ytd = Number(item.vs_usd_ytd_pct);
                tipParts.push(`${i18n.pick('今年以来', 'YTD')} ${ytd > 0 ? '+' : ''}${ytd.toFixed(1)}%`);
            }
            if (item.quote_time) tipParts.push(item.quote_time);

            const displayName = i18n.isEn() ? (fxNameEn[item.pair] || item.pair || item.name) : item.name;

            return `
                <div class="fx-card" title="${this._escapeHtml(tipParts.join(' · '))}">
                    <div class="fx-card-top">
                        <span class="fx-name">${this._escapeHtml(displayName)}</span>
                        <span class="fx-pair">${this._escapeHtml(item.pair)}</span>
                    </div>
                    <div class="fx-card-bottom">
                        <span class="fx-price">${this._escapeHtml(priceText)}</span>
                        ${pctHtml}
                    </div>
                    ${trendHtml}
                </div>
            `;
        }).join('');

        this.renderDXYImpactBanner(data.items);
    }

    renderDXYImpactBanner(items) {
        const banner = document.getElementById('indices-dxy-banner');
        if (!banner || !Array.isArray(items)) return;

        const dxy = items.find((x) => x.pair === 'DXY');
        if (!dxy || dxy.price == null || Number.isNaN(Number(dxy.price))) {
            banner.style.display = 'none';
            return;
        }

        const price = Number(dxy.price);
        let level = 'weak';
        let status = i18n.pick('美元走弱', 'Weak USD');
        let impact = i18n.pick(
            '弱势美元释放全球流动性，通常利好新兴市场、港股、非美资产与黄金表现',
            'Weaker USD eases global liquidity, typically supporting EM, non-US equities, and gold'
        );
        if (price >= 104) {
            level = 'strong';
            status = i18n.pick('美元偏强', 'Strong USD');
            impact = i18n.pick(
                '强势美元抽紧全球流动性，压制非美股市、港股及黄金估值，资金偏向美元资产',
                'Stronger USD tightens global liquidity and pressures non-US equities and gold'
            );
        } else if (price >= 101) {
            level = 'neutral';
            status = i18n.pick('美元中性', 'Neutral USD');
            impact = i18n.pick(
                '汇率扰动温和，全球主要指数回归各自基本面与盈利周期定价',
                'FX headwinds are modest; global indices trade mainly on earnings fundamentals'
            );
        }

        const pct = dxy.change_pct != null ? Number(dxy.change_pct) : null;
        let pctHtml = '';
        if (pct != null && !Number.isNaN(pct)) {
            const sign = pct > 0 ? '+' : '';
            const cls = pct > 0 ? 'text-up' : pct < 0 ? 'text-down' : '';
            pctHtml = ` <span class="${cls}">(${sign}${pct.toFixed(2)}%)</span>`;
        }

        banner.innerHTML = `
            <span class="dxy-impact-badge is-${level}"><span class="dxy-dot"></span>${status}</span>
            <span class="dxy-impact-val">DXY <b>${price.toFixed(2)}</b>${pctHtml}</span>
            <span class="dxy-impact-text">${impact}</span>
        `;
        banner.style.display = 'flex';
    }

    async loadUSPolicyRate() {
        try {
            const data = await api.getUSPolicyRate();
            this.renderUSPolicyRate(data);
        } catch (error) {
            console.error('加载美联储利率决议失败:', error);
            utils.renderError('western-policy-rate', '美联储利率加载失败');
        }
    }

    renderUSPolicyRate(data) {
        const container = document.getElementById('western-policy-rate');
        if (!container) return;

        if (data && data._warming_up) {
            utils.renderWarmingUp('western-policy-rate');
            this._policyRateRetryCount = (this._policyRateRetryCount || 0) + 1;
            if (this._policyRateRetryCount <= 6 && !this._policyRateRetryTimer) {
                this._policyRateRetryTimer = setTimeout(() => {
                    this._policyRateRetryTimer = null;
                    this.loadUSPolicyRate();
                }, 5000);
            }
            return;
        }
        this._policyRateRetryCount = 0;

        if (!data || data.error || data.target_upper == null) {
            utils.renderError('western-policy-rate', (data && (data.error || data.message)) || '暂无美联储目标利率数据');
            return;
        }

        this._lastUSPolicyData = data;
        if (window.marketController?.updateRatesSwitcherBadges) {
            window.marketController.updateRatesSwitcherBadges();
        }
        const fmt = (value) => Number(value).toFixed(2);
        const lower = data.target_lower != null ? fmt(data.target_lower) : '--';
        const upper = fmt(data.target_upper);
        const change = Number(data.change_bp);
        const changeText = !isFinite(change) || change === 0
            ? i18n.pick('本次决议维持不变', 'Held steady at last FOMC meeting')
            : i18n.pick(
                `本次决议${change > 0 ? '上调' : '下调'} ${Math.abs(change).toFixed(0)}bp`,
                `${change > 0 ? 'Raised' : 'Cut'} by ${Math.abs(change).toFixed(0)}bp at last FOMC`
            );
        const staleNote = data.is_stale
            ? `<div class="policy-rate-stale">${i18n.pick('数据可能已过期，请以美联储官方公告为准', 'Data may be stale; refer to official Federal Reserve releases')}</div>`
            : '';

        const fmtChg = (chg) => {
            const num = Number(chg);
            if (!Number.isFinite(num) || num === 0) {
                return `<span class="lpr-rate-chg">${i18n.pick('持平', 'Unch')}</span>`;
            }
            const sign = num > 0 ? '+' : '';
            const cls = num > 0 ? 'text-up' : 'text-down';
            return `<span class="lpr-rate-chg ${cls}">${sign}${num}bp</span>`;
        };

        const lending = data.lending_rates || {};
        const prime = lending.prime;
        const mortgage30y = lending.mortgage_30y;
        let lendingHtml = '';
        if (prime || mortgage30y) {
            const latestLendingDate = [mortgage30y?.date, prime?.date].filter(Boolean).sort().pop() || '--';
            const primeItemHtml = prime ? `
                <div class="lpr-rate-item">
                    <span class="lpr-rate-label">${i18n.pick('最优惠贷款 (Prime)', 'Bank Prime Rate')}</span>
                    <div class="lpr-rate-val-row">
                        <span class="lpr-rate-val">${fmt(prime.rate)}%</span>
                        ${fmtChg(prime.change_bp)}
                    </div>
                </div>
            ` : '';
            const mortgageItemHtml = mortgage30y ? `
                <div class="lpr-rate-item">
                    <span class="lpr-rate-label">${i18n.pick('30年固定房贷', '30Y Fixed Mortgage')}</span>
                    <div class="lpr-rate-val-row">
                        <span class="lpr-rate-val">${fmt(mortgage30y.rate)}%</span>
                        ${fmtChg(mortgage30y.change_bp)}
                    </div>
                </div>
            ` : '';
            lendingHtml = `
                <div class="policy-rate-block lpr-rate-block">
                    <div class="policy-rate-head">
                        <span class="policy-rate-title">${i18n.pick('美国贷款基准利率', 'US Lending Benchmarks')}</span>
                        <span class="policy-rate-date">${i18n.pick(`最新 ${latestLendingDate}`, `Latest ${latestLendingDate}`)}</span>
                    </div>
                    <div class="lpr-rate-grid">
                        ${primeItemHtml}
                        ${mortgageItemHtml}
                    </div>
                </div>
            `;
        }

        container.innerHTML = `
            <div class="policy-rate-block">
                <div class="policy-rate-head">
                    <span class="policy-rate-title">${i18n.pick('联邦基金目标区间', 'Fed Funds Target Range')}</span>
                    <span class="policy-rate-date">${i18n.pick(`${data.effective_date || ''} 起 · 截至 ${data.latest_observation_date || data.effective_date || '--'}`, `Since ${data.effective_date || ''} · As of ${data.latest_observation_date || data.effective_date || '--'}`)}</span>
                </div>
                <div class="policy-rate-value">${lower}%–${upper}%</div>
                <div class="policy-rate-note">${changeText} · ${i18n.pick('美联储设定的银行间隔夜拆借利率目标，非存款利率', 'Overnight interbank target rate set by the Federal Reserve')}</div>
                ${staleNote}
            </div>
            ${lendingHtml}
        `;
    }

    async loadUSOverboughtOversold() {
        try {
            const data = await api.getUSOverboughtOversold();
            utils.renderOverboughtOversold('western-obo-signal', data);
        } catch (error) {
            console.error('加载美股超买超卖信号失败:', error);
        }
    }

    async loadUSFearGreed() {
        try {
            const data = await api.getUSCustomFearGreed();
            this.renderUSFearGreed(data);

            if (window.lucide) lucide.createIcons();
        } catch (error) {
            console.error('加载美国市场恐慌指数失败:', error);
            utils.renderError('western-fear-greed', '美国市场恐慌指数加载失败');
        }
    }

    async loadUSMarketHeat() {
        try {
            const data = await api.getUSMarketHeat();
            this.renderUSMarketHeat(data);
        } catch (error) {
            console.error('加载美国市场热度失败:', error);
            utils.renderError('market-western-heat', '美国市场热度加载失败');
        }
    }

    async loadUSBondYields() {
        try {
            const data = await api.getUSBondYields();
            this.renderUSBondYields(data);
        } catch (error) {
            console.error('加载美债数据失败:', error);
            utils.renderError('western-treasury', '美债数据加载失败');
        }
    }

    async loadUSLeaders() {
        try {
            const data = await api.getUSMarketLeaders();
            if (data._warming_up) {
                utils.renderWarmingUp('western-indices');
                this._leadersRetryCount = (this._leadersRetryCount || 0) + 1;
                if (this._leadersRetryCount <= 12 && !this._leadersRetryTimer) {
                    this._leadersRetryTimer = setTimeout(() => {
                        this._leadersRetryTimer = null;
                        this.loadUSLeaders();
                    }, 5000);
                }
                return;
            }
            this._leadersRetryCount = 0;
            if (data.error || data._error) {
                console.error('加载欧美主要指数API返回错误:', data.error || data.message);
                utils.renderError('western-indices', data.error || data.message || '主要指数加载失败');
                return;
            }
            this.renderUSLeaders(data);
        } catch (error) {
            console.error('加载欧美主要指数失败:', error);
            utils.renderError('western-indices', '主要指数加载失败');
        }
    }

    getIndicatorName(key) {
        const names = {
            volatility: 'VIX波动',
            momentum: '标普动量',
            breadth: '市场广度',
            flow: '资金流',
            rsi: 'RSI',
            vix: 'VIX波动率',
            sp500_momentum: '标普动量',
            market_breadth: '市场广度',
            daily_change: '当日涨跌',
            price_position: '价格区间',
            safe_haven: '避险需求',
            junk_bond_demand: '垃圾债',
            market_volatility: '波动率',
            put_call_options: '期权',
            market_momentum: '动量',
            stock_price_strength: '股价强度',
            stock_price_breadth: '市场广度',
            safe_haven_demand: '避险'
        };
        return names[key] || key;
    }

    renderFearGreedFactors(indicators, isUS = true) {
        if (!indicators || typeof indicators !== 'object') return '';
        const fallbackNames = {
            volatility: 'VIX波动',
            momentum: '标普动量',
            breadth: '市场广度',
            flow: '资金流',
            rsi: 'RSI(14)',
            daily_change: '当日涨跌',
            price_position: '价格区间',
            vix: 'VIX波动',
            sp500_momentum: '标普动量',
            market_breadth: '市场广度'
        };
        let chipsHtml = '';
        for (const [key, val] of Object.entries(indicators)) {
            if (!val || typeof val !== 'object' || val.score == null) continue;
            const label = val.label || fallbackNames[key] || this.getIndicatorName(key);
            const score = Math.round(val.score);

            let chipClass = 'chip-neutral';
            if (score >= 58) chipClass = 'chip-high';
            else if (score <= 42) chipClass = 'chip-low';

            const weightStr = val.weight ? ` · 权重 ${Math.round(val.weight * 100)}%` : '';
            const valStr = val.value != null ? ` · 当前值: ${val.value}` : '';
            const noteStr = val.note ? `\n说明: ${val.note}` : '';
            const tooltip = `${label}\n因子分: ${score}分${weightStr}${valStr}${noteStr}`;

            chipsHtml += `
                <span class="fg-factor-chip ${chipClass}" title="${tooltip}">
                    ${label} ${score}
                </span>
            `;
        }
        return chipsHtml ? `<div class="fg-factors-grid">${chipsHtml}</div>` : '';
    }

    renderUSFearGreed(data) {
        const container = document.getElementById('western-fear-greed');
        if (!container) return;

        container.style.justifyContent = 'center';

        const renderFallback = (message) => {
            let displayMsg = message;
            if (message === 'warming_up' || message === 'warming up') {
                displayMsg = `<i data-lucide="clock" width="14" style="vertical-align: middle; margin-right: 4px;"></i> ${i18n.pick('数据预热中，请稍后刷新', 'Warming up, please refresh shortly')}`;
            }
            container.innerHTML = `
                <div style="text-align: center; padding: 20px;">
                    <div style="margin-bottom: 12px; color: var(--text-secondary); font-size: 14px;">${displayMsg}</div>
                    <a href="https://edition.cnn.com/markets/fear-and-greed" target="_blank" class="btn-primary" style="display: inline-flex; align-items: center; gap: 6px; padding: 8px 16px; border-radius: 6px; background: var(--accent-blue); color: white; text-decoration: none; font-size: 13px;">
                        CNN 官网参考
                        <i data-lucide="external-link" width="14"></i>
                    </a>
                    <div style="margin-top: 8px; font-size: 11px; color: var(--text-tertiary);">当前页面为自定义估算指数</div>
                </div>
            `;
            if (window.lucide) lucide.createIcons();
        };

        if (!data || data.error) {
            renderFallback(data ? data.error : '暂无数据');
            return;
        }

        const infoBtn = document.getElementById('info-western-fear');
        if (infoBtn && data.explanation) {
            infoBtn.onclick = () => utils.showInfoModal('欧美市场情绪指数 (标普500代理)', utils.buildFearGreedModalBody(data));
            infoBtn.style.display = 'flex';
        }

        const score = data.score;
        const level = data.level || '未知';
        const indicators = data.indicators;

        if (score == null) {
            renderFallback('恐慌指数数据不可用');
            return;
        }

        const factorsHtml = this.renderFearGreedFactors(indicators, true);

        let contentHtml = `
            <div class="fg-gauge" id="western-fear-greed-gauge"></div>
            <div class="fg-info" style="flex: 0 1 auto;">
                <div class="fg-level">${level}</div>
                <div class="fg-desc">${data.description || ''}</div>
                <div class="fg-sub-badge">
                    <span>美股多因子量化代理</span>
                    <span>·</span>
                    <a href="https://edition.cnn.com/markets/fear-and-greed" target="_blank" class="fg-sub-link" title="查看 CNN 官网 Fear & Greed 实时指数">
                        CNN官方参考
                        <i data-lucide="external-link" width="10"></i>
                    </a>
                </div>
                ${factorsHtml}
            </div>
        `;

        container.innerHTML = contentHtml;

        if (window.charts) {
            setTimeout(() => {
                charts.createFearGreedGauge('western-fear-greed-gauge', data);
            }, 100);
        }
        if (window.lucide) {
            lucide.createIcons();
        }
    }

    renderUSMarketHeat(data) {
        const container = document.getElementById('market-western-heat');
        if (!container) return;

        if (data && data.error) {
            container.classList.remove('heat-grid');
            utils.renderError('market-western-heat', data.error);
            return;
        }

        if (!data || !Array.isArray(data) || data.length === 0) {
            container.classList.remove('heat-grid');
            utils.renderError('market-western-heat', '暂无数据');
            return;
        }

        container.classList.add('heat-grid');

        const html = data.map(item => {
            const change = item.change_pct;
            const changeClass = typeof APP_CONFIG !== 'undefined' ? APP_CONFIG.getChangeClass(change) : (change >= 0 ? 'text-up' : 'text-down');

            return `
                <div class="heat-cell">
                    <div class="item-sub">${item.name}</div>
                    <div class="heat-val ${changeClass}">${utils.formatPercentage(change)}</div>
                </div>
            `;
        }).join('');

        container.innerHTML = html;
        container.className = 'heat-grid';
    }

    renderUSBondYields(data) {
        this._lastUSTreasuryData = data;
        if (window.marketController?.updateRatesSwitcherBadges) {
            window.marketController.updateRatesSwitcherBadges();
        }
        const container = document.getElementById('western-treasury');
        if (!container) return;

        if (data && data.error) {
            utils.renderError('western-treasury', data.error);
            return;
        }

        if (!data) {
            utils.renderError('western-treasury', i18n.pick('暂无数据', 'No data available'));
            return;
        }

        const infoBtn = document.getElementById('info-western-treasury');
        if (infoBtn) {
            infoBtn.onclick = () => utils.showInfoModal(
                i18n.pick('美债收益率指标说明', 'US Treasury Yields Guide'),
                i18n.pick(
`1. 10Y-2Y 利差 (衰退预警)
关注倒挂（负值）。当短期收益率高于长期时，是历史上预测衰退最准确的信号。

2. 2年期美债 (政策风向)
对美联储利率政策最敏感。大幅上涨通常意味着市场预期加息或短期降息预期落空。

3. 10年期美债 (资产定价之锚)
全球风险资产的定价基准。收益率过高(>4.5%)会显著抽走股市流动性，压低资产估值。

4. 30年期美债 (长期预期)
反映由于对长期通胀失控或国家债务规模担忧而要求的额外补偿（期限溢价）。`,
`1. 10Y–2Y Spread (Recession Gauge)
Watch for inversions (<0). Historically, short-term yields exceeding long-term yields precedes economic slowdowns.

2. 2Y Treasury (Policy Anchor)
Most sensitive to Federal Reserve policy expectations and near-term rate moves.

3. 10Y Treasury (Global Valuation Anchor)
Benchmark discount rate for global risk assets; elevated levels (>4.5%) tend to compress equity multiples.

4. 30Y Treasury (Long-Term Expectations)
Reflects long-run inflation expectations and term premium for sovereign debt supply.`
                )
            );
            infoBtn.style.display = 'flex';
        }

        let metrics = [];
        if (Array.isArray(data)) {
            metrics = data;
        } else if (data.metrics) {
            metrics = data.metrics;
        } else {
            utils.renderError('western-treasury', i18n.pick('数据格式错误', 'Invalid data format'));
            return;
        }

        if (metrics.length === 0) {
            utils.renderError('western-treasury', i18n.pick('暂无数据', 'No data available'));
            return;
        }

        const mapUSMetricName = (name) => {
            if (!i18n.isEn() || !name) return name;
            return String(name)
                .replace(/10Y-2Y\s*利差/i, '10Y–2Y Spread')
                .replace(/2年期美债/i, '2Y Treasury')
                .replace(/10年期美债/i, '10Y Treasury')
                .replace(/30年期美债/i, '30Y Treasury')
                .replace(/5年期美债/i, '5Y Treasury');
        };
        const mapUSAnalysisText = (text) => {
            if (!i18n.isEn() || !text) return text;
            const s = String(text);
            if (s.includes('倒挂')) return 'Inverted curve: recession watch';
            if (s.includes('收窄')) return 'Narrow spread: softer growth outlook';
            if (s.includes('正常') && s.includes('利差')) return 'Positive spread: normal slope';
            if (s.includes('跟随政策利率')) return 'Tracks Fed policy expectations';
            if (s.includes('利率高企') || s.includes('压制')) return 'Elevated: valuation headwind';
            if (s.includes('脱锚') || s.includes('通胀预期')) return 'Long-term inflation & fiscal premium';
            if (s.includes('温和') || s.includes('可控')) return 'Moderate yield level';
            if (s.includes('债务')) return 'Reflecting term premium & debt supply';
            if (s.includes('宽松')) return 'Lower rates: supportive for risk assets';
            return s;
        };

        let html = `<div class="bond-scroll" style="flex-wrap: wrap;">`;

        metrics.forEach(item => {
            let changeHtml = '';
            if (item.change !== undefined) {
                const changeClass = typeof APP_CONFIG !== 'undefined' ? APP_CONFIG.getChangeClass(item.change) : (item.change > 0 ? 'text-up' : item.change < 0 ? 'text-down' : '');
                const sign = item.change > 0 ? '+' : '';
                changeHtml = `<span class="${changeClass}" style="font-size: 12px; margin-left: 6px;">${sign}${item.change}</span>`;
            }

            let analysisHtml = '';
            if (item.analysis) {
                let color = 'var(--text-secondary)';
                if (item.analysis.level === 'danger') color = 'var(--color-up, var(--accent-red))';
                if (item.analysis.level === 'warning') color = '#f59e0b';
                if (item.analysis.level === 'good') color = 'var(--color-down, var(--accent-green))';

                analysisHtml = `<div style="font-size: 11px; margin-top: 6px; color: ${color}; line-height: 1.3;">${mapUSAnalysisText(item.analysis.text)}</div>`;
            }

            let valClass = '';
            if (item.is_spread) {
                valClass = typeof APP_CONFIG !== 'undefined' ? APP_CONFIG.getChangeClass(item.value) : (item.value < 0 ? 'text-down' : 'text-up');
            }

            html += `
                <div class="bond-item" style="flex: 1 0 140px; text-align: left; padding: 12px; display: flex; flex-direction: column; justify-content: space-between;">
                    <div>
                        <div class="bond-name">${mapUSMetricName(item.name)}</div>
                        <div style="display: flex; align-items: baseline;">
                            <span class="bond-rate ${valClass}" style="font-size: 18px;">${item.value}${item.suffix || ''}</span>
                            ${changeHtml}
                        </div>
                    </div>
                    ${analysisHtml}
                </div>
            `;
        });

        html += `</div>`;
        container.innerHTML = html;
        container.style.display = 'block';
        if (window.marketController?.activeRatesCountry && !['US', 'CN'].includes(window.marketController.activeRatesCountry)) {
            window.marketController.renderGlobalRateCountry(window.marketController.activeRatesCountry);
        }
    }

    renderUSLeaders(data) {
        const container = document.getElementById('western-indices');
        if (!container) return;

        const indices = data.indices || [];
        if (indices.length === 0) {
            container.classList.remove('heat-grid');
            container.classList.add('list-container');
            utils.renderError('western-indices', '暂无指数数据');
            return;
        }

        container.classList.remove('list-container');
        container.classList.add('heat-grid');
        container.style.gridTemplateColumns = 'repeat(2, 1fr)';

        let html = indices.map(item => {
            const changeVal = item.change_pct;
            const changeClass = typeof APP_CONFIG !== 'undefined' ? APP_CONFIG.getChangeClass(changeVal) : (changeVal > 0 ? 'text-up' : changeVal < 0 ? 'text-down' : '');
            const sign = changeVal > 0 ? '+' : '';

            const changeAmt = item.change_amount != null ? item.change_amount : (item.price * item.change_pct / 100);

            return `
                <div class="index-item">
                    <div class="index-name">${item.name}</div>
                    <div class="index-price ${changeClass}">${utils.formatNumber(item.price)}</div>
                    <div class="index-change ${changeClass}">
                        ${sign}${utils.formatNumber(changeAmt)} 
                        (${sign}${utils.formatPercentage(changeVal)})
                    </div>
                </div>
            `;
        }).join('');

        if (indices.length % 2 !== 0) {
            html += `<div class="index-item"></div>`;
        }

        container.innerHTML = html;
        container.classList.remove('loading');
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

        this._lastDotPlotData = data;
        const infoBtn = document.getElementById('info-western-dot-plot');
        if (infoBtn) {
            infoBtn.onclick = () => utils.showInfoModal(
                i18n.pick('美联储利率预测点阵图 (FOMC Dot Plot)', 'FOMC Rate Projection Dot Plot'),
                i18n.pick(
                    `<p>点阵图来自美联储每季度公布一次的《经济预测摘要》(SEP, Figure 2)。</p>
                 <ul style="margin:8px 0 0 18px; line-height:1.7;">
                   <li><strong>每个圆点</strong>代表 1 位 FOMC 与会委员对该年底联邦基金利率目标区间<strong>中值</strong>的预测。</li>
                   <li><strong>蓝色实线</strong>为最新议息会议 (${data.meeting_date || '--'}) 各期预测中位数，<strong>橙色虚线</strong>为上次会议 (${data.previous_meeting_date || '--'}) 中位数，便于直观判断政策路径偏鹰或偏鸽变化。</li>
                 </ul>`,
                    `<p>Sourced from the quarterly Federal Reserve Summary of Economic Projections (SEP, Figure 2).</p>
                 <ul style="margin:8px 0 0 18px; line-height:1.7;">
                   <li><strong>Each dot</strong> represents one FOMC participant's year-end midpoint projection for the federal funds rate.</li>
                   <li><strong>Solid blue line</strong>: latest meeting median (${data.meeting_date || '--'}). <strong>Dashed orange line</strong>: prior meeting median (${data.previous_meeting_date || '--'}).</li>
                 </ul>`
                )
            );
            infoBtn.style.display = 'flex';
        }

        const columns = data.columns;
        const formatCol = (col) => (col.toLowerCase() === 'longer run' ? i18n.pick('长期中性', 'Longer Run') : col);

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
                        diffHtml = `<span class="dot-plot-shift">${i18n.pick('持平', 'Unch')}</span>`;
                    }
                }
                return `
                    <div class="dot-plot-chip">
                        <span class="dot-plot-chip-year">${formatCol(col)} ${i18n.pick('中位数', 'Median')}</span>
                        <span class="dot-plot-chip-val">${medText}${diffHtml}</span>
                    </div>
                `;
            }).join('');
        }

        if (typeof echarts === 'undefined') return;
        let chart = echarts.getInstanceByDom(chartEl);
        if (!chart) {
            chartEl.innerHTML = '';
            chart = echarts.init(chartEl);
            if (!this._dotPlotResizeBound) {
                this._dotPlotResizeBound = true;
                window.addEventListener('resize', () => {
                    const el = document.getElementById('western-dot-plot-chart');
                    const inst = el ? echarts.getInstanceByDom(el) : null;
                    if (inst) inst.resize();
                });
            }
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

        const dotSeriesName = i18n.pick('委员预测点', 'Participant Dots');
        const series = [
            {
                name: dotSeriesName,
                type: 'scatter',
                symbolSize: window.innerWidth <= 640 ? 7 : 8,
                itemStyle: {
                    color: isDark ? '#60a5fa' : '#2563eb',
                    opacity: 0.9
                },
                data: scatterData
            },
            {
                name: `${i18n.pick('本次中位数', 'Current Median')} (${data.meeting_date || ''})`,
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
                name: `${i18n.pick('上次中位数', 'Prior Median')} (${data.previous_meeting_date || ''})`,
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
                    if (p.seriesName === dotSeriesName) {
                        const [, rate, yearLabel, cnt] = p.data;
                        return `<div style="font-weight:600;margin-bottom:4px;">${i18n.pick(`${yearLabel} 年底预测`, `${yearLabel} Year-End Projection`)}</div>` +
                               `<div>${i18n.pick('利率中值：', 'Midpoint: ')}<strong>${Number(rate).toFixed(3)}%</strong></div>` +
                               `<div>${i18n.pick('该档人数：', 'Participants: ')}<strong>${i18n.pick(`${cnt} 位委员`, `${cnt}`)}</strong></div>`;
                    }
                    const idx = Math.round(p.data[0]);
                    const label = formatCol(columns[idx] || '');
                    return `<div style="font-weight:600;margin-bottom:4px;">${label}</div>` +
                           `<div>${p.seriesName}${i18n.pick('：', ': ')}<strong>${Number(p.data[1]).toFixed(2)}%</strong></div>`;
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

class MarketController {
    constructor() {
        this.asiaController = new AsiaMarketController();
        this.westernController = new WesternMarketController();
        this.chartController = typeof ChartController !== 'undefined' ? new ChartController() : null;
        this.macroAssetsData = null;
        this.currentMacroPeriod = '20d';
        this.macroPeriodEventsBound = false;
        this.macroChart = null;
        this.globalRatesData = null;
        this.activeRatesCountry = (window.i18n && window.i18n.isEn()) ? 'US' : 'CN';
        this._globalRatesRetryCount = 0;
        this._globalRatesRetryTimer = null;
        window.marketController = this;
        window.asiaMarketController = this.asiaController;
        window.westernMarketController = this.westernController;
        if (this.chartController) window.chartController = this.chartController;
    }

    onLangChange() {
        try {
            if (this.asiaController?._lastLPRData) this.asiaController.renderLPR(this.asiaController._lastLPRData);
            if (this.asiaController?._lastDepositData) this.asiaController.renderCNDepositRates(this.asiaController._lastDepositData);
            if (this.asiaController?._lastCNBondsData) this.asiaController.renderCNBonds(this.asiaController._lastCNBondsData);
        } catch (e) {}
        try {
            if (this.westernController?.calendarData) this.westernController.renderEconomicCalendar();
            if (this.westernController?._bindFXInfo) this.westernController._bindFXInfo();
            if (this.westernController?._lastFXData) this.westernController.renderFXRates(this.westernController._lastFXData);
            if (this.westernController?._lastUSTreasuryData) this.westernController.renderUSBondYields(this.westernController._lastUSTreasuryData);
            if (this.westernController?._lastUSPolicyData) this.westernController.renderUSPolicyRate(this.westernController._lastUSPolicyData);
            if (this.westernController?._lastDotPlotData) this.westernController.renderUSDotPlot(this.westernController._lastDotPlotData);
        } catch (e) {}
        try {
            this.initRatesSwitcher();
            if (!['US', 'CN'].includes(this.activeRatesCountry)) {
                this.renderGlobalRateCountry(this.activeRatesCountry);
            }
        } catch (e) {}
        try {
            if (this.chartController) this.chartController.onLangChange();
        } catch (e) {}
    }

    async loadData() {
        this.initRatesSwitcher();
        await Promise.allSettled([
            this.asiaController.loadData(),
            this.westernController.loadData(),
            this.loadGlobalRates()
        ]);
        if (this.chartController) {
            await this.chartController.loadData();
        }
    }

    _getRatesCountriesMeta() {
        return [
            { code: 'US', flag: '🇺🇸', zh: '美国', en: 'US' },
            { code: 'CN', flag: '🇨🇳', zh: '中国', en: 'CN' },
            { code: 'EU', flag: '🇪🇺', zh: '欧元区', en: 'EU' },
            { code: 'JP', flag: '🇯🇵', zh: '日本', en: 'JP' },
            { code: 'UK', flag: '🇬🇧', zh: '英国', en: 'UK' },
            { code: 'AU', flag: '🇦🇺', zh: '澳大利亚', en: 'AU' },
            { code: 'CA', flag: '🇨🇦', zh: '加拿大', en: 'CA' },
            { code: 'KR', flag: '🇰🇷', zh: '韩国', en: 'KR' }
        ];
    }

    _escapeHtml(str) {
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    initRatesSwitcher() {
        const container = document.getElementById('rates-country-switcher');
        if (!container) return;
        const isEn = window.i18n && window.i18n.isEn();
        const list = this._getRatesCountriesMeta();

        container.innerHTML = list.map((item) => {
            const active = item.code === this.activeRatesCountry;
            const label = isEn ? item.en : item.zh;
            return `<button type="button" class="rates-pill${active ? ' active' : ''}" role="tab" aria-selected="${active}" data-country="${item.code}"><span class="rates-pill-flag" aria-hidden="true">${item.flag}</span><span class="rates-pill-name">${label}</span><span class="rates-pill-val" data-rate-badge="${item.code}"></span></button>`;
        }).join('');

        container.querySelectorAll('.rates-pill').forEach((btn) => {
            btn.addEventListener('click', () => this.selectRatesCountry(btn.dataset.country));
        });

        this.updateRatesSwitcherBadges();
        this.selectRatesCountry(this.activeRatesCountry);
    }

    selectRatesCountry(code) {
        const valid = this._getRatesCountriesMeta().some(c => c.code === code);
        this.activeRatesCountry = valid ? code : ((window.i18n && window.i18n.isEn()) ? 'US' : 'CN');

        document.querySelectorAll('#rates-country-switcher .rates-pill').forEach((btn) => {
            const isActive = btn.dataset.country === this.activeRatesCountry;
            btn.classList.toggle('active', isActive);
            btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
        });

        const panelUS = document.getElementById('rates-panel-us');
        const panelCN = document.getElementById('rates-panel-cn');
        const panelGlobal = document.getElementById('rates-panel-global');

        if (panelUS) panelUS.style.display = this.activeRatesCountry === 'US' ? '' : 'none';
        if (panelCN) panelCN.style.display = this.activeRatesCountry === 'CN' ? '' : 'none';
        if (panelGlobal) panelGlobal.style.display = !['US', 'CN'].includes(this.activeRatesCountry) ? '' : 'none';

        if (this.activeRatesCountry === 'US') {
            requestAnimationFrame(() => {
                const dotEl = document.getElementById('western-dot-plot-chart');
                if (dotEl && window.echarts) {
                    const chart = window.echarts.getInstanceByDom(dotEl);
                    if (chart) chart.resize();
                }
            });
        } else if (!['US', 'CN'].includes(this.activeRatesCountry)) {
            this.renderGlobalRateCountry(this.activeRatesCountry);
        }
    }

    _getCN10YYield() {
        const yc = this.asiaController?._lastCNBondsData?.yield_curve;
        if (!yc) return null;
        if (Array.isArray(yc)) {
            const match = yc.find(item => String(item?.period || item?.name || '').toUpperCase().includes('10Y'));
            const v = match ? parseFloat(match.yield ?? match.value) : NaN;
            return Number.isFinite(v) ? v : null;
        }
        const raw = yc['10y'] ?? yc['10Y'] ?? yc['10y_yield'];
        const v = parseFloat(raw);
        return Number.isFinite(v) ? v : null;
    }

    updateRatesSwitcherBadges() {
        const isEn = window.i18n && window.i18n.isEn();
        const fmtRate = (v) => `${(Math.round(Number(v) * 100) / 100).toFixed(2)}%`;
        const setBadge = (code, text, title) => {
            const el = document.querySelector(`[data-rate-badge="${code}"]`);
            if (el) el.textContent = text || '';
            const btn = document.querySelector(`#rates-country-switcher .rates-pill[data-country="${code}"]`);
            if (btn && title) btn.setAttribute('title', title);
        };

        // 统一规则：全部 8 个经济体均显示 10Y 国债收益率（缺失时兜底政策利率 / 1Y LPR）
        const us10y = this._getUS10YYield();
        const usPol = this.westernController?._lastUSPolicyData;
        if (us10y != null) {
            setBadge('US', fmtRate(us10y), isEn ? '10Y Treasury Yield' : '10年期美债收益率');
        } else if (usPol && usPol.target_upper != null) {
            setBadge('US', fmtRate(usPol.target_upper), isEn ? 'Fed Funds Upper' : '联邦基金利率上限');
        }

        const cn10y = this._getCN10YYield();
        const cnLpr1y = this.asiaController?._lastLPRData?.lpr_1y;
        if (cn10y != null) {
            setBadge('CN', fmtRate(cn10y), isEn ? '10Y CGB Yield' : '10年期国债收益率');
        } else if (cnLpr1y != null && Number.isFinite(Number(cnLpr1y))) {
            setBadge('CN', fmtRate(cnLpr1y), isEn ? '1Y LPR' : '1年期 LPR');
        }

        const countries = this.globalRatesData?.countries || {};
        ['EU', 'JP', 'UK', 'AU', 'CA', 'KR'].forEach((code) => {
            const entry = countries[code];
            const y10 = entry?.bonds?.y10;
            if (y10 != null && Number.isFinite(Number(y10))) {
                setBadge(code, fmtRate(y10), isEn ? '10Y Gov. Bond Yield' : '10年期国债收益率');
            } else {
                const pr = entry?.policy_rate;
                if (pr && pr.value != null && Number.isFinite(Number(pr.value))) {
                    setBadge(code, fmtRate(pr.value), isEn ? pr.label_en : pr.label_zh);
                }
            }
        });
    }

    _getUS10YYield() {
        const data = this.westernController?._lastUSTreasuryData;
        const metrics = Array.isArray(data) ? data : (data?.metrics || []);
        for (const item of metrics) {
            const nm = String(item?.name || '');
            if (nm.includes('10年期') || nm.includes('10Y Treasury') || (nm.includes('10Y') && !nm.includes('2Y'))) {
                const v = parseFloat(item.value);
                if (Number.isFinite(v)) return v;
            }
        }
        return null;
    }

    async loadGlobalRates() {
        try {
            const data = await api.getGlobalRates();
            if (data && data._warming_up) {
                this._globalRatesRetryCount = (this._globalRatesRetryCount || 0) + 1;
                if (this._globalRatesRetryCount <= 6 && !this._globalRatesRetryTimer) {
                    this._globalRatesRetryTimer = setTimeout(() => {
                        this._globalRatesRetryTimer = null;
                        this.loadGlobalRates();
                    }, 4000);
                }
                return;
            }
            this._globalRatesRetryCount = 0;
            if (data && !data.error && !data._error && data.countries) {
                this.globalRatesData = data;
                this.updateRatesSwitcherBadges();
                if (!['US', 'CN'].includes(this.activeRatesCountry)) {
                    this.renderGlobalRateCountry(this.activeRatesCountry);
                }
            }
        } catch (error) {
            console.error('加载全球央行利率失败:', error);
        }
    }

    renderGlobalRateCountry(code) {
        const policyCard = document.getElementById('global-rate-policy-card');
        const bondsCard = document.getElementById('global-rate-bonds-card');
        if (!policyCard || !bondsCard) return;

        const isEn = window.i18n && window.i18n.isEn();
        const entry = this.globalRatesData?.countries?.[code];

        if (!this.globalRatesData) {
            const loadingMsg = isEn ? 'Loading...' : '加载中...';
            policyCard.innerHTML = `<div class="loading">${loadingMsg}</div>`;
            bondsCard.innerHTML = `<div class="loading">${loadingMsg}</div>`;
            return;
        }

        if (!entry || entry.error) {
            const errMsg = isEn ? 'Data temporarily unavailable' : '数据暂时不可用';
            policyCard.innerHTML = `<div class="loading error">${errMsg}</div>`;
            bondsCard.innerHTML = `<div class="loading error">${errMsg}</div>`;
            return;
        }

        const pr = entry.policy_rate;
        const bd = entry.bonds;
        const countryName = isEn ? entry.name_en : entry.name_zh;
        const bankName = isEn ? entry.central_bank_en : entry.central_bank_zh;

        const cadenceBadge = (cadence) => {
            if (cadence === 'monthly') return isEn ? 'Monthly' : '月度';
            return isEn ? 'Daily' : '日频';
        };

        const fmtBp = (bp, suffix = 'bp') => {
            if (bp == null || !Number.isFinite(Number(bp))) return '--';
            const n = Number(bp);
            if (Math.abs(n) < 0.05) return isEn ? 'Unch' : '持平';
            const sign = n > 0 ? '+' : '';
            const clean = Number.isInteger(n) ? n.toFixed(0) : n.toFixed(1);
            return `${sign}${clean}${suffix}`;
        };

        const getBpClass = (bp) => {
            const n = Number(bp);
            if (!Number.isFinite(n) || Math.abs(n) < 0.05) return '';
            return window.APP_CONFIG ? window.APP_CONFIG.getChangeClass(n) : (n > 0 ? 'text-up' : 'text-down');
        };

        // Left Card: Policy Rate & US 10Y Spread Comparison
        const us10y = this._getUS10YYield();
        const local10y = bd?.y10 != null ? Number(bd.y10) : null;
        let vsUs10yText = '--';
        let vsUs10yCls = '';
        if (local10y != null && us10y != null) {
            const diffBp = Math.round((local10y - us10y) * 100);
            vsUs10yText = `${diffBp > 0 ? '+' : ''}${diffBp}bp`;
            vsUs10yCls = diffBp > 0 ? 'text-up' : diffBp < 0 ? 'text-down' : '';
        }

        if (pr) {
            const chgBp = pr.change_bp;
            const chgLabel = pr.cadence === 'monthly'
                ? `${fmtBp(chgBp)} ${isEn ? 'MoM' : '环比'}`
                : fmtBp(chgBp);
            const effText = pr.cadence === 'monthly'
                ? (isEn ? `Period: ${pr.as_of}` : `统计月：${pr.as_of}`)
                : (isEn
                    ? `Last move: ${pr.effective_date || '--'} · As of ${pr.as_of || '--'}`
                    : `上次调整：${pr.effective_date || '--'} · 截至 ${pr.as_of || '--'}`);

            policyCard.innerHTML = `
                <div class="card-header rates-card-header">
                    <div class="card-title">${entry.flag} ${this._escapeHtml(countryName)} · ${this._escapeHtml(bankName)}</div>
                </div>
                <div class="global-rate-hero">
                    <div class="global-rate-label-row">
                        <span class="global-rate-label">${this._escapeHtml(isEn ? pr.label_en : pr.label_zh)}</span>
                        <span class="global-rate-cadence">${cadenceBadge(pr.cadence)}</span>
                    </div>
                    <div class="global-rate-val-row">
                        <span class="global-rate-val">${Number(pr.value).toFixed(2)}%</span>
                        <span class="global-rate-chg ${getBpClass(chgBp)}">${chgLabel}</span>
                    </div>
                    <div class="global-rate-meta">${this._escapeHtml(effText)}</div>
                </div>
                <div class="global-rate-spread-row">
                    <div class="global-rate-stat">
                        <span class="global-rate-stat-label">${isEn ? '10Y Gov. Bond' : '10年期国债'}</span>
                        <span class="global-rate-stat-val">${local10y != null ? `${local10y.toFixed(3)}%` : '--'}</span>
                    </div>
                    <div class="global-rate-stat">
                        <span class="global-rate-stat-label">${isEn ? `${entry.short_en}–US 10Y Spread` : `${entry.short_zh}–美债 10Y 利差`}</span>
                        <span class="global-rate-stat-val ${vsUs10yCls}">${vsUs10yText}</span>
                    </div>
                </div>
                <div class="global-rate-footnote">
                    <span>${isEn ? 'Source:' : '来源：'} ${this._escapeHtml(pr.source || '--')}</span>
                    <span>${pr.cadence === 'monthly' ? (isEn ? 'Monthly OECD/official series' : '官方/OECD 月度统计序列') : (isEn ? 'Official central bank data' : '央行官方披露')}</span>
                </div>
            `;
        } else {
            policyCard.innerHTML = `
                <div class="card-header rates-card-header">
                    <div class="card-title">${entry.flag} ${this._escapeHtml(countryName)} · ${this._escapeHtml(bankName)}</div>
                </div>
                <div class="loading error">${isEn ? 'Policy rate unavailable' : '政策利率暂无数据'}</div>
            `;
        }

        // Right Card: Sovereign Bond Curve & Term Spread
        if (bd && Array.isArray(bd.items) && bd.items.length > 0) {
            const spread = bd.spread;
            let spreadHtml = '';
            if (spread && spread.value != null) {
                const sv = Number(spread.value);
                const slopeNote = sv < 0
                    ? (isEn ? 'Inverted yield curve' : '收益率曲线倒挂')
                    : sv < 0.25
                        ? (isEn ? 'Flat yield curve' : '收益率曲线偏平')
                        : (isEn ? 'Normal upward-sloping curve' : '收益率曲线形态正常');
                const slopeColor = sv < 0 ? 'var(--color-down, var(--accent-red))' : 'var(--text-primary)';
                spreadHtml = `
                    <div style="font-size: 12px; padding: 10px 8px 4px; color: var(--text-secondary); border-top: 1px solid var(--border-light); text-align: center; margin-top: 10px;">
                        <div>${this._escapeHtml(spread.label)} ${isEn ? 'Term Spread:' : '期限利差:'} <span style="font-weight: 700; font-family: var(--font-mono);">${sv > 0 ? '+' : ''}${sv.toFixed(3)}%</span></div>
                        <div style="margin-top: 4px; color: ${slopeColor};">${slopeNote}</div>
                    </div>
                `;
            }

            bondsCard.innerHTML = `
                <div class="card-header rates-card-header rates-card-header-split">
                    <div class="card-title">${this._escapeHtml(isEn ? bd.title_en : bd.title_zh)}</div>
                    <span class="global-rate-cadence">${cadenceBadge(bd.cadence)}</span>
                </div>
                <div class="bond-scroll" style="flex-wrap: wrap;">
                    ${bd.items.map((it) => `
                        <div class="bond-item" style="flex: 1 0 92px;">
                            <span class="bond-name">${this._escapeHtml(it.tenor)}</span>
                            <span class="bond-rate">${Number(it.yield).toFixed(3)}%</span>
                            <span class="bond-change ${getBpClass(it.change_bp)}" style="font-size: 10px; display: block;">
                                ${fmtBp(it.change_bp)}
                            </span>
                        </div>
                    `).join('')}
                </div>
                ${spreadHtml}
                <div class="global-rate-footnote">
                    <span>${isEn ? 'Source:' : '来源：'} ${this._escapeHtml(bd.source || '--')}</span>
                    <span>${isEn ? 'As of' : '截至'} ${this._escapeHtml(bd.as_of || '--')}</span>
                </div>
            `;
        } else {
            bondsCard.innerHTML = `
                <div class="card-header rates-card-header">
                    <div class="card-title">${this._escapeHtml(countryName)} ${isEn ? 'Gov. Bond Yields' : '国债收益率'}</div>
                </div>
                <div class="loading error">${isEn ? 'Bond yield data unavailable' : '国债收益率暂无数据'}</div>
            `;
        }
    }

    async loadLiquidity() {
        try {
            const data = await api.getGlobalLiquidity();
            this.renderLiquidity(data);
        } catch (error) {
            console.error('加载全球宏观流动性数据失败:', error);
        }
    }

    renderLiquidity(res) {
        const data = (res && res.data) ? res.data : res;
        if (!data || data.error) return;

        // 1. Regime Badge
        const badge = document.getElementById('liquidity-regime-badge');
        const badgeText = document.getElementById('liquidity-regime-text');
        if (badge && badgeText && data.regime) {
            badgeText.textContent = data.regime.name;
            badge.className = `liquidity-badge regime-${data.regime.level || 'info'}`;
        }

        // 2. 底座三项微型宏观指标
        if (data.dxy) {
            const dxyVal = document.getElementById('liq-dxy-val');
            const dxyStatus = document.getElementById('liq-dxy-status');
            if (dxyVal) {
                const sign = data.dxy.change_pct > 0 ? '+' : '';
                const trendClass = data.dxy.change_pct > 0 ? 'text-up' : data.dxy.change_pct < 0 ? 'text-down' : '';
                dxyVal.innerHTML = `${data.dxy.value} <span class="metric-trend ${trendClass}" style="font-size: 11px;">(${sign}${data.dxy.change_pct}%)</span>`;
            }
            if (dxyStatus) dxyStatus.textContent = `${data.dxy.status} · 现金相对强弱`;
        }

        if (data.tips_10y) {
            const tipsVal = document.getElementById('liq-tips-val');
            const tipsStatus = document.getElementById('liq-tips-status');
            if (tipsVal) tipsVal.textContent = `${data.tips_10y.value}%`;
            if (tipsStatus) tipsStatus.textContent = `${data.tips_10y.status} · 贴现率真锚 (${data.tips_10y.date || '最新'})`;
        }

        if (data.net_liquidity) {
            const netVal = document.getElementById('liq-net-val');
            const netStatus = document.getElementById('liq-net-status');
            if (netVal) netVal.textContent = `$${data.net_liquidity.value}T`;
            if (netStatus) netStatus.textContent = `${data.net_liquidity.status} · 美元活水 (${data.net_liquidity.date || '最新'})`;
        }

        // 3. 存储资产与流向数据并渲染
        if (data.assets && data.assets.length > 0) {
            this.macroAssetsData = data.assets;
        }

        if (!this.macroPeriodEventsBound) {
            this.bindMacroPeriodEvents();
            this.macroPeriodEventsBound = true;
        }

        this.updateMacroAssetsChart();
        this.renderCapitalFlowPipeline();
    }

    bindMacroPeriodEvents() {
        const pills = document.querySelectorAll('#macro-asset-period-pills .period-pill');
        pills.forEach(pill => {
            pill.onclick = () => {
                pills.forEach(p => p.classList.remove('active'));
                pill.classList.add('active');
                this.currentMacroPeriod = pill.dataset.period || '20d';
                this.updateMacroAssetsChart();
                this.renderCapitalFlowPipeline();
            };
        });
    }

    updateMacroAssetsChart() {
        const container = document.getElementById('macro-assets-chart');
        if (!container || !this.macroAssetsData || this.macroAssetsData.length === 0) return;

        const period = this.currentMacroPeriod || '20d';
        let barCount = 20;
        if (period === '5d') barCount = 5;
        else if (period === '60d') barCount = 60;

        // 收集所有资产在所选周期内的有效日期并集
        const dateSet = new Set();
        this.macroAssetsData.forEach(item => {
            const hist = item.history || [];
            const slice = hist.slice(-Math.min(hist.length, barCount + 5));
            slice.forEach(h => {
                if (h[0]) dateSet.add(h[0]);
            });
        });

        let unifiedDates = Array.from(dateSet).sort();
        if (unifiedDates.length > barCount) {
            unifiedDates = unifiedDates.slice(-barCount);
        }
        if (unifiedDates.length === 0) return;

        const startDate = unifiedDates[0];

        const series = [];
        const legendItems = [];

        this.macroAssetsData.forEach(item => {
            const hist = item.history || [];
            const dateMap = new Map();
            hist.forEach(h => {
                if (h[1] != null && h[1] > 0) dateMap.set(h[0], h[1]);
            });

            // 寻找基准价格
            let basePrice = dateMap.get(startDate);
            if (basePrice == null) {
                for (let i = hist.length - 1; i >= 0; i--) {
                    if (hist[i][0] <= startDate && hist[i][1] != null && hist[i][1] > 0) {
                        basePrice = hist[i][1];
                        break;
                    }
                }
            }
            if (basePrice == null && hist.length > 0) {
                basePrice = hist[0][1];
            }

            let lastClose = basePrice;
            const returns = [];

            unifiedDates.forEach(date => {
                if (dateMap.has(date)) {
                    lastClose = dateMap.get(date);
                }
                if (basePrice && basePrice > 0 && lastClose != null && lastClose > 0) {
                    const ret = ((lastClose - basePrice) / basePrice) * 100;
                    returns.push(Number(ret.toFixed(2)));
                } else {
                    returns.push(0);
                }
            });

            const finalReturn = returns.length > 0 ? returns[returns.length - 1] : 0;
            legendItems.push({
                name: item.name,
                code: item.code,
                color: item.color,
                ret: finalReturn
            });

            series.push({
                name: item.name,
                code: item.code,
                type: 'line',
                data: returns,
                smooth: 0.2,
                showSymbol: false,
                symbol: 'circle',
                symbolSize: 6,
                lineStyle: {
                    width: 2.2,
                    color: item.color
                },
                itemStyle: {
                    color: item.color
                },
                emphasis: {
                    focus: 'series',
                    lineStyle: { width: 3.5 }
                }
            });
        });

        // 渲染顶部图例 Chips
        const legendContainer = document.getElementById('macro-chart-legend');
        if (legendContainer) {
            legendContainer.innerHTML = legendItems.map(item => {
                const sign = item.ret > 0 ? '+' : '';
                const trendClass = item.ret > 0 ? 'text-up' : item.ret < 0 ? 'text-down' : '';
                return `
                    <div class="macro-asset-chip">
                        <span class="chip-dot" style="background-color: ${item.color};"></span>
                        <span>${item.name}</span>
                        <span class="chip-val ${trendClass}">${sign}${item.ret}%</span>
                    </div>
                `;
            }).join('');
        }

        // 0% 基准虚线
        if (series.length > 0) {
            series[0].markLine = {
                silent: true,
                symbol: 'none',
                label: {
                    show: true,
                    position: 'end',
                    formatter: ' 0.00%',
                    color: '#9ca3af',
                    fontSize: 10
                },
                lineStyle: {
                    color: '#9ca3af',
                    type: 'dashed',
                    width: 1.2
                },
                data: [{ yAxis: 0 }]
            };
        }

        if (typeof echarts === 'undefined') return;

        let chart = echarts.getInstanceByDom(container);
        if (!chart) {
            chart = echarts.init(container);
            window.addEventListener('resize', () => chart && chart.resize());
        }

        const isDark = document.documentElement.getAttribute('data-theme') === 'dark';

        const option = {
            backgroundColor: 'transparent',
            animationDuration: 300,
            grid: {
                left: '3%',
                right: '4%',
                top: '12%',
                bottom: '8%',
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
                formatter: function (params) {
                    if (!params || params.length === 0) return '';
                    const dateStr = params[0].axisValue;
                    const sorted = [...params].sort((a, b) => (b.value ?? -999) - (a.value ?? -999));
                    let html = `<div style="font-weight: 600; font-size: 12px; margin-bottom: 6px; border-bottom: 1px solid ${isDark ? '#333' : '#eee'}; padding-bottom: 3px;">${dateStr} 累计收益率</div>`;
                    html += '<div style="display: flex; flex-direction: column; gap: 4px; min-width: 170px;">';
                    sorted.forEach(p => {
                        const marker = p.marker;
                        const name = p.seriesName;
                        const val = p.value != null ? Number(p.value).toFixed(2) : '--';
                        const sign = p.value > 0 ? '+' : '';
                        const colors = window.APP_CONFIG ? APP_CONFIG.getColors() : { up: '#16a34a', down: '#dc2626' };
                        const color = p.value > 0 ? colors.up : p.value < 0 ? colors.down : (isDark ? '#a1a1aa' : '#6b7280');
                        html += `
                            <div style="display: flex; justify-content: space-between; align-items: center; font-size: 11.5px;">
                                <span>${marker} ${name}</span>
                                <span style="font-family: monospace; font-weight: 700; color: ${color};">${sign}${val}%</span>
                            </div>
                        `;
                    });
                    html += '</div>';
                    return html;
                }
            },
            xAxis: {
                type: 'category',
                data: unifiedDates,
                axisLine: { lineStyle: { color: isDark ? 'rgba(255,255,255,0.15)' : '#e5e7eb' } },
                axisLabel: {
                    color: isDark ? '#a1a1aa' : '#6b7280',
                    fontSize: 11,
                    formatter: value => value ? value.substring(5) : ''
                },
                axisTick: { show: false }
            },
            yAxis: {
                type: 'value',
                axisLine: { show: false },
                splitLine: {
                    lineStyle: {
                        color: isDark ? 'rgba(255,255,255,0.06)' : '#f1f5f9'
                    }
                },
                axisLabel: {
                    color: isDark ? '#a1a1aa' : '#6b7280',
                    fontSize: 11,
                    formatter: '{value}%'
                }
            },
            series: series
        };

        chart.setOption(option, true);
    }

    renderCapitalFlowPipeline() {
        const pipelineContainer = document.getElementById('capital-flow-pipeline');
        if (!pipelineContainer || !this.macroAssetsData || this.macroAssetsData.length === 0) return;

        const periodKey = this.currentMacroPeriod || '20d';

        const outflows = [];
        const inflows = [];

        this.macroAssetsData.forEach(item => {
            const ret = item.returns ? (item.returns[periodKey] ?? 0) : 0;
            const assetObj = {
                name: item.name,
                code: item.code,
                color: item.color,
                change: ret
            };
            if (ret < 0) {
                outflows.push(assetObj);
            } else {
                inflows.push(assetObj);
            }
        });

        outflows.sort((a, b) => a.change - b.change);
        inflows.sort((a, b) => b.change - a.change);

        const dxy = this.macroAssetsData.find(a => a.code === 'DXY');
        const spx = this.macroAssetsData.find(a => a.code === 'SP500');
        const dxyRet = dxy && dxy.returns ? dxy.returns[periodKey] : 0;
        const spxRet = spx && spx.returns ? spx.returns[periodKey] : 0;

        let bridgeTitle = '资金双向轮动';
        let bridgeDesc = '跨资产分化再平衡，资金处于再配置阶段';

        if (dxyRet > 0 && outflows.some(a => a.code === 'SP500') && outflows.some(a => a.code === 'GOLD')) {
            bridgeTitle = '流动性虹吸 · 资金撤向避风港';
            bridgeDesc = '股债金三杀去杠杆，高贴现率压制下高息现金成为唯一避风港';
        } else if (spxRet > 0) {
            bridgeTitle = '风险追逐 · 资金回流核心资产';
            bridgeDesc = '避险资产离场，流动性回流权益与成长标的 (Risk-On)';
        } else if (outflows.some(a => a.code === 'SP500') && inflows.some(a => a.code === 'GOLD' || a.code === 'TLT')) {
            bridgeTitle = '经典避险 · 防御资金买金买债';
            bridgeDesc = '股市风险释放，避险资金有序涌入黄金与长端国债 (Flight to Safety)';
        }

        let outflowsHtml = '';
        if (outflows.length > 0) {
            outflowsHtml = outflows.map(o => `
                <div class="flow-asset-pill">
                    <span class="pill-dot" style="background-color: ${o.color};"></span>
                    <span class="pill-name">${o.name}</span>
                    <span class="pill-ret text-down">${o.change}%</span>
                </div>
            `).join('');
        } else {
            outflowsHtml = '<span style="font-size: 11.5px; color: var(--text-secondary);">暂无明显承压抛售资产</span>';
        }

        let inflowsHtml = '';
        if (inflows.length > 0) {
            inflowsHtml = inflows.map(i => {
                const isDxy = i.code === 'DXY';
                const subTip = isDxy ? ' (高息现金吸金池)' : '';
                return `
                    <div class="flow-asset-pill" style="${isDxy ? 'border-color: rgba(139, 92, 246, 0.4);' : ''}">
                        <span class="pill-dot" style="background-color: ${i.color};"></span>
                        <span class="pill-name">${i.name}${subTip}</span>
                        <span class="pill-ret text-up">+${i.change}%</span>
                    </div>
                `;
            }).join('');
        } else {
            inflowsHtml = '<span style="font-size: 11.5px; color: var(--text-secondary);">全线收缩观望</span>';
        }

        pipelineContainer.innerHTML = `
            <div class="flow-side">
                <div class="flow-header">
                    <span class="flow-tag outflow">流出端 (承压抛售)</span>
                </div>
                <div class="flow-asset-list">
                    ${outflowsHtml}
                </div>
            </div>

            <div class="flow-dynamic-bridge">
                <div class="bridge-action">
                    <span class="action-badge">${bridgeTitle}</span>
                    <div class="bridge-arrows">
                        <span>●</span>
                        <span style="letter-spacing: 2px;">┈┈►</span>
                    </div>
                    <span class="bridge-desc">${bridgeDesc}</span>
                </div>
            </div>

            <div class="flow-side">
                <div class="flow-header">
                    <span class="flow-tag inflow">流入端 (吸金/避风港)</span>
                </div>
                <div class="flow-asset-list">
                    ${inflowsHtml}
                </div>
            </div>
        `;
    }
}

