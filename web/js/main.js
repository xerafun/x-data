// 主应用程序
// 依赖: utils.js, api.js, charts.js, modules/*.js

class App {
    constructor() {
        this.currentTab = 'global';
        this.lastUpdateTime = null;
        this.loadingTabs = new Set();
        this.loadedTabs = new Set();
        this.tabLoadedAt = new Map();
        this.refreshResetTimer = null;
        this.currentCycleTimes = [];
        this.currentCycleStale = false;
        this._retriedStale = false;
        this.tocObserver = null;
        this.tocSentinelObserver = null;
        this.tocLinksOverflowObserver = null;
        this.tocResizeObserver = null;
        this.tocActiveId = null;
        this.tocScrollRaf = null;
        this.tocSupportsNative = Boolean(
            window.CSS && typeof window.CSS.supports === 'function' && window.CSS.supports('scroll-target-group: auto')
        );

        // Controllers
        this.modules = {
            'global': new MarketController(),
            'ai': new AIMarketController(),
            'gold': new GoldController(),
            'qdii': new QDIIController(),
            '13f': new Sec13FController()
        };

        this.init();
    }

    get isRefreshing() {
        return this.loadingTabs.has(this.currentTab);
    }

    getPageTitle(tabId) {
        return window.i18n ? window.i18n.t('meta.title') : 'Data.XeraFun | Global Macro · 13F Holdings · Valuation · AI Supply Chain · Gold';
    }

    updatePageTitle(tabId) {
        document.title = this.getPageTitle(tabId);
    }

    async init() {
        // 设置事件监听器
        this.setupEventListeners();

        // 初始化标签切换
        this.initTabSwitching();

        // 初始化吸顶本页目录 (Scrollspy TOC)
        this.initSectionToc();

        // 初始化卡片标签切换
        this.initCardTabs();

        // 初始化语言切换监听器
        window.addEventListener('xdata:langchange', (e) => {
            this.handleLangChange(e.detail?.lang || 'en');
        });

        // 初始化工具提示
        this.initTooltips();

        // 初始化页面标题
        this.updatePageTitle(this.currentTab);

        // 加载初始数据
        await this.loadInitialData();
    }

    setupEventListeners() {
        // 窗口大小变化
        window.addEventListener('resize', utils.debounce(() => {
            if (window.charts) {
                window.charts.resize();
            }
        }, 250));

        // 键盘快捷键
        document.addEventListener('keydown', (event) => {
            if (event.ctrlKey || event.metaKey) {
                switch (event.key) {
                    case 'r':
                        event.preventDefault();
                        this.refreshCurrentTab();
                        break;
                    case '1':
                        event.preventDefault();
                        this.switchTab('global');
                        break;
                    case '2':
                        event.preventDefault();
                        this.switchTab('13f');
                        break;
                    case '3':
                        event.preventDefault();
                        this.switchTab('ai');
                        break;
                    case '4':
                        event.preventDefault();
                        this.switchTab('gold');
                        break;
                    case '5':
                        event.preventDefault();
                        if (!window.i18n || window.i18n.isZh()) {
                            this.switchTab('qdii');
                        }
                        break;
                }
            }
        });
    }

    initTabSwitching() {
        const tabButtons = document.querySelectorAll('.tab-btn');
        tabButtons.forEach(btn => {
            btn.addEventListener('click', () => {
                const tabId = btn.dataset.tab;
                if (this.currentTab === tabId) {
                    // 用户已经在当前 Tab，再次点击该 Tab 按钮，强制重新拉取刷新
                    this.loadTab(tabId, true);
                } else {
                    this.switchTab(tabId);
                }
            });
        });

        // 品牌/标题点击平滑跳转当前项目首页 (从任意子页面/子参数平滑返回首页)
        const brand = document.querySelector('.brand-sub') || document.querySelector('.brand');
        if (brand) {
            brand.addEventListener('click', (event) => {
                // 允许辅助键（如 Ctrl/Cmd/Shift 键或鼠标中键新标签页打开等原生行为）
                if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) {
                    return;
                }
                event.preventDefault();
                this.switchTab('global');
                window.scrollTo({ top: 0, behavior: 'smooth' });
            });
        }

