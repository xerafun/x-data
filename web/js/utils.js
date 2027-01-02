// 工具函数模块

class Utils {
    // 格式化数字
    static formatNumber(value, precision = 2) {
        if (value === null || value === undefined || isNaN(value)) {
            return '--';
        }

        const num = parseFloat(value);

        if (Math.abs(num) >= 1e8) {
            return `${(num / 1e8).toFixed(precision)}亿`;
        } else if (Math.abs(num) >= 1e4) {
            return `${(num / 1e4).toFixed(precision)}万`;
        } else {
            return num.toFixed(precision);
        }
    }

    // 格式化百分比
    static formatPercentage(value, precision = 2) {
        if (value === null || value === undefined || isNaN(value)) {
            return '--';
        }

        const num = parseFloat(value);
        const formatted = num.toFixed(precision);
        return `${formatted}%`;
    }

    // 格式化价格变化 (由全局配置 APP_CONFIG 统一驱动，默认红涨绿跌)
    static formatChange(value, precision = 2, market = 'cn') {
        if (value === null || value === undefined || isNaN(value)) {
            return { text: '--', class: '' };
        }

        const num = parseFloat(value);
        const formatted = num.toFixed(precision);
        const text = num > 0 ? `+${formatted}%` : `${formatted}%`;

        // 全项目统一颜色方案：由 APP_CONFIG 统一配置 (默认红涨绿跌)
        const className = typeof APP_CONFIG !== 'undefined' 
            ? APP_CONFIG.getChangeClass(num) 
            : (num > 0 ? 'text-up' : num < 0 ? 'text-down' : '');
        return { text, class: className };
    }

    // 格式化时间
    static formatTime(timestamp) {
        if (!timestamp) return '--';

        try {
            const date = new Date(timestamp);
            return date.toLocaleString('zh-CN', {
                year: 'numeric',
                month: '2-digit',
                day: '2-digit',
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit'
            });
        } catch (error) {
            return timestamp;
        }
    }

    // 格式化日期 (For Footer)
    static formatDate(timestamp) {
        return this.formatTime(timestamp);
    }

    // 格式化相对时间
    static formatRelativeTime(timestamp) {
        if (!timestamp) return '--';

        try {
            const now = new Date();
            const date = new Date(timestamp);
            const diff = now - date;
            const seconds = Math.floor(diff / 1000);
            const minutes = Math.floor(seconds / 60);
            const hours = Math.floor(minutes / 60);
            const days = Math.floor(hours / 24);

            if (days > 0) return `${days}天前`;
            if (hours > 0) return `${hours}小时前`;
            if (minutes > 0) return `${minutes}分钟前`;
            return '刚刚';
        } catch (error) {
            return timestamp;
        }
    }

    // Fear & Greed Score Class
    static getScoreClass(score) {
        if (score >= 75) return 'extreme-greed';
        if (score >= 55) return 'greed';
        if (score <= 25) return 'extreme-fear';
        if (score <= 45) return 'fear';
        return 'neutral';
    }

    // Overbought/Oversold signal class (uses backend levels when available)
    static getOboClass(data) {
        if (!data) return 'obo-neutral';
        const levels = Array.isArray(data.levels) ? data.levels.slice() : null;
        const strength = typeof data.strength === 'number' ? data.strength : 50;

        if (levels && levels.length > 0) {
            levels.sort((a, b) => b.min - a.min);
            const matched = levels.find(l => strength >= l.min);
            const signal = matched ? matched.signal : (data.signal || 'neutral');
            if (signal === 'overbought') return 'obo-overbought';
            if (signal === 'oversold') return 'obo-oversold';
            return 'obo-neutral';
        }

        if (data.signal === 'overbought') return 'obo-overbought';
        if (data.signal === 'oversold') return 'obo-oversold';
        return 'obo-neutral';
    }

