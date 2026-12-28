class AIMarketController {
    constructor() {
        this._lastData = null;
        this._layersComparison = null;
        this._compPeriod = '1y';
        this._selectedCompLayers = new Set(['L0', 'L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'QQQ']);
        this._retryTimer = null;
        this._retryCount = 0;
        this._compRetryTimer = null;
        this._compRetryCount = 0;
        this._benchmarks = null;
        this._benchCategory = 'intelligence';
        this._benchRetryTimer = null;
        this._benchRetryCount = 0;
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

        // 并行拉取历史走势与能力榜（不阻塞首屏概览渲染）
        this.loadLayersComparison();
        this.loadBenchmarks();

        try {
            const data = await api.getAIOverview();
            this.renderOverview(data);
        } catch (error) {
            console.error('加载 AI 产业链数据失败:', error);
            utils.renderError('ai-container', i18n.pick('AI 产业链看板数据加载失败', 'Failed to load AI supply chain data'));
        }
    }

    async loadBenchmarks() {
        if (!api || typeof api.getAIBenchmarks !== 'function') return;
        try {
            const res = await api.getAIBenchmarks();
            if (res && res._warming_up) {
                this._benchRetryCount = (this._benchRetryCount || 0) + 1;
                if (this._benchRetryCount <= 10 && !this._benchRetryTimer) {
                    this._benchRetryTimer = setTimeout(() => {
                        this._benchRetryTimer = null;
                        this.loadBenchmarks();
                    }, 4000);
                }
                return;
            }
            this._benchRetryCount = 0;
            if (!res || res._error || res.error) {
                const cardEl = document.getElementById('ai-bench-card');
                if (cardEl) {
                    cardEl.innerHTML = `<div class="ai-bench-empty">${i18n.pick('模型能力榜暂不可用，请稍后刷新', 'Benchmarks temporarily unavailable')}</div>`;
                }
                return;
            }
            this._benchmarks = res;
            this.renderBenchmarks();
        } catch (error) {
            console.error('加载大模型能力榜失败:', error);
            const cardEl = document.getElementById('ai-bench-card');
            if (cardEl) {
                cardEl.innerHTML = `<div class="ai-bench-empty">${i18n.pick('模型能力榜加载失败', 'Failed to load benchmarks')}</div>`;
            }
        }
    }

    formatModelPrice(val) {
        if (val == null || isNaN(val)) return '--';
        const num = Number(val);
        if (num === 0) return '$0';
        const fixed = num < 1 ? num.toFixed(2) : (num % 1 === 0 ? num.toFixed(0) : num.toFixed(2));
        return `$${fixed.replace(/(\.\d*?[1-9])0+$/, '$1').replace(/\.0+$/, '')}`;
    }

    formatTokenVolume(tokens) {
        if (tokens == null || isNaN(tokens) || Number(tokens) <= 0) return '--';
        const n = Number(tokens);
        if (n >= 1e12) return `${(n / 1e12).toFixed(n >= 1e13 ? 1 : 2)}T`;
        if (n >= 1e9) return `${(n / 1e9).toFixed(n >= 1e10 ? 0 : 1)}B`;
        if (n >= 1e6) return `${(n / 1e6).toFixed(0)}M`;
        return `${Math.round(n)}`;
    }

    bindBenchmarkEvents() {
        const pills = document.querySelectorAll('#ai-bench-cat-pills .period-pill');
        pills.forEach(pill => {
            pill.onclick = () => {
                pills.forEach(p => p.classList.remove('active'));
                pill.classList.add('active');
                this._benchCategory = pill.dataset.benchCat || 'intelligence';
                this.renderBenchmarks();
            };
        });
    }

    renderBenchmarks() {
        const cardEl = document.getElementById('ai-bench-card');
        if (!cardEl || !this._benchmarks) return;

        const badgeEl = document.getElementById('ai-bench-meta-badge');
        if (!this._benchmarks.available) {
            if (badgeEl) {
                badgeEl.textContent = i18n.pick('需配置 API Key', 'API Key Required');
            }
            cardEl.innerHTML = `<div class="ai-bench-empty">${i18n.pick('暂未接入 OpenRouter Benchmarks 数据，可前往 ', 'OpenRouter Benchmarks unavailable. Visit ')}<a href="https://openrouter.ai/rankings#benchmarks" target="_blank" rel="noopener noreferrer">openrouter.ai/rankings#benchmarks</a>${i18n.pick(' 查看最新榜单。', ' for live rankings.')}</div>`;
            return;
        }

        const cat = this._benchCategory || 'intelligence';
        const categories = this._benchmarks.categories || {};
        const rows = Array.isArray(categories[cat]) ? categories[cat] : [];
        const modelCount = this._benchmarks.model_count || 0;
        if (badgeEl) {
            badgeEl.textContent = modelCount > 0
                ? i18n.pick(`Top ${rows.length} · 共 ${modelCount} 款评测`, `Top ${rows.length} · ${modelCount} Models`)
                : `Top ${rows.length}`;
        }

        if (rows.length === 0) {
            cardEl.innerHTML = `<div class="ai-bench-empty">${i18n.pick('该维度暂无榜单数据', 'No benchmark entries for this category')}</div>`;
            return;
        }

        const maxScore = Math.max(...rows.map(r => Number(r.score) || 0), 1);
        const asOfDate = String(this._benchmarks.as_of || '').slice(0, 10) || '--';
        const isGpqa = cat === 'gpqa';

        const rankBadgeClass = (rank) => rank === 1 ? 'is-top1' : (rank === 2 ? 'is-top2' : (rank === 3 ? 'is-top3' : ''));

        const rankBadge = (rank) => `<span class="ai-bench-rank ${rankBadgeClass(rank)}">${rank}</span>`;

        const modelCell = (r, showHarness) => `
            <div class="ai-bench-model-cell">
                <span class="ai-bench-model-top">
                    <span class="ai-bench-rank ai-bench-rank-inline ${rankBadgeClass(r.rank)}">${r.rank}</span>
                    <span class="ai-bench-model-name">${r.name || r.model_permaslug}</span>
                </span>
                <span class="ai-bench-vendor-row">
                    <span class="ai-bench-dot" style="background: ${r.vendor_color || 'var(--text-secondary)'};"></span>
                    <span>${r.vendor || ''}</span>
                    ${r.ticker ? `<span class="ai-bench-ticker">${r.ticker}</span>` : ''}
                    ${showHarness && r.coding_agent_name ? `<span class="ai-bench-harness">${r.coding_agent_name}</span>` : ''}
                </span>
            </div>
        `;

        const scoreCell = (r, suffix = '') => {
            const pct = Math.max(8, Math.min(100, ((Number(r.score) || 0) / maxScore) * 100));
            return `
                <div class="ai-bench-score-cell">
                    <span class="ai-bench-score-val">${r.score}${suffix}</span>
                    <span class="ai-bench-bar"><span class="ai-bench-bar-fill" style="width: ${pct.toFixed(1)}%; background: ${r.vendor_color || 'var(--accent-blue)'};"></span></span>
                </div>
            `;
        };

        let theadHtml = '';
        let tbodyHtml = '';

        if (isGpqa) {
            theadHtml = `
                <tr>
                    <th class="bench-col-rank">#</th>
                    <th class="bench-col-model">${i18n.pick('模型 / 厂商', 'Model / Lab')}</th>
                    <th class="bench-col-primary"><span class="bench-th-desktop">${i18n.pick('GPQA 准确率', 'GPQA Accuracy')}</span><span class="bench-th-mobile">GPQA</span></th>
                    <th class="bench-col-price"><span class="bench-th-desktop">${i18n.pick('单题均价', 'Avg Cost/Task')}</span><span class="bench-th-mobile">${i18n.pick('均价 / 7D', 'Cost / 7D')}</span></th>
                    <th class="bench-col-sub">${i18n.pick('评测题数', 'Tasks')}</th>
                    <th class="bench-col-tokens">${i18n.pick('7日调用', '7D Tokens')}</th>
                </tr>
            `;
            tbodyHtml = rows.map(r => {
                const costHtml = r.avg_cost_per_task != null
                    ? `$${Number(r.avg_cost_per_task).toFixed(3)}`
                    : '<span class="ai-bench-muted">--</span>';
                const tokensHtml = r.tokens_7d
                    ? this.formatTokenVolume(r.tokens_7d)
                    : '<span class="ai-bench-muted">--</span>';
                return `
                    <tr>
                        <td class="bench-col-rank">${rankBadge(r.rank)}</td>
                        <td class="bench-col-model">${modelCell(r, false)}</td>
                        <td class="bench-col-primary">${scoreCell(r, '%')}</td>
                        <td class="bench-col-price">
                            <div class="ai-bench-price-cell">
                                <span class="ai-bench-price-main font-mono">${costHtml}</span>
                                <span class="ai-bench-mobile-tokens font-mono">${tokensHtml}</span>
                            </div>
                        </td>
                        <td class="bench-col-sub font-mono">${r.total_tasks != null ? r.total_tasks : '<span class="ai-bench-muted">--</span>'}</td>
                        <td class="bench-col-tokens font-mono">${tokensHtml}</td>
                    </tr>
                `;
            }).join('');
        } else {
            const primaryLabel = cat === 'coding_agent'
                ? i18n.pick('编程 Agent 分', 'Coding Agent')
                : (cat === 'finance' ? i18n.pick('金融财会分', 'Finance') : i18n.pick('综合智能分', 'Intelligence'));
            const primaryMobileLabel = cat === 'coding_agent'
                ? i18n.pick('编程', 'Score')
                : (cat === 'finance' ? i18n.pick('财会', 'Score') : i18n.pick('综合智能', 'Score'));
            const sec1Label = cat === 'intelligence' ? i18n.pick('编程 Agent', 'Coding Agent') : i18n.pick('综合智能', 'Intelligence');
            const sec1Field = cat === 'intelligence' ? 'coding_agent_index' : 'intelligence_index';
            const sec2Label = cat === 'finance' ? i18n.pick('编程 Agent', 'Coding Agent') : i18n.pick('金融财会', 'Finance');
            const sec2Field = cat === 'finance' ? 'coding_agent_index' : 'finance_index';

            theadHtml = `
                <tr>
                    <th class="bench-col-rank">#</th>
                    <th class="bench-col-model">${i18n.pick('模型 / 厂商', 'Model / Lab')}</th>
                    <th class="bench-col-primary"><span class="bench-th-desktop">${primaryLabel}</span><span class="bench-th-mobile">${primaryMobileLabel}</span></th>
                    <th class="bench-col-sub">${sec1Label}</th>
                    <th class="bench-col-sub">${i18n.pick('工程能力', 'Engineering')}</th>
                    <th class="bench-col-sub">${sec2Label}</th>
                    <th class="bench-col-price"><span class="bench-th-desktop">${i18n.pick('输入/输出 $/1M', 'In/Out $/1M')}</span><span class="bench-th-mobile">${i18n.pick('价格 / 7D', 'Price / 7D')}</span></th>
                    <th class="bench-col-tokens">${i18n.pick('7日调用', '7D Tokens')}</th>
                </tr>
            `;
            tbodyHtml = rows.map(r => {
                const priceStr = (r.input_per_m != null || r.output_per_m != null)
                    ? `${this.formatModelPrice(r.input_per_m)}/${this.formatModelPrice(r.output_per_m)}`
                    : '<span class="ai-bench-muted">--</span>';
                const tokensHtml = r.tokens_7d
                    ? this.formatTokenVolume(r.tokens_7d)
                    : '<span class="ai-bench-muted">--</span>';
                const numCell = (v) => v != null ? `<span class="font-mono">${v}</span>` : '<span class="ai-bench-muted">--</span>';
                return `
                    <tr>
                        <td class="bench-col-rank">${rankBadge(r.rank)}</td>
                        <td class="bench-col-model">${modelCell(r, cat === 'coding_agent')}</td>
                        <td class="bench-col-primary">${scoreCell(r)}</td>
                        <td class="bench-col-sub">${numCell(r[sec1Field])}</td>
                        <td class="bench-col-sub">${numCell(r.engineering_index)}</td>
                        <td class="bench-col-sub">${numCell(r[sec2Field])}</td>
                        <td class="bench-col-price">
                            <div class="ai-bench-price-cell">
                                <span class="ai-bench-price-main font-mono">${priceStr}</span>
                                <span class="ai-bench-mobile-tokens font-mono">${tokensHtml}</span>
                            </div>
                        </td>
                        <td class="bench-col-tokens font-mono">${tokensHtml}</td>
                    </tr>
                `;
            }).join('');
        }

        const sourceNote = isGpqa
            ? i18n.pick('OpenRouter 自跑 GPQA Diamond（跨供应商准确率中位数）', 'OpenRouter GPQA Diamond (median accuracy across providers)')
            : i18n.pick('Artificial Analysis 综合评测指数（按模型取最高分）', 'Artificial Analysis benchmark indices (best config per model)');

        const attrRight = i18n.isEn()
            ? `Source: <a href="https://openrouter.ai/rankings#benchmarks" target="_blank" rel="noopener noreferrer">OpenRouter Benchmarks</a>, as of ${asOfDate} (CC BY 4.0)`
            : `数据来源：<a href="https://openrouter.ai/rankings#benchmarks" target="_blank" rel="noopener noreferrer">OpenRouter Benchmarks</a>，截至 ${asOfDate}（CC BY 4.0）`;

        cardEl.innerHTML = `
            <div class="ai-bench-table-wrap">
                <table class="ai-bench-table">
                    <thead>${theadHtml}</thead>
                    <tbody>${tbodyHtml}</tbody>
                </table>
            </div>
            <div class="ai-bench-attribution">
                <span>${sourceNote}</span>
                <span>${attrRight}</span>
            </div>
        `;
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
        this.renderLayerTiles((this._lastData && this._lastData.layers) || []);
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

    getCompPeriodReturn(code) {
        if (!this._layersComparison || !Array.isArray(this._layersComparison.layers)) return null;
        const item = this._layersComparison.layers.find(i => i.code === code);
        if (!item || !item.returns) return null;
        const periodKey = (this._compPeriod || '1y').toUpperCase();
        return item.returns[periodKey] != null ? Number(item.returns[periodKey]) : null;
    }

    getCompPeriodLabel() {
        const p = (this._compPeriod || '1y').toLowerCase();
        return {
            '1m': i18n.pick('近1月', '1M'),
            '3m': i18n.pick('近3月', '3M'),
            '6m': i18n.pick('近半年', '6M'),
            'ytd': i18n.pick('今年以来', 'YTD'),
            '1y': i18n.pick('近1年', '1Y')
        }[p] || p.toUpperCase();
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
                this.renderLayerTiles((this._lastData && this._lastData.layers) || []);
                this.updateComparisonChart();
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
            QQQ: '#64748b'
        };
        const titleZh = {
            L0: '能源电力',
            L1: '算力芯片',
            L2: '存储代工',
            L3: '服务器液冷',
            L4: '云计算与超算',
            L5: '模型与软件Agent',
            L6: 'A股核心',
            QQQ: '纳指100'
        };
        const titleEn = {
            L0: 'Power & Grid',
            L1: 'Compute & Silicon',
            L2: 'Memory & Foundry',
            L3: 'Servers & Cooling',
            L4: 'Cloud & Hyperscale',
            L5: 'Models & AI Software',
            L6: 'China A-Share Core',
            QQQ: 'Nasdaq 100'
        };
        const descZh = {
            L0: 'GEV、CEG、VST、ETN — AI 数据中心电力与电网基建瓶颈',
            L1: 'NVDA、AMD、AVGO、ARM、MRVL 及半导体 ETF — 核心算力总风向标',
            L2: 'MU、TSM、ASML、ANET、SK海力士、三星、铠侠、闪迪 — 全球存储、先进封装与互联',
            L3: 'SMCI、VRT、DELL — 服务器整机与液冷电源基础设施',
            L4: 'MSFT、GOOGL、AMZN、META、ORCL、SPCX — 全球云计算与超算巨头',
            L5: 'ANT、PLTR、NOW、CRM — 前沿模型与企业级 AI 软件/Agent',
            L6: '寒武纪、海光、旭创、新易盛、工业富联、浪潮、胜宏、讯飞、长鑫科技 — A股 AI 龙头',
            QQQ: '纳斯达克100 ETF 基准参照'
        };
        const descEn = {
            L0: 'GEV, CEG, VST, ETN — data center power & grid infrastructure',
            L1: 'NVDA, AMD, AVGO, ARM, MRVL, SMH, SOXX — core compute leaders',
            L2: 'MU, TSM, ASML, ANET, SK Hynix, Samsung, Kioxia, SanDisk — global memory, foundry & networking',
            L3: 'SMCI, VRT, DELL — AI servers, liquid cooling & power racks',
            L4: 'MSFT, GOOGL, AMZN, META, ORCL, SPCX — global cloud & hyperscale compute',
            L5: 'ANT, PLTR, NOW, CRM — frontier models & enterprise AI software/agents',
            L6: 'Cambricon, Hygon, Innolight, Eoptolink, Foxconn Ind., Inspur, Victory Giant, iFlytek, CXMT',
            QQQ: 'Nasdaq-100 ETF Benchmark'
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
            '长鑫科技': 'CXMT', '长鑫': 'CXMT',
            'SK海力士': 'SK Hynix', '三星电子': 'Samsung',
            '铠侠': 'Kioxia', '闪迪': 'SanDisk',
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

        const layerById = {};
        (layers || []).forEach(l => {
            if (l && l.layer_id) layerById[l.layer_id] = l;
        });

        const order = ['L0', 'L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'QQQ'];
        const periodLabel = this.getCompPeriodLabel();

        const tilesHtml = order.map(code => {
            const meta = this.getLayerMeta(code);
            const isSelected = this._selectedCompLayers.has(code);
            const periodRet = this.getCompPeriodReturn(code);
            const retCls = periodRet != null ? (periodRet > 0 ? 'is-up' : periodRet < 0 ? 'is-down' : '') : '';
            const retText = periodRet != null ? `${periodRet > 0 ? '+' : ''}${periodRet.toFixed(2)}%` : '--';

            if (code === 'QQQ') {
                return `
                    <div class="ai-layer-tile ${isSelected ? 'is-selected' : 'is-muted'}" data-code="QQQ" role="button" tabindex="0" aria-pressed="${isSelected}" style="--tile-accent: ${meta.color};">
                        <div class="ai-tile-top">
                            <span class="ai-tile-head-left">
                                <span class="ai-tile-badge font-mono" style="background: ${meta.color}18; color: ${meta.color};">QQQ</span>
                                <span class="ai-tile-title">${meta.title}</span>
                            </span>
                            <span class="ai-tile-bench-tag">${i18n.pick('基准', 'Bench')}</span>
                        </div>
                        <div class="ai-tile-tickers">${i18n.pick('纳斯达克100 ETF 基准', 'Nasdaq-100 ETF Benchmark')}</div>
                        <div class="ai-tile-bottom">
                            <span class="ai-tile-ret font-mono ${retCls}">${retText}</span>
                            <span class="ai-tile-sub-ret font-mono">${periodLabel}</span>
                        </div>
                    </div>
                `;
            }

            const layer = layerById[code];
            const items = (layer && layer.items) || [];
            const pickTopLeader = (list) => {
                if (!list.length) return null;
                const withPe = list.filter(it => (it && it.pe != null && Number(it.pe) > 0) || (it && it.pe_ntm != null && Number(it.pe_ntm) > 0));
                const pool = withPe.length ? withPe : list;
                return pool.reduce((best, cur) => {
                    const bCap = best && best.market_cap != null ? Number(best.market_cap) : -1;
                    const cCap = cur && cur.market_cap != null ? Number(cur.market_cap) : -1;
                    return cCap > bCap ? cur : best;
                }, pool[0]);
            };
            const leader = pickTopLeader(items);
            const leaderName = leader ? this.getCleanStockName(leader) : '--';
            const hasTtm = leader && leader.pe != null && Number(leader.pe) > 0;
            const hasNtm = leader && leader.pe_ntm != null && Number(leader.pe_ntm) > 0;
            let leaderPeText = '--';
            if (hasTtm && hasNtm) {
                leaderPeText = `${Number(leader.pe).toFixed(1)}x/${Number(leader.pe_ntm).toFixed(1)}x`;
            } else if (hasTtm) {
                leaderPeText = `${Number(leader.pe).toFixed(1)}x/--`;
            } else if (hasNtm) {
                leaderPeText = `--/${Number(leader.pe_ntm).toFixed(1)}x`;
            }
            const dayRet = layer && layer.avg_change != null ? Number(layer.avg_change) : null;
            const dayCls = dayRet != null ? (dayRet > 0 ? 'is-up' : dayRet < 0 ? 'is-down' : '') : '';
            const dayStr = dayRet != null ? `${dayRet > 0 ? '+' : ''}${dayRet.toFixed(2)}%` : '--';

            return `
                <div class="ai-layer-tile ${isSelected ? 'is-selected' : 'is-muted'}" data-code="${code}" role="button" tabindex="0" aria-pressed="${isSelected}" style="--tile-accent: ${meta.color};">
                    <div class="ai-tile-top">
                        <span class="ai-tile-head-left">
                            <span class="ai-tile-badge font-mono" style="background: ${meta.color}18; color: ${meta.color};">${code}</span>
                            <span class="ai-tile-title">${meta.title}</span>
                        </span>
                        <button type="button" class="ai-tile-detail-btn" data-layer-id="${code}" aria-label="${code} ${i18n.pick('明细', 'Details')}">
                            ${i18n.pick('明细', 'Details')}<i data-lucide="chevron-right" width="12"></i>
                        </button>
                    </div>
                    <div class="ai-tile-tickers ai-tile-leader-row">
                        <span class="ai-tile-leader-name">${leaderName}</span>
                        <span class="ai-tile-leader-pe font-mono" title="${i18n.pick('市盈率 TTM / 远期 NTM', 'PE (TTM / NTM)')}"><span class="ai-tile-pe-prefix">PE </span>${leaderPeText}</span>
                    </div>
                    <div class="ai-tile-bottom">
                        <span class="ai-tile-ret font-mono ${retCls}">${retText}</span>
                        <span class="ai-tile-sub-ret font-mono ${dayCls}">${i18n.pick('当日', '1D')} ${dayStr}</span>
                    </div>
                </div>
            `;
        }).join('');

        gridEl.innerHTML = tilesHtml;

        const toggleLayer = (code) => {
            if (!code) return;
            if (this._selectedCompLayers.has(code)) {
                if (this._selectedCompLayers.size <= 1) return;
                this._selectedCompLayers.delete(code);
            } else {
                this._selectedCompLayers.add(code);
            }
            this.renderLayerTiles((this._lastData && this._lastData.layers) || layers);
            this.updateComparisonChart();
        };

        gridEl.querySelectorAll('.ai-tile-detail-btn').forEach(btn => {
            btn.onclick = (e) => {
                e.stopPropagation();
                const lid = btn.dataset.layerId;
                if (lid) this.openLayerModal(lid);
            };
        });

        gridEl.querySelectorAll('.ai-layer-tile').forEach(tile => {
            tile.onclick = (e) => {
                if (e.target.closest('.ai-tile-detail-btn')) return;
                toggleLayer(tile.dataset.code);
            };
            tile.onkeydown = (e) => {
                if (e.target !== tile) return;
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    toggleLayer(tile.dataset.code);
                }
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
        const layer = layers.find(l => l.layer_id === layerId);
        if (!layer) return;

        const meta = this.getLayerMeta(layerId);
        const items = layer.items || [];
        const totalCount = items.length;

        const badgeEl = document.getElementById('ai-layer-dialog-badge');
        const titleEl = document.getElementById('ai-layer-dialog-title');
        const countEl = document.getElementById('ai-layer-dialog-count');
        const descEl = document.getElementById('ai-layer-dialog-desc');
        const summaryEl = document.getElementById('ai-layer-dialog-summary');
        const bodyEl = document.getElementById('ai-layer-dialog-body');
        const closeBtn = document.getElementById('ai-layer-dialog-close-btn');

        if (badgeEl) {
            badgeEl.textContent = layerId;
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

        const horizons = ['1Y'];
        if (summaryEl) {
            const avg = this.getLayerAvgForHorizon(layer, '1Y');
            const cls = avg != null ? (avg > 0 ? 'is-up' : avg < 0 ? 'is-down' : '') : '';
            const text = avg != null ? `${avg > 0 ? '+' : ''}${avg.toFixed(2)}%` : '--';
            summaryEl.innerHTML = `
                <span class="ai-dialog-stat-pill">
                    <span>${i18n.pick('近1年均值', '1Y Avg')}</span>
                    <strong class="${cls}">${text}</strong>
                </span>
            `;
        }

        const fmtRetCell = (val) => {
            if (val == null || isNaN(val)) {
                return `<td class="val-flat font-mono">--</td>`;
            }
            const sign = val > 0 ? '+' : '';
            const vCls = val > 0 ? 'val-up' : val < 0 ? 'val-down' : 'val-flat';
            return `<td class="${vCls} font-mono">${sign}${Number(val).toFixed(2)}%</td>`;
        };

        const renderStockRow = (item) => {
            const sym = String(item.symbol || '');
            const cur = String(item.currency || '').toUpperCase();
            const isKrStock = cur === 'KRW' || sym.endsWith('.KS');
            const isJpStock = cur === 'JPY' || sym.endsWith('.T');
            const isCnStock = !isKrStock && !isJpStock && (cur === 'CNY' || /^\d{6}$/.test(sym));
            const cleanName = this.getCleanStockName(item);
            let priceStr = '--';
            if (item.price != null) {
                if (isKrStock) priceStr = `₩${Math.round(item.price).toLocaleString('en-US')}`;
                else if (isJpStock) priceStr = `JP¥${Math.round(item.price).toLocaleString('en-US')}`;
                else if (isCnStock) priceStr = `¥${item.price.toFixed(2)}`;
                else priceStr = `$${item.price.toFixed(2)}`;
            }
            const ttmStr = item.pe != null && item.pe > 0 ? `${item.pe.toFixed(1)}x` : '--';
            const ntmStr = item.pe_ntm != null ? `${item.pe_ntm.toFixed(1)}x` : null;
            const peHtml = ntmStr
                ? `<div class="ai-pe-cell font-mono"><span>${ttmStr}</span><span class="ai-pe-sep">/</span><span class="ai-pe-ntm">${ntmStr}</span></div>`
                : `<div class="ai-pe-cell font-mono"><span>${ttmStr}</span></div>`;
            let mcapStr = '--';
            if (item.market_cap != null && item.market_cap > 0) {
                const mc = Number(item.market_cap); // 亿 CNY (A股) 或 亿 USD (美股及折算后韩股)
                if (mc >= 10000) {
                    mcapStr = isCnStock
                        ? (i18n.isEn() ? `¥${(mc / 10000).toFixed(2)}T` : `${(mc / 10000).toFixed(2)}万亿`)
                        : `$${(mc / 10000).toFixed(2)}T`;
                } else {
                    const bVal = mc * 0.1;
                    const bStr = bVal < 10 ? bVal.toFixed(1) : `${Math.round(bVal)}`;
                    mcapStr = isCnStock
                        ? (i18n.isEn() ? `¥${bStr}B` : `${Math.round(mc)}亿`)
                        : `$${bStr}B`;
                }
            }

            return `
                <tr>
                    <td>
                        <div class="ai-stock-cell">
                            <span class="ai-stock-cell-name">${cleanName}</span>
                            <span class="ai-stock-cell-sym">${item.symbol}</span>
                        </div>
                    </td>
                    <td>
                        <div class="ai-price-mcap-cell">
                            <span class="ai-price-main font-mono">${priceStr}</span>
                            <span class="ai-mcap-sub font-mono">${mcapStr}</span>
                        </div>
                    </td>
                    ${horizons.map(hKey => fmtRetCell(this.getStockRetForHorizon(item, hKey))).join('')}
                    <td>${peHtml}</td>
                </tr>
            `;
        };

        const rowsHtml = items.map(renderStockRow).join('');

        if (bodyEl) {
            bodyEl.innerHTML = `
                <table class="ai-layer-table">
                    <thead>
                        <tr>
                            <th>${i18n.pick('标的', 'Ticker')}</th>
                            <th>${i18n.pick('最新价 / 市值', 'Price / MCap')}</th>
                            ${horizons.map(hKey => `<th>${this.getHorizonLabel(hKey)}</th>`).join('')}
                            <th>${i18n.pick('PE (TTM/NTM)', 'PE (TTM/NTM)')}</th>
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
            dialog.addEventListener('close', () => {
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
            dialog._backdropBound = true;
        }

        const opener = document.activeElement;
        dialog._openerEl = opener;
        dialog._openedByKeyboard = Boolean(
            opener && typeof opener.matches === 'function' && opener.matches(':focus-visible')
        );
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
            trend_str, risk_level, risk_class, cycle_status,
            bubble_meter, layers
        } = data;

        const rawScore = Number(cycleScore);
        const clampedScore = Math.max(0, Math.min(100, isNaN(rawScore) ? 50 : rawScore));

        const isGreenUp = typeof APP_CONFIG !== 'undefined' && APP_CONFIG.colorMode === 'green-up-red-down';
        const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
        const neutralColor = isDark ? '#facc15' : '#ca8a04';

        let activeColor = neutralColor;

        if (isGreenUp) {
            if (clampedScore < 25) { activeColor = '#dc2626'; }
            else if (clampedScore < 45) { activeColor = '#ef4444'; }
            else if (clampedScore <= 55) { activeColor = neutralColor; }
            else if (clampedScore <= 75) { activeColor = '#22c55e'; }
            else { activeColor = '#16a34a'; }
        } else {
            if (clampedScore < 25) { activeColor = '#16a34a'; }
            else if (clampedScore < 45) { activeColor = '#22c55e'; }
            else if (clampedScore <= 55) { activeColor = neutralColor; }
            else if (clampedScore <= 75) { activeColor = '#ea580c'; }
            else { activeColor = '#dc2626'; }
        }

        const trendTag = i18n.isEn()
            ? (cycle_status === 'warning' ? 'Divergent' : cycle_status === 'cooling' ? '↓ Pullback' : cycle_status === 'active' ? '↑ Rally' : '→ Range')
            : (trend_str || '→ 震荡');
        const riskTag = i18n.isEn()
            ? (cycle_status === 'warning' || cycle_status === 'cooling' ? 'Elevated' : cycle_status === 'active' ? 'Low' : 'Moderate')
            : (risk_level || '中等');
        const riskCls = risk_class || '';
        const riskClassAttr = (riskCls === 'high' || cycle_status === 'warning' || cycle_status === 'cooling')
            ? 'style="color: var(--color-danger); border-color: rgba(239, 68, 68, 0.3); background: rgba(239, 68, 68, 0.1);"'
            : '';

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
                <div class="svg-thermo-row" style="background: var(--bg-card); border: 1px solid var(--border-light); border-radius: 6px; padding: 7px 10px; margin-bottom: 5px;">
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
            <!-- 1. AI 市场动能与估值 -->
            <div id="sec-ai-momentum" class="market-section anchor-section" tabindex="-1">
                <div class="section-head">
                    <div class="section-head-title">
                        <h3 class="subsection-title">${i18n.pick('AI 市场动能与估值', 'AI Momentum & Valuation')}</h3>
                        <span class="comparison-date-badge">${i18n.pick('短线动能 · 估值温度', 'Momentum · Valuation')}</span>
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
                            <div class="ai-score-header">
                                <div class="ai-badge-label" style="display: flex; align-items: center; margin-bottom: 0;">
                                    <span>${i18n.pick('AI 估值与折现温度计', 'AI Valuation & Discount Meter')}</span>
                                    <button type="button" class="info-btn" id="info-ai-bubble" title="${i18n.pick('温度计说明', 'Valuation Notes')}" style="margin-left: 6px;"><i data-lucide="help-circle" width="14"></i></button>
                                </div>
                                <span class="ai-model-pill font-mono">10Y ${data.us_10y_yield || 4.25}%</span>
                            </div>
                            ${bubble_meter ? `
                                <div class="svg-thermo-container" style="gap: 2px;">
                                    ${renderThermoRow(i18n.pick('美国', 'US'), bubble_meter.us || {})}
                                    ${renderThermoRow(i18n.pick('中国', 'China'), bubble_meter.cn || {})}
                                </div>
                                <div style="font-size: 10px; color: var(--text-tertiary); padding-top: 2px; text-align: right;">
                                    ${i18n.pick(`折现锚定：10Y 美债收益率 ${data.us_10y_yield || 4.25}%`, `Discount Anchor: 10Y Treasury Yield ${data.us_10y_yield || 4.25}%`)}
                                </div>
                            ` : `<div class="text-secondary">${i18n.pick('暂无估值数据', 'No valuation data')}</div>`}
                        </div>
                    </div>
                </div>
            </div>

            <!-- 2. AI 产业链 7 层走势与拆解 (上 4×2 交互卡片 + 下全宽走势图) -->
            <div id="sec-ai-layers" class="market-section anchor-section" tabindex="-1">
                <div class="section-head">
                    <div class="section-head-title">
                        <h3 class="subsection-title">${i18n.pick('AI 产业链 7 层走势与拆解', 'AI 7-Layer Trends & Breakdown')}</h3>
                        <span class="comparison-date-badge" id="ai-comp-latest-date">${i18n.pick(`${totalLayers} 大层级 · ${totalTickers} 只标的`, `${totalLayers} Layers · ${totalTickers} Tickers`)}</span>
                        <button type="button" class="info-btn" id="info-ai-layers" title="${i18n.pick('层级与走势说明', 'Layer & Trend Notes')}"><i data-lucide="help-circle" width="14"></i></button>
                    </div>
                    <div class="period-pills" id="ai-comp-period-pills">
                        <button type="button" class="period-pill ${this._compPeriod === '1m' ? 'active' : ''}" data-period="1m">${i18n.pick('近1月', '1M')}</button>
                        <button type="button" class="period-pill ${this._compPeriod === '3m' ? 'active' : ''}" data-period="3m">${i18n.pick('近3月', '3M')}</button>
                        <button type="button" class="period-pill ${this._compPeriod === '6m' ? 'active' : ''}" data-period="6m">${i18n.pick('近半年', '6M')}</button>
                        <button type="button" class="period-pill ${this._compPeriod === 'ytd' ? 'active' : ''}" data-period="ytd">${i18n.pick('今年以来', 'YTD')}</button>
                        <button type="button" class="period-pill ${this._compPeriod === '1y' ? 'active' : ''}" data-period="1y">${i18n.pick('近1年', '1Y')}</button>
                    </div>
                </div>
                <div class="card comparison-card ai-unified-card" style="width: 100%;">
                    <div id="ai-layers-grid" class="ai-layer-tiles-grid"></div>
                    <div class="ai-unified-chart-wrap">
                        <div id="ai-layers-comparison-chart" style="width: 100%; height: 380px;">
                            <div class="loading">${i18n.pick('加载中...', 'Loading...')}</div>
                        </div>
                    </div>
                </div>
            </div>

            <!-- 3. 大模型能力榜 (OpenRouter Benchmarks) -->
            <div id="sec-ai-models" class="market-section anchor-section" tabindex="-1">
                <div class="section-head">
                    <div class="section-head-title">
                        <h3 class="subsection-title">${i18n.pick('大模型能力榜', 'AI Model Benchmarks')}</h3>
                        <span class="comparison-date-badge" id="ai-bench-meta-badge">OpenRouter Benchmarks</span>
                        <button type="button" class="info-btn" id="info-ai-models" title="${i18n.pick('榜单说明', 'Benchmark Notes')}"><i data-lucide="help-circle" width="14"></i></button>
                    </div>
                    <div class="period-pills" id="ai-bench-cat-pills">
                        <button type="button" class="period-pill ${this._benchCategory === 'intelligence' ? 'active' : ''}" data-bench-cat="intelligence">${i18n.pick('综合智能', 'Intelligence')}</button>
                        <button type="button" class="period-pill ${this._benchCategory === 'coding_agent' ? 'active' : ''}" data-bench-cat="coding_agent">${i18n.pick('编程 Agent', 'Coding Agent')}</button>
                        <button type="button" class="period-pill ${this._benchCategory === 'finance' ? 'active' : ''}" data-bench-cat="finance">${i18n.pick('金融财会', 'Finance')}</button>
                        <button type="button" class="period-pill ${this._benchCategory === 'gpqa' ? 'active' : ''}" data-bench-cat="gpqa">${i18n.pick('GPQA 科学', 'GPQA')}</button>
                    </div>
                </div>
                <div class="card ai-bench-card" id="ai-bench-card">
                    <div class="ai-bench-empty">${i18n.pick('正在加载 OpenRouter 能力榜...', 'Loading OpenRouter benchmarks...')}</div>
                </div>
            </div>
        `;

        container.innerHTML = html;
        container.classList.remove('loading');

        this.renderLayerTiles(layers);
        this.bindComparisonEvents();
        this.bindBenchmarkEvents();
        this.bindInfoButtons(data);

        if (this._layersComparison) {
            this.syncComparisonUI();
        }
        if (this._benchmarks) {
            this.renderBenchmarks();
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
                    { layer: 'L2 Memory / Foundry / Net', weight: '20%', targets: 'MU, TSM, ASML, ANET, SK Hynix, Samsung, Kioxia, SNDK' },
                    { layer: 'L3 Servers & Cooling', weight: '15%', targets: 'SMCI, DELL, VRT' },
                    { layer: 'L4 Cloud & Hyperscale', weight: '10%', targets: 'MSFT, GOOGL, AMZN, META, ORCL, SPCX' },
                    { layer: 'L5 Models & AI Software', weight: '10%', targets: 'ANT, PLTR, NOW, CRM' },
                    { layer: 'L6 China A-Share Core', weight: '10%', targets: 'Cambricon, Hygon, Innolight, Eoptolink, Foxconn Ind., Inspur, Victory Giant, iFlytek, CXMT' }
                ] : [
                    { layer: 'L0 能源电力', weight: '10%', targets: 'GEV, CEG, VST, ETN' },
                    { layer: 'L1 算力芯片', weight: '25%', targets: 'NVDA, AMD, AVGO, ARM, MRVL' },
                    { layer: 'L2 存储代工与互联', weight: '20%', targets: 'MU, TSM, ASML, ANET, SK海力士, 三星电子, 铠侠, 闪迪' },
                    { layer: 'L3 服务器与液冷基建', weight: '15%', targets: 'SMCI, DELL, VRT' },
                    { layer: 'L4 云计算与超算', weight: '10%', targets: 'MSFT, GOOGL, AMZN, META, ORCL, SPCX' },
                    { layer: 'L5 模型与软件', weight: '10%', targets: 'ANT, PLTR, NOW, CRM' },
                    { layer: 'L6 A股核心标的', weight: '10%', targets: '寒武纪, 海光, 旭创, 新易盛, 工业富联, 浪潮, 胜宏, 讯飞, 长鑫科技' }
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
                            <div style="padding: 5px 8px; background: rgba(255,255,255,0.03); border-radius: 4px;"><strong style="color: var(--color-primary, #3b82f6);">L2 Memory, Foundry &amp; Net</strong>: MU, TSM, ASML, ANET, SK Hynix, Samsung, Kioxia, SNDK.</div>
                            <div style="padding: 5px 8px; background: rgba(255,255,255,0.03); border-radius: 4px;"><strong style="color: var(--color-primary, #3b82f6);">L3 Servers &amp; Liquid Cooling</strong>: SMCI, VRT, DELL.</div>
                            <div style="padding: 5px 8px; background: rgba(255,255,255,0.03); border-radius: 4px;"><strong style="color: var(--color-primary, #3b82f6);">L4 Cloud &amp; Hyperscale</strong>: MSFT, GOOGL, AMZN, META, ORCL, SPCX.</div>
                            <div style="padding: 5px 8px; background: rgba(255,255,255,0.03); border-radius: 4px;"><strong style="color: var(--color-primary, #3b82f6);">L5 Models &amp; AI Software</strong>: ANT, PLTR, NOW, CRM.</div>
                            <div style="padding: 5px 8px; background: rgba(255,255,255,0.03); border-radius: 4px;"><strong style="color: var(--color-primary, #3b82f6);">L6 China A-Share Core</strong>: Cambricon, Hygon, Innolight, Eoptolink, Foxconn Ind., Inspur, Victory Giant, iFlytek, CXMT.</div>
                        </div>
                        <div style="margin-top: 8px; font-size: 10.5px; color: var(--text-tertiary); line-height: 1.5;">
                            Compares cumulative equal-weighted returns (forward-adjusted daily close, rebased to 0.00% at period start; US/CN holiday gaps forward-filled) against <strong>QQQ</strong>. Click a card to toggle its curve, or click <strong>Details</strong> for 1D/5D/20D/YTD/1Y ticker tables.
                        </div>
                    </div>` : `
                    <div class="ai-info-modal" style="white-space: normal; font-size: 12px; color: var(--text-primary);">
                        <div style="font-weight: 600; font-size: 12px; margin-bottom: 6px;">AI 产业链 7 层结构 (L0–L6)：</div>
                        <div style="display: flex; flex-direction: column; gap: 5px; font-size: 11px;">
                            <div style="padding: 5px 8px; background: rgba(255,255,255,0.03); border-radius: 4px;"><strong style="color: var(--color-primary, #3b82f6);">L0 能源电力基建</strong>：GEV、CEG、VST、ETN。</div>
                            <div style="padding: 5px 8px; background: rgba(255,255,255,0.03); border-radius: 4px;"><strong style="color: var(--color-primary, #3b82f6);">L1 算力芯片与架构</strong>：NVDA、AMD、AVGO、ARM、MRVL、SMH、SOXX。</div>
                            <div style="padding: 5px 8px; background: rgba(255,255,255,0.03); border-radius: 4px;"><strong style="color: var(--color-primary, #3b82f6);">L2 存储代工与互联</strong>：MU、TSM、ASML、ANET、SK海力士、三星电子、铠侠、闪迪。</div>
                            <div style="padding: 5px 8px; background: rgba(255,255,255,0.03); border-radius: 4px;"><strong style="color: var(--color-primary, #3b82f6);">L3 服务器与液冷基建</strong>：SMCI、VRT、DELL。</div>
                            <div style="padding: 5px 8px; background: rgba(255,255,255,0.03); border-radius: 4px;"><strong style="color: var(--color-primary, #3b82f6);">L4 云计算与超算</strong>：MSFT、GOOGL、AMZN、META、ORCL、SPCX。</div>
                            <div style="padding: 5px 8px; background: rgba(255,255,255,0.03); border-radius: 4px;"><strong style="color: var(--color-primary, #3b82f6);">L5 模型与软件</strong>：ANT、PLTR、NOW、CRM。</div>
                            <div style="padding: 5px 8px; background: rgba(255,255,255,0.03); border-radius: 4px;"><strong style="color: var(--color-primary, #3b82f6);">L6 A股核心龙头</strong>：寒武纪、海光信息、中际旭创、新易盛、工业富联、浪潮信息、胜宏科技、科大讯飞、长鑫科技。</div>
                        </div>
                        <div style="margin-top: 8px; font-size: 10.5px; color: var(--text-tertiary); line-height: 1.5;">
                            底层采用前复权日线收盘价（以所选周期起点归零对比，中美休市日自动前向填充），并以 <strong>纳指100 (QQQ)</strong> 为基准。点击卡片切换曲线显隐，点击「明细」查看成分股 1D/5D/20D/YTD/1Y 涨跌与估值。
                        </div>
                    </div>`;
                utils.showInfoModal(isEn ? 'AI 7-Layer Trends & Breakdown' : 'AI 产业链 7 层走势与拆解说明', bodyHtml);
            };
        }

        const modelsBtn = document.getElementById('info-ai-models');
        if (modelsBtn) {
            modelsBtn.onclick = (e) => {
                e.stopPropagation();
                const bodyHtml = isEn ? `
                    <div class="ai-info-modal" style="white-space: normal; font-size: 12px; color: var(--text-primary); line-height: 1.55;">
                        <p style="margin: 0 0 6px 0;">Powered by the official <strong>OpenRouter Benchmarks API</strong> (<code>/api/v1/benchmarks</code>, CC BY 4.0), combining Artificial Analysis indices and OpenRouter's own GPQA Diamond evaluations.</p>
                        <ul style="margin: 6px 0 0 18px; padding: 0; color: var(--text-secondary); font-size: 11.5px;">
                            <li><strong>Intelligence / Coding Agent / Finance</strong>: Artificial Analysis index scores, deduplicated to each model's best evaluated configuration.</li>
                            <li><strong>GPQA</strong>: OpenRouter's live GPQA Diamond accuracy median across providers, alongside average cost per task.</li>
                            <li><strong>7D Tokens</strong>: Real paid usage volume from OpenRouter <code>/datasets/rankings-daily</code> (trailing 7 days).</li>
                            <li>Cached 6 hours with 7-day stale fallback.</li>
                        </ul>
                    </div>` : `
                    <div class="ai-info-modal" style="white-space: normal; font-size: 12px; color: var(--text-primary); line-height: 1.55;">
                        <p style="margin: 0 0 6px 0;">数据直连官方 <strong>OpenRouter Benchmarks API</strong>（<code>/api/v1/benchmarks</code>，CC BY 4.0），汇聚 Artificial Analysis 评测指数与 OpenRouter 自跑 GPQA Diamond 科学推理榜单。</p>
                        <ul style="margin: 6px 0 0 18px; padding: 0; color: var(--text-secondary); font-size: 11.5px;">
                            <li><strong>综合智能 / 编程 Agent / 金融财会</strong>：取自 Artificial Analysis 指数，同一模型按最高配置成绩去重排名。</li>
                            <li><strong>GPQA 科学</strong>：OpenRouter 自跑 GPQA Diamond 跨供应商准确率中位数及单题平均成本。</li>
                            <li><strong>7日调用</strong>：叠加 OpenRouter <code>/datasets/rankings-daily</code> 近 7 日真实付费调用 Token 量。</li>
                            <li>6 小时热缓存 + 7 天陈旧兜底。</li>
                        </ul>
                    </div>`;
                utils.showInfoModal(isEn ? 'AI Model Benchmarks Notes' : '大模型能力榜说明', bodyHtml);
            };
        }

        if (window.lucide) {
            lucide.createIcons();
        }
    }
}
