// 图表组件模块

class Charts {
    constructor() {
        this.charts = new Map();
        this.theme = this.getTheme();
        this._tooltipLastScrollY = window.scrollY || 0;
        this._tooltipScrollRaf = null;
        this.initTooltipAutoDismiss();
    }

    hideAllTooltips(excludeTarget = null) {
        if (typeof echarts === 'undefined' || typeof echarts.getInstanceByDom !== 'function') return;
        document.querySelectorAll('[_echarts_instance_]').forEach(el => {
            if (excludeTarget && (el === excludeTarget || el.contains(excludeTarget))) {
                return;
            }
            const inst = echarts.getInstanceByDom(el);
            if (!inst || (typeof inst.isDisposed === 'function' && inst.isDisposed())) return;
            try {
                inst.dispatchAction({ type: 'hideTip' });
                inst.dispatchAction({ type: 'updateAxisPointer', currTrigger: 'leave' });
            } catch (e) {}
        });
    }

    initTooltipAutoDismiss() {
        window.addEventListener('scroll', () => {
            if (this._tooltipScrollRaf) return;
            this._tooltipScrollRaf = requestAnimationFrame(() => {
                this._tooltipScrollRaf = null;
                const y = window.scrollY || 0;
                if (Math.abs(y - this._tooltipLastScrollY) > 24) {
                    this._tooltipLastScrollY = y;
                    this.hideAllTooltips();
                }
            });
        }, { passive: true });

        document.addEventListener('pointerdown', (event) => {
            this.hideAllTooltips(event.target);
        }, { passive: true });
    }

    // 获取主题配置
    getTheme() {
        // Bloomberg Style: High Contrast, no dark mode detection
        return {
            backgroundColor: 'transparent',
            textStyle: {
                color: '#000000',
                fontFamily: 'Helvetica Neue, Helvetica, Arial, sans-serif'
            },
            grid: {
                borderColor: '#e6e6e6',
                containLabel: true,
                left: '2%',
                right: '2%',
                bottom: '5%'
            }
        };
    }

    // 颜色插值算法（用于计算精确渐变过渡色）
    _interpolateColor(color1, color2, factor) {
        const c1 = parseInt(color1.slice(1), 16);
        const c2 = parseInt(color2.slice(1), 16);
        const r1 = (c1 >> 16) & 255, g1 = (c1 >> 8) & 255, b1 = c1 & 255;
        const r2 = (c2 >> 16) & 255, g2 = (c2 >> 8) & 255, b2 = c2 & 255;
        const r = Math.round(r1 + factor * (r2 - r1));
        const g = Math.round(g1 + factor * (g2 - g1));
        const b = Math.round(b1 + factor * (b2 - b1));
        return `rgb(${r}, ${g}, ${b})`;
    }

    // 根据百分比从 stops 获取精确颜色
    _getGradientAt(pct, stops) {
        pct = Math.max(0, Math.min(1, pct));
        for (let i = 0; i < stops.length - 1; i++) {
            if (pct >= stops[i].pct && pct <= stops[i+1].pct) {
                const factor = (pct - stops[i].pct) / (stops[i+1].pct - stops[i].pct);
                return this._interpolateColor(stops[i].color, stops[i+1].color, factor);
            }
        }
        return stops[stops.length - 1].color;
    }

    /**
     * 解决 ECharts dataZoom(inside) 劫持滚轮导致网页无法上下滚动的痛点：
     * 利用 capture 阶段先于 ECharts canvas 捕获 wheel 事件。
     * - 普通滑动滚轮：通过 stopPropagation 阻止向下传递给 canvas，避免 ECharts 内部无条件调用 preventDefault()，
     *   让浏览器原生页面滚动畅通无阻、丝滑顺畅；
     * - 按住 Ctrl 或 Cmd 键滑动滚轮：放行给 ECharts，支持精准快捷局部缩放。
     */
    enableWheelPassthrough(container) {
        if (!container || container.__wheelPassthroughBound) return;
        container.__wheelPassthroughBound = true;

        container.addEventListener('wheel', (e) => {
            if (e.ctrlKey || e.metaKey) {
                // 用户显式按住 Ctrl/Cmd 键，属于明确意图的图表局部缩放，放行给 ECharts
                return;
            }
            // 普通滚轮操作：阻止传递给 ECharts canvas，让原生页面正常顺畅滚动
            e.stopPropagation();
        }, { capture: true, passive: true });
    }

