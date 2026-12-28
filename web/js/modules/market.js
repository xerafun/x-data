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
            container.replaceChildren();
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

    async loadCNBonds() {
        try {
            const data = await api.getCNTreasuryYields();
            this.renderCNBonds(data);
        } catch (error) {
            console.error('加载国债数据失败:', error);
            utils.renderError('asia-bonds', '国债数据加载失败');
        }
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

    _compactCalendarTitle(title, region, titleEn = null) {
        if (i18n.isEn() && titleEn && String(titleEn).trim()) {
            return String(titleEn).trim();
        }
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
            const compactTitle = this._compactCalendarTitle(fullTitle, fullRegion, item.title_en);
            const titleTooltip = i18n.isEn() ? (item.title_en || i18n.translateCalendarEvent(fullTitle)) : fullTitle;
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
            const compactTitle = this._compactCalendarTitle(fullTitle, fullRegion, item.title_en);
            const titleTooltip = i18n.isEn() ? (item.title_en || i18n.translateCalendarEvent(fullTitle)) : fullTitle;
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

        const upcomingEvents = data.events.filter((item) => {
            if (item.date < data.today_date) return false;
            if (i18n.isEn()) {
                const resolvedTitle = this._compactCalendarTitle(item.title || '', item.region || '全球', item.title_en);
                if (/[\u4e00-\u9fff]/.test(resolvedTitle)) return false;
            }
            return true;
        });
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

        const sorted = upcomingEvents.toSorted((a, b) => {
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
        <li style="margin-bottom: 4px;"><b>统一以 1 美元兑换主要经济体货币报价 (USD/XXX)</b>：覆盖中国 (CNY)、欧元区 (EUR)、日本 (JPY)、英国 (GBP)、澳大利亚 (AUD)、加拿大 (CAD) 与韩国 (KRW)，与下方 8 个经济体利率一一对应。</li>
        <li style="margin-bottom: 4px;"><b>涨跌方向解读</b>：数值上升代表美元走强、对应货币走弱；数值下降代表对应货币相对美元升值。</li>
        <li style="margin-bottom: 4px;"><b>近 1 年强弱趋势</b>：基于近 1 年日线收盘价计算各货币相对美元的实际升贬值幅度（±0.5% 内视为基本持平）；悬停卡片可同时查看近 1 月与今年以来（YTD）相对美元表现。</li>
    </ul>
    <p style="font-size: 11px; color: var(--text-secondary); border-top: 1px solid var(--border-light); padding-top: 8px; margin: 0;">提示：悬停卡片可查看当日最高、最低及昨收参考价。</p>
</div>`, `
<div style="font-family: var(--font-sans); color: var(--text-primary); line-height: 1.5; white-space: normal;">
    <p style="font-size: 14px; margin-bottom: 8px;">Aligned 1-to-1 with the 8 economies below, using a unified USD base (refreshed every ~3–5 min):</p>
    <ul style="margin: 0 0 8px 20px; padding: 0; font-size: 13px;">
        <li style="margin-bottom: 4px;"><b>US Dollar Index (DXY)</b>: Measures USD strength against major developed currencies.</li>
        <li style="margin-bottom: 4px;"><b>All pairs are quoted per 1 USD (USD/XXX)</b>: Covers China (CNY), Eurozone (EUR), Japan (JPY), UK (GBP), Australia (AUD), Canada (CAD), and South Korea (KRW), matching the 8 economies below.</li>
        <li style="margin-bottom: 4px;"><b>Direction guide</b>: Higher values mean USD strengthens (local currency weakens); lower values indicate local currency appreciation against USD.</li>
        <li style="margin-bottom: 4px;"><b>1Y Strength vs USD</b>: Computed from 1-year daily closes as each currency’s actual return vs USD (within ±0.5% shown as Flat). Hover any card for 1M and YTD vs USD.</li>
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

    _getFXMeta(pair) {
        const meta = {
            'DXY': { zh: '美元指数', en: 'US Dollar Index', ccyZh: '美元', ccyEn: 'USD' },
            'USD/CNY': { zh: '美元 / 人民币', en: 'USD / CNY', ccyZh: '人民币', ccyEn: 'CNY' },
            'USD/EUR': { zh: '美元 / 欧元', en: 'USD / EUR', ccyZh: '欧元', ccyEn: 'EUR' },
            'USD/JPY': { zh: '美元 / 日元', en: 'USD / JPY', ccyZh: '日元', ccyEn: 'JPY' },
            'USD/GBP': { zh: '美元 / 英镑', en: 'USD / GBP', ccyZh: '英镑', ccyEn: 'GBP' },
            'USD/AUD': { zh: '美元 / 澳元', en: 'USD / AUD', ccyZh: '澳元', ccyEn: 'AUD' },
            'USD/CAD': { zh: '美元 / 加元', en: 'USD / CAD', ccyZh: '加元', ccyEn: 'CAD' },
            'USD/KRW': { zh: '美元 / 韩元', en: 'USD / KRW', ccyZh: '韩元', ccyEn: 'KRW' }
        };
        return meta[pair] || { zh: pair, en: pair, ccyZh: '', ccyEn: '' };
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

            const fxMeta = this._getFXMeta(item.pair);
            let trendHtml = '';
            const has1Y = item.vs_usd_1y_pct != null && item.trend_1y;
            const vPct = has1Y ? Number(item.vs_usd_1y_pct) : (item.vs_usd_20d_pct != null ? Number(item.vs_usd_20d_pct) : null);
            const tVal = has1Y ? item.trend_1y : item.trend_20d;
            const winLabel = has1Y ? i18n.pick('近1年', '1Y') : i18n.pick('近1月', '1M');
            if (vPct != null && !Number.isNaN(vPct) && tVal) {
                const ccyLabel = i18n.isEn() ? fxMeta.ccyEn : fxMeta.ccyZh;
                const vSign = vPct > 0 ? '+' : '';
                let badgeText = '';
                if (tVal === 'strong') {
                    badgeText = i18n.pick(`${ccyLabel}走强 ${vSign}${vPct.toFixed(1)}%`, `${ccyLabel} Strong ${vSign}${vPct.toFixed(1)}%`);
                } else if (tVal === 'weak') {
                    badgeText = i18n.pick(`${ccyLabel}走弱 ${vPct.toFixed(1)}%`, `${ccyLabel} Weak ${vPct.toFixed(1)}%`);
                } else {
                    badgeText = i18n.pick(`基本持平 ${vSign}${vPct.toFixed(1)}%`, `Flat ${vSign}${vPct.toFixed(1)}%`);
                }
                trendHtml = `
                    <div class="fx-card-trend">
                        <span class="fx-trend-window">${winLabel}</span>
                        <span class="fx-trend-badge is-${this._escapeHtml(tVal)}">${this._escapeHtml(badgeText)}</span>
                    </div>
                `;
            }

            const tipParts = [];
            if (item.high != null) tipParts.push(`${i18n.pick('高', 'H')} ${Number(item.high).toFixed(decimals)}`);
            if (item.low != null) tipParts.push(`${i18n.pick('低', 'L')} ${Number(item.low).toFixed(decimals)}`);
            if (item.prev_close != null) tipParts.push(`${i18n.pick('昨收', 'Prev')} ${Number(item.prev_close).toFixed(decimals)}`);
            if (has1Y && item.vs_usd_20d_pct != null && !Number.isNaN(Number(item.vs_usd_20d_pct))) {
                const m1 = Number(item.vs_usd_20d_pct);
                tipParts.push(`${i18n.pick('近1月', '1M')} ${m1 > 0 ? '+' : ''}${m1.toFixed(1)}%`);
            }
            if (item.vs_usd_ytd_pct != null && !Number.isNaN(Number(item.vs_usd_ytd_pct))) {
                const ytd = Number(item.vs_usd_ytd_pct);
                tipParts.push(`${i18n.pick('今年以来', 'YTD')} ${ytd > 0 ? '+' : ''}${ytd.toFixed(1)}%`);
            }
            if (item.quote_time) tipParts.push(item.quote_time);
            tipParts.push(i18n.pick('点击查看走势图', 'Click for chart'));

            const displayName = i18n.isEn() ? (fxMeta.en || item.pair || item.name) : (item.name || fxMeta.zh);

            return `
                <button type="button" class="fx-card" data-fx-pair="${this._escapeHtml(item.pair)}" title="${this._escapeHtml(tipParts.join(' · '))}">
                    <div class="fx-card-top">
                        <span class="fx-name">${this._escapeHtml(displayName)}</span>
                        <span class="fx-pair-wrap">
                            <span class="fx-pair">${this._escapeHtml(item.pair)}</span>
                            <svg class="fx-chart-hint" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 17l6-6 4 4 8-8"/><path d="M17 7h4v4"/></svg>
                        </span>
                    </div>
                    <div class="fx-card-bottom">
                        <span class="fx-price">${this._escapeHtml(priceText)}</span>
                        ${pctHtml}
                    </div>
                    ${trendHtml}
                </button>
            `;
        }).join('');

        if (!container._fxClickBound) {
            container._fxClickBound = true;
            container.addEventListener('click', (event) => {
                const card = event.target.closest('.fx-card[data-fx-pair]');
                if (!card) return;
                this.openFXHistoryModal(card.dataset.fxPair);
            });
        }

        this.renderDXYImpactBanner(data.items);
    }

    _initFXDialog() {
        const dialog = document.getElementById('fx-history-dialog');
        if (!dialog) return null;
        if (this._fxDialogInited) return dialog;
        this._fxDialogInited = true;

        const periodsEl = document.getElementById('fx-dialog-periods');
        if (periodsEl) {
            periodsEl.addEventListener('click', (event) => {
                const btn = event.target.closest('button[data-fx-period]');
                if (!btn) return;
                const nextPeriod = btn.dataset.fxPeriod;
                if (!nextPeriod || nextPeriod === this._fxModalPeriod) return;
                this._fxModalPeriod = nextPeriod;
                periodsEl.querySelectorAll('button[data-fx-period]').forEach((el) => {
                    el.classList.toggle('active', el.dataset.fxPeriod === nextPeriod);
                });
                this._renderFXDialogChart();
            });
        }

        dialog.addEventListener('close', () => {
            dialog.returnValue = '';
            const chartEl = document.getElementById('fx-dialog-chart');
            if (chartEl && typeof echarts !== 'undefined') {
                const inst = echarts.getInstanceByDom(chartEl);
                if (inst) inst.dispose();
            }
            const opener = dialog._openerEl;
            const openedByKeyboard = dialog._openedByKeyboard;
            dialog._openerEl = null;
            dialog._openedByKeyboard = false;
            if (!openedByKeyboard && opener && typeof opener.blur === 'function') {
                const clearRing = () => {
                    if (document.activeElement === opener) opener.blur();
                };
                clearRing();
                queueMicrotask(clearRing);
            }
        });

        // Safari fallback for closedby="any" light-dismiss
        if (!('closedBy' in HTMLDialogElement.prototype)) {
            const isOutside = (e) => {
                const r = dialog.getBoundingClientRect();
                return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
            };
            let pressedOutside = false;
            dialog.addEventListener('pointerdown', (e) => {
                pressedOutside = isOutside(e);
            });
            dialog.addEventListener('pointerup', (e) => {
                if (pressedOutside && isOutside(e)) dialog.close();
            });
        }

        window.addEventListener('resize', () => {
            if (!dialog.open || typeof echarts === 'undefined') return;
            const chartEl = document.getElementById('fx-dialog-chart');
            const inst = chartEl ? echarts.getInstanceByDom(chartEl) : null;
            if (inst) inst.resize();
        });

        return dialog;
    }

    async openFXHistoryModal(pair) {
        const dialog = this._initFXDialog();
        if (!dialog || !pair) return;

        this._fxModalPair = pair;
        this._fxModalPeriod = '1Y';
        this._fxModalReqSeq = (this._fxModalReqSeq || 0) + 1;
        const reqSeq = this._fxModalReqSeq;
        this._fxHistoryMap = this._fxHistoryMap || new Map();

        const meta = this._getFXMeta(pair);
        const liveItem = (this._lastFXData?.items || []).find((x) => x.pair === pair) || null;
        const decimals = Number(liveItem?.decimals ?? (pair === 'DXY' || pair === 'USD/JPY' || pair === 'USD/KRW' ? 2 : 4));

        const titleEl = document.getElementById('fx-dialog-title');
        const pairEl = document.getElementById('fx-dialog-pair');
        const quoteEl = document.getElementById('fx-dialog-quote');
        const rangeEl = document.getElementById('fx-dialog-range');
        const statsEl = document.getElementById('fx-dialog-stats');
        const footEl = document.getElementById('fx-dialog-foot');
        const periodsEl = document.getElementById('fx-dialog-periods');
        const closeBtn = document.getElementById('fx-dialog-close-btn');

        if (titleEl) titleEl.textContent = i18n.isEn() ? meta.en : (liveItem?.name || meta.zh);
        if (pairEl) pairEl.textContent = pair;
        if (closeBtn) {
            const closeLabel = i18n.pick('关闭', 'Close');
            closeBtn.setAttribute('aria-label', closeLabel);
            closeBtn.setAttribute('title', closeLabel);
        }

        if (quoteEl) {
            const parts = [];
            if (liveItem && liveItem.price != null) {
                parts.push(`<span class="fx-dialog-live-price">${Number(liveItem.price).toFixed(decimals)}</span>`);
            }
            if (liveItem && liveItem.change_pct != null && !Number.isNaN(Number(liveItem.change_pct))) {
                const pct = Number(liveItem.change_pct);
                const sign = pct > 0 ? '+' : '';
                const cls = pct > 0 ? 'text-up' : pct < 0 ? 'text-down' : '';
                parts.push(`<span class="fx-change ${cls}">${sign}${pct.toFixed(2)}%</span>`);
            }
            const hasLive1Y = Boolean(liveItem && liveItem.vs_usd_1y_pct != null && liveItem.trend_1y);
            const livePct = hasLive1Y ? Number(liveItem.vs_usd_1y_pct) : (liveItem && liveItem.vs_usd_20d_pct != null && liveItem.trend_20d ? Number(liveItem.vs_usd_20d_pct) : null);
            const liveTrend = hasLive1Y ? liveItem.trend_1y : (liveItem ? liveItem.trend_20d : null);
            if (livePct != null && !Number.isNaN(livePct) && liveTrend) {
                const vSign = livePct > 0 ? '+' : '';
                const ccyLabel = i18n.isEn() ? meta.ccyEn : meta.ccyZh;
                const wZh = hasLive1Y ? '近1年' : '近1月';
                const wEn = hasLive1Y ? '1Y' : '1M';
                let badgeText = '';
                if (liveTrend === 'strong') {
                    badgeText = i18n.pick(`${wZh} ${ccyLabel}走强 ${vSign}${livePct.toFixed(1)}%`, `${wEn} ${ccyLabel} Strong ${vSign}${livePct.toFixed(1)}%`);
                } else if (liveTrend === 'weak') {
                    badgeText = i18n.pick(`${wZh} ${ccyLabel}走弱 ${livePct.toFixed(1)}%`, `${wEn} ${ccyLabel} Weak ${livePct.toFixed(1)}%`);
                } else {
                    badgeText = i18n.pick(`${wZh} 基本持平 ${vSign}${livePct.toFixed(1)}%`, `${wEn} Flat ${vSign}${livePct.toFixed(1)}%`);
                }
                parts.push(`<span class="fx-trend-badge is-${this._escapeHtml(liveTrend)}">${this._escapeHtml(badgeText)}</span>`);
            }
            quoteEl.innerHTML = parts.join('');
        }

        if (periodsEl) {
            periodsEl.querySelectorAll('button[data-fx-period]').forEach((el) => {
                el.classList.toggle('active', el.dataset.fxPeriod === '1Y');
            });
        }
        if (rangeEl) rangeEl.textContent = '';
        if (statsEl) statsEl.replaceChildren();
        if (footEl) {
            footEl.textContent = i18n.pick(
                '数据源：新浪外汇日线收盘价 · 仅供参考，不构成投资建议',
                'Source: Sina Forex Daily Close · For informational use only'
            );
        }

        utils.renderSkeleton('fx-dialog-chart', 'chart');
        const opener = document.activeElement;
        dialog._openerEl = opener;
        dialog._openedByKeyboard = Boolean(
            opener && typeof opener.matches === 'function' && opener.matches(':focus-visible')
        );
        if (!dialog.open) dialog.showModal();
        if (window.lucide) lucide.createIcons();

        const cached = this._fxHistoryMap.get(pair);
        if (cached && Array.isArray(cached.dates) && cached.dates.length >= 2) {
            this._renderFXDialogChart();
            return;
        }

        try {
            const res = await api.getFXHistory(pair);
            if (reqSeq !== this._fxModalReqSeq || !dialog.open) return;

            if (!res || res.error || res._error || res._warming_up || !Array.isArray(res.dates) || res.dates.length < 2) {
                const msg = res?._warming_up
                    ? i18n.pick('数据预热中，请稍后重试', 'Warming up, please try again shortly')
                    : i18n.pick('暂无该品种历史走势数据', 'Historical FX data unavailable');
                utils.renderError('fx-dialog-chart', msg);
                return;
            }

            this._fxHistoryMap.set(pair, res);
            this._renderFXDialogChart();
        } catch (error) {
            if (reqSeq !== this._fxModalReqSeq || !dialog.open) return;
            console.error('加载外汇历史走势失败:', error);
            utils.renderError('fx-dialog-chart', i18n.pick('历史走势加载失败，请稍后重试', 'Failed to load FX history'));
        }
    }

    _sliceFXSeries(dates, values, period) {
        const len = Math.min(dates.length, values.length);
        if (len < 2) return { dates: [], values: [] };
        const endDate = dates[len - 1];
        const [ey, em, ed] = endDate.split('-').map(Number);

        let startIdx = 0;
        if (period === '1M' || period === '3M') {
            const days = period === '1M' ? 30 : 90;
            const d = new Date(Date.UTC(ey, em - 1, ed));
            d.setUTCDate(d.getUTCDate() - days);
            const cutoff = d.toISOString().slice(0, 10);
            const idx = dates.findIndex((dt) => dt >= cutoff);
            startIdx = idx >= 0 ? idx : Math.max(0, len - 2);
        } else if (period === 'YTD') {
            let prevYearLastIdx = -1;
            for (let i = len - 1; i >= 0; i -= 1) {
                if (Number(dates[i].slice(0, 4)) < ey) {
                    prevYearLastIdx = i;
                    break;
                }
            }
            if (prevYearLastIdx >= 0) {
                startIdx = prevYearLastIdx;
            } else {
                const firstCurrIdx = dates.findIndex((dt) => Number(dt.slice(0, 4)) === ey);
                startIdx = firstCurrIdx >= 0 ? firstCurrIdx : 0;
            }
        } else if (period === '1Y' || period === '3Y') {
            const years = period === '1Y' ? 1 : 3;
            const cutoff = `${ey - years}-${String(em).padStart(2, '0')}-${String(ed).padStart(2, '0')}`;
            const idx = dates.findIndex((dt) => dt >= cutoff);
            startIdx = idx >= 0 ? idx : 0;
        }

        if (len - startIdx < 2) startIdx = Math.max(0, len - 2);
        return {
            dates: dates.slice(startIdx, len),
            values: values.slice(startIdx, len)
        };
    }

    _renderFXDialogChart() {
        const pair = this._fxModalPair;
        const period = this._fxModalPeriod || '1Y';
        const data = this._fxHistoryMap?.get(pair);
        const chartEl = document.getElementById('fx-dialog-chart');
        const statsEl = document.getElementById('fx-dialog-stats');
        const rangeEl = document.getElementById('fx-dialog-range');
        if (!data || !chartEl) return;

        const sliced = this._sliceFXSeries(data.dates, data.values, period);
        const dates = sliced.dates;
        const vals = sliced.values;
        if (vals.length < 2) return;

        const decimals = Number(data.decimals ?? 4);
        const meta = this._getFXMeta(pair);
        const startVal = Number(vals[0]);
        const endVal = Number(vals[vals.length - 1]);
        const ratePct = startVal > 0 ? ((endVal - startVal) / startVal) * 100 : 0;
        const vsUsdPct = pair === 'DXY'
            ? ratePct
            : (endVal > 0 ? ((startVal / endVal) - 1) * 100 : 0);
        const trend = vsUsdPct >= 0.3 ? 'strong' : (vsUsdPct <= -0.3 ? 'weak' : 'flat');

        let highVal = -Infinity;
        let highDate = dates[0];
        let lowVal = Infinity;
        let lowDate = dates[0];
        let sum = 0;
        for (let i = 0; i < vals.length; i += 1) {
            const v = Number(vals[i]);
            sum += v;
            if (v > highVal) {
                highVal = v;
                highDate = dates[i];
            }
            if (v < lowVal) {
                lowVal = v;
                lowDate = dates[i];
            }
        }
        const avgVal = sum / vals.length;
        const posPct = highVal > lowVal ? Math.max(0, Math.min(100, ((endVal - lowVal) / (highVal - lowVal)) * 100)) : 50;

        if (rangeEl) rangeEl.textContent = `${dates[0]} ~ ${dates[dates.length - 1]}`;

        if (statsEl) {
            const rSign = ratePct > 0 ? '+' : '';
            const rCls = ratePct > 0 ? 'text-up' : ratePct < 0 ? 'text-down' : '';
            const vSign = vsUsdPct > 0 ? '+' : '';
            const ccyLabel = i18n.isEn() ? meta.ccyEn : meta.ccyZh;
            let strengthSub = '';
            if (trend === 'strong') {
                strengthSub = i18n.pick(`${ccyLabel}走强 ${vSign}${vsUsdPct.toFixed(1)}%`, `${ccyLabel} Strong ${vSign}${vsUsdPct.toFixed(1)}%`);
            } else if (trend === 'weak') {
                strengthSub = i18n.pick(`${ccyLabel}走弱 ${vsUsdPct.toFixed(1)}%`, `${ccyLabel} Weak ${vsUsdPct.toFixed(1)}%`);
            } else {
                strengthSub = i18n.pick(`基本持平 ${vSign}${vsUsdPct.toFixed(1)}%`, `Flat ${vSign}${vsUsdPct.toFixed(1)}%`);
            }

            statsEl.innerHTML = `
                <div class="fx-dialog-stat">
                    <span class="fx-stat-label">${i18n.pick('区间涨跌', 'Period Change')}</span>
                    <span class="fx-stat-val ${rCls}">${rSign}${ratePct.toFixed(2)}%</span>
                    <span class="fx-stat-sub">${this._escapeHtml(strengthSub)}</span>
                </div>
                <div class="fx-dialog-stat">
                    <span class="fx-stat-label">${i18n.pick('区间最高', 'Period High')}</span>
                    <span class="fx-stat-val">${highVal.toFixed(decimals)}</span>
                    <span class="fx-stat-sub font-mono">${highDate}</span>
                </div>
                <div class="fx-dialog-stat">
                    <span class="fx-stat-label">${i18n.pick('区间最低', 'Period Low')}</span>
                    <span class="fx-stat-val">${lowVal.toFixed(decimals)}</span>
                    <span class="fx-stat-sub font-mono">${lowDate}</span>
                </div>
                <div class="fx-dialog-stat">
                    <span class="fx-stat-label">${i18n.pick('区间分位', 'Range Position')}</span>
                    <span class="fx-stat-val">${Math.round(posPct)}%</span>
                    <div class="fx-pos-bar"><div class="fx-pos-fill" style="width:${posPct.toFixed(1)}%"></div></div>
                </div>
            `;
        }

        if (typeof echarts === 'undefined') return;
        const existing = echarts.getInstanceByDom(chartEl);
        if (existing) existing.dispose();
        chartEl.replaceChildren();

        const chart = echarts.init(chartEl);
        const span = highVal - lowVal;
        const pad = span > 0 ? span * 0.08 : (endVal * 0.01 || 0.01);
        const yMin = lowVal - pad;
        const yMax = highVal + pad;
        const isEn = i18n.isEn();
        const avgLabel = isEn ? 'Avg' : '均值';
        const ccyName = isEn ? meta.ccyEn : meta.ccyZh;
        const self = this;

        chart.setOption({
            animationDuration: 280,
            grid: {
                left: 8,
                right: 14,
                top: 20,
                bottom: 24,
                containLabel: true
            },
            tooltip: {
                trigger: 'axis',
                confine: true,
                backgroundColor: 'rgba(255, 255, 255, 0.96)',
                borderColor: '#e5e7eb',
                borderWidth: 1,
                textStyle: { color: '#171717', fontSize: 12 },
                extraCssText: 'box-shadow: 0 8px 20px rgba(0, 0, 0, 0.1); border-radius: 8px;',
                formatter: (params) => {
                    const p = Array.isArray(params) ? params[0] : params;
                    if (!p) return '';
                    const dt = p.axisValue;
                    const v = Number(p.value);
                    const chg = startVal > 0 ? ((v - startVal) / startVal) * 100 : 0;
                    const chgSign = chg > 0 ? '+' : '';
                    let html = `<div style="font-weight:600;margin-bottom:4px;font-family:var(--font-mono);">${self._escapeHtml(dt)}</div>`;
                    html += `<div style="display:flex;justify-content:space-between;gap:14px;"><span>${self._escapeHtml(pair)}</span><strong style="font-family:var(--font-mono);">${v.toFixed(decimals)}</strong></div>`;
                    html += `<div style="display:flex;justify-content:space-between;gap:14px;color:#525252;margin-top:2px;"><span>${isEn ? 'Since Start' : '较起点'}</span><span style="font-family:var(--font-mono);">${chgSign}${chg.toFixed(2)}%</span></div>`;
                    if (pair !== 'DXY' && v > 0) {
                        const rel = ((startVal / v) - 1) * 100;
                        const relSign = rel > 0 ? '+' : '';
                        html += `<div style="display:flex;justify-content:space-between;gap:14px;color:#525252;margin-top:2px;"><span>${self._escapeHtml(isEn ? `${ccyName} vs USD` : `${ccyName}相对美元`)}</span><span style="font-family:var(--font-mono);">${relSign}${rel.toFixed(2)}%</span></div>`;
                    }
                    return html;
                }
            },
            xAxis: {
                type: 'category',
                data: dates,
                boundaryGap: false,
                axisLine: { lineStyle: { color: '#e5e7eb' } },
                axisTick: { show: false },
                axisLabel: {
                    color: '#737373',
                    fontSize: 10.5,
                    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
                    formatter: (val) => (period === '1M' || period === '3M' ? val.slice(5) : val.slice(0, 7))
                }
            },
            yAxis: {
                type: 'value',
                min: yMin,
                max: yMax,
                splitNumber: 4,
                splitLine: { lineStyle: { color: '#f3f4f6', type: 'dashed' } },
                axisLabel: {
                    color: '#737373',
                    fontSize: 10.5,
                    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
                    formatter: (val) => Number(val).toFixed(decimals)
                }
            },
            series: [
                {
                    name: pair,
                    type: 'line',
                    data: vals,
                    showSymbol: false,
                    smooth: false,
                    lineStyle: { width: 2, color: '#2563eb' },
                    itemStyle: { color: '#2563eb' },
                    areaStyle: {
                        color: {
                            type: 'linear',
                            x: 0,
                            y: 0,
                            x2: 0,
                            y2: 1,
                            colorStops: [
                                { offset: 0, color: 'rgba(37, 99, 235, 0.16)' },
                                { offset: 1, color: 'rgba(37, 99, 235, 0.01)' }
                            ]
                        }
                    },
                    markLine: {
                        symbol: ['none', 'none'],
                        silent: true,
                        lineStyle: { color: '#94a3b8', type: 'dashed', width: 1 },
                        label: {
                            show: true,
                            position: 'insideEndTop',
                            color: '#64748b',
                            fontSize: 10,
                            formatter: `${avgLabel} ${avgVal.toFixed(decimals)}`
                        },
                        data: [{ yAxis: avgVal }]
                    }
                }
            ]
        });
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

    async loadUSBondYields() {
        try {
            const data = await api.getUSBondYields();
            this.renderUSBondYields(data);
        } catch (error) {
            console.error('加载美债数据失败:', error);
            utils.renderError('western-treasury', '美债数据加载失败');
        }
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
            if (summaryEl) summaryEl.replaceChildren();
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
            chartEl.replaceChildren();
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

}
