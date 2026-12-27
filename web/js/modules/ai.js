class AIMarketController {
    constructor() {
        this._lastData = null;
        this._layersComparison = null;
        this._compPeriod = '1y';
        this._selectedCompLayers = new Set(['L0', 'L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'QQQ']);
        this._layersHorizon = '1d';
        this._retryTimer = null;
        this._retryCount = 0;
        this._compRetryTimer = null;
        this._compRetryCount = 0;
        window.aiMarketController = this;
    }

    onLangChange() {
        if (this._lastData) {
            this.renderOverview(this._lastData);
        }
    }

    async loadData() {
        if (!this._lastData) {
            utils.renderSkeleton('ai-container', 'ai');
        }

        // 并行拉取历史走势数据（不阻塞首屏概览渲染）
        this.loadLayersComparison();

        try {
            const data = await api.getAIOverview();
            this.renderOverview(data);
        } catch (error) {
            console.error('加载 AI 产业链数据失败:', error);
            utils.renderError('ai-container', i18n.pick('AI 产业链看板数据加载失败', 'Failed to load AI supply chain data'));
        }
    }

    async loadLayersComparison() {
        if (!api || typeof api.getAILayersComparison !== 'function') return;
        try {
            const res = await api.getAILayersComparison();
            if (res && res._warming_up) {
                this._compRetryCount = (this._compRetryCount || 0) + 1;
                if (this._compRetryCount <= 10 && !this._compRetryTimer) {
                    this._compRetryTimer = setTimeout(() => {
                        this._compRetryTimer = null;
                        this.loadLayersComparison();
                    }, 4000);
                }
                return;
            }
            this._compRetryCount = 0;
            if (!res || res._error || res.error || !Array.isArray(res.layers) || res.layers.length === 0) {
                const chartEl = document.getElementById('ai-layers-comparison-chart');
                if (chartEl) {
                    chartEl.innerHTML = `<div class="loading error">${i18n.pick('层级历史走势暂不可用，请稍后刷新', 'Layer trend data temporarily unavailable')}</div>`;
                }
                return;
            }
            this._layersComparison = res;
            this.syncComparisonUI();
            if (this._lastData && Array.isArray(this._lastData.layers)) {
                this.renderLayerTiles(this._lastData.layers);
            }
        } catch (error) {
            console.error('加载 AI 层级走势对比失败:', error);
            const chartEl = document.getElementById('ai-layers-comparison-chart');
            if (chartEl) {
                chartEl.innerHTML = `<div class="loading error">${i18n.pick('层级历史走势加载失败', 'Failed to load layer trends')}</div>`;
            }
        }
    }

    syncComparisonUI() {
        if (!this._layersComparison || !Array.isArray(this._layersComparison.layers)) return;
        const dateBadge = document.getElementById('ai-comp-latest-date');
        if (dateBadge && this._layersComparison.latest_date) {
            dateBadge.textContent = i18n.pick(
                `最新收盘: ${this._layersComparison.latest_date}`,
                `Latest: ${this._layersComparison.latest_date}`
            );
            dateBadge.style.display = 'inline-block';
        }
        this.renderComparisonChips();
        this.updateComparisonChart();
    }

    getStartDateForPeriod(period, latestDateStr) {
        const refDate = latestDateStr ? new Date(latestDateStr) : new Date();
        const d = new Date(refDate.getTime());
        switch ((period || '1y').toLowerCase()) {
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
            default:
                d.setFullYear(d.getFullYear() - 1);
        }
        const year = d.getFullYear();
        const month = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
    }

    getLayerDisplayName(layer) {
        if (!layer) return '';
        return i18n.isEn() ? (layer.name_en || layer.code) : (layer.name || layer.code);
    }

    renderComparisonChips() {
        const container = document.getElementById('ai-comp-chips-container');
        if (!container || !this._layersComparison || !Array.isArray(this._layersComparison.layers)) return;

        const periodKey = (this._compPeriod || '1y').toUpperCase();
        const sortedItems = this._layersComparison.layers.slice().sort((a, b) => {
            const va = a.returns && a.returns[periodKey] != null ? a.returns[periodKey] : -Infinity;
            const vb = b.returns && b.returns[periodKey] != null ? b.returns[periodKey] : -Infinity;
            return vb - va;
        });

        container.innerHTML = sortedItems.map(item => {
            const isSelected = this._selectedCompLayers.has(item.code);
            const activeStyle = isSelected
                ? `background-color: ${item.color}; border-color: ${item.color}; color: #ffffff; font-weight: 600; box-shadow: 0 2px 6px ${item.color}45;`
                : `background-color: var(--bg-subtle, #f3f4f6); border-color: var(--border-light, #e5e7eb); color: var(--text-secondary, #4b5563);`;
            const dotStyle = isSelected
                ? 'background-color: #ffffff;'
                : `background-color: ${item.color};`;

            const retVal = item.returns ? item.returns[periodKey] : null;
            let retHtml = '';
            if (retVal != null) {
                const sign = retVal > 0 ? '+' : '';
                const retStr = `${sign}${Number(retVal).toFixed(2)}%`;
                const retColor = isSelected
                    ? 'color: #ffffff;'
                    : (retVal > 0 ? 'color: var(--color-up, #ef4444);' : (retVal < 0 ? 'color: var(--color-down, #22c55e);' : 'color: var(--text-tertiary);'));
                retHtml = `<span class="chip-return font-mono" style="margin-left: 4px; font-weight: 700; ${retColor}">${retStr}</span>`;
            }

            return `
                <button type="button" class="index-chip ${isSelected ? 'active' : ''}" data-code="${item.code}" style="${activeStyle}">
                    <span class="chip-color-dot" style="${dotStyle}"></span>
                    <span class="chip-name">${this.getLayerDisplayName(item)}</span>
                    ${retHtml}
                </button>
            `;
        }).join('');

        container.querySelectorAll('.index-chip').forEach(btn => {
            btn.onclick = () => {
                const code = btn.dataset.code;
                if (!code) return;
                if (this._selectedCompLayers.has(code)) {
                    if (this._selectedCompLayers.size <= 1) return;
                    this._selectedCompLayers.delete(code);
                } else {
                    this._selectedCompLayers.add(code);
                }
                this.renderComparisonChips();
                this.updateComparisonChart();
            };
        });
    }

    updateComparisonChart() {
        const chartEl = document.getElementById('ai-layers-comparison-chart');
        if (!chartEl || !this._layersComparison || !Array.isArray(this._layersComparison.layers)) return;

        const selectedItems = this._layersComparison.layers.filter(i => this._selectedCompLayers.has(i.code));
        if (selectedItems.length === 0) return;

        let globalLatestDate = '';
        selectedItems.forEach(item => {
            if (item.latest_date && item.latest_date > globalLatestDate) {
                globalLatestDate = item.latest_date;
            }
        });

        const startDate = this.getStartDateForPeriod(this._compPeriod, globalLatestDate);
        const dateSet = new Set();
        selectedItems.forEach(item => {
            (item.history || []).forEach(h => {
                if (h[0] >= startDate) {
                    dateSet.add(h[0]);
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
            const returns = unifiedDates.map(date => {
                if (dateToClose.has(date)) {
                    const c = dateToClose.get(date);
                    if (c != null && c > 0) lastClose = c;
                }
                if (basePrice && basePrice > 0 && lastClose != null && lastClose > 0) {
                    return Number((((lastClose - basePrice) / basePrice) * 100).toFixed(2));
                }
                return 0;
            });

            return {
                code: item.code,
                name: this.getLayerDisplayName(item),
                color: item.color,
                data: returns
            };
        });

        if (window.charts && typeof charts.createMultiIndexComparisonChart === 'function') {
            charts.createMultiIndexComparisonChart('ai-layers-comparison-chart', {
                dates: unifiedDates,
                series
            });
        }
    }

    bindComparisonEvents() {
        const pills = document.querySelectorAll('#ai-comp-period-pills .period-pill');
        pills.forEach(pill => {
            pill.onclick = () => {
                pills.forEach(p => p.classList.remove('active'));
                pill.classList.add('active');
                this._compPeriod = pill.dataset.period || '1y';
                this.renderComparisonChips();
                this.updateComparisonChart();
            };
        });

        const btnAll = document.getElementById('btn-ai-comp-all');
        if (btnAll) {
            btnAll.onclick = () => {
                if (this._layersComparison && Array.isArray(this._layersComparison.layers)) {
                    this._selectedCompLayers = new Set(this._layersComparison.layers.map(i => i.code));
                    this.renderComparisonChips();
                    this.updateComparisonChart();
                }
            };
        }
    }

    bindLayersPeriodEvents(layers) {
        const pills = document.querySelectorAll('#ai-layers-period-pills .period-pill');
        pills.forEach(pill => {
            pill.onclick = () => {
                const nextH = pill.dataset.horizon || '1d';
                if (nextH !== '1d' && !this._layersComparison) {
                    this.loadLayersComparison();
                }
                pills.forEach(p => p.classList.remove('active'));
                pill.classList.add('active');
                this._layersHorizon = nextH;
                this.renderLayerTiles(layers);
            };
        });
    }

    getLayerMeta(layerId) {
        const colors = {
            L0: '#10b981',
            L1: '#2563eb',
            L2: '#0ea5e9',
            L3: '#f59e0b',
            L4: '#6366f1',
            L5: '#a855f7',
            L6: '#ef4444',
            ALL: '#334155'
        };
        const titleZh = {
            L0: '能源电力',
            L1: '算力芯片',
            L2: '存储代工',
            L3: '服务器液冷',
            L4: '云计算巨头',
            L5: '软件Agent',
            L6: 'A股核心',
            ALL: '全部核心标的'
        };
        const titleEn = {
            L0: 'Power & Grid',
            L1: 'Compute & Silicon',
            L2: 'Memory & Foundry',
            L3: 'Servers & Cooling',
            L4: 'Cloud Hyperscalers',
            L5: 'Software & Agents',
            L6: 'China A-Share Core',
            ALL: 'All Core Tickers'
        };
        const descZh = {
            L0: 'GEV、CEG、VST、ETN — AI 数据中心电力与电网基建瓶颈',
            L1: 'NVDA、AMD、AVGO、ARM、MRVL 及半导体 ETF — 核心算力总风向标',
            L2: 'MU、TSM、ASML、ANET — HBM 存储、先进封装、光刻机与集群互联',
            L3: 'SMCI、VRT、DELL — 服务器整机与液冷电源基础设施',
            L4: 'MSFT、GOOGL、AMZN、META、ORCL — 全球云计算巨头',
            L5: 'PLTR、NOW、CRM — 企业级 AI 软件与 Agent 应用',
            L6: '寒武纪、海光、旭创、新易盛、工业富联、浪潮、胜宏、讯飞 — A股 AI 龙头',
            ALL: '覆盖 L0–L6 全产业链代表标的，点击查看多周期涨跌与估值明细'
        };
        const descEn = {
            L0: 'GEV, CEG, VST, ETN — data center power & grid infrastructure',
            L1: 'NVDA, AMD, AVGO, ARM, MRVL, SMH, SOXX — core compute leaders',
            L2: 'MU, TSM, ASML, ANET — HBM memory, foundry, lithography & networking',
            L3: 'SMCI, VRT, DELL — AI servers, liquid cooling & power racks',
            L4: 'MSFT, GOOGL, AMZN, META, ORCL — global cloud hyperscalers',
            L5: 'PLTR, NOW, CRM — enterprise AI software & agent platforms',
            L6: 'Cambricon, Hygon, Innolight, Eoptolink, Foxconn Ind., Inspur, Victory Giant, iFlytek',
            ALL: 'All 34 core tickers across L0–L6 with multi-horizon returns & valuations'
        };
        return {
            color: colors[layerId] || '#2563eb',
            title: i18n.isEn() ? (titleEn[layerId] || layerId) : (titleZh[layerId] || layerId),
            desc: i18n.isEn() ? (descEn[layerId] || '') : (descZh[layerId] || '')
        };
    }

    getHorizonLabel(horizon) {
        const h = (horizon || '1d').toLowerCase();
        return {
            '1d': i18n.pick('当日', '1D'),
            '5d': i18n.pick('5日', '5D'),
            '20d': i18n.pick('20日', '20D'),
            'ytd': i18n.pick('今年以来', 'YTD'),
            '1y': i18n.pick('近1年', '1Y')
        }[h] || h.toUpperCase();
    }

    getCleanStockName(item) {
        const cnNameEn = {
            '寒武纪': 'Cambricon', '海光信息': 'Hygon', '海光': 'Hygon',
            '中际旭创': 'Innolight', '旭创': 'Innolight', '新易盛': 'Eoptolink',
            '工业富联': 'Foxconn Ind.', '浪潮信息': 'Inspur', '浪潮': 'Inspur',
            '胜宏科技': 'Victory Giant', '胜宏': 'Victory Giant',
            '科大讯飞': 'iFlytek', '讯飞': 'iFlytek',
            '沪电股份': 'Wus Printed', '天孚通信': 'TFC Optical'
        };
        const cleanZh = (item.name || item.symbol || '')
            .replace('半导体ETF', 'SMH半导体')
            .replace('Constellation核电', 'Constellation')
            .replace('Vistra电力', 'Vistra')
            .replace('伊顿电气', '伊顿')
            .replace('迈威尔ASIC', '迈威尔')
            .replace('ARM架构', 'ARM')
            .replace('美光科技', '美光')
            .replace('超微电脑', '超微')
            .replace('维谛液冷电源', '维谛')
            .replace('戴尔AI服务器', '戴尔')
            .replace('甲骨文云', '甲骨文')
            .replace('胜宏科技', '胜宏');
        if (i18n.isEn()) {
            return cnNameEn[item.name] || cnNameEn[cleanZh] || item.symbol || cleanZh;
        }
        return cleanZh;
    }

    getLayerAvgForHorizon(layer, horizonKey) {
        if (!layer) return null;
        if (horizonKey === '1D') {
            return layer.avg_change != null ? Number(layer.avg_change) : null;
        }
        const layerAvgs = (this._layersComparison && this._layersComparison.layer_period_avg) || {};
        const lMap = layerAvgs[layer.layer_id];
        return lMap && lMap[horizonKey] != null ? Number(lMap[horizonKey]) : null;
    }

    getStockRetForHorizon(item, horizonKey) {
        if (!item) return null;
        if (horizonKey === '1D') {
            return item.change_pct != null ? Number(item.change_pct) : null;
        }
        const stockRets = (this._layersComparison && this._layersComparison.stock_returns) || {};
        const sMap = stockRets[item.symbol];
        return sMap && sMap[horizonKey] != null ? Number(sMap[horizonKey]) : null;
    }

    renderLayerTiles(layers) {
        const gridEl = document.getElementById('ai-layers-grid');
        if (!gridEl) return;

        if (!layers || layers.length === 0) {
            gridEl.innerHTML = `<div class="text-secondary" style="grid-column: 1 / -1; padding: 12px;">${i18n.pick('暂无产业链数据', 'No supply chain data')}</div>`;
            return;
        }

        const horizon = (this._layersHorizon || '1d').toLowerCase();
        const horizonKey = horizon.toUpperCase();
        const horizonLabel = this.getHorizonLabel(horizon);

        const tilesHtml = layers.map(layer => {
            const meta = this.getLayerMeta(layer.layer_id);
            const avgVal = this.getLayerAvgForHorizon(layer, horizonKey);
            const retCls = avgVal != null ? (avgVal > 0 ? 'is-up' : avgVal < 0 ? 'is-down' : '') : '';
            const retText = avgVal != null ? `${avgVal > 0 ? '+' : ''}${avgVal.toFixed(2)}%` : '--';
            const items = layer.items || [];
            const tickerPreview = items.slice(0, 4).map(it => this.getCleanStockName(it)).join(' · ');
            const countLabel = i18n.pick(`${items.length}只`, `${items.length}`);

            return `
                <button type="button" class="ai-layer-tile" data-layer-id="${layer.layer_id}" aria-label="${layer.layer_id} ${meta.title}">
                    <div class="ai-tile-top">
                        <span class="ai-tile-badge font-mono" style="background: ${meta.color}18; color: ${meta.color};">${layer.layer_id}</span>
                        <span class="ai-tile-meta">${countLabel}<i data-lucide="chevron-right" width="13"></i></span>
                    </div>
                    <div class="ai-tile-title">${meta.title}</div>
                    <div class="ai-tile-tickers">${tickerPreview || '--'}</div>
                    <div class="ai-tile-bottom">
                        <span class="ai-tile-ret font-mono ${retCls}">${retText}</span>
                        <span class="ai-tile-horizon">${horizonLabel}</span>
                    </div>
                </button>
            `;
        }).join('');

        // 第 8 张卡：全部 34 只核心标的汇总入口
        const allVals = layers
            .map(l => this.getLayerAvgForHorizon(l, horizonKey))
            .filter(v => v != null && !isNaN(v));
        const allAvg = allVals.length > 0 ? allVals.reduce((s, v) => s + v, 0) / allVals.length : null;
        const allCls = allAvg != null ? (allAvg > 0 ? 'is-up' : allAvg < 0 ? 'is-down' : '') : '';
        const allText = allAvg != null ? `${allAvg > 0 ? '+' : ''}${allAvg.toFixed(2)}%` : '--';
        const totalTickers = layers.reduce((acc, l) => acc + ((l.items && l.items.length) || 0), 0);
        const allMeta = this.getLayerMeta('ALL');

        const allTileHtml = `
            <button type="button" class="ai-layer-tile is-all-tile" data-layer-id="ALL" aria-label="${allMeta.title}">
                <div class="ai-tile-top">
                    <span class="ai-tile-badge font-mono" style="background: rgba(51, 65, 85, 0.12); color: var(--text-primary);">ALL</span>
                    <span class="ai-tile-meta">${i18n.pick(`${totalTickers}只`, `${totalTickers}`)}<i data-lucide="chevron-right" width="13"></i></span>
                </div>
                <div class="ai-tile-title">${allMeta.title}</div>
                <div class="ai-tile-tickers">${i18n.pick('查看 7 层完整明细表', 'View all 7 layers table')}</div>
                <div class="ai-tile-bottom">
                    <span class="ai-tile-ret font-mono ${allCls}">${allText}</span>
                    <span class="ai-tile-horizon">${i18n.pick(`${horizonLabel}均值`, `${horizonLabel} Avg`)}</span>
                </div>
            </button>
        `;

        gridEl.innerHTML = tilesHtml + allTileHtml;
        gridEl.querySelectorAll('.ai-layer-tile').forEach(btn => {
            btn.onclick = () => {
                const lid = btn.dataset.layerId;
                if (lid) this.openLayerModal(lid);
            };
        });

        if (window.lucide) {
            lucide.createIcons();
        }
    }

    openLayerModal(layerId) {
        const dialog = document.getElementById('ai-layer-dialog');
        if (!dialog || !this._lastData || !Array.isArray(this._lastData.layers)) return;

        const layers = this._lastData.layers;
        const isAll = layerId === 'ALL';
        const targetLayers = isAll ? layers : layers.filter(l => l.layer_id === layerId);
        if (targetLayers.length === 0) return;

        const meta = this.getLayerMeta(layerId);
        const totalCount = targetLayers.reduce((acc, l) => acc + ((l.items && l.items.length) || 0), 0);
        const activeHorizon = (this._layersHorizon || '1d').toLowerCase();
        const activeKey = activeHorizon.toUpperCase();

        const badgeEl = document.getElementById('ai-layer-dialog-badge');
        const titleEl = document.getElementById('ai-layer-dialog-title');
        const countEl = document.getElementById('ai-layer-dialog-count');
        const descEl = document.getElementById('ai-layer-dialog-desc');
        const summaryEl = document.getElementById('ai-layer-dialog-summary');
        const bodyEl = document.getElementById('ai-layer-dialog-body');
        const closeBtn = document.getElementById('ai-layer-dialog-close-btn');

        if (badgeEl) {
            badgeEl.textContent = isAll ? 'L0–L6' : layerId;
            badgeEl.style.background = meta.color;
        }
        if (titleEl) titleEl.textContent = meta.title;
        if (countEl) countEl.textContent = i18n.pick(`${totalCount} 只标的`, `${totalCount} Tickers`);
        if (descEl) descEl.textContent = meta.desc;
        if (closeBtn) {
            const closeLbl = i18n.pick('关闭', 'Close');
            closeBtn.setAttribute('aria-label', closeLbl);
            closeBtn.setAttribute('title', closeLbl);
        }

        const horizons = ['1D', '5D', '20D', 'YTD', '1Y'];
        if (summaryEl) {
            summaryEl.innerHTML = horizons.map(hKey => {
                const vals = targetLayers
                    .map(l => this.getLayerAvgForHorizon(l, hKey))
                    .filter(v => v != null && !isNaN(v));
                const avg = vals.length > 0 ? vals.reduce((s, v) => s + v, 0) / vals.length : null;
                const cls = avg != null ? (avg > 0 ? 'is-up' : avg < 0 ? 'is-down' : '') : '';
                const text = avg != null ? `${avg > 0 ? '+' : ''}${avg.toFixed(2)}%` : '--';
                return `
                    <span class="ai-dialog-stat-pill ${hKey === activeKey ? 'is-active' : ''}">
                        <span>${this.getHorizonLabel(hKey)}</span>
                        <strong class="${cls}">${text}</strong>
                    </span>
                `;
            }).join('');
        }

        const fmtRetCell = (val, hKey) => {
            const cls = hKey === activeKey ? 'col-active-horizon ' : '';
            if (val == null || isNaN(val)) {
                return `<td class="${cls}val-flat font-mono">--</td>`;
            }
            const sign = val > 0 ? '+' : '';
            const vCls = val > 0 ? 'val-up' : val < 0 ? 'val-down' : 'val-flat';
            return `<td class="${cls}${vCls} font-mono">${sign}${Number(val).toFixed(2)}%</td>`;
        };

        const renderStockRow = (item) => {
            const isCnStock = /^\d{6}$/.test(item.symbol || '');
            const cleanName = this.getCleanStockName(item);
            const priceStr = item.price != null ? (isCnStock ? `¥${item.price.toFixed(2)}` : `$${item.price.toFixed(2)}`) : '--';
            const peText = item.pe != null && item.pe > 0
                ? `${item.pe.toFixed(1)}x${item.pe_ntm != null ? ` / ${item.pe_ntm.toFixed(1)}x` : ''}`
                : (item.pe_ntm != null ? `-- / ${item.pe_ntm.toFixed(1)}x` : '--');
            const mcapStr = item.market_cap != null && item.market_cap > 0
                ? (item.market_cap >= 10000
                    ? (isCnStock ? (i18n.isEn() ? `¥${(item.market_cap / 10000).toFixed(2)}T` : `${(item.market_cap / 10000).toFixed(2)}万亿`) : `$${(item.market_cap / 10000).toFixed(2)}T`)
                    : (isCnStock ? (i18n.isEn() ? `¥${Math.round(item.market_cap * 0.1)}B` : `${Math.round(item.market_cap)}亿`) : `$${Math.round(item.market_cap)}B`))
                : '--';

            return `
                <tr>
                    <td>
                        <div class="ai-stock-cell">
                            <span class="ai-stock-cell-name">${cleanName}</span>
                            <span class="ai-stock-cell-sym">${item.symbol}</span>
                        </div>
                    </td>
                    <td class="font-mono">${priceStr}</td>
                    ${horizons.map(hKey => fmtRetCell(this.getStockRetForHorizon(item, hKey), hKey)).join('')}
                    <td class="font-mono">${peText}</td>
                    <td class="font-mono">${mcapStr}</td>
                </tr>
            `;
        };

        const rowsHtml = targetLayers.map(layer => {
            const items = layer.items || [];
            const groupHeader = isAll ? (() => {
                const lm = this.getLayerMeta(layer.layer_id);
                return `<tr class="ai-layer-group-row"><td colspan="9"><span style="color: ${lm.color}; font-family: var(--font-mono); margin-right: 6px;">${layer.layer_id}</span>${lm.title} · ${i18n.pick(`${items.length} 只`, `${items.length}`)}</td></tr>`;
            })() : '';
            return groupHeader + items.map(renderStockRow).join('');
        }).join('');

        if (bodyEl) {
            bodyEl.innerHTML = `
                <table class="ai-layer-table">
                    <thead>
                        <tr>
                            <th>${i18n.pick('标的', 'Ticker')}</th>
                            <th>${i18n.pick('最新价', 'Price')}</th>
                            ${horizons.map(hKey => `<th class="${hKey === activeKey ? 'col-active-horizon' : ''}">${this.getHorizonLabel(hKey)}</th>`).join('')}
                            <th>${i18n.pick('PE (TTM/NTM)', 'PE (TTM/NTM)')}</th>
                            <th>${i18n.pick('市值', 'MCap')}</th>
                        </tr>
                    </thead>
                    <tbody>${rowsHtml}</tbody>
                </table>
            `;
        }

        if (!dialog._backdropBound) {
            dialog.addEventListener('click', (e) => {
                if (e.target === dialog) dialog.close();
            });
            dialog._backdropBound = true;
        }

        if (typeof dialog.showModal === 'function') {
            if (!dialog.open) dialog.showModal();
        } else {
            dialog.setAttribute('open', '');
        }
        if (window.lucide) lucide.createIcons();
    }

    renderOverview(data) {
        const container = document.getElementById('ai-container');
        if (!container) return;

        if (data._warming_up) {
            utils.renderWarmingUp('ai-container');
            this._retryCount = (this._retryCount || 0) + 1;
            if (this._retryCount <= 12 && !this._retryTimer) {
                this._retryTimer = setTimeout(() => {
                    this._retryTimer = null;
                    this.loadData();
                }, 5000);
            }
            return;
        }
        this._retryCount = 0;
        this._lastData = data;

        if (data.error || data._error) {
            utils.renderError('ai-container', data.error || data.message || i18n.pick('AI 产业数据加载失败', 'Failed to load AI data'));
            return;
        }

        const cycleScore = (data.cycle_score !== undefined && data.cycle_score !== null)
            ? data.cycle_score
            : ((data.heat_score !== undefined && data.heat_score !== null) ? data.heat_score : 50);
        const {
            trend_str, risk_level, risk_class, cycle_phase, cycle_status, cycle_desc,
            bubble_meter, layers
        } = data;

        const rawScore = Number(cycleScore);
        const clampedScore = Math.max(0, Math.min(100, isNaN(rawScore) ? 50 : rawScore));

        const isGreenUp = typeof APP_CONFIG !== 'undefined' && APP_CONFIG.colorMode === 'green-up-red-down';
        const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
        const neutralColor = isDark ? '#facc15' : '#ca8a04';

        let activeColor = neutralColor;
        let shortStageLabel = i18n.pick('中性期', 'Neutral');

        if (isGreenUp) {
            if (clampedScore < 25) { activeColor = '#dc2626'; shortStageLabel = i18n.pick('降温', 'Cool'); }
            else if (clampedScore < 45) { activeColor = '#ef4444'; shortStageLabel = i18n.pick('偏弱', 'Soft'); }
            else if (clampedScore <= 55) { activeColor = neutralColor; shortStageLabel = i18n.pick('震荡', 'Neutral'); }
            else if (clampedScore <= 75) { activeColor = '#22c55e'; shortStageLabel = i18n.pick('走强', 'Strong'); }
            else { activeColor = '#16a34a'; shortStageLabel = i18n.pick('过热', 'Hot'); }
        } else {
            if (clampedScore < 25) { activeColor = '#16a34a'; shortStageLabel = i18n.pick('降温', 'Cool'); }
            else if (clampedScore < 45) { activeColor = '#22c55e'; shortStageLabel = i18n.pick('偏弱', 'Soft'); }
            else if (clampedScore <= 55) { activeColor = neutralColor; shortStageLabel = i18n.pick('震荡', 'Neutral'); }
            else if (clampedScore <= 75) { activeColor = '#ea580c'; shortStageLabel = i18n.pick('走强', 'Strong'); }
            else { activeColor = '#dc2626'; shortStageLabel = i18n.pick('过热', 'Hot'); }
        }

        const phaseEnMap = {
            active: 'Short-Term Rally',
            neutral: 'Consolidation / Range',
            warning: 'Divergent / Elevated',
            cooling: 'Short-Term Pullback'
        };
        const trendTag = i18n.isEn()
            ? (cycle_status === 'warning' ? 'Divergent' : cycle_status === 'cooling' ? '↓ Pullback' : cycle_status === 'active' ? '↑ Rally' : '→ Range')
            : (trend_str || '→ 震荡');
        const riskTag = i18n.isEn()
            ? (cycle_status === 'warning' || cycle_status === 'cooling' ? 'Elevated' : cycle_status === 'active' ? 'Low' : 'Moderate')
            : (risk_level || '中等');
        const displayPhase = i18n.isEn()
            ? (phaseEnMap[cycle_status] || 'Consolidation / Range')
            : (cycle_phase || '短线震荡整固');
        const riskCls = risk_class || '';
        const riskClassAttr = (riskCls === 'high' || cycle_status === 'warning' || cycle_status === 'cooling')
            ? 'style="color: var(--color-danger); border-color: rgba(239, 68, 68, 0.3); background: rgba(239, 68, 68, 0.1);"'
            : '';

        const conciseFocus = i18n.isEn()
            ? 'Short-term 1D reading. Check the multi-horizon layer trend chart below for true capital rotation.'
            : String(cycle_desc || '产业链各层涨跌互现，结合下方多周期走势图观察真实资金轮动方向。')
                .replace(/★+☆*/g, '')
                .replace(/机会聚焦：/g, '关注: ')
                .replace(/风险警示：/g, '注意: ')
                .replace(/\|/g, '·')
                .trim();

        const renderThermoRow = (country, bm) => {
            const riskNum = Number(bm.bubble_risk) || 0;
            const riskVal = typeof bm.bubble_risk === 'number' ? bm.bubble_risk.toFixed(1) : (bm.bubble_risk || 0);
            let dotColor = '#ca8a04';
            let badgeClass = 'neutral';
            let statusText = '中性平衡';

            if (isGreenUp) {
                if (riskNum < 25) { dotColor = '#dc2626'; badgeClass = 'warning'; statusText = '健康扩张'; }
                else if (riskNum < 45) { dotColor = '#ef4444'; badgeClass = 'cool-light'; statusText = '相对平稳'; }
                else if (riskNum <= 55) { dotColor = '#ca8a04'; badgeClass = 'neutral'; statusText = '中性平衡'; }
                else if (riskNum <= 75) { dotColor = '#22c55e'; badgeClass = 'elevated'; statusText = '估值偏高'; }
                else { dotColor = '#16a34a'; badgeClass = 'healthy'; statusText = '偏热预警'; }
            } else {
                if (riskNum < 25) { dotColor = '#16a34a'; badgeClass = 'healthy'; statusText = '健康扩张'; }
                else if (riskNum < 45) { dotColor = '#22c55e'; badgeClass = 'cool-light'; statusText = '相对平稳'; }
                else if (riskNum <= 55) { dotColor = '#ca8a04'; badgeClass = 'neutral'; statusText = '中性平衡'; }
                else if (riskNum <= 75) { dotColor = '#ea580c'; badgeClass = 'elevated'; statusText = '估值偏高'; }
                else { dotColor = '#dc2626'; badgeClass = 'warning'; statusText = '偏热预警'; }
            }

            if (bm.status_text) statusText = bm.status_text;
            if (i18n.isEn()) {
                const stMap = {
                    '健康扩张': 'Healthy',
                    '相对平稳': 'Mild',
                    '中性平衡': 'Neutral',
                    '估值偏高': 'Elevated',
                    '泡沫预警': 'Warning',
                    '偏热预警': 'Warning'
                };
                statusText = stMap[statusText] || (riskNum < 25 ? 'Healthy' : riskNum < 45 ? 'Mild' : riskNum <= 55 ? 'Neutral' : riskNum <= 75 ? 'Elevated' : 'Warning');
            }

            const ntmPart = bm.pe_ntm != null ? ` · NTM <strong>${bm.pe_ntm}x</strong>` : '';
            const peStr = bm.pe_ratio
                ? `PE: TTM <strong>${bm.pe_ratio}x</strong>${ntmPart} (${i18n.pick('标杆', 'Bench')} ${bm.pe_benchmark || '--'}x)`
                : `${i18n.pick('估值分:', 'Score:')} <strong>${bm.value_score}</strong>`;
            const clampedRisk = Math.max(0, Math.min(100, riskNum));

            return `
                <div class="svg-thermo-row" style="background: var(--bg-secondary, #f8fafc); border: 1px solid var(--border-light); border-radius: 6px; padding: 7px 10px; margin-bottom: 5px;">
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 3px; flex-wrap: wrap; gap: 4px;">
                        <span style="font-size: 11.5px; font-weight: 700; color: var(--text-primary);">${country} AI</span>
                        <span class="svg-thermo-badge ${badgeClass}">
                            <span style="width: 5px; height: 5px; border-radius: 50%; background: ${dotColor}; display: inline-block;"></span>
                            ${statusText}
                        </span>
                    </div>
                    <div style="display: flex; justify-content: space-between; align-items: center; font-size: 10.5px; color: var(--text-secondary); margin-bottom: 4px;">
                        <span>${peStr}</span>
                        <span>${i18n.pick('估值热度:', 'Valuation Heat:')} <strong style="font-family: var(--font-mono); font-weight: 700; color: ${dotColor};">${riskVal} / 100</strong></span>
                    </div>
                    <div class="thermo-bar-wrapper">
                        <div class="thermo-bar-tick" style="left: 25%;"></div>
                        <div class="thermo-bar-tick" style="left: 50%;"></div>
                        <div class="thermo-bar-tick" style="left: 75%;"></div>
                        <div class="thermo-bar-cursor" style="left: ${clampedRisk}%;"></div>
                    </div>
                    <div class="thermo-scale-labels">
                        <span style="position: absolute; left: 0;" class="thermo-lbl color-cooling ${riskNum < 25 ? 'active' : ''}">${i18n.pick('0 低位', '0 Low')}</span>
                        <span style="position: absolute; left: 25%; transform: translateX(-50%); white-space: nowrap;" class="thermo-lbl color-cool-light ${riskNum >= 25 && riskNum < 45 ? 'active' : ''}">${i18n.pick('25 平稳', '25 Mild')}</span>
                        <span style="position: absolute; left: 50%; transform: translateX(-50%); white-space: nowrap;" class="thermo-lbl color-neutral ${riskNum >= 45 && riskNum <= 55 ? 'active' : ''}">${i18n.pick('50 中性', '50 Neutral')}</span>
                        <span style="position: absolute; left: 75%; transform: translateX(-50%); white-space: nowrap;" class="thermo-lbl color-active ${riskNum > 55 && riskNum <= 75 ? 'active' : ''}">${i18n.pick('75 偏高', '75 High')}</span>
                        <span style="position: absolute; right: 0;" class="thermo-lbl color-warning ${riskNum > 75 ? 'active' : ''}">${i18n.pick('100 过热', '100 Peak')}</span>
                    </div>
                </div>
            `;
        };

        const capex = data.hyperscaler_capex;
        const totalLayers = layers ? layers.length : 7;
        const totalTickers = (layers && layers.length > 0)
            ? layers.reduce((acc, l) => acc + (l.items ? l.items.length : 0), 0)
            : 34;

        const usSessionNote = i18n.isEn()
            ? `US ${data.us_market_status === '盘中交易' || data.us_market_status === '盘中' ? 'Live' : 'Close'}${data.us_trade_date ? ' ' + data.us_trade_date : ''}`
            : (data.us_session_label || `美股: ${data.us_trade_date ? data.us_trade_date + ' ' : ''}${data.us_market_status || '昨收'}`);
        const cnSessionNote = i18n.isEn()
            ? `CN ${data.cn_market_status === '盘中' ? 'Live' : 'Close'}${data.cn_trade_date ? ' ' + data.cn_trade_date : ''}`
            : (data.cn_session_label || `A股: ${data.cn_trade_date ? data.cn_trade_date + ' ' : ''}${data.cn_market_status || '已收盘'}`);
        const updateSummary = i18n.pick(
            `更新于 ${data.update_time ? data.update_time.slice(11, 16) : '--:--'} · ${data.market_statuses_summary || '中美异步合成'}`,
            `Updated ${data.update_time ? data.update_time.slice(11, 16) : '--:--'} · US/CN Composite`
        );

        const html = `
            <!-- 1. AI 市场交易动能 -->
            <div id="sec-ai-momentum" class="market-section anchor-section" tabindex="-1">
                <div class="section-head">
                    <div class="section-head-title">
                        <h3 class="subsection-title">${i18n.pick('AI 市场交易动能', 'AI Market Momentum')}</h3>
                        <span class="comparison-date-badge">${i18n.pick('1D 短线行情', '1D Session')}</span>
                    </div>
                    <span class="ai-update-tag" style="font-size: 11px; font-weight: 500; color: var(--text-secondary); display: inline-flex; align-items: center; gap: 4px;">
                        <span class="beacon-dot up" style="width: 6px; height: 6px; display: inline-block;"></span>
                        ${updateSummary}
                    </span>
                </div>

                <div class="card hero ai-hero-card">
                    <div class="ai-header-grid">
                        <div class="ai-score-box">
                            <div class="ai-score-header">
                                <div class="ai-badge-label" style="display: flex; align-items: center; margin-bottom: 0;">
                                    <span>${i18n.isEn() ? 'AI Market Momentum' : (data.model_title || 'AI Market Momentum（市场交易动能）')}</span>
                                    <button type="button" class="info-btn" id="info-ai-score" title="${i18n.pick('算法说明', 'Model Notes')}" style="margin-left: 6px;"><i data-lucide="help-circle" width="14"></i></button>
                                </div>
                                <span class="ai-model-pill">${i18n.isEn() ? '7-Factor Momentum' : (data.model_subtitle || '七因子动能模型')}</span>
                            </div>

                            <div class="ai-score-main-row">
                                <div class="ai-score-num-group">
                                    <span class="ai-score-num" style="color: ${activeColor};">${cycleScore}</span>
                                    <span class="ai-score-max">/ 100</span>
                                </div>
                                <div class="ai-score-status-group">
                                    <span class="ai-trend-tag">${trendTag}</span>
                                    <span class="ai-risk-tag" ${riskClassAttr}>${i18n.pick('波动:', 'Risk:')} ${riskTag}</span>
                                    ${data.momentum_1d_pct != null ? `
                                        <span class="ai-momentum-tag" title="${i18n.pick('七层产业链市值加权即时综合动能', 'Market-cap weighted 7-layer momentum')}" style="font-size: 11px; padding: 2px 7px; border-radius: 4px; font-weight: 600; ${data.momentum_1d_pct > 0 ? 'background: var(--color-up-light, rgba(239, 68, 68, 0.12)); color: var(--color-up-dark, #dc2626);' : (data.momentum_1d_pct < 0 ? 'background: var(--color-down-light, rgba(34, 197, 94, 0.12)); color: var(--color-down-dark, #16a34a);' : 'background: rgba(0,0,0,0.05); color: var(--text-secondary);')}">
                                            ${i18n.pick('加权动能:', 'Weighted:')} ${data.momentum_1d_pct > 0 ? '+' : ''}${data.momentum_1d_pct.toFixed(2)}%
                                        </span>
                                    ` : ''}
                                </div>
                            </div>

                            <div class="ai-spectrum-wrapper">
                                <div class="ai-spectrum-track">
                                    <div class="ai-spectrum-pin" style="left: ${clampedScore}%;">
                                        <div class="ai-spectrum-dot"></div>
                                    </div>
                                </div>
                                <div class="ai-spectrum-labels">
                                    <span class="spectrum-lbl color-cooling ${clampedScore < 25 ? 'active' : ''}">${i18n.pick('降温 0~25', 'Cool 0–25')}</span>
                                    <span class="spectrum-lbl color-cool-light ${clampedScore >= 25 && clampedScore < 45 ? 'active' : ''}">${i18n.pick('偏弱 25~45', 'Soft 25–45')}</span>
                                    <span class="spectrum-lbl color-neutral ${clampedScore >= 45 && clampedScore <= 55 ? 'active' : ''}">${i18n.pick('中性 45~55', 'Neutral 45–55')}</span>
                                    <span class="spectrum-lbl color-active ${clampedScore > 55 && clampedScore <= 75 ? 'active' : ''}">${i18n.pick('走强 55~75', 'Strong 55–75')}</span>
                                    <span class="spectrum-lbl color-warning ${clampedScore > 75 ? 'active' : ''}">${i18n.pick('过热 75~100', 'Hot 75–100')}</span>
                                </div>
                            </div>

                            <div class="ai-score-footer" style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 4px;">
                                <span class="ai-footer-note">
                                    ${usSessionNote}: <strong style="color: ${data.us_momentum_1d_pct > 0 ? 'var(--color-up, #ef4444)' : (data.us_momentum_1d_pct < 0 ? 'var(--color-down, #22c55e)' : 'inherit')};">${data.us_momentum_1d_pct > 0 ? '+' : ''}${data.us_momentum_1d_pct}%</strong>
                                    <span style="opacity: 0.5; margin: 0 4px;">·</span>
                                    ${cnSessionNote}: <strong style="color: ${data.cn_momentum_1d_pct > 0 ? 'var(--color-up, #ef4444)' : (data.cn_momentum_1d_pct < 0 ? 'var(--color-down, #22c55e)' : 'inherit')};">${data.cn_momentum_1d_pct > 0 ? '+' : ''}${data.cn_momentum_1d_pct}%</strong>
                                </span>
                                ${data.us_ai_pe ? `<span class="ai-footer-pe">${i18n.pick('美股 AI PE:', 'US AI PE:')} TTM <strong>${data.us_ai_pe}x</strong>${data.us_ai_pe_ntm != null ? ` · NTM <strong>${data.us_ai_pe_ntm}x</strong>` : ''}</span>` : ''}
                            </div>
                        </div>

                        <div class="ai-cycle-box">
                            <div class="ai-badge-label" style="display: flex; align-items: center; justify-content: space-between;">
                                <span>${i18n.pick('短线交易状态 (1D)', 'Session Regime (1D)')}</span>
                                <span class="ai-stage-pill status-${cycle_status}">${shortStageLabel}</span>
                            </div>
                            <div class="ai-stage-title status-${cycle_status}">${displayPhase}</div>
                            <div class="ai-stage-stepper">
                                <div class="stage-step step-cooling ${cycle_status === 'cooling' ? 'active' : ''}">
                                    <span class="step-dot"></span>${i18n.pick('降温', 'Cool')}
                                </div>
                                <div class="stage-step step-neutral ${cycle_status === 'neutral' ? 'active' : ''}">
                                    <span class="step-dot"></span>${i18n.pick('整固', 'Range')}
                                </div>
                                <div class="stage-step step-active ${cycle_status === 'active' ? 'active' : ''}">
                                    <span class="step-dot"></span>${i18n.pick('走强', 'Rally')}
                                </div>
                                <div class="stage-step step-warning ${cycle_status === 'warning' ? 'active' : ''}">
                                    <span class="step-dot"></span>${i18n.pick('分歧', 'Div.')}
                                </div>
                            </div>
                            <div class="ai-stage-focus status-${cycle_status}">${conciseFocus}</div>
                        </div>
                    </div>
                </div>
            </div>

            <!-- 2. AI 产业链 7 层全景拆解 (紧凑网格 + 点击弹窗看明细表) -->
            <div id="sec-ai-layers" class="market-section anchor-section" tabindex="-1">
                <div class="section-head">
                    <div class="section-head-title">
                        <h3 class="subsection-title">${i18n.pick('AI 产业链 7 层全景拆解', '7-Layer AI Supply Chain Breakdown')}</h3>
                        <span class="comparison-date-badge">${i18n.pick(`${totalLayers} 大层级 · ${totalTickers} 只核心标的`, `${totalLayers} Layers · ${totalTickers} Core Tickers`)}</span>
                        <button type="button" class="info-btn" id="info-ai-layers" title="${i18n.pick('拆解说明', 'Layer Guide')}"><i data-lucide="help-circle" width="14"></i></button>
                    </div>
                    <div class="period-pills" id="ai-layers-period-pills">
                        <button type="button" class="period-pill ${this._layersHorizon === '1d' ? 'active' : ''}" data-horizon="1d">${i18n.pick('当日', '1D')}</button>
                        <button type="button" class="period-pill ${this._layersHorizon === '5d' ? 'active' : ''}" data-horizon="5d">${i18n.pick('5日', '5D')}</button>
                        <button type="button" class="period-pill ${this._layersHorizon === '20d' ? 'active' : ''}" data-horizon="20d">${i18n.pick('20日', '20D')}</button>
                        <button type="button" class="period-pill ${this._layersHorizon === 'ytd' ? 'active' : ''}" data-horizon="ytd">${i18n.pick('今年以来', 'YTD')}</button>
                        <button type="button" class="period-pill ${this._layersHorizon === '1y' ? 'active' : ''}" data-horizon="1y">${i18n.pick('近1年', '1Y')}</button>
                    </div>
                </div>
                <div id="ai-layers-grid" class="ai-layer-tiles-grid"></div>
            </div>

            <!-- 3. AI 产业链各层走势对比 (真实历史日线曲线) -->
            <div id="sec-ai-comparison" class="market-section anchor-section" tabindex="-1">
                <div class="section-head">
                    <div class="comparison-header-info">
                        <h3 class="subsection-title" style="margin: 0;">${i18n.pick('AI 产业链各层走势对比', 'AI Layer Performance Comparison')}</h3>
                        <span class="comparison-date-badge" id="ai-comp-latest-date" style="display:none;"></span>
                        <button type="button" class="info-btn" id="info-ai-comparison" title="${i18n.pick('对比说明', 'Comparison Notes')}"><i data-lucide="help-circle" width="14"></i></button>
                    </div>
                    <div class="period-pills" id="ai-comp-period-pills">
                        <button type="button" class="period-pill ${this._compPeriod === '1m' ? 'active' : ''}" data-period="1m">${i18n.pick('近1月', '1M')}</button>
                        <button type="button" class="period-pill ${this._compPeriod === '3m' ? 'active' : ''}" data-period="3m">${i18n.pick('近3月', '3M')}</button>
                        <button type="button" class="period-pill ${this._compPeriod === '6m' ? 'active' : ''}" data-period="6m">${i18n.pick('近半年', '6M')}</button>
                        <button type="button" class="period-pill ${this._compPeriod === 'ytd' ? 'active' : ''}" data-period="ytd">${i18n.pick('今年以来', 'YTD')}</button>
                        <button type="button" class="period-pill ${this._compPeriod === '1y' ? 'active' : ''}" data-period="1y">${i18n.pick('近1年', '1Y')}</button>
                    </div>
                </div>
                <div class="card comparison-card" style="width: 100%;">
                    <div class="index-chips-wrap">
                        <div class="index-chips-toolbar">
                            <span class="index-chips-label">${i18n.pick('对比层级:', 'Layers:')}</span>
                            <div class="index-chips-actions">
                                <button type="button" class="chip-action-btn" id="btn-ai-comp-all">${i18n.pick('全选', 'All')}</button>
                            </div>
                        </div>
                        <div class="index-chips-list" id="ai-comp-chips-container">
                            <span class="text-secondary" style="font-size: 12px;">${i18n.pick('正在加载历史走势...', 'Loading layer trends...')}</span>
                        </div>
                    </div>
                    <div id="ai-layers-comparison-chart" style="width: 100%; height: 420px;">
                        <div class="loading">${i18n.pick('加载中...', 'Loading...')}</div>
                    </div>
                </div>
            </div>

            <!-- 3. 产业估值与资本开支 (精简为 2 张客观数据卡) -->
            <div id="sec-ai-valuation" class="market-section anchor-section" tabindex="-1">
                <div class="section-head">
                    <div class="section-head-title">
                        <h3 class="subsection-title">${i18n.pick('产业估值与资本开支', 'Valuation & Hyperscaler CapEx')}</h3>
                    </div>
                </div>
                <div class="ai-grid-row">
                    <div class="card ai-card-module">
                        <div class="card-header" style="margin-bottom: 4px;">
                            <div class="card-title"><i data-lucide="thermometer" width="16" style="vertical-align: middle;"></i> ${i18n.pick('AI 估值与折现温度计', 'AI Valuation & Discount Meter')}</div>
                            <button type="button" class="info-btn" id="info-ai-bubble" title="${i18n.pick('温度计说明', 'Valuation Notes')}"><i data-lucide="help-circle" width="14"></i></button>
                        </div>
                        <div class="card-body" style="padding: 2px 6px 4px 6px; justify-content: space-between;">
                            ${bubble_meter ? `
                                <div class="svg-thermo-container" style="gap: 2px;">
                                    ${renderThermoRow(i18n.pick('美国', 'US'), bubble_meter.us || {})}
                                    ${renderThermoRow(i18n.pick('中国', 'China'), bubble_meter.cn || {})}
                                </div>
                                <div style="font-size: 10px; color: var(--text-tertiary); background: rgba(0,0,0,0.02); padding: 4px 8px; border-radius: 4px; text-align: center; border: 1px dashed var(--border-light); margin-top: 2px;">
                                    ${i18n.pick(`折现锚定：10Y 美债收益率 ${data.us_10y_yield || 4.25}% · 动态折现中枢`, `Discount Anchor: 10Y Treasury Yield ${data.us_10y_yield || 4.25}%`)}
                                </div>
                            ` : `<div class="text-secondary">${i18n.pick('暂无估值数据', 'No valuation data')}</div>`}
                        </div>
                    </div>

                    ${capex ? (() => {
                        const qTotal = capex.quarterly_total_b;
                        const aggFcf = capex.quarterly_fcf_total_b;
                        const aggRatio = capex.capex_to_ocf_pct;
                        const aggYoy = capex.yoy_growth_pct;
                        const qBadge = capex.latest_quarter
                            ? `SEC 10-Q · ${capex.latest_quarter}`
                            : (i18n.isEn() ? 'SEC Filing Ref.' : (capex.benchmark_period || 'SEC 季报参考'));
                        const defaultCompanies = [
                            { symbol: 'AMZN', name_zh: '亚马逊 (AWS)', name_en: 'Amazon (AWS)', capex_b: capex.amzn_quarterly_capex_b, fcf_b: null, capex_to_ocf_pct: null, yoy_pct: null },
                            { symbol: 'GOOGL', name_zh: '谷歌 (GCP)', name_en: 'Alphabet (GCP)', capex_b: capex.googl_quarterly_capex_b, fcf_b: null, capex_to_ocf_pct: null, yoy_pct: null },
                            { symbol: 'MSFT', name_zh: '微软 (Azure)', name_en: 'Microsoft (Azure)', capex_b: capex.msft_quarterly_capex_b, fcf_b: null, capex_to_ocf_pct: null, yoy_pct: null },
                            { symbol: 'META', name_zh: 'Meta (自建集群)', name_en: 'Meta Platforms', capex_b: capex.meta_quarterly_capex_b, fcf_b: null, capex_to_ocf_pct: null, yoy_pct: null }
                        ];
                        const list = Array.isArray(capex.companies) && capex.companies.length > 0 ? capex.companies : defaultCompanies;
                        const fcfHtml = (aggFcf != null)
                            ? `<span class="${aggFcf < 0 ? 'ai-capex-fcf-neg' : 'ai-capex-fcf-pos'} font-mono">${aggFcf >= 0 ? '+' : '-'}$${Math.abs(aggFcf).toFixed(1)}B</span>`
                            : '--';
                        const cardsHtml = list.map(c => {
                            const cName = i18n.isEn() ? (c.name_en || c.symbol) : (c.name_zh || c.symbol);
                            const cCapex = c.capex_b != null ? `$${Number(c.capex_b).toFixed(1)}B` : '--';
                            const cRatio = c.capex_to_ocf_pct != null
                                ? `<span class="ai-capex-ratio-tag font-mono ${c.capex_to_ocf_pct >= 100 ? 'is-over' : ''}">${c.capex_to_ocf_pct.toFixed(0)}% OCF</span>`
                                : '';
                            const cFcf = c.fcf_b != null
                                ? `<span class="${c.fcf_b < 0 ? 'ai-capex-fcf-neg' : 'ai-capex-fcf-pos'} font-mono">FCF ${c.fcf_b >= 0 ? '+' : '-'}$${Math.abs(c.fcf_b).toFixed(1)}B</span>`
                                : '';
                            const cYoy = c.yoy_pct != null
                                ? `<span class="font-mono">YoY ${c.yoy_pct >= 0 ? '+' : ''}${c.yoy_pct.toFixed(0)}%</span>`
                                : '';
                            return `
                                <div class="ai-capex-item">
                                    <div class="ai-capex-head-row">
                                        <span class="ai-capex-company">${cName}</span>
                                        ${cRatio}
                                    </div>
                                    <div class="ai-capex-val font-mono">${cCapex} <span style="font-size: 9.5px; font-weight: 500; color: var(--text-tertiary);">${i18n.pick('/季', '/Qtr')}</span></div>
                                    <div class="ai-capex-meta-row">${cFcf}${cYoy}</div>
                                </div>
                            `;
                        }).join('');

                        return `
                            <div class="card ai-card-module">
                                <div class="card-header" style="margin-bottom: 6px; flex-wrap: wrap; gap: 6px;">
                                    <div class="card-title">
                                        <i data-lucide="bar-chart-3" width="16" style="vertical-align: middle;"></i> ${i18n.pick('四大云巨头 CapEx & FCF', 'Hyperscaler CapEx & FCF')}
                                    </div>
                                    <div style="display: flex; align-items: center; gap: 6px; margin-left: auto;">
                                        <span style="font-size: 10px; color: var(--text-tertiary); background: rgba(0,0,0,0.04); padding: 1px 6px; border-radius: 4px; white-space: nowrap;">${qBadge}</span>
                                        <button type="button" class="info-btn" id="info-ai-capex" title="${i18n.pick('口径说明', 'CapEx Notes')}"><i data-lucide="help-circle" width="14"></i></button>
                                    </div>
                                </div>
                                <div class="card-body" style="padding-top: 2px;">
                                    <div class="ai-capex-summary-row">
                                        <span>${i18n.pick('年化 CapEx:', 'Run Rate:')} <strong class="font-mono" style="color: var(--color-primary, #3b82f6);">$${capex.annual_run_rate_b}B</strong>${qTotal != null ? ` <span class="font-mono" style="font-size: 10.5px; color: var(--text-tertiary);">(${i18n.pick('单季', 'Q')} $${Number(qTotal).toFixed(1)}B)</span>` : ''}</span>
                                        <span>${i18n.pick('合计 FCF:', 'Total FCF:')} ${fcfHtml}</span>
                                        ${aggRatio != null ? `<span>${i18n.pick('占OCF:', 'CapEx/OCF:')} <strong class="font-mono ${aggRatio >= 100 ? 'ai-capex-fcf-neg' : ''}">${aggRatio}%</strong></span>` : ''}
                                        ${aggYoy != null ? `<span>YoY <strong class="font-mono" style="color: var(--color-up, #ef4444);">+${aggYoy}%</strong></span>` : ''}
                                    </div>
                                    <div class="ai-capex-grid" style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px;">
                                        ${cardsHtml}
                                    </div>
                                </div>
                            </div>
                        `;
                    })() : `<div class="card ai-card-module"><div class="card-header"><div class="card-title">${i18n.pick('CapEx 资本开支', 'Hyperscaler CapEx')}</div></div><div class="card-body text-secondary">${i18n.pick('暂无数据', 'No data')}</div></div>`}
                </div>
            </div>
        `;

        container.innerHTML = html;
        container.classList.remove('loading');

        this.renderLayerTiles(layers);
        this.bindComparisonEvents();
        this.bindLayersPeriodEvents(layers);
        this.bindInfoButtons(data);

        if (this._layersComparison) {
            this.syncComparisonUI();
        }

        if (window.lucide) {
            lucide.createIcons();
        }

        if (window.app && typeof window.app.refreshSectionToc === 'function') {
            window.app.refreshSectionToc('ai');
        }
    }

    bindInfoButtons(data) {
        const explanations = data.explanations || {};
        const isEn = window.i18n && window.i18n.isEn();

        const scoreBtn = document.getElementById('info-ai-score');
        if (scoreBtn) {
            scoreBtn.onclick = (e) => {
                e.stopPropagation();
                const exp = explanations.cycle_score || {};
                const defaultWeights = isEn ? [
                    { layer: 'L0 Power & Grid', weight: '10%', targets: 'GEV, CEG, VST, ETN' },
                    { layer: 'L1 Compute & Silicon', weight: '25%', targets: 'NVDA, AMD, AVGO, ARM, MRVL' },
                    { layer: 'L2 Memory / Foundry / Net', weight: '20%', targets: 'MU, TSM, ASML, ANET' },
                    { layer: 'L3 Servers & Cooling', weight: '15%', targets: 'SMCI, DELL, VRT' },
                    { layer: 'L4 Cloud Hyperscalers', weight: '10%', targets: 'MSFT, GOOGL, AMZN, META, ORCL' },
                    { layer: 'L5 Software & Agents', weight: '10%', targets: 'PLTR, NOW, CRM' },
                    { layer: 'L6 China A-Share Core', weight: '10%', targets: 'Cambricon, Hygon, Innolight, Eoptolink, Foxconn Ind., Inspur, Victory Giant, iFlytek' }
                ] : [
                    { layer: 'L0 能源电力', weight: '10%', targets: 'GEV, CEG, VST, ETN' },
                    { layer: 'L1 算力芯片', weight: '25%', targets: 'NVDA, AMD, AVGO, ARM, MRVL' },
                    { layer: 'L2 存储代工与互联', weight: '20%', targets: 'MU, TSM, ASML, ANET' },
                    { layer: 'L3 服务器与液冷基建', weight: '15%', targets: 'SMCI, DELL, VRT' },
                    { layer: 'L4 云计算四大巨头', weight: '10%', targets: 'MSFT, GOOGL, AMZN, META, ORCL' },
                    { layer: 'L5 软件应用', weight: '10%', targets: 'PLTR, NOW, CRM' },
                    { layer: 'L6 A股核心标的', weight: '10%', targets: '寒武纪, 海光, 旭创, 新易盛, 工业富联, 浪潮, 胜宏, 讯飞' }
                ];
                const weightsList = (!isEn && exp.weights && exp.weights.length > 0) ? exp.weights : defaultWeights;

                const bodyHtml = `
                    <div class="ai-info-modal" style="white-space: normal; font-size: 12px; color: var(--text-primary);">
                        <div style="background: rgba(255, 255, 255, 0.03); border: 1px solid var(--border-color); border-radius: 6px; padding: 8px 10px; margin-bottom: 8px;">
                            <div style="font-weight: 600; font-size: 12px; color: var(--color-primary, #3b82f6); margin-bottom: 4px;">${isEn ? '7-Factor Non-Linear Momentum Model' : '七因子非线性动能算法模型'}</div>
                            <div style="font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 10.5px; background: rgba(0,0,0,0.3); padding: 6px 8px; border-radius: 4px; color: #e2e8f0; margin-bottom: 6px; line-height: 1.45; word-break: break-word;">
                                <div><span style="color:#93c5fd;">weighted_pct</span> = L0×10% + L1×25% + L2×20% + L3×15% + L4×10% + L5×10% + L6×10%</div>
                                <div style="margin-top: 2px;"><span style="color:#fcd34d;">momentum_score</span> = 100 / (1 + exp(-0.28 × weighted_pct))</div>
                            </div>
                            <div style="font-size: 11px; color: var(--text-secondary); line-height: 1.4;">${isEn ? 'Reflects short-term 1D cross-layer trading momentum (0% maps to 50.0). Use the Layer Trends chart below for medium/long-term rotation.' : '反映短线（1D）七层市值加权交易动能，0% 涨跌严格映射 50.0 中性分。中长期轮动请结合下方「AI 产业链各层走势对比」图表判断。'}</div>
                        </div>
                        <table style="width: 100%; border-collapse: collapse; font-size: 11px;">
                            <thead>
                                <tr style="border-bottom: 1px solid var(--border-color); text-align: left; color: var(--text-secondary);">
                                    <th style="padding: 4px 6px;">${isEn ? 'Layer' : '层级'}</th>
                                    <th style="padding: 4px 6px; text-align: center;">${isEn ? 'Weight' : '权重'}</th>
                                    <th style="padding: 4px 6px;">${isEn ? 'Key Tickers' : '代表标的'}</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${weightsList.map(w => `
                                    <tr style="border-bottom: 1px solid rgba(255,255,255,0.03);">
                                        <td style="padding: 4px 6px; font-weight: 500; white-space: nowrap;">${w.layer}</td>
                                        <td style="padding: 4px 6px; text-align: center; color: var(--color-primary, #3b82f6); font-weight: 700;">${w.weight}</td>
                                        <td style="padding: 4px 6px; color: var(--text-secondary);">${w.targets}</td>
                                    </tr>
                                `).join('')}
                            </tbody>
                        </table>
                    </div>
                `;
                utils.showInfoModal(isEn ? 'AI Market Momentum (7-Factor Model)' : (exp.title || 'AI 市场动能分（七因子模型）'), bodyHtml);
            };
        }

        const compBtn = document.getElementById('info-ai-comparison');
        if (compBtn) {
            compBtn.onclick = (e) => {
                e.stopPropagation();
                const bodyHtml = isEn ? `
                    <div class="ai-info-modal" style="white-space: normal; font-size: 12px; color: var(--text-primary); line-height: 1.55;">
                        <p style="margin: 0 0 6px 0;">Compares cumulative equal-weighted returns across all 7 AI supply-chain layers (L0–L6) against Nasdaq 100 (<strong>QQQ</strong>).</p>
                        <ul style="margin: 6px 0 0 18px; padding: 0; color: var(--text-secondary); font-size: 11.5px;">
                            <li>Uses forward-adjusted daily close prices to normalize stock splits and dividends.</li>
                            <li>Each layer is rebased to 0.00% at the selected period start date (1M / 3M / 6M / YTD / 1Y).</li>
                            <li>US &amp; China holiday gaps are forward-filled across the unified trading calendar.</li>
                        </ul>
                    </div>` : `
                    <div class="ai-info-modal" style="white-space: normal; font-size: 12px; color: var(--text-primary); line-height: 1.55;">
                        <p style="margin: 0 0 6px 0;">对比 AI 产业链 L0–L6 各层等权归一化累计收益率，并以 <strong>纳指100 (QQQ)</strong> 作为基准参照。</p>
                        <ul style="margin: 6px 0 0 18px; padding: 0; color: var(--text-secondary); font-size: 11.5px;">
                            <li>底层采用前复权日线收盘价，消除拆股与分红带来的价格跳变。</li>
                            <li>以所选周期起点为 0.00%，直观对比近 1 月 / 3 月 / 半年 / 今年以来 / 近 1 年谁在领涨与轮动。</li>
                            <li>中美市场节假日休市自动前向填充对齐，确保曲线连续可比。</li>
                        </ul>
                    </div>`;
                utils.showInfoModal(isEn ? 'AI Layer Performance Notes' : 'AI 产业链各层走势对比说明', bodyHtml);
            };
        }

        const bubbleBtn = document.getElementById('info-ai-bubble');
        if (bubbleBtn) {
            bubbleBtn.onclick = (e) => {
                e.stopPropagation();
                const exp = explanations.bubble_meter || {};
                const bodyHtml = isEn ? `
                    <div class="ai-info-modal" style="white-space: normal; font-size: 12px; color: var(--text-primary); line-height: 1.5;">
                        <p style="margin: 0 0 8px 0; color: var(--text-secondary);">Measures valuation stretch of core US (NVDA, MSFT, GOOGL, AMZN, META, MU, TSM, AVGO) and China A-share AI baskets using harmonic-mean PE (Total Cap / Total Earnings) anchored to the 10Y US Treasury yield.</p>
                        <div style="font-size: 11px; color: var(--text-tertiary);">Benchmarks: US 28.0x · China A-Share 45.0x.</div>
                    </div>` : `
                    <div class="ai-info-modal" style="white-space: normal; font-size: 12px; color: var(--text-primary); line-height: 1.5;">
                        <p style="margin: 0 0 8px 0; color: var(--text-secondary);">${exp.desc || '基于市值加权调和平均 PE（总市值 / 总净利润）并叠加 10Y 美债无风险利率折现溢价计算，客观衡量中美 AI 核心组合的估值位置。'}</p>
                        <div style="font-size: 11px; color: var(--text-tertiary);">标杆中枢：美股核心组合 28.0x · A股核心组合 45.0x。</div>
                    </div>`;
                utils.showInfoModal(isEn ? 'AI Valuation & Discount Meter' : (exp.title || 'AI 估值与折现温度计说明'), bodyHtml);
            };
        }

        const capexBtn = document.getElementById('info-ai-capex');
        if (capexBtn) {
            capexBtn.onclick = (e) => {
                e.stopPropagation();
                const bodyHtml = isEn ? `
                    <div class="ai-info-modal" style="white-space: normal; font-size: 12px; color: var(--text-primary); line-height: 1.55;">
                        <p style="margin: 0 0 6px 0;">Automatically pulled from the official <strong>SEC EDGAR CompanyFacts XBRL API</strong> (10-Q / 10-K filings) for Amazon, Alphabet, Microsoft, and Meta.</p>
                        <ul style="margin: 6px 0 0 18px; padding: 0; color: var(--text-secondary); font-size: 11.5px;">
                            <li><strong>FCF = Operating Cash Flow (OCF) − CapEx</strong></li>
                            <li><strong>CapEx/OCF &gt; 100%</strong> means quarterly capital spending exceeds operating cash flow (negative FCF — requires cash reserves or debt financing).</li>
                            <li>Standalone quarters are derived from cumulative YTD/FY filings when needed (e.g. 9M − 6M for Q3).</li>
                            <li>Cached 24h and refreshes automatically after new quarterly filings.</li>
                        </ul>
                    </div>` : `
                    <div class="ai-info-modal" style="white-space: normal; font-size: 12px; color: var(--text-primary); line-height: 1.55;">
                        <p style="margin: 0 0 6px 0;">数据直连官方 <strong>SEC EDGAR CompanyFacts (10-Q / 10-K XBRL)</strong> 接口自动提取，覆盖亚马逊、谷歌、微软、Meta 最新季度财报。</p>
                        <ul style="margin: 6px 0 0 18px; padding: 0; color: var(--text-secondary); font-size: 11.5px;">
                            <li><strong>自由现金流 FCF = 经营现金流 (OCF) − 资本开支 (CapEx)</strong></li>
                            <li><strong>CapEx/OCF &gt; 100%</strong> 表示当季资本开支已超过主业经营现金流（自由现金流转负，需动用账面现金或举债支撑扩张）。</li>
                            <li>对于仅披露累计口径的公司，系统自动通过相邻期末差值（如 9M − 6M）拆出精确单季值。</li>
                            <li>24 小时热缓存，新财报披露后自动更新。</li>
                        </ul>
                    </div>`;
                utils.showInfoModal(isEn ? 'Hyperscaler CapEx & FCF Notes' : '四大云巨头 CapEx & FCF 口径说明', bodyHtml);
            };
        }

        const layersBtn = document.getElementById('info-ai-layers');
        if (layersBtn) {
            layersBtn.onclick = (e) => {
                e.stopPropagation();
                const bodyHtml = isEn ? `
                    <div class="ai-info-modal" style="white-space: normal; font-size: 12px; color: var(--text-primary);">
                        <div style="font-weight: 600; font-size: 12px; margin-bottom: 6px;">7-Layer AI Supply Chain Structure (L0–L6):</div>
                        <div style="display: flex; flex-direction: column; gap: 5px; font-size: 11px;">
                            <div style="padding: 5px 8px; background: rgba(255,255,255,0.03); border-radius: 4px;"><strong style="color: var(--color-primary, #3b82f6);">L0 Power &amp; Grid</strong>: GEV, CEG, VST, ETN.</div>
                            <div style="padding: 5px 8px; background: rgba(255,255,255,0.03); border-radius: 4px;"><strong style="color: var(--color-primary, #3b82f6);">L1 Compute &amp; Silicon</strong>: NVDA, AMD, AVGO, ARM, MRVL, SMH, SOXX.</div>
                            <div style="padding: 5px 8px; background: rgba(255,255,255,0.03); border-radius: 4px;"><strong style="color: var(--color-primary, #3b82f6);">L2 Memory, Foundry &amp; Net</strong>: MU, TSM, ASML, ANET.</div>
                            <div style="padding: 5px 8px; background: rgba(255,255,255,0.03); border-radius: 4px;"><strong style="color: var(--color-primary, #3b82f6);">L3 Servers &amp; Liquid Cooling</strong>: SMCI, VRT, DELL.</div>
                            <div style="padding: 5px 8px; background: rgba(255,255,255,0.03); border-radius: 4px;"><strong style="color: var(--color-primary, #3b82f6);">L4 Cloud Hyperscalers</strong>: MSFT, GOOGL, AMZN, META, ORCL.</div>
                            <div style="padding: 5px 8px; background: rgba(255,255,255,0.03); border-radius: 4px;"><strong style="color: var(--color-primary, #3b82f6);">L5 AI Software &amp; Agents</strong>: PLTR, NOW, CRM.</div>
                            <div style="padding: 5px 8px; background: rgba(255,255,255,0.03); border-radius: 4px;"><strong style="color: var(--color-primary, #3b82f6);">L6 China A-Share Core</strong>: Cambricon, Hygon, Innolight, Eoptolink, Foxconn Ind., Inspur, Victory Giant, iFlytek.</div>
                        </div>
                        <div style="margin-top: 8px; font-size: 10.5px; color: var(--text-tertiary);">Use the horizon switcher (1D / 5D / 20D / YTD / 1Y) to inspect equal-weighted layer averages and individual forward-adjusted stock returns.</div>
                    </div>` : `
                    <div class="ai-info-modal" style="white-space: normal; font-size: 12px; color: var(--text-primary);">
                        <div style="font-weight: 600; font-size: 12px; margin-bottom: 6px;">AI 产业链 7 层结构 (L0–L6)：</div>
                        <div style="display: flex; flex-direction: column; gap: 5px; font-size: 11px;">
                            <div style="padding: 5px 8px; background: rgba(255,255,255,0.03); border-radius: 4px;"><strong style="color: var(--color-primary, #3b82f6);">L0 能源电力基建</strong>：GEV、CEG、VST、ETN。</div>
                            <div style="padding: 5px 8px; background: rgba(255,255,255,0.03); border-radius: 4px;"><strong style="color: var(--color-primary, #3b82f6);">L1 算力芯片与架构</strong>：NVDA、AMD、AVGO、ARM、MRVL、SMH、SOXX。</div>
                            <div style="padding: 5px 8px; background: rgba(255,255,255,0.03); border-radius: 4px;"><strong style="color: var(--color-primary, #3b82f6);">L2 存储代工与互联</strong>：MU、TSM、ASML、ANET。</div>
                            <div style="padding: 5px 8px; background: rgba(255,255,255,0.03); border-radius: 4px;"><strong style="color: var(--color-primary, #3b82f6);">L3 服务器与液冷基建</strong>：SMCI、VRT、DELL。</div>
                            <div style="padding: 5px 8px; background: rgba(255,255,255,0.03); border-radius: 4px;"><strong style="color: var(--color-primary, #3b82f6);">L4 云计算巨头</strong>：MSFT、GOOGL、AMZN、META、ORCL。</div>
                            <div style="padding: 5px 8px; background: rgba(255,255,255,0.03); border-radius: 4px;"><strong style="color: var(--color-primary, #3b82f6);">L5 软件与 Agent 应用</strong>：PLTR、NOW、CRM。</div>
                            <div style="padding: 5px 8px; background: rgba(255,255,255,0.03); border-radius: 4px;"><strong style="color: var(--color-primary, #3b82f6);">L6 A股核心龙头</strong>：寒武纪、海光信息、中际旭创、新易盛、工业富联、浪潮信息、胜宏科技、科大讯飞。</div>
                        </div>
                        <div style="margin-top: 8px; font-size: 10.5px; color: var(--text-tertiary);">支持切换「当日 / 5日 / 20日 / 今年以来 / 近1年」查看各层等权均值与成分股前复权涨跌幅。</div>
                    </div>`;
                utils.showInfoModal(isEn ? '7-Layer AI Supply Chain Breakdown' : 'AI 产业链 7 层拆解说明', bodyHtml);
            };
        }

        if (window.lucide) {
            lucide.createIcons();
        }
    }
}