    // 创建恐慌贪婪指数仪表盘 (风格 1: 外圈渐变弧线 + 内圈渐变刻度 + 箭头游标 + 居中分值)
    createFearGreedGauge(containerId, data) {
        const container = document.getElementById(containerId);
        if (!container) return null;
        container.removeAttribute('aria-busy');

        // 清理现有图表 (兼容原 ECharts 实例清理)
        if (this.charts.has(containerId)) {
            const old = this.charts.get(containerId);
            if (old && typeof old.dispose === 'function') {
                try { old.dispose(); } catch (e) {}
            }
            this.charts.delete(containerId);
        }

        const score = data.score ?? data.current_value;
        if (score == null) {
            container.innerHTML = '<div class="loading error">数据不可用</div>';
            return null;
        }

        const isUS = containerId.includes('western') || data?.meta?.market === 'US' || data?.market === 'US';
        const isDark = document.documentElement.getAttribute('data-theme') === 'dark';

        // 红涨绿跌色谱 (左端绿 ➔ 绿 ➔ 中性金黄 ➔ 橙红 ➔ 右端红，完全与全站 Gold & AI 统一)
        const STOPS_CN = [
            { pct: 0.0, color: '#16a34a' }, // 极度恐慌 (深绿)
            { pct: 0.25, color: '#22c55e' }, // 恐慌 (明绿)
            { pct: 0.50, color: '#eab308' }, // 中性 金黄 (全站统一琥珀金)
            { pct: 0.75, color: '#f97316' }, // 贪婪 橙红
            { pct: 1.0, color: '#dc2626' }   // 极度贪婪 (深红)
        ];

        // 绿涨红跌色谱 (左端红 ➔ 红 ➔ 中性金黄 ➔ 绿 ➔ 右端绿)
        const STOPS_US = [
            { pct: 0.0, color: '#dc2626' }, // 极度恐慌 (红)
            { pct: 0.25, color: '#ef4444' }, // 恐慌 (明红)
            { pct: 0.50, color: '#eab308' }, // 中性 金黄 (全站统一琥珀金)
            { pct: 0.75, color: '#22c55e' }, // 贪婪 (明绿)
            { pct: 1.0, color: '#16a34a' }   // 极度贪婪 (深绿)
        ];

        // 由全局配置项统一控制涨跌配色模式（默认红涨绿跌）
        const isGreenUp = typeof APP_CONFIG !== 'undefined' && APP_CONFIG.colorMode === 'green-up-red-down';
        const stops = isGreenUp ? STOPS_US : STOPS_CN;
        const pct = Math.max(0, Math.min(100, score)) / 100;
        const currentColor = this._getGradientAt(pct, stops);

        // 同步父容器中的情绪等级文字颜色
        const parent = container.closest('.fg-container') || container.parentElement;
        if (parent) {
            const levelEl = parent.querySelector('.fg-level');
            if (levelEl) {
                levelEl.style.color = currentColor;
            }
        }

        const safeId = containerId.replace(/[^a-zA-Z0-9_-]/g, '');
        const gradId = `fg-grad-${safeId}`;
        const shadowId = `fg-shadow-${safeId}`;

        // 计算三角指示箭头顶点坐标 (精确指向刻度内圈)
        const angleDeg = 180 - pct * 180;
        const angleRad = (angleDeg * Math.PI) / 180;
        const cx = 190, cy = 175;
        const rTip = 96, rBase = 76, halfSpread = 0.085;
        const tipX = (cx + rTip * Math.cos(angleRad)).toFixed(1);
        const tipY = (cy - rTip * Math.sin(angleRad)).toFixed(1);
        const b1X = (cx + rBase * Math.cos(angleRad - halfSpread)).toFixed(1);
        const b1Y = (cy - rBase * Math.sin(angleRad - halfSpread)).toFixed(1);
        const b2X = (cx + rBase * Math.cos(angleRad + halfSpread)).toFixed(1);
        const b2Y = (cy - rBase * Math.sin(angleRad + halfSpread)).toFixed(1);

        // 生成 33 条放射状同心刻度线
        let ticksHtml = '';
        const outerR = 116;
        const totalTicks = 32;
        for (let i = 0; i <= totalTicks; i++) {
            const p = i / totalTicks;
            const aRad = ((180 - p * 180) * Math.PI) / 180;
            const isMajor = (i % 8 === 0);
            const isMedium = (i % 4 === 0 && !isMajor);
            const len = isMajor ? 11 : (isMedium ? 7 : 4.5);
            const strokeWidth = isMajor ? 2.2 : (isMedium ? 1.4 : 1.0);
            const innerR = outerR - len;
            const x1 = (cx + outerR * Math.cos(aRad)).toFixed(1);
            const y1 = (cy - outerR * Math.sin(aRad)).toFixed(1);
            const x2 = (cx + innerR * Math.cos(aRad)).toFixed(1);
            const y2 = (cy - innerR * Math.sin(aRad)).toFixed(1);
            const c = this._getGradientAt(p, stops);
            ticksHtml += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${c}" stroke-width="${strokeWidth}" stroke-linecap="round" opacity="${isMajor ? 1 : 0.85}" />`;
        }

        // 外围等级文本颜色 (统一根据配置的红涨绿跌/绿涨红跌区分，中性使用全站统一金黄色系，同时高亮当前激活状态)
        const neutralLabelColor = isDark ? '#facc15' : '#ca8a04';
        const labelColors = isGreenUp 
            ? ['#dc2626', '#ef4444', neutralLabelColor, '#22c55e', '#16a34a']
            : ['#16a34a', '#22c55e', neutralLabelColor, '#f97316', '#dc2626'];

        const activeIdx = pct < 0.25 ? 0 : (pct < 0.45 ? 1 : (pct <= 0.55 ? 2 : (pct <= 0.75 ? 3 : 4)));
        const getLblStyle = (idx) => {
            const isActive = activeIdx === idx;
            return `fill="${labelColors[idx]}" font-weight="${isActive ? '800' : '600'}" opacity="${isActive ? '1' : '0.65'}"`;
        };

        const gradStops = stops.map(s => `<stop offset="${(s.pct * 100).toFixed(0)}%" stop-color="${s.color}" />`).join('');

        container.innerHTML = `
            <svg viewBox="0 0 380 185" class="fg-custom-gauge" style="width:100%;height:auto;display:block;overflow:visible;">
                <defs>
                    <linearGradient id="${gradId}" x1="0%" y1="100%" x2="100%" y2="100%">
                        ${gradStops}
                    </linearGradient>
                    <filter id="${shadowId}" x="-20%" y="-20%" width="140%" height="140%">
                        <feDropShadow dx="0" dy="1.5" stdDeviation="1.5" flood-opacity="${isDark ? 0.4 : 0.2}" />
                    </filter>
                </defs>
                <!-- 外层渐变主弧线 -->
                <path d="M 65 175 A 125 125 0 0 1 315 175" fill="none" stroke="url(#${gradId})" stroke-width="4.5" stroke-linecap="round" />
                <!-- 内层放射刻度 -->
                <g>${ticksHtml}</g>
                <!-- 外围等级标注 (高亮当前状态) -->
                <text x="54" y="180" font-size="10" ${getLblStyle(0)} text-anchor="end">极度恐慌</text>
                <text x="86" y="76" font-size="10" ${getLblStyle(1)} text-anchor="middle">恐慌</text>
                <text x="190" y="32" font-size="10.5" ${getLblStyle(2)} text-anchor="middle">中性</text>
                <text x="294" y="76" font-size="10" ${getLblStyle(3)} text-anchor="middle">贪婪</text>
                <text x="326" y="180" font-size="10" ${getLblStyle(4)} text-anchor="start">极度贪婪</text>
                <!-- 三角指示游标 -->
                <polygon points="${tipX},${tipY} ${b1X},${b1Y} ${b2X},${b2Y}" fill="${currentColor}" filter="url(#${shadowId})" />
                <!-- 中心数值 -->
                <text x="190" y="152" font-size="38" font-weight="800" font-family="ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace" fill="${currentColor}" text-anchor="middle">${Math.round(score)}</text>
            </svg>
        `;

        const instance = {
            resize: () => {},
            dispose: () => {
                container.replaceChildren();
            }
        };

        this.charts.set(containerId, instance);
        return instance;
    }