    /**
     * Render overbought/oversold signal into a container.
     * Shared across all market controllers (CN, US, HK, Metals).
     * @param {string} containerId - Target DOM element ID
     * @param {Object} data - Signal data from API
     */
    static renderOverboughtOversold(containerId, data) {
        const container = document.getElementById(containerId);
        if (!container) return;
        const isEn = window.i18n && window.i18n.isEn();

        if (data.error || data._warming_up) {
            container.innerHTML = `<div class="obo-loading">${isEn ? 'Computing signals...' : '信号计算中...'}</div>`;
            return;
        }

        const signalClass = Utils.getOboClass(data);
        const rawSignalText = data.level || '中性';
        const levelEnMap = {
            '强烈超买': 'Strong Overbought',
            '极度超买': 'Extreme Overbought',
            '超买': 'Overbought',
            '偏强': 'Bullish',
            '中性': 'Neutral',
            '偏弱': 'Bearish',
            '超卖': 'Oversold',
            '强烈超卖': 'Strong Oversold',
            '极度超卖': 'Extreme Oversold'
        };
        const signalText = isEn ? (levelEnMap[rawSignalText] || rawSignalText) : rawSignalText;
        const strength = data.strength || 50;

        const indicators = data.indicators || {};
        const tags = [];
        if (indicators.rsi && !indicators.rsi.error) {
            const rsiVal = Math.round(indicators.rsi.value);
            const rsiCls = rsiVal >= 70 ? 'heat-red' : (rsiVal <= 30 ? 'heat-green' : 'heat-gray');
            const rsiTip = isEn ? 'Relative Strength Index: <30 oversold, >70 overbought' : '相对强弱指标，<30超卖，>70超买';
            tags.push(`<span class="heat-tag ${rsiCls} has-tooltip" data-tooltip="${rsiTip}">RSI: ${rsiVal}</span>`);
        }
        if (indicators.macd && !indicators.macd.error) {
            const isMacdBull = indicators.macd.histogram > 0;
            const macdCls = isMacdBull ? 'heat-red' : 'heat-green';
            const macdTxt = isEn ? (isMacdBull ? 'Bull(+)' : 'Bear(-)') : (isMacdBull ? '多头(+)' : '空头(-)');
            const macdTip = isEn ? 'MACD histogram sign: + bullish, - bearish' : '柱状图正负号，+代表多头，-代表空头';
            tags.push(`<span class="heat-tag ${macdCls} has-tooltip" data-tooltip="${macdTip}">MACD: ${macdTxt}</span>`);
        }
        if (indicators.bollinger && !indicators.bollinger.error) {
            const bollPos = isEn
                ? (indicators.bollinger.position > 0.5 ? 'Upper(▲)' : indicators.bollinger.position < -0.5 ? 'Lower(▼)' : 'Mid')
                : (indicators.bollinger.position > 0.5 ? '上轨(▲)' : indicators.bollinger.position < -0.5 ? '下轨(▼)' : '中轨');
            const bollCls = indicators.bollinger.position > 0.5 ? 'heat-red' :
                indicators.bollinger.position < -0.5 ? 'heat-green' : 'heat-gray';
            const bollLabel = isEn ? 'Boll' : '布林';
            const bollTip = isEn ? 'Bollinger Band position: ▲ upper, ▼ lower' : '布林带位置，▲触及上轨，▼触及下轨';
            tags.push(`<span class="heat-tag ${bollCls} has-tooltip" data-tooltip="${bollTip}">${bollLabel}: ${bollPos}</span>`);
        }
        if (indicators.kdj && !indicators.kdj.error) {
            const kdjSignal = isEn
                ? (indicators.kdj.k > 80 ? 'Overbought(▲)' : indicators.kdj.k < 20 ? 'Oversold(▼)' : 'Neutral')
                : (indicators.kdj.k > 80 ? '超买(▲)' : indicators.kdj.k < 20 ? '超卖(▼)' : '中性');
            const kdjCls = indicators.kdj.k > 80 ? 'heat-red' : indicators.kdj.k < 20 ? 'heat-green' : 'heat-gray';
            const kdjTip = isEn ? 'Stochastic KDJ: ▲ overbought, ▼ oversold' : '随机指标，▲超买，▼超卖';
            tags.push(`<span class="heat-tag ${kdjCls} has-tooltip" data-tooltip="${kdjTip}">KDJ: ${kdjSignal}</span>`);
        }

        const isShfeGold = data.symbol === 'au0' || data.name === '沪金主力';
        const oboLabel = isShfeGold
            ? (isEn ? 'SHFE Gold Signal' : '沪金主力信号')
            : (isEn ? 'Tech Signal' : '技术信号');

        container.innerHTML = `
            <div class="obo-signal ${signalClass}">
                <span class="obo-label">${oboLabel}</span>
                <span class="obo-level">${signalText}</span>
                <span class="obo-strength">${strength.toFixed(1)}${isEn ? ' pts' : '分'}</span>
            </div>
            <div class="obo-tags">
                ${tags.join('')}
            </div>
        `;
    }