        // 监听浏览器前进/后退
        window.addEventListener('popstate', () => {
            const urlTab = utils.getUrlParam('tab') || 'global';
            const legacyMap = { 'holdings': '13f' };
            const isZh = !window.i18n || window.i18n.isZh();
            const validTabs = isZh ? ['13f', 'global', 'ai', 'gold', 'qdii'] : ['13f', 'global', 'ai', 'gold'];
            const mappedTab = legacyMap[urlTab] || urlTab;
            const targetTab = validTabs.includes(mappedTab) ? mappedTab : 'global';
            if (this.currentTab !== targetTab) {
                this.switchTab(targetTab, false);
            }
        });
    }

    switchTab(tabId, updateHistory = true) {
        if (tabId === 'qdii' && window.i18n && window.i18n.isEn()) {
            tabId = 'global';
        }
        // 更新按钮状态
        document.querySelectorAll('.tab-btn').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.tab === tabId);
        });

        // 更新内容显示
        document.querySelectorAll('.tab-content').forEach(content => {
            content.classList.toggle('active', content.id === tabId);
        });

        this.currentTab = tabId;
        this.updatePageTitle(tabId);
        this.updateRefreshButtonState();
        this.refreshSectionToc(tabId);

        // 更新URL并清除其他非当前 Tab 的子级参数（如 filter, subtab 等）
        const url = new URL(window.location.href);
        if (tabId === 'global') {
            url.searchParams.delete('tab');
        } else {
            url.searchParams.set('tab', tabId);
        }
        if (tabId !== 'qdii') {
            url.searchParams.delete('filter');
            url.searchParams.delete('subtab');
        } else {
            const urlFilter = url.searchParams.get('filter') || url.searchParams.get('subtab');
            const validFilters = ['active', 'nasdaq100', 'sp500'];
            if (window.qdiiController) {
                if (urlFilter && validFilters.includes(urlFilter)) {
                    window.qdiiController.currentFilter = urlFilter;
                }
                if (window.qdiiController.currentFilter && window.qdiiController.currentFilter !== 'active') {
                    url.searchParams.set('filter', window.qdiiController.currentFilter);
                } else {
                    url.searchParams.delete('filter');
                    url.searchParams.delete('subtab');
                }
            } else if (urlFilter && validFilters.includes(urlFilter) && urlFilter !== 'active') {
                url.searchParams.set('filter', urlFilter);
            } else {
                url.searchParams.delete('filter');
                url.searchParams.delete('subtab');
            }
        }
        url.searchParams.delete('manager');
        url.searchParams.delete('index');
        url.searchParams.delete('code');
        url.searchParams.delete('symbol');

        if (updateHistory) {
            window.history.pushState({}, '', url.toString());
        } else {
            window.history.replaceState({}, '', url.toString());
        }

        // 懒加载：仅首次切换到该 Tab 或数据超过 30 分钟时加载数据
        const lastLoaded = this.tabLoadedAt.get(tabId) || 0;
        const isStale = (Date.now() - lastLoaded) > 30 * 60 * 1000;

        if (!this.loadedTabs.has(tabId) || isStale) {
            this.loadTab(tabId, false);
        } else {
            // 已加载过的 Tab，切换时触发图表重绘适配尺寸
            requestAnimationFrame(() => {
                if (window.charts && typeof window.charts.resize === 'function') {
                    window.charts.resize();
                }
            });
        }
    }

    initCardTabs() {
        const cardTabs = document.querySelectorAll('.card-tab');
        cardTabs.forEach(tab => {
            tab.addEventListener('click', (event) => {
                event.preventDefault();
                const targetId = tab.dataset.target;
                const card = tab.closest('.card');

                if (!card || !targetId) {
                    return;
                }

                // 更新标签状态
                card.querySelectorAll('.card-tab').forEach(t => {
                    t.classList.remove('active');
                });
                tab.classList.add('active');

                // 更新内容显示
                card.querySelectorAll('.fear-greed-container, [id^="us-"], [id^="cn-"]').forEach(content => {
                    content.classList.remove('active');
                });

                // 激活目标元素
                const targetElement = card.querySelector(`#${targetId}`);
                if (targetElement) {
                    targetElement.classList.add('active');
                }
            });
        });
    }

    initTooltips() {
        const infoButtons = document.querySelectorAll('.info-btn');
        const tooltip = document.getElementById('tooltip');
        if (!tooltip) return;

        infoButtons.forEach(btn => {
            const showTooltip = (event) => {
                const text = btn.dataset.tooltip;
                if (!text) return;

                tooltip.textContent = text;
                tooltip.classList.add('show');
                const rect = btn.getBoundingClientRect();
                tooltip.style.left = `${rect.left + rect.width / 2}px`;
                tooltip.style.top = `${rect.top - 10}px`;
                tooltip.style.transform = 'translate(-50%, -100%)';
            };

            const hideTooltip = () => {
                tooltip.classList.remove('show');
            };

            if (utils.isTouchDevice()) {
                btn.addEventListener('click', (event) => {
                    event.stopPropagation();
                    showTooltip(event);
                    setTimeout(hideTooltip, 3000);
                });
                document.addEventListener('click', hideTooltip);
            } else {
                btn.addEventListener('mouseenter', showTooltip);
                btn.addEventListener('mouseleave', hideTooltip);
            }
        });
    }

    async loadInitialData() {
        const urlTab = utils.getUrlParam('tab');
        const legacyMap = {
            'market-asia': 'global',
            'market-western': 'global',
            'market-cn': 'global',
            'cn': 'global',
            'market-us': 'global',
            'us': 'global',
            'market': 'global',
            'metals': 'gold',
            'etf': 'global',
            'valuation': 'global',
            'index-valuation': 'global',
            'chart': 'global',
            'charts': 'global',
            'holdings': '13f'
        };
        const isZh = !window.i18n || window.i18n.isZh();
        const validTabs = isZh ? ['13f', 'global', 'ai', 'gold', 'qdii'] : ['13f', 'global', 'ai', 'gold'];
        const targetTab = legacyMap[urlTab] || urlTab;

        if (targetTab && validTabs.includes(targetTab)) {
            this.switchTab(targetTab, false);
        } else {
            await this.loadTab('global', false);
        }
    }

    getActiveRefreshButton() {
        return document.getElementById('global-refresh-btn') || (() => {
            const activeTab = document.querySelector('.tab-content.active');
            return activeTab ? activeTab.querySelector('.refresh-btn') : null;
        })();
    }

    updateRefreshButtonState() {
        const isCurrentLoading = this.loadingTabs.has(this.currentTab);
        this.setRefreshButtonLoading(isCurrentLoading);
    }

    setRefreshButtonLoading(isLoading) {
        const refreshBtn = this.getActiveRefreshButton();
        if (refreshBtn) {
            if (isLoading) {
                if (!refreshBtn.dataset.originalHtml) {
                    refreshBtn.dataset.originalHtml = refreshBtn.innerHTML;
                }
                refreshBtn.disabled = true;
                refreshBtn.classList.add('refreshing');
                const loadingText = window.i18n ? window.i18n.t('nav.refreshing') : 'Refreshing...';
                refreshBtn.innerHTML = `<i data-lucide="loader-2" class="spin" width="14"></i> <span>${loadingText}</span>`;
            } else {
                refreshBtn.disabled = false;
                refreshBtn.classList.remove('refreshing');
                const idleText = window.i18n ? window.i18n.t('nav.refresh') : 'Refresh';
                if (refreshBtn.dataset.originalHtml) {
                    delete refreshBtn.dataset.originalHtml;
                }
                refreshBtn.innerHTML = `<i data-lucide="refresh-cw" width="14"></i> <span data-i18n="nav.refresh">${idleText}</span>`;
            }
        }

        const tocRefreshBtn = document.getElementById('toc-refresh-btn');
        if (tocRefreshBtn) {
            tocRefreshBtn.disabled = isLoading;
            tocRefreshBtn.classList.toggle('refreshing', isLoading);
            tocRefreshBtn.innerHTML = isLoading
                ? '<i data-lucide="loader-2" class="spin" width="12"></i>'
                : '<i data-lucide="refresh-cw" width="12"></i>';
        }

        if (window.lucide) lucide.createIcons();
    }

    armRefreshButtonFallback() {
        if (this.refreshResetTimer) {
            clearTimeout(this.refreshResetTimer);
        }

        this.refreshResetTimer = setTimeout(() => {
            this.loadingTabs.clear();
            this.updateRefreshButtonState();
            this.refreshResetTimer = null;
        }, 20000);
    }

    clearRefreshButtonFallback() {
        if (this.loadingTabs.size === 0 && this.refreshResetTimer) {
            clearTimeout(this.refreshResetTimer);
            this.refreshResetTimer = null;
        }
    }

    handleLangChange(lang) {
        this.updatePageTitle(this.currentTab);
        this.updateRefreshButtonState();

        if (lang === 'en' && this.currentTab === 'qdii') {
            this.switchTab('global', false);
        }

        this.refreshSectionToc(this.currentTab);

        // Re-render all loaded controllers in-place from cached data (zero redundant API scrapes)
        const hooks = [
            window.marketController,
            window.chartController,
            window.sec13fController,
            window.aiMarketController,
            window.goldController,
            window.qdiiController
        ];
        hooks.forEach(ctrl => {
            if (ctrl && typeof ctrl.onLangChange === 'function') {
                try { ctrl.onLangChange(lang); } catch (e) { console.error('onLangChange error:', e); }
            }
        });
        Object.values(this.modules || {}).forEach(ctrl => {
            if (ctrl && !hooks.includes(ctrl) && typeof ctrl.onLangChange === 'function') {
                try { ctrl.onLangChange(lang); } catch (e) { console.error('onLangChange error:', e); }
            }
        });

        requestAnimationFrame(() => {
            if (window.charts && typeof window.charts.resize === 'function') {
                window.charts.resize();
            }
            if (window.lucide) lucide.createIcons();
        });
    }

    async refreshCurrentTab(forceBackend = false) {
        return this.loadTab(this.currentTab, forceBackend);
    }

    async loadTab(tabId, forceBackend = false) {
        const targetTab = tabId || this.currentTab;
        if (!targetTab) return false;

        if (!navigator.onLine) {
            return false;
        }

        if (this.loadingTabs.has(targetTab)) {
            return false;
        }

        this.loadingTabs.add(targetTab);
        const tabSectionEl = document.getElementById(targetTab);
        const isRefreshingLoaded = this.loadedTabs.has(targetTab) && tabSectionEl;
        if (isRefreshingLoaded) {
            tabSectionEl.classList.add('is-refreshing');
        }
        this.currentCycleTimes = [];
        this.currentCycleStale = false;

        // 清除前端缓存，并让本轮请求绕过浏览器/代理缓存
        if (forceBackend) {
            api.startForceRefresh();
        }

        this.updateRefreshButtonState();
        this.armRefreshButtonFallback();

        let isLoadedOk = true;
        try {
            // Delegate to Module
            const controller = this.modules[targetTab];
            if (controller) {
                const res = await controller.loadData();
                if (res === false) {
                    isLoadedOk = false;
                }
            } else {
                console.error('No controller found for tab:', targetTab);
                isLoadedOk = false;
            }

            if (isLoadedOk) {
                // 关键防错：使用固定的 targetTab，绝不可使用异步等待期间可能已被切走的 this.currentTab
                this.loadedTabs.add(targetTab);
                this.tabLoadedAt.set(targetTab, Date.now());
            }
            this.updateGlobalTime();

            // 若当前用户正停留在此 Tab，且含有图表，触发一次尺寸适配重绘
            if (this.currentTab === targetTab) {
                this.refreshSectionToc(targetTab);
                requestAnimationFrame(() => {
                    if (window.charts && typeof window.charts.resize === 'function') {
                        window.charts.resize();
                    }
                });
            }

            if (this.currentCycleStale) {
                if (window.utils && typeof window.utils.showStaleWarning === 'function') {
                    window.utils.showStaleWarning();
                }
                if (!this._retriedStale) {
                    this._retriedStale = true;
                    setTimeout(() => {
                        if (!this.loadingTabs.has(targetTab) && this.currentCycleStale) {
                            api.clearLocalCache();
                            this.loadTab(targetTab, true);
                        }
                    }, 5000);
                }
            } else {
                this._retriedStale = false;
                if (window.utils && typeof window.utils.hideStaleWarning === 'function') {
                    window.utils.hideStaleWarning();
                }
            }
        } catch (error) {
            console.error(`刷新 [${targetTab}] 数据失败:`, error);
            isLoadedOk = false;
        } finally {
            if (isRefreshingLoaded) {
                tabSectionEl.classList.remove('is-refreshing');
            }
            if (forceBackend) {
                api.endForceRefresh();
            }
            this.loadingTabs.delete(targetTab);
            this.clearRefreshButtonFallback();
            this.updateRefreshButtonState();
        }

        return isLoadedOk;
    }

    getSectionTocConfig(tabId) {
        const configs = {
            global: [
                { id: 'sec-global-indices', labelKey: 'toc.global.indices', fallbackEn: 'Indices', fallbackZh: '指数走势' },
                { id: 'sec-global-valuation', labelKey: 'toc.global.valuation', fallbackEn: 'Valuation', fallbackZh: '估值温度计' },
                { id: 'sec-global-fx', labelKey: 'toc.global.fx', fallbackEn: 'FX Rates', fallbackZh: '全球汇率' },
                { id: 'sec-global-rates', labelKey: 'toc.global.rates', fallbackEn: 'Sovereign Rates', fallbackZh: '全球利率' }
            ],
            '13f': [
                { id: 'sec-13f-rankings', labelKey: 'toc.13f.rankings', fallbackEn: 'Filers', fallbackZh: '机构榜单' },
                { id: 'sec-13f-comparison', labelKey: 'toc.13f.comparison', fallbackEn: 'Performance', fallbackZh: '走势对比' },
                { id: 'sec-13f-consensus', labelKey: 'toc.13f.consensus', fallbackEn: 'Overlap', fallbackZh: '重仓共识' }
            ],
            ai: [
                { id: 'sec-ai-momentum', labelKey: 'toc.ai.momentum', fallbackEn: 'Momentum & Valuation', fallbackZh: '动能与估值' },
                { id: 'sec-ai-layers', labelKey: 'toc.ai.layers', fallbackEn: '7-Layer Trends', fallbackZh: '7层走势与拆解' },
                { id: 'sec-ai-models', labelKey: 'toc.ai.models', fallbackEn: 'Benchmarks', fallbackZh: '模型能力榜' }
            ],
            gold: [
                { id: 'sec-gold-prices', labelKey: 'toc.gold.prices', fallbackEn: 'Prices & Heat', fallbackZh: '价格与技术' },
                { id: 'sec-gold-macro', labelKey: 'toc.gold.macro', fallbackEn: '10Y Yield vs Gold', fallbackZh: '美债联动' },
                { id: 'sec-gold-flows', labelKey: 'toc.gold.flows', fallbackEn: 'PBOC & ETF', fallbackZh: '央行与ETF' },
                { id: 'sec-gold-reserves', labelKey: 'toc.gold.reserves', fallbackEn: 'Global Top 10', fallbackZh: '全球储备' }
            ],
            qdii: [
                { id: 'sec-qdii-quota', labelKey: 'toc.qdii.quota', fallbackEn: 'Approval Quota', fallbackZh: '审批额度' },
                { id: 'sec-qdii-funds', labelKey: 'toc.qdii.funds', fallbackEn: 'Fund Picker', fallbackZh: '基金精选' }
            ]
        };
        return configs[tabId] || [];
    }

    initSectionToc() {
        const tocEl = document.getElementById('section-toc');
        const sentinel = document.getElementById('section-toc-sentinel');
        const topBtn = document.getElementById('section-toc-top');
        if (!tocEl) return;

        if (sentinel && 'IntersectionObserver' in window) {
            if (this.tocSentinelObserver) {
                this.tocSentinelObserver.disconnect();
            }
            this.tocSentinelObserver = new IntersectionObserver((entries) => {
                const entry = entries[0];
                if (!entry) return;
                tocEl.classList.toggle('is-stuck', !entry.isIntersecting);
                requestAnimationFrame(() => this.updateTocOverflowState());
            }, {
                rootMargin: '-48px 0px 0px 0px',
                threshold: 0
            });
            this.tocSentinelObserver.observe(sentinel);
        }

        const linksEl = document.getElementById('section-toc-links');
        if (typeof ResizeObserver === 'function') {
            if (this.tocResizeObserver) {
                this.tocResizeObserver.disconnect();
            }
            this.tocResizeObserver = new ResizeObserver(() => {
                this.updateTocOverflowState();
            });
            this.tocResizeObserver.observe(tocEl);
            if (linksEl) {
                this.tocResizeObserver.observe(linksEl);
            }
        } else {
            window.addEventListener('resize', () => {
                this.updateTocOverflowState();
            }, { passive: true });
        }

        window.addEventListener('scroll', () => {
            if (this.tocScrollRaf) return;
            this.tocScrollRaf = requestAnimationFrame(() => {
                this.tocScrollRaf = null;
                if (this.tocSupportsNative) {
                    this.syncTocAriaCurrent();
                } else {
                    this.syncTocEdgeState();
                }
            });
        }, { passive: true });

        if (topBtn) {
            topBtn.addEventListener('click', () => {
                const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
                window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
            });
        }

        if (this.tocSupportsNative) {
            document.addEventListener('scrollend', () => {
                this.syncTocAriaCurrent();
            }, { passive: true });
        }

        this.refreshSectionToc(this.currentTab);
    }

    refreshSectionToc(tabId = this.currentTab) {
        if (tabId !== this.currentTab) return;
        const tocEl = document.getElementById('section-toc');
        const linksEl = document.getElementById('section-toc-links');
        if (!tocEl || !linksEl) return;

        const items = this.getSectionTocConfig(tabId);
        if (!items || items.length === 0) {
            tocEl.hidden = true;
            tocEl.classList.remove('is-stuck');
            linksEl.innerHTML = '';
            this.tocActiveId = null;
            if (this.tocObserver) {
                this.tocObserver.disconnect();
                this.tocObserver = null;
            }
            return;
        }

        const isZh = Boolean(window.i18n && window.i18n.isZh());
        const eyebrowEl = document.getElementById('section-toc-eyebrow');
        if (eyebrowEl) {
            const tabLabels = { global: 'Global', '13f': '13F', ai: 'AI', gold: 'Gold', qdii: 'QDII' };
            eyebrowEl.textContent = tabLabels[tabId] || tabId;
        }
        tocEl.hidden = false;
        linksEl.innerHTML = items.map(item => {
            const label = (window.i18n && typeof window.i18n.t === 'function')
                ? window.i18n.t(item.labelKey)
                : (isZh ? item.fallbackZh : item.fallbackEn);
            const finalLabel = (!label || label === item.labelKey)
                ? (isZh ? item.fallbackZh : item.fallbackEn)
                : label;
            return `<a class="section-toc-link" href="#${item.id}" data-toc-target="${item.id}" aria-current="false"><span class="section-toc-dot" aria-hidden="true"></span><span>${finalLabel}</span></a>`;
        }).join('');

        linksEl.querySelectorAll('.section-toc-link').forEach(link => {
            link.addEventListener('click', (event) => {
                event.preventDefault();
                const targetId = link.dataset.tocTarget;
                const target = targetId ? document.getElementById(targetId) : null;
                const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
                if (target) {
                    target.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
                    try {
                        target.focus({ preventScroll: true });
                    } catch (e) {}
                    if (this.tocSupportsNative) {
                        requestAnimationFrame(() => this.syncTocAriaCurrent());
                    } else {
                        this.setTocActiveLink(targetId);
                    }
                } else {
                    window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
                }
            });
        });

        this.bindTocScrollSpy(items);
        requestAnimationFrame(() => this.updateTocOverflowState());
    }

    updateTocOverflowState() {
        const tocEl = document.getElementById('section-toc');
        const linksEl = document.getElementById('section-toc-links');
        if (!tocEl || !linksEl || tocEl.hidden) return;

        const hasOverflow = linksEl.scrollWidth > linksEl.clientWidth + 2;
        tocEl.classList.toggle('has-toc-overflow', hasOverflow);

        const supportsScrollTimeline = Boolean(
            window.CSS && typeof window.CSS.supports === 'function' && window.CSS.supports('animation-timeline', 'scroll()')
        );
        if (supportsScrollTimeline) return;

        if (this.tocLinksOverflowObserver) {
            this.tocLinksOverflowObserver.disconnect();
            this.tocLinksOverflowObserver = null;
        }
        if (!hasOverflow) {
            linksEl.classList.remove('more-start', 'more-end');
            return;
        }
        const first = linksEl.firstElementChild;
        const last = linksEl.lastElementChild;
        if (!first || !last || !('IntersectionObserver' in window)) return;

        this.tocLinksOverflowObserver = new IntersectionObserver((entries) => {
            entries.forEach((entry) => {
                if (entry.target === first) {
                    linksEl.classList.toggle('more-start', entry.intersectionRatio < 1);
                } else if (entry.target === last) {
                    linksEl.classList.toggle('more-end', entry.intersectionRatio < 1);
                }
            });
        }, {
            root: linksEl,
            threshold: 1,
            rootMargin: '1px'
        });
        this.tocLinksOverflowObserver.observe(first);
        this.tocLinksOverflowObserver.observe(last);
    }

    bindTocScrollSpy(items) {
        if (this.tocObserver) {
            this.tocObserver.disconnect();
            this.tocObserver = null;
        }

        if (this.tocSupportsNative) {
            requestAnimationFrame(() => this.syncTocAriaCurrent());
            return;
        }

        const targets = items
            .map(item => document.getElementById(item.id))
            .filter(Boolean);

        if (targets.length === 0 || !('IntersectionObserver' in window)) {
            if (items[0]) {
                this.setTocActiveLink(items[0].id);
            }
            return;
        }

        const visibleIds = new Set();
        this.tocObserver = new IntersectionObserver((entries) => {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    visibleIds.add(entry.target.id);
                } else {
                    visibleIds.delete(entry.target.id);
                }
            });
            const match = items.find(item => visibleIds.has(item.id));
            if (match) {
                this.setTocActiveLink(match.id);
            } else {
                this.syncTocEdgeState();
            }
        }, {
            rootMargin: '-104px 0px -55% 0px',
            threshold: 0
        });

        targets.forEach(el => this.tocObserver.observe(el));
        this.setTocActiveLink(targets[0].id);
    }

    syncTocEdgeState() {
        const items = this.getSectionTocConfig(this.currentTab);
        if (!items || items.length === 0) return;
        const targets = items.map(item => document.getElementById(item.id)).filter(Boolean);
        if (targets.length === 0) return;

        if (window.scrollY < 40) {
            this.setTocActiveLink(targets[0].id);
            return;
        }
        const atBottom = (window.innerHeight + window.scrollY) >= (document.documentElement.scrollHeight - 24);
        if (atBottom) {
            this.setTocActiveLink(targets[targets.length - 1].id);
        }
    }

    setTocActiveLink(targetId) {
        if (!targetId) return;
        const linksEl = document.getElementById('section-toc-links');
        if (!linksEl) return;

        const changed = this.tocActiveId !== targetId;
        this.tocActiveId = targetId;

        linksEl.querySelectorAll('.section-toc-link').forEach(link => {
            const isActive = link.dataset.tocTarget === targetId;
            link.classList.toggle('target-current', isActive);
            link.setAttribute('aria-current', isActive ? 'true' : 'false');
            if (isActive && changed && typeof link.scrollIntoView === 'function') {
                try {
                    link.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'auto' });
                } catch (e) {}
            }
        });
    }

    syncTocAriaCurrent() {
        const linksEl = document.getElementById('section-toc-links');
        if (!linksEl) return;

        let currentLink = null;
        try {
            currentLink = linksEl.querySelector('.section-toc-link:target-current');
        } catch (e) {
            return;
        }

        const items = this.getSectionTocConfig(this.currentTab);
        if (!currentLink && window.scrollY < 40 && items.length > 0) {
            currentLink = linksEl.querySelector(`.section-toc-link[data-toc-target="${items[0].id}"]`);
        }

        const newId = currentLink ? currentLink.dataset.tocTarget : null;
        const changed = this.tocActiveId !== newId;
        this.tocActiveId = newId;

        linksEl.querySelectorAll('.section-toc-link').forEach(link => {
            const isActive = link === currentLink;
            link.setAttribute('aria-current', isActive ? 'true' : 'false');
            if (isActive && changed && typeof link.scrollIntoView === 'function') {
                try {
                    link.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'auto' });
                } catch (e) {}
            }
        });
    }

    getShareToXUrl(tabId = this.currentTab) {
        const tab = tabId || this.currentTab || 'global';
        const isZh = Boolean(window.i18n && window.i18n.isZh());

        const shareUrl = new URL('https://data.xerafun.com/');
        if (tab !== 'global') {
            shareUrl.searchParams.set('tab', tab);
        }
        if (isZh) {
            shareUrl.searchParams.set('lang', 'zh');
        }

        const copyEn = {
            global: 'Data.XeraFun — Global Macro, Valuation & FX (@xerafun)',
            '13f': 'Data.XeraFun — SEC 13F Holdings (@xerafun)',
            ai: 'Data.XeraFun — AI Supply Chain (@xerafun)',
            gold: 'Data.XeraFun — Gold & Macro (@xerafun)',
            qdii: 'Data.XeraFun — QDII Tracker (@xerafun)'
        };
        const copyZh = {
            global: 'Data.XeraFun｜全球宏观、估值与汇率 (@xerafun)',
            '13f': 'Data.XeraFun｜美股 13F 公开持仓 (@xerafun)',
            ai: 'Data.XeraFun｜AI 产业链监控 (@xerafun)',
            gold: 'Data.XeraFun｜黄金与宏观联动 (@xerafun)',
            qdii: 'Data.XeraFun｜QDII 跨境基金 (@xerafun)'
        };

        const text = (isZh ? copyZh[tab] : copyEn[tab]) || (isZh ? copyZh.global : copyEn.global);
        const intent = new URL('https://x.com/intent/tweet');
        intent.searchParams.set('text', text);
        intent.searchParams.set('url', shareUrl.toString());
        return intent.toString();
    }

    shareCurrentTabToX() {
        const url = this.getShareToXUrl(this.currentTab);
        window.open(url, '_blank', 'noopener,noreferrer');
    }

    reportDataTime(timeStr) {
        if (!timeStr) return;
        
        // Handle "YYYY-MM-DD HH:mm:ss" format returned by some Python endpoints
        let parsed = new Date(timeStr);
        if (isNaN(parsed.getTime()) && typeof timeStr === 'string') {
            parsed = new Date(timeStr.replace(' ', 'T'));
        }
        
        if (!isNaN(parsed.getTime())) {
            this.currentCycleTimes.push(parsed);
        }
    }

    markStale() {
        this.currentCycleStale = true;
    }

    updateGlobalTime() {
        const timeElement = document.getElementById('global-update-time');
        
        let displayTime = new Date();
        if (this.currentCycleTimes && this.currentCycleTimes.length > 0) {
            // Find the most recent update time (max)
            displayTime = new Date(Math.max(...this.currentCycleTimes));
        }

        const timeStr = displayTime.toLocaleTimeString('zh-CN', { hour12: false });

        if (timeElement) timeElement.textContent = timeStr;

        this.lastUpdateTime = displayTime;
    }
}

// Global App Instance
window.addEventListener('DOMContentLoaded', () => {
    if (window.lucide) lucide.createIcons();
    window.app = new App();
});