    // 销毁所有图表
    dispose() {
        this.charts.forEach(chart => {
            chart.dispose();
        });
        this.charts.clear();
    }

    // 响应式处理
    resize() {
        this.charts.forEach(chart => {
            if (chart && typeof chart.resize === 'function') {
                chart.resize();
            }
        });
    }

    // 创建指数估值双轴折线图
    createValuationChart(containerId, data) {
        const container = document.getElementById(containerId);
        if (!container) return null;
        container.removeAttribute('aria-busy');

        this.enableWheelPassthrough(container);

        // 清理旧实例
        if (this.charts.has(containerId)) {
            this.charts.get(containerId).dispose();
        }

        const chart = echarts.init(container);

        const peSeries = data.pe_series || [];
        const priceSeries = data.price_series || [];

        // 计算近5年时间范围 (默认展示近5年)
        let latestDate = '';
        let startDate = '';
        if (peSeries.length > 0) {
            latestDate = peSeries[peSeries.length - 1][0];
            const latestYear = parseInt(latestDate.substring(0, 4));
            if (!isNaN(latestYear)) {
                startDate = (latestYear - 5) + latestDate.substring(4);
            }
        }

        // 提取分位数线
        const pLines = data.percentile_lines || { p20: 0, p50: 0, p80: 0 };
        const p20 = Number(pLines.p20 || 0);
        const p50 = Number(pLines.p50 || 0);
        const p80 = Number(pLines.p80 || 0);

        // 动态按当前可视时间范围缩放双轴，避免历史极端值压扁近 5 年曲线
        const isEn = window.i18n && window.i18n.isEn();
        const peSeriesName = isEn ? 'PE (TTM)' : '市盈率 PE (TTM)';
        const priceSeriesName = isEn ? 'Index Price' : '指数点位';

        const option = {
            backgroundColor: 'transparent',
            tooltip: {
                trigger: 'axis',
                confine: true,
                axisPointer: {
                    type: 'cross',
                    lineStyle: {
                        color: '#9ca3af',
                        type: 'dashed'
                    }
                },
                formatter: function (params) {
                    if (!params || params.length === 0) return '';
                    let dateStr = params[0].axisValueLabel;
                    let html = `<div style="font-weight: bold; margin-bottom: 4px; color: #1f2937;">${dateStr}</div>`;
                    params.forEach(p => {
                        const marker = p.marker;
                        const seriesName = p.seriesName;
                        const val = p.value[1];
                        if (seriesName.includes('市盈率') || seriesName.includes('PE')) {
                            html += `<div style="color: #4b5563;">${marker} ${seriesName}: <span style="font-weight: bold; font-family: monospace; color: #111827;">${val.toFixed(2)}</span></div>`;
                        } else {
                            html += `<div style="color: #4b5563;">${marker} ${seriesName}: <span style="font-weight: bold; font-family: monospace; color: #111827;">${val.toFixed(0)}</span></div>`;
                        }
                    });
                    return html;
                }
            },
            legend: {
                data: [peSeriesName, priceSeriesName],
                left: 'center',
                top: 15,
                itemGap: 15,
                textStyle: {
                    color: '#4b5563',
                    fontSize: 11
                }
            },
            grid: {
                left: 15,
                right: 15,
                bottom: 50,
                top: 70,
                containLabel: true
            },
            xAxis: {
                type: 'time',
                axisLine: {
                    lineStyle: { color: '#e5e7eb' }
                },
                axisLabel: {
                    color: '#4b5563',
                    formatter: function (value) {
                        const date = new Date(value);
                        return String(date.getFullYear());
                    }
                },
                splitLine: {
                    show: true,
                    lineStyle: { color: '#f3f4f6', type: 'dashed' }
                }
            },
            yAxis: [
                {
                    type: 'value',
                    name: isEn ? 'PE (TTM)' : '市盈率PE',
                    scale: true,
                    min: function (value) {
                        const lo = Math.min(value.min, p20 > 0 ? p20 : value.min);
                        return Math.max(0, Math.floor(lo * 0.9));
                    },
                    max: function (value) {
                        const hi = Math.max(value.max, p80 > 0 ? p80 : value.max);
                        return Math.ceil(hi * 1.1);
                    },
                    position: 'left',
                    axisLine: {
                        show: true,
                        lineStyle: { color: '#000000', width: 1.5 }
                    },
                    axisLabel: {
                        color: '#000000',
                        fontWeight: 'bold'
                    },
                    splitLine: {
                        show: true,
                        lineStyle: { color: '#f3f4f6' }
                    }
                },
                {
                    type: 'value',
                    name: isEn ? 'Level (k)' : '点位 (千)',
                    scale: true,
                    min: function (value) {
                        return Math.floor(value.min * 0.95);
                    },
                    max: function (value) {
                        return Math.ceil(value.max * 1.05);
                    },
                    position: 'right',
                    axisLine: {
                        show: true,
                        lineStyle: { color: '#3b82f6', width: 1.5 }
                    },
                    axisLabel: {
                        color: '#3b82f6',
                        fontWeight: 'bold',
                        formatter: function (value) {
                            const k = value / 1000;
                            return k < 10 ? k.toFixed(1) : k.toFixed(0);
                        }
                    },
                    splitLine: {
                        show: false
                    }
                }
            ],
            dataZoom: [
                {
                    type: 'inside',
                    zoomOnMouseWheel: true,   // 允许缩放，但通过外层 wheelCapture 仅在按住 Ctrl/Cmd 时放行
                    zoomOnMouseButton: false, // 禁用鼠标按键缩放
                    moveOnMouseMove: true,    // 允许鼠标拖拽平移
                    moveOnMouseWheel: false,  // 禁用鼠标滚轮平移
                    preventDefaultMouseMove: false,
                    startValue: startDate,
                    endValue: latestDate
                },
                {
                    type: 'slider',
                    show: true,
                    startValue: startDate,
                    endValue: latestDate,
                    bottom: '2%',
                    height: 18,
                    borderColor: 'transparent',
                    backgroundColor: '#f3f4f6',
                    fillerColor: 'rgba(59, 130, 246, 0.15)',
                    handleSize: '100%',
                    textStyle: { color: '#9ca3af', fontSize: 10 }
                }
            ],
            series: [
                {
                    name: peSeriesName,
                    type: 'line',
                    data: peSeries,
                    yAxisIndex: 0,
                    showSymbol: false,
                    smooth: true,
                    itemStyle: {
                        color: '#000000'
                    },
                    lineStyle: {
                        width: 2
                    },
                    markLine: {
                        symbol: 'none',
                        silent: true,
                        label: {
                            formatter: function (params) {
                                return params.name + ': ' + Number(params.value || 0).toFixed(2);
                            },
                            fontSize: 9,
                            fontWeight: 'bold',
                            padding: [2, 4],
                            borderRadius: 3,
                            backgroundColor: 'rgba(255, 255, 255, 0.85)',
                            borderWidth: 1,
                            borderColor: 'rgba(229, 231, 235, 0.5)',
                            offset: [8, 0]
                        },
                        data: [
                            {
                                yAxis: p20,
                                name: '20%',
                                label: {
                                    position: 'insideStartTop',
                                    color: '#15803d'
                                },
                                lineStyle: {
                                    color: '#22c55e',
                                    type: 'dashed',
                                    width: 1.5
                                }
                            },
                            {
                                yAxis: p50,
                                name: '50%',
                                label: {
                                    position: 'insideStartTop',
                                    color: '#4b5563'
                                },
                                lineStyle: {
                                    color: '#6b7280',
                                    type: 'dashed',
                                    width: 1.5
                                }
                            },
                            {
                                yAxis: p80,
                                name: '80%',
                                label: {
                                    position: 'insideStartTop',
                                    color: '#b91c1c'
                                },
                                lineStyle: {
                                    color: '#ef4444',
                                    type: 'dashed',
                                    width: 1.5
                                }
                            }
                        ]
                    }
                },
                {
                    name: priceSeriesName,
                    type: 'line',
                    data: priceSeries,
                    yAxisIndex: 1,
                    showSymbol: false,
                    smooth: true,
                    itemStyle: {
                        color: '#3b82f6'
                    },
                    lineStyle: {
                        width: 2
                    }
                }
            ]
        };

        chart.setOption(option);
        this.charts.set(containerId, chart);

        window.addEventListener('resize', () => {
            chart.resize();
        });

        return chart;
    }