    static getFearGreedMetaLine(data) {
        const meta = data?.meta || {};
        const parts = [];

        if (meta.methodology === 'custom_proxy') {
            parts.push('口径: 自定义 Proxy');
        } else if (meta.methodology === 'technical_composite') {
            parts.push('口径: 技术合成');
        }
        if (meta.factor_framework === 'normalized_v1') {
            parts.push('统一因子归一化');
        }

        const updateTime = data?.update_time || data?._cached_at;
        if (updateTime) {
            parts.push(`更新时间: ${Utils.formatTime(updateTime)}`);
        }

        if (meta.reference_note) {
            parts.push(meta.reference_note);
        } else if (meta.comparable_scope === 'same_market_only') {
            parts.push('仅适合同市场内观察');
        }

        return parts.join(' · ');
    }

    static getFearGreedComparableNote(data) {
        const meta = data?.meta || {};
        const lines = [];

        if (meta.factor_framework === 'normalized_v1') {
            lines.push('统一框架：当前指数已接入统一因子归一化框架。');
        }

        if (meta.comparable_scope === 'same_market_only') {
            lines.push('可比性：更适合同一市场内部纵向观察，不建议直接跨市场横向比较。');
        }

        if (meta.reference_note) {
            lines.push(`补充说明：${meta.reference_note}`);
        }

        return lines.join('\n');
    }

    static buildFearGreedModalBody(data) {
        const sections = [];
        if (data?.explanation) sections.push(data.explanation);

        const note = Utils.getFearGreedComparableNote(data);
        if (note) sections.push(note);

        return sections.join('\n\n');
    }

    // Gold/Silver Ratio Color
    static getRatioColor(ratio) {
        if (!ratio) return 'var(--text-primary)';
        // 80+ is high (Silver cheap) -> Good for Silver
        if (ratio > 85) return 'var(--accent-green)';
        // 60- is low (Gold cheap) -> Good for Gold
        if (ratio < 65) return 'var(--accent-red)';
        return 'var(--text-primary)';
    }

    // 防抖函数
    static debounce(func, wait) {
        let timeout;
        return function executedFunction(...args) {
            const later = () => {
                clearTimeout(timeout);
                func(...args);
            };
            clearTimeout(timeout);
            timeout = setTimeout(later, wait);
        };
    }

    // 节流函数
    static throttle(func, limit) {
        let inThrottle;
        return function (...args) {
            if (!inThrottle) {
                func.apply(this, args);
                inThrottle = true;
                setTimeout(() => inThrottle = false, limit);
            }
        };
    }

    // 安全的JSON解析
    static safeJSONParse(str, defaultValue = null) {
        try {
            return JSON.parse(str);
        } catch (error) {
            console.warn('JSON解析失败:', error);
            return defaultValue;
        }
    }

