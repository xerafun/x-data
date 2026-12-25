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
        const brand = document.querySelector('.brand');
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
        if (!refreshBtn) return;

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
            global: 'Tracking global macro, equity valuations, USD FX & sovereign rates across 8 economies on Data.XeraFun (@xerafun)',
            '13f': 'Exploring quarterly U.S. SEC 13F institutional holdings & overlap on Data.XeraFun (@xerafun)',
            ai: 'Monitoring the 7-layer AI supply chain & hyperscaler CapEx cycle on Data.XeraFun (@xerafun)',
            gold: 'Tracking spot gold, 10Y Treasury / DXY linkages & central bank reserves on Data.XeraFun (@xerafun)',
            qdii: 'Tracking cross-border QDII fund premiums & holdings on Data.XeraFun (@xerafun)'
        };
        const copyZh = {
            global: '在 Data.XeraFun 看全球宏观、主要指数估值、美元基准汇率与 8 大经济体利率数据 (@xerafun)',
            '13f': '在 Data.XeraFun 查看美股 SEC 13F 季度公开机构持仓与共同重仓分布 (@xerafun)',
            ai: '在 Data.XeraFun 追踪 7 层 AI 产业链动能与云巨头 CapEx 周期数据 (@xerafun)',
            gold: '在 Data.XeraFun 看黄金现货、美债/美元联动与各国央行黄金储备数据 (@xerafun)',
            qdii: '在 Data.XeraFun 查看 QDII 基金估值折溢价、限购状态与持仓拆解 (@xerafun)'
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