    // 创建中国央行黄金储备月度净增持柱状图
    createChinaReservesChart(containerId, history) {
        const container = document.getElementById(containerId);
        if (!container) return null;
        container.removeAttribute('aria-busy');

        if (this.charts.has(containerId)) {
            this.charts.get(containerId).dispose();
        }

        const chart = echarts.init(container);
        const dates = history.map(item => item.date);
        const changes = history.map(item => item.net_change_tonnes);

        const isEn = window.i18n && window.i18n.isEn();
        const option = {
            ...this.theme,
            tooltip: {
                trigger: 'axis',
                confine: true,
                formatter: function (params) {
                    const point = params[0];
                    const val = parseFloat(point.value);
                    const sign = val >= 0 ? '+' : '';
                    const lbl = isEn ? String(point.name).replace(/年$/, '') : point.name;
                    return isEn
                        ? `${lbl}<br/>Net Change: ${sign}${val.toFixed(2)} t`
                        : `${point.name}<br/>净买入: ${sign}${val.toFixed(2)} 吨`;
                }
            },
            grid: {
                top: 15,
                bottom: 20,
                left: 45,
                right: 10
            },
            xAxis: {
                type: 'category',
                data: dates,
                axisLabel: {
                    color: this.theme.textStyle.color,
                    formatter: function (value) {
                        if (value.includes('-')) {
                            const parts = value.split('-');
                            return `${parts[0].slice(2)}-${parts[1]}`; // 显示 YY-MM 格式，例如 '24-08'
                        }
                        return isEn ? String(value).replace(/年$/, '') : value; // 显示年份，例如 '2020年'
                    }
                }
            },
            yAxis: {
                type: 'value',
                axisLabel: {
                    color: this.theme.textStyle.color,
                    formatter: '{value}'
                },
                splitLine: {
                    show: true,
                    lineStyle: {
                        color: '#e6e6e6'
                    }
                }
            },
            series: [{
                name: isEn ? 'Net Change (t)' : '月度净增持',
                type: 'bar',
                data: changes,
                itemStyle: {
                    color: '#EAB308',
                    borderRadius: [2, 2, 0, 0]
                }
            }]
        };

        chart.setOption(option);
        this.charts.set(containerId, chart);

        window.addEventListener('resize', () => {
            chart.resize();
        });

        return chart;
    }