    // 生成随机ID
    static generateId(prefix = 'id') {
        return `${prefix}_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    }

    // 检查是否为移动设备
    static isMobile() {
        return window.innerWidth <= 768;
    }

    // 检查是否为触摸设备
    static isTouchDevice() {
        return 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    }

    // 复制到剪贴板
    static async copyToClipboard(text) {
        try {
            await navigator.clipboard.writeText(text);
            return true;
        } catch (error) {
            console.error('复制失败:', error);
            return false;
        }
    }



    // 获取URL参数
    static getUrlParam(name) {
        const urlParams = new URLSearchParams(window.location.search);
        return urlParams.get(name);
    }

    // 设置URL参数
    static setUrlParam(name, value) {
        const url = new URL(window.location);
        url.searchParams.set(name, value);
        window.history.replaceState({}, '', url);
    }

    // 本地存储封装
    static storage = {
        set(key, value) {
            try {
                localStorage.setItem(key, JSON.stringify(value));
                return true;
            } catch (error) {
                console.error('存储失败:', error);
                return false;
            }
        },

        get(key, defaultValue = null) {
            try {
                const item = localStorage.getItem(key);
                return item ? JSON.parse(item) : defaultValue;
            } catch (error) {
                console.error('读取存储失败:', error);
                return defaultValue;
            }
        },

        remove(key) {
            try {
                localStorage.removeItem(key);
                return true;
            } catch (error) {
                console.error('删除存储失败:', error);
                return false;
            }
        },

        clear() {
            try {
                localStorage.clear();
                return true;
            } catch (error) {
                console.error('清空存储失败:', error);
                return false;
            }
        },

        showStaleWarning: () => {
            const timeElement = document.getElementById('global-update-time');
            const dot = document.querySelector('.pulse-dot');
            const isEn = window.i18n && window.i18n.isEn();
            if (timeElement && !timeElement.querySelector('.stale-badge')) {
                const label = isEn ? '(Cached, refreshing...)' : '(缓存数据，后台刷新中...)';
                timeElement.innerHTML += ` <span class="stale-badge" style="color: #f59e0b; font-size: 11px; margin-left: 4px;">${label}</span>`;
            }
            if (dot) {
                dot.style.backgroundColor = '#f59e0b';
                dot.style.boxShadow = '0 0 0 0 rgba(245, 158, 11, 0.7)';
            }
        },

        hideStaleWarning: () => {
            const timeElement = document.getElementById('global-update-time');
            const dot = document.querySelector('.pulse-dot');
            const badge = timeElement?.querySelector('.stale-badge');
            if (badge) badge.remove();
            if (dot) {
                dot.style.backgroundColor = '';
                dot.style.boxShadow = '';
            }
        }
    };

    // Error Rendering
    static renderError(containerId, message) {
        const container = document.getElementById(containerId);
        if (container) {
            const isEn = window.i18n && window.i18n.isEn();
            // Convert warming_up to user-friendly message
            let displayMessage = message;
            let icon = 'alert-circle';
            if (message === 'warming_up' || message === 'warming up') {
                displayMessage = isEn ? 'Warming up, please refresh shortly' : '数据预热中，请稍后刷新';
                icon = 'clock';
            }
            container.removeAttribute('aria-busy');
            container.innerHTML = `<div class="loading error"><i data-lucide="${icon}" width="16"></i> ${displayMessage}</div>`;
            if (window.lucide) lucide.createIcons();
            // Clear any existing warming up timer
            Utils.clearWarmingUpTimer(containerId);
        }
    }

    /**
     * Render warming up state with automatic timeout
     * Per project standards: warming_up state max 60 seconds, then convert to error
     * @param {string} containerId - Container element ID
     * @param {number} timeoutMs - Timeout in milliseconds (default 60000)
     */
    static renderWarmingUp(containerId, timeoutMs = 60000) {
        const container = document.getElementById(containerId);
        if (!container) return;
        const isEn = window.i18n && window.i18n.isEn();

        // Clear any existing timer first
        Utils.clearWarmingUpTimer(containerId);

        container.innerHTML = `<div class="loading warming-up"><i data-lucide="clock" width="16"></i> ${isEn ? 'Warming up, please refresh shortly' : '数据预热中，请稍后刷新'}</div>`;
        if (window.lucide) lucide.createIcons();

        // Store timer ID on container dataset for cleanup
        const timerId = setTimeout(() => {
            // Check if still showing warming-up (not replaced by real data)
            if (container.querySelector('.warming-up')) {
                const retryEn = window.i18n && window.i18n.isEn();
                Utils.renderError(containerId, retryEn ? 'Data temporarily unavailable, please retry' : '数据暂时不可用，请稍后重试');
            }
        }, timeoutMs);

        container.dataset.warmupTimer = timerId;
    }

    /**
     * Clear warming up timer if data loaded successfully
     * @param {string} containerId - Container element ID
     */
    static clearWarmingUpTimer(containerId) {
        const container = document.getElementById(containerId);
        if (container?.dataset?.warmupTimer) {
            clearTimeout(parseInt(container.dataset.warmupTimer));
            delete container.dataset.warmupTimer;
        }
    }

    // Modern Top-Layer <dialog> Engine (with @starting-style / Safari & Firefox exit fallback)
    static canTransitionDisplay() {
        if (Utils._supportsDisplayTransition !== undefined) return Utils._supportsDisplayTransition;
        if (!window.CSS?.supports?.('transition-behavior', 'allow-discrete') || !document.body) {
            return false;
        }
        const probe = document.createElement('div');
        probe.style.cssText = 'transition: display 1s allow-discrete !important; display: block;';
        document.body.appendChild(probe);
        getComputedStyle(probe).display;
        probe.style.display = 'none';
        Utils._supportsDisplayTransition = getComputedStyle(probe).display === 'block';
        probe.remove();
        return Utils._supportsDisplayTransition;
    }

    static supportsTopLayerExit() {
        return Boolean(window.CSS?.supports?.('overlay', 'auto') && Utils.canTransitionDisplay());
    }

    static initDialog(dialog, options = {}) {
        if (!dialog) return dialog;
        dialog._appDialogOpts = options;
        if (dialog._appDialogInit) return dialog;
        dialog._appDialogInit = true;

        if (!dialog.hasAttribute('closedby')) {
            dialog.setAttribute('closedby', 'any');
        }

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
                if (pressedOutside && isOutside(e)) Utils.closeDialog(dialog);
            });
        }

        // Animate Esc / cancel requests where overlay + discrete display transition is unsupported
        dialog.addEventListener('cancel', (e) => {
            if (!Utils.supportsTopLayerExit()) {
                e.preventDefault();
                Utils.closeDialog(dialog);
            }
        });

        // Animate declarative <form method="dialog"> submit close where needed
        dialog.addEventListener('submit', (e) => {
            if (e.target && typeof e.target.matches === 'function' && e.target.matches('form[method="dialog"]')) {
                if (!Utils.supportsTopLayerExit()) {
                    e.preventDefault();
                    Utils.closeDialog(dialog);
                }
            }
        });

        dialog.addEventListener('close', () => {
            dialog.returnValue = '';
            const opener = dialog._openerEl;
            const openedByKeyboard = dialog._openedByKeyboard;
            dialog._openerEl = null;
            dialog._openedByKeyboard = false;
            if (!openedByKeyboard) {
                const clearRing = () => {
                    const active = document.activeElement;
                    if (!active || active === document.body) return;
                    const isAnchor = typeof active.matches === 'function' && active.matches('.anchor-section[tabindex="-1"]');
                    if ((opener && active === opener) || isAnchor) {
                        if (typeof active.blur === 'function') active.blur();
                    }
                };
                clearRing();
                queueMicrotask(clearRing);
                if (typeof requestAnimationFrame === 'function') {
                    requestAnimationFrame(clearRing);
                }
            }
            const opts = dialog._appDialogOpts || {};
            if (typeof opts.onClose === 'function') {
                opts.onClose(dialog);
            }
            if (opts.removeOnClose) {
                dialog.remove();
            }
        });

        return dialog;
    }

    static openDialog(dialog, options = {}) {
        if (!dialog) return;
        Utils.initDialog(dialog, options);
        dialog.removeAttribute('data-closing');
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
    }

    static async closeDialog(dialog) {
        if (!dialog) return;
        if (!dialog.open && !dialog.hasAttribute('open')) return;
        if (typeof dialog.close !== 'function') {
            dialog.removeAttribute('open');
            return;
        }
        if (!Utils.supportsTopLayerExit()) {
            if (dialog.hasAttribute('data-closing')) return;
            dialog.setAttribute('data-closing', '');
            const animations = typeof dialog.getAnimations === 'function'
                ? dialog.getAnimations({ subtree: true })
                : [];
            if (animations.length > 0) {
                await Promise.race([
                    Promise.allSettled(animations.map((a) => a.finished)),
                    new Promise((r) => setTimeout(r, 450)),
                ]);
            }
            if (!dialog.hasAttribute('data-closing')) return;
            dialog.removeAttribute('data-closing');
        }
        if (dialog.open) dialog.close();
    }

    // Modal (Modern Native <dialog>)
    static showInfoModal(title, content) {
        const existing = document.getElementById('app-info-dialog') || document.querySelector('.modal-overlay');
        if (existing) existing.remove();

        const trimmed = String(content || '').trim();
        const isHtml = /<[a-z][\s\S]*>/i.test(trimmed);
        const closeLbl = (window.i18n && typeof window.i18n.pick === 'function')
            ? window.i18n.pick('关闭', 'Close')
            : 'Close';

        const dialog = document.createElement('dialog');
        dialog.id = 'app-info-dialog';
        dialog.className = 'app-dialog app-dialog--sm';
        dialog.setAttribute('closedby', 'any');
        dialog.setAttribute('aria-labelledby', 'app-info-dialog-title');
        dialog.innerHTML = `
            <div class="app-dialog-header">
                <h1 id="app-info-dialog-title" class="app-dialog-title">${title}</h1>
                <form method="dialog">
                    <button type="submit" class="app-dialog-close" aria-label="${closeLbl}" title="${closeLbl}">
                        <i data-lucide="x" width="18"></i>
                    </button>
                </form>
            </div>
            <div class="app-dialog-body">
                <div class="modal-body${isHtml ? ' is-html' : ''}">${trimmed}</div>
            </div>
        `;

        document.body.appendChild(dialog);
        if (window.lucide) lucide.createIcons();
        Utils.openDialog(dialog, { removeOnClose: true });
    }

    // Screenshot Share Modal (Modern Native <dialog>)
    static showShareModal(dataURL, title = '截图分享') {
        const existing = document.getElementById('app-share-dialog') || document.querySelector('.modal-overlay');
        if (existing) existing.remove();

        const isEn = window.i18n && window.i18n.isEn();
        const closeLbl = isEn ? 'Close' : '关闭';
        const downloadLbl = isEn ? 'Save' : '下载保存';
        const copyLbl = isEn ? 'Copy' : '复制图片';

        const dialog = document.createElement('dialog');
        dialog.id = 'app-share-dialog';
        dialog.className = 'app-dialog app-dialog--share';
        dialog.setAttribute('closedby', 'any');
        dialog.setAttribute('aria-label', title);
        dialog.innerHTML = `
            <form method="dialog" class="app-share-close-form">
                <button type="submit" class="app-share-close" aria-label="${closeLbl}" title="${closeLbl}">
                    <i data-lucide="x" width="20"></i>
                </button>
            </form>
            <div class="app-share-stage">
                <img src="${dataURL}" alt="${title}" class="app-share-img" />
                <div class="app-share-actions">
                    <button type="button" id="btn-download-img" class="app-share-btn">
                        <i data-lucide="download" width="16"></i> ${downloadLbl}
                    </button>
                    <span class="app-share-divider" aria-hidden="true"></span>
                    <button type="button" id="btn-copy-img" class="app-share-btn">
                        <i data-lucide="copy" width="16"></i> ${copyLbl}
                    </button>
                </div>
            </div>
        `;

        document.body.appendChild(dialog);
        if (window.lucide) lucide.createIcons();
        Utils.openDialog(dialog, { removeOnClose: true });

        // Bind events
        document.getElementById('btn-download-img').onclick = function() {
            const a = document.createElement('a');
            a.href = dataURL;
            a.download = `${title}_${new Date().toISOString().slice(0, 10)}.png`;
            a.click();

            const btn = this;
            if (btn) {
                const originalHtml = btn.innerHTML;
                btn.innerHTML = `<i data-lucide="check" width="16"></i> 下载成功`;
                if (window.lucide) lucide.createIcons();
                setTimeout(() => {
                    btn.innerHTML = originalHtml;
                    if (window.lucide) lucide.createIcons();
                }, 2000);
            }
        };

        document.getElementById('btn-copy-img').onclick = async function() {
            const btn = this;
            const originalHtml = btn.innerHTML;
            btn.innerHTML = `<i data-lucide="loader" width="16" class="spin"></i> ${(window.i18n && window.i18n.isEn()) ? 'Copying...' : '正在复制'}`;
            try {
                const res = await fetch(dataURL);
                const blob = await res.blob();
                
                if (navigator.clipboard && navigator.clipboard.write && window.isSecureContext) {
                    await navigator.clipboard.write([
                        new ClipboardItem({
                            [blob.type]: blob
                        })
                    ]);
                    
                    btn.innerHTML = '<i data-lucide="check" width="16"></i> 复制成功';
                    if (window.lucide) lucide.createIcons();
                    setTimeout(() => {
                        btn.innerHTML = originalHtml;
                        if (window.lucide) lucide.createIcons();
                    }, 2000);
                } else {
                    btn.innerHTML = originalHtml;
                    if (window.lucide) lucide.createIcons();
                    const reason = !window.isSecureContext ? '非 HTTPS 环境限制' : '浏览器不支持';
                    alert(`受${reason}，无法一键复制图像到剪贴板。\n\n替代方案：请直接在上方图片处【点击右键】（手机端请【长按】）并选择“复制图像”。`);
                }
            } catch (err) {
                console.error('复制失败', err);
                btn.innerHTML = '<i data-lucide="x-circle" width="16"></i> 复制失败';
                if (window.lucide) lucide.createIcons();
                
                // Allow fallback alert if failure is likely due to permissions
                setTimeout(() => {
                    btn.innerHTML = originalHtml;
                    if (window.lucide) lucide.createIcons();
                    alert(`剪贴板权限被拒绝。\n\n请直接在上方图片处【点击右键】（手机端【长按】）并选择“复制图像”。`);
                }, 1500);
            }
        };
    }

    /**
     * Build lightweight pure-CSS skeleton HTML matching each module's layout.
     * @param {'qdii'|'sec13f'|'ai'|'calendar'|'fx'|'chart'|'list'} variant
     */
    static getSkeletonHtml(variant = 'list') {
        switch (variant) {
            case 'qdii': {
                const rows = Array.from({ length: 8 }, (_, i) => `
                    <div class="sk-table-row">
                        <div class="sk-row-left">
                            <div class="sk-row-stack">
                                <span class="sk sk-line" style="width: ${i % 2 === 0 ? 52 : 44}%; max-width: 240px;"></span>
                                <div class="sk-row-meta">
                                    <span class="sk sk-pill" style="width: 48px;"></span>
                                    <span class="sk sk-pill" style="width: 64px;"></span>
                                </div>
                            </div>
                        </div>
                        <div class="sk-row-right">
                            <div class="sk-col-metric sk-hide-sm">
                                <span class="sk sk-line-sm" style="width: 44px;"></span>
                                <span class="sk sk-line" style="width: 58px;"></span>
                            </div>
                            <div class="sk-col-metric sk-hide-sm">
                                <span class="sk sk-line-sm" style="width: 40px;"></span>
                                <span class="sk sk-line" style="width: 52px;"></span>
                            </div>
                            <div class="sk-col-metric">
                                <span class="sk sk-line-sm" style="width: 36px;"></span>
                                <span class="sk sk-line-lg" style="width: 64px;"></span>
                            </div>
                        </div>
                    </div>`).join('');
                return `<div class="sk-table-wrap" aria-hidden="true"><div class="sk-table-card">${rows}</div></div>`;
            }
            case 'sec13f': {
                const rows = Array.from({ length: 8 }, (_, i) => `
                    <div class="sk-table-row">
                        <div class="sk-row-left">
                            <span class="sk sk-avatar"></span>
                            <div class="sk-row-stack">
                                <span class="sk sk-line" style="width: ${i % 2 === 0 ? 48 : 38}%; max-width: 220px;"></span>
                                <div class="sk-row-meta">
                                    <span class="sk sk-line-sm" style="width: 84px;"></span>
                                    <span class="sk sk-pill sk-hide-sm" style="width: 54px;"></span>
                                </div>
                            </div>
                        </div>
                        <div class="sk-row-right">
                            <div class="sk-col-metric sk-hide-sm">
                                <span class="sk sk-line" style="width: 110px;"></span>
                            </div>
                            <div class="sk-col-metric">
                                <span class="sk sk-line-lg" style="width: 66px;"></span>
                                <span class="sk sk-line-sm" style="width: 42px;"></span>
                            </div>
                            <span class="sk sk-pill sk-hide-sm" style="width: 56px; height: 26px;"></span>
                        </div>
                    </div>`).join('');
                return `
                    <div class="sk-table-wrap" aria-hidden="true">
                        <div class="sk-toolbar-bar">
                            <div style="display:flex; gap:14px; align-items:center;">
                                <span class="sk sk-line" style="width: 110px;"></span>
                                <span class="sk sk-line sk-hide-sm" style="width: 120px;"></span>
                            </div>
                            <span class="sk sk-pill sk-hide-sm" style="width: 140px; height: 22px;"></span>
                        </div>
                        <div class="sk-table-card">${rows}</div>
                        <div class="sk-panel-card" style="height: 300px;">
                            <div class="sk-chart-head">
                                <span class="sk sk-line-lg" style="width: 180px;"></span>
                                <span class="sk sk-pill" style="width: 120px; height: 24px;"></span>
                            </div>
                            <div class="sk-chart-bars">
                                <span class="sk sk-line-sm" style="width: 100%; height: 2px;"></span>
                                <span class="sk sk-line-sm" style="width: 100%; height: 2px;"></span>
                                <span class="sk sk-line-sm" style="width: 100%; height: 2px;"></span>
                                <span class="sk sk-line-sm" style="width: 100%; height: 2px;"></span>
                            </div>
                        </div>
                    </div>`;
            }
            case 'ai': {
                const layers = Array.from({ length: 6 }, () => `
                    <div class="sk-panel-card">
                        <div class="sk-fx-row">
                            <span class="sk sk-line" style="width: 42%;"></span>
                            <span class="sk sk-pill" style="width: 46px;"></span>
                        </div>
                        <span class="sk sk-line-sm" style="width: 85%;"></span>
                        <span class="sk sk-line-sm" style="width: 72%;"></span>
                        <span class="sk sk-line-sm" style="width: 60%;"></span>
                    </div>`).join('');
                return `
                    <div class="sk-ai-wrap" aria-hidden="true">
                        <div class="sk-panel-card" style="padding: 20px;">
                            <div class="sk-chart-head">
                                <span class="sk sk-line-lg" style="width: 210px;"></span>
                                <span class="sk sk-pill" style="width: 88px; height: 22px;"></span>
                            </div>
                            <span class="sk sk-line" style="width: 68%; max-width: 520px;"></span>
                            <span class="sk sk-line-sm" style="width: 48%; max-width: 360px;"></span>
                        </div>
                        <div class="sk-ai-two-col">
                            <div class="sk-panel-card" style="height: 220px;">
                                <span class="sk sk-line" style="width: 140px;"></span>
                                <div class="sk-chart-bars">
                                    <span class="sk sk-line-sm" style="width: 100%;"></span>
                                    <span class="sk sk-line-sm" style="width: 82%;"></span>
                                    <span class="sk sk-line-sm" style="width: 64%;"></span>
                                </div>
                            </div>
                            <div class="sk-panel-card" style="height: 220px;">
                                <span class="sk sk-line" style="width: 140px;"></span>
                                <div class="sk-chart-bars">
                                    <span class="sk sk-line-sm" style="width: 100%;"></span>
                                    <span class="sk sk-line-sm" style="width: 76%;"></span>
                                    <span class="sk sk-line-sm" style="width: 58%;"></span>
                                </div>
                            </div>
                        </div>
                        <div class="sk-ai-layers">${layers}</div>
                    </div>`;
            }
            case 'calendar':
                return `
                    <div class="sk-calendar-bar" aria-hidden="true">
                        <div style="display:flex; align-items:center; gap:8px; flex:1; min-width:0;">
                            <span class="sk sk-pill" style="width: 56px; height: 20px;"></span>
                            <span class="sk sk-line" style="width: 42%; max-width: 240px;"></span>
                        </div>
                        <span class="sk sk-line-sm" style="width: 82px;"></span>
                    </div>`;
            case 'fx':
                return Array.from({ length: 8 }, () => `
                    <div class="sk-fx-card" aria-hidden="true">
                        <div class="sk-fx-row">
                            <span class="sk sk-line" style="width: 52%;"></span>
                            <span class="sk sk-line-sm" style="width: 46px;"></span>
                        </div>
                        <div class="sk-fx-row">
                            <span class="sk sk-line-lg" style="width: 74px;"></span>
                            <span class="sk sk-line-sm" style="width: 42px;"></span>
                        </div>
                        <div class="sk-fx-row">
                            <span class="sk sk-line-sm" style="width: 34px;"></span>
                            <span class="sk sk-pill" style="width: 78px; height: 16px;"></span>
                        </div>
                    </div>`).join('');
            case 'chart':
                return `
                    <div class="sk-chart-area" aria-hidden="true">
                        <div class="sk-chart-head">
                            <span class="sk sk-line" style="width: 140px;"></span>
                            <span class="sk sk-pill" style="width: 96px;"></span>
                        </div>
                        <div class="sk-chart-bars">
                            <span class="sk sk-line-sm" style="width: 100%; height: 2px;"></span>
                            <span class="sk sk-line-sm" style="width: 100%; height: 2px;"></span>
                            <span class="sk sk-line-sm" style="width: 100%; height: 2px;"></span>
                            <span class="sk sk-line-sm" style="width: 100%; height: 2px;"></span>
                        </div>
                    </div>`;
            default: {
                const rows = Array.from({ length: 5 }, (_, i) => `
                    <div class="sk-list-row">
                        <span class="sk sk-line" style="width: ${i % 2 === 0 ? 48 : 38}%;"></span>
                        <span class="sk sk-line" style="width: 64px;"></span>
                    </div>`).join('');
                return `<div class="sk-list-stack" aria-hidden="true">${rows}</div>`;
            }
        }
    }

    static renderSkeleton(containerId, variant = 'list') {
        const container = document.getElementById(containerId);
        if (!container) return;
        Utils.clearWarmingUpTimer(containerId);
        container.classList.remove('loading');
        container.setAttribute('aria-busy', 'true');
        container.innerHTML = Utils.getSkeletonHtml(variant);
    }

    // 颜色工具
    static color = {
        // 根据数值获取颜色 (统一红涨绿跌)
        getChangeColor(value) {
            if (value > 0) return window.APP_CONFIG ? APP_CONFIG.getColors().up : '#16a34a';
            if (value < 0) return '#10b981'; // 绿色跌
            return '#6b7280'; // 灰色
        },

        // 根据百分比获取渐变色
        getGradientColor(percentage, startColor = '#ef4444', endColor = '#10b981') {
            // 简化实现，实际可以使用更复杂的颜色插值
            return percentage > 50 ? endColor : startColor;
        }
    };
}

// 全局工具函数
window.utils = Utils;