    // 创建SPDR黄金ETF持仓走势图
    createSPDRHoldingsChart(containerId, history) {
        const container = document.getElementById(containerId);
        if (!container) return null;
        container.removeAttribute('aria-busy');

        if (this.charts.has(containerId)) {
            this.charts.get(containerId).dispose();
        }

        const chart = echarts.init(container);
        const dates = history.map(item => item.date);
        const tonnes = history.map(item => item.tonnes);

        const isEn = window.i18n && window.i18n.isEn();
        const option = {
            ...this.theme,
            tooltip: {
                trigger: 'axis',
                confine: true,
                formatter: function (params) {
                    const point = params[0];
                    const idx = point.dataIndex;
                    const item = history[idx];
                    if (!item) return '';
                    const sign = item.change >= 0 ? '+' : '';
                    const dateLbl = isEn ? String(item.date).replace(/年$/, '') : item.date;
                    return isEn
                        ? `${dateLbl}<br/>Holdings: ${item.tonnes.toLocaleString()} t<br/>Daily Change: ${sign}${item.change.toFixed(2)} t`
                        : `${item.date}<br/>总持仓: ${item.tonnes.toLocaleString()} 吨<br/>单日变动: ${sign}${item.change.toFixed(2)} 吨`;
                }
            },
            grid: {
                top: 15,
                bottom: 20,
                left: 55,
                right: 15
            },
            xAxis: {
                type: 'category',
                data: dates,
                axisLabel: {
                    color: this.theme.textStyle.color,
                    formatter: function (value) {
                        if (value.includes('-')) {
                            const parts = value.split('-');
                            if (parts.length >= 3) {
                                return `${parts[1]}-${parts[2]}`; // 日度显示 MM-DD
                            }
                            return `${parts[0].slice(2)}-${parts[1]}`; // 月度显示 YY-MM，例如 '26-08'
                        }
                        return isEn ? String(value).replace(/年$/, '') : value; // '2020年'
                    }
                }
            },
            yAxis: {
                type: 'value',
                scale: true,
                axisLabel: {
                    color: this.theme.textStyle.color,
                    formatter: '{value}'
                },
                splitLine: {
                    show: true,
                    lineStyle: {
                        color: '#e6e6e6'
                    }
                }
            },
            series: [{
                name: isEn ? 'Holdings (t)' : '持仓总量',
                type: 'line',
                data: tonnes,
                showSymbol: false,
                lineStyle: {
                    color: '#EAB308',
                    width: 2
                },
                areaStyle: {
                    color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                        { offset: 0, color: 'rgba(234, 179, 8, 0.25)' },
                        { offset: 1, color: 'rgba(234, 179, 8, 0.0)' }
                    ])
                }
            }]
        };

        chart.setOption(option);
        this.charts.set(containerId, chart);

        window.addEventListener('resize', () => {
            chart.resize();
        });

        return chart;
    }

    // 创建全球主要指数百分比归一化对比走势图
    createMultiIndexComparisonChart(containerId, data, options = {}) {
        const container = document.getElementById(containerId);
        if (!container) return null;
        container.removeAttribute('aria-busy');

        this.enableWheelPassthrough(container);

        if (this.charts.has(containerId)) {
            const old = this.charts.get(containerId);
            if (old && typeof old.dispose === 'function') {
                try { old.dispose(); } catch (e) {}
            }
            this.charts.delete(containerId);
        }

        const chart = echarts.init(container);
        const dates = data.dates || [];
        const seriesItems = data.series || [];

        // 构建 ECharts series 列表
        const series = seriesItems.map(s => ({
            name: s.name,
            code: s.code,
            type: 'line',
            data: s.data,
            smooth: 0.15,
            showSymbol: false,
            symbol: 'circle',
            symbolSize: 6,
            lineStyle: {
                width: s.lineWidth || 2.2,
                color: s.color,
                type: s.lineType || 'solid'
            },
            itemStyle: {
                color: s.color
            },
            emphasis: {
                focus: 'series',
                lineStyle: {
                    width: 3.5
                }
            }
        }));

        // 为首个 series 附加 0% 基准虚线
        if (series.length > 0) {
            series[0].markLine = {
                silent: true,
                symbol: 'none',
                label: {
                    show: true,
                    position: 'insideEndTop',
                    formatter: (window.i18n && window.i18n.isEn()) ? '0.00% Base' : '0.00% 基准线',
                    color: '#9ca3af',
                    fontSize: 10,
                    distance: [0, 2]
                },
                lineStyle: {
                    color: '#9ca3af',
                    type: 'dashed',
                    width: 1.2
                },
                data: [
                    { yAxis: 0 }
                ]
            };
        }

        const option = {
            backgroundColor: 'transparent',
            animationDuration: 400,
            tooltip: {
                trigger: 'axis',
                confine: true,
                axisPointer: {
                    type: 'cross',
                    lineStyle: {
                        color: '#9ca3af',
                        type: 'dashed'
                    }
                },
                backgroundColor: 'rgba(255, 255, 255, 0.98)',
                borderColor: '#e5e7eb',
                borderWidth: 1,
                padding: [10, 14],
                extraCssText: 'box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.1); border-radius: 8px; max-height: 380px; overflow-y: auto;',
                formatter: function (params) {
                    if (!params || params.length === 0) return '';
                    const dateStr = params[0].axisValue;

                    // 按照累计收益率从高到低倒序排序
                    const sorted = params.toSorted((a, b) => {
                        const valA = (a.value != null && !isNaN(a.value)) ? a.value : -99999;
                        const valB = (b.value != null && !isNaN(b.value)) ? b.value : -99999;
                        return valB - valA;
                    });

                    let html = `<div style="font-weight: 600; font-size: 13px; margin-bottom: 8px; color: #111827; border-bottom: 1px solid #f3f4f6; padding-bottom: 4px;">${dateStr} ${(window.i18n && window.i18n.isEn()) ? 'Cumulative Return' : '累计收益率'}</div>`;
                    html += '<div style="display: flex; flex-direction: column; gap: 5px; min-width: 220px;">';

                    sorted.forEach((p, idx) => {
                        const val = p.value;
                        const rankBg = idx === 0 ? '#f59e0b' : (idx === 1 ? '#94a3b8' : (idx === 2 ? '#b45309' : '#f1f5f9'));
                        const rankColor = idx <= 2 ? '#ffffff' : '#64748b';
                        const medal = `<span style="display:inline-block;width:15px;height:15px;line-height:15px;text-align:center;border-radius:50%;font-size:10px;font-weight:700;background:${rankBg};color:${rankColor};">${idx+1}</span>`;
                        let valStr = '--';
                        let valColor = '#6b7280';
                        if (val != null && !isNaN(val)) {
                            valStr = (val >= 0 ? '+' : '') + Number(val).toFixed(2) + '%';
                            const c = window.APP_CONFIG ? APP_CONFIG.getColors() : { upDark: '#16a34a', downDark: '#dc2626' };
                            valColor = val >= 0 ? c.upDark : c.downDark;
                        }

                        html += `
                            <div style="display: flex; align-items: center; justify-content: space-between; font-size: 12px;">
                                <div style="display: flex; align-items: center; gap: 6px;">
                                    <span style="font-size: 13px; width: 16px; text-align: center;">${medal}</span>
                                    <span style="display:inline-block;width:8px;height:8px;border-radius:50%;background-color:${p.color};"></span>
                                    <span style="color: #374151; font-weight: 500;">${p.seriesName}</span>
                                </div>
                                <span style="font-family: monospace; font-weight: 700; color: ${valColor}; margin-left: 14px;">${valStr}</span>
                            </div>
                        `;
                    });

                    html += '</div>';
                    return html;
                }
            },
            legend: {
                show: false
            },
            grid: {
                left: 15,
                right: 25,
                top: 25,
                bottom: 45,
                containLabel: true
            },
            xAxis: {
                type: 'category',
                data: dates,
                boundaryGap: false,
                axisLine: { lineStyle: { color: '#e5e7eb' } },
                axisLabel: {
                    color: '#6b7280',
                    fontSize: 10,
                    interval: 'auto',
                    hideOverlap: true,
                    formatter: function(value) {
                        if (!value) return '';
                        if (dates.length > 500) {
                            return value.substring(0, 7);
                        }
                        return value.substring(5);
                    }
                },
                splitLine: {
                    show: true,
                    lineStyle: { color: '#f9fafb', type: 'dashed' }
                },
                axisTick: { show: false }
            },
            yAxis: {
                type: 'value',
                axisLine: { show: false },
                axisTick: { show: false },
                splitLine: {
                    lineStyle: {
                        color: '#f3f4f6',
                        type: 'solid'
                    }
                },
                axisLabel: {
                    color: '#6b7280',
                    fontSize: 11,
                    formatter: function(val) {
                        return (val > 0 ? '+' : '') + val.toFixed(1) + '%';
                    }
                }
            },
            dataZoom: [
                {
                    type: 'inside',
                    xAxisIndex: 0,
                    zoomOnMouseWheel: true,   // 允许缩放，但通过外层 wheelCapture 仅在按住 Ctrl/Cmd 时放行
                    zoomOnMouseButton: false, // 禁用鼠标按键缩放
                    moveOnMouseMove: true,    // 允许鼠标拖拽平移
                    moveOnMouseWheel: false,  // 禁用鼠标滚轮平移
                    preventDefaultMouseMove: false
                },
                {
                    type: 'slider',
                    xAxisIndex: 0,
                    show: true,
                    bottom: 4,
                    height: 18,
                    borderColor: 'transparent',
                    backgroundColor: 'rgba(243, 244, 246, 0.8)',
                    fillerColor: 'rgba(59, 130, 246, 0.15)',
                    handleSize: '100%',
                    handleStyle: {
                        color: '#3b82f6',
                        borderColor: '#2563eb'
                    },
                    textStyle: {
                        color: '#9ca3af',
                        fontSize: 10
                    }
                }
            ],
            series: series
        };

        chart.setOption(option);
        this.charts.set(containerId, chart);

        window.addEventListener('resize', () => {
            chart.resize();
        });

        return chart;
    }
}

// 创建全局图表实例
window.charts = new Charts();
