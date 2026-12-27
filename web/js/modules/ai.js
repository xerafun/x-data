class AIMarketController {
    constructor() {
        this._lastData = null;
        window.aiMarketController = this;
    }

    onLangChange() {
        if (this._lastData) this.renderOverview(this._lastData);
    }

    async loadData() {
        if (!this._lastData) {
            utils.renderSkeleton('ai-container', 'ai');
        }
        try {
            const data = await api.getAIOverview();
            this.renderOverview(data);
        } catch (error) {
            console.error('加载 AI 产业周期数据失败:', error);
            utils.renderError('ai-container', 'AI 产业周期终端数据加载失败');
        }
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
            utils.renderError('ai-container', data.error || data.message || 'AI 产业数据加载失败');
            return;
        }

        const cycleScore = (data.cycle_score !== undefined && data.cycle_score !== null)
            ? data.cycle_score 
            : ((data.heat_score !== undefined && data.heat_score !== null) ? data.heat_score : 50);
        const { 
            trend_str, risk_level, risk_class, cycle_phase, cycle_status, cycle_desc,
            us_cn_comparison, bubble_meter, rotation_mode, rotation_class, rotation_desc,
            historical_match, signals, layers 
        } = data;

        // 计算游标与指针位置 (0~100 映射，修复 0 分因 falsy 误兜底为 50 的问题)
        const rawScore = Number(cycleScore);
        const clampedScore = Math.max(0, Math.min(100, isNaN(rawScore) ? 50 : rawScore));
        const gaugeDegree = -80 + (clampedScore / 100) * 160;

        const isGreenUp = typeof APP_CONFIG !== 'undefined' && APP_CONFIG.colorMode === 'green-up-red-down';
        const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
        const neutralColor = isDark ? '#facc15' : '#ca8a04';

        // 统一 5 阶热度评分与游标颜色 (0~25 降温, 25~45 探索, 45~55 中性, 55~75 爆发, 75~100 预警)
        let activeColor = neutralColor;
        let shortStageLabel = i18n.pick('中性期', 'Neutral');

        if (isGreenUp) {
            if (clampedScore < 25) { activeColor = '#dc2626'; shortStageLabel = i18n.pick('降温期', 'Cooling'); }
            else if (clampedScore < 45) { activeColor = '#ef4444'; shortStageLabel = i18n.pick('探索期', 'Early'); }
            else if (clampedScore <= 55) { activeColor = neutralColor; shortStageLabel = i18n.pick('中性期', 'Neutral'); }
            else if (clampedScore <= 75) { activeColor = '#22c55e'; shortStageLabel = i18n.pick('爆发期', 'Expansion'); }
            else { activeColor = '#16a34a'; shortStageLabel = i18n.pick('预警期', 'Elevated'); }
        } else {
            if (clampedScore < 25) { activeColor = '#16a34a'; shortStageLabel = i18n.pick('降温期', 'Cooling'); }
            else if (clampedScore < 45) { activeColor = '#22c55e'; shortStageLabel = i18n.pick('探索期', 'Early'); }
            else if (clampedScore <= 55) { activeColor = neutralColor; shortStageLabel = i18n.pick('中性期', 'Neutral'); }
            else if (clampedScore <= 75) { activeColor = '#ea580c'; shortStageLabel = i18n.pick('爆发期', 'Expansion'); }
            else { activeColor = '#dc2626'; shortStageLabel = i18n.pick('预警期', 'Elevated'); }
        }

        if (cycle_status) {
            if (cycle_status === 'active') shortStageLabel = i18n.pick('爆发期', 'Expansion');
            else if (cycle_status === 'neutral') shortStageLabel = i18n.pick('探索期', 'Early');
            else if (cycle_status === 'warning') shortStageLabel = i18n.pick('预警期', 'Elevated');
            else if (cycle_status === 'cooling') shortStageLabel = i18n.pick('降温期', 'Cooling');
        }

        const phaseEnMap = { active: 'Expansion Phase', neutral: 'Exploration / Base', warning: 'Elevated Valuation', cooling: 'Cooling / Pullback' };
        const trendTag = i18n.isEn()
            ? (cycle_status === 'warning' ? 'Elevated' : cycle_status === 'cooling' ? '↓ Pullback' : cycle_status === 'active' ? '↑ Strong' : '→ Sideways')
            : (trend_str || (cycle_status === 'warning' ? '预警' : cycle_status === 'cooling' ? '↓ 回调' : cycle_status === 'active' ? '↑ 强劲' : '→ 震荡'));
        const riskTag = i18n.isEn()
            ? (cycle_status === 'warning' || cycle_status === 'cooling' ? 'High' : 'Moderate')
            : (risk_level || (cycle_status === 'warning' || cycle_status === 'cooling' ? '偏高' : '中等'));
        const displayPhase = i18n.isEn() ? (phaseEnMap[cycle_status] || 'Market Cycle') : cycle_phase;
        const riskCls = risk_class || '';
        const riskClassAttr = (riskCls === 'high' || cycle_status === 'warning' || cycle_status === 'cooling') ? 'style="color: var(--color-danger); border-color: rgba(239, 68, 68, 0.3); background: rgba(239, 68, 68, 0.1);"' : '';

        // 精简研判描述（移除冗长的五星符号与杂乱符号）
        let conciseFocus = (cycle_desc || '')
            .replace(/★+☆*/g, '')
            .replace(/机会聚焦：/g, '聚焦: ')
            .replace(/风险警示：/g, '风险: ')
            .replace(/\|/g, '·')
            .trim();
        if (conciseFocus.length > 70) {
            conciseFocus = conciseFocus.slice(0, 67) + '...';
        }

        let html = `
            <div id="sec-ai-momentum" class="market-section anchor-section" tabindex="-1">
                <div class="section-head">
                    <div class="section-head-title">
                        <h3 class="subsection-title">${i18n.pick('AI 动能与资金轮动', 'AI Momentum & Capital Rotation')}</h3>
                    </div>
                </div>
                <!-- 1. AI 全球产业周期总评分 Dashboard Header -->
                <div class="card hero ai-hero-card" style="margin-bottom: 16px;">
                <div class="ai-header-grid">
                    <!-- 左侧：AI Market Heat (占据更多空间，突出核心指数地位) -->
                    <div class="ai-score-box">
                        <div class="ai-score-header">
                            <div class="ai-badge-label" style="display: flex; align-items: center; margin-bottom: 0;">
                                <span>${i18n.isEn() ? 'AI Market Momentum' : (data.model_title || 'AI Market Momentum（市场交易动能）')}</span>
                                <button class="info-btn" id="info-ai-score" title="${i18n.pick('算法说明', 'Model Notes')}" style="margin-left: 6px; display: inline-flex; align-items: center;"><i data-lucide="help-circle" width="14"></i></button>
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
                                <span class="ai-risk-tag" ${riskClassAttr}>${i18n.pick('风险:', 'Risk:')} ${riskTag}</span>
                                ${data.active_market && data.active_market.is_active && data.active_market.is_divergent ? `
                                    <span class="ai-divergence-pill" title="${i18n.pick(data.active_market.divergence_note || '跨市场走势背离', 'Cross-market momentum divergence')}" style="font-size: 11px; padding: 2px 7px; border-radius: 4px; font-weight: 700; background: rgba(245, 158, 11, 0.14); color: #d97706; border: 1px solid rgba(245, 158, 11, 0.35);">
                                        ${i18n.isEn() ? (data.active_market.name === 'A股' ? 'CN ' : data.active_market.name === '美股' ? 'US ' : `${data.active_market.name} `) + (data.active_market.status === '盘中' ? 'Live' : data.active_market.status === '昨收' ? 'Close' : data.active_market.status) : `${data.active_market.name}${data.active_market.status}`}: ${data.active_market.momentum_pct > 0 ? '+' : ''}${data.active_market.momentum_pct}% ⚠️ ${i18n.pick('跨市背离', 'Divergent')}
                                    </span>
                                ` : ''}
                                ${data.momentum_1d_pct != null ? `
                                    <span class="ai-momentum-tag" title="${i18n.pick('七层产业链市值加权即时综合动能', 'Market-cap weighted 7-layer supply chain momentum')}" style="font-size: 11px; padding: 2px 7px; border-radius: 4px; font-weight: 600; ${data.momentum_1d_pct > 0 ? 'background: var(--color-up-light, rgba(239, 68, 68, 0.12)); color: var(--color-up-dark, #dc2626);' : (data.momentum_1d_pct < 0 ? 'background: var(--color-down-light, rgba(34, 197, 94, 0.12)); color: var(--color-down-dark, #16a34a);' : 'background: rgba(0,0,0,0.05); color: var(--text-secondary);')}">
                                        ${i18n.pick('加权动能:', 'Weighted:')} ${data.momentum_1d_pct > 0 ? '+' : ''}${data.momentum_1d_pct.toFixed(2)}%
                                    </span>
                                ` : (data.momentum_1d != null ? `<span class="ai-momentum-tag" style="font-size: 11px; padding: 2px 7px; border-radius: 4px; background: rgba(0,0,0,0.05); color: var(--text-secondary); font-weight: 500;">${i18n.pick(`动能: ${data.momentum_1d}分`, `Momentum: ${data.momentum_1d}`)}</span>` : '')}
                            </div>
                        </div>

                        <!-- 动态温度刻度带 (0~100 单条连续平滑轨道，50% 中性对称) -->
                        <div class="ai-spectrum-wrapper">
                            <div class="ai-spectrum-track">
                                <div class="ai-spectrum-pin" style="left: ${clampedScore}%;">
                                    <div class="ai-spectrum-dot"></div>
                                </div>
                            </div>
                            <div class="ai-spectrum-labels">
                                <span class="spectrum-lbl color-cooling ${clampedScore < 25 ? 'active' : ''}">${i18n.pick('降温 0~25', 'Cool 0–25')}</span>
                                <span class="spectrum-lbl color-cool-light ${clampedScore >= 25 && clampedScore < 45 ? 'active' : ''}">${i18n.pick('探索 25~45', 'Early 25–45')}</span>
                                <span class="spectrum-lbl color-neutral ${clampedScore >= 45 && clampedScore <= 55 ? 'active' : ''}">${i18n.pick('中性 45~55', 'Neutral 45–55')}</span>
                                <span class="spectrum-lbl color-active ${clampedScore > 55 && clampedScore <= 75 ? 'active' : ''}">${i18n.pick('爆发 55~75', 'Active 55–75')}</span>
                                <span class="spectrum-lbl color-warning ${clampedScore > 75 ? 'active' : ''}">${i18n.pick('预警 75~100', 'High 75–100')}</span>
                            </div>
                        </div>

                        <div class="ai-score-footer" style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 4px;">
                            <span class="ai-footer-note" title="${i18n.pick(data.momentum_note || '跨时区行情口径与交易状态', 'Cross-timezone session status')}">
                                ${i18n.isEn()
                                    ? `US ${data.us_market_status === '盘中' ? 'Live' : 'Close'}${data.us_trade_date ? ' ' + data.us_trade_date.slice(5) : ''}`
                                    : (data.us_session_label || `美股: ${data.us_trade_date ? data.us_trade_date + ' ' : ''}${data.us_market_status || '昨收'}`)}: <strong style="color: ${data.us_momentum_1d_pct > 0 ? 'var(--color-up, #ef4444)' : (data.us_momentum_1d_pct < 0 ? 'var(--color-down, #22c55e)' : 'inherit')};">${data.us_momentum_1d_pct > 0 ? '+' : ''}${data.us_momentum_1d_pct}%</strong>
                                <span style="opacity: 0.5; margin: 0 4px;">·</span>
                                ${i18n.isEn()
                                    ? `CN ${data.cn_market_status === '盘中' ? 'Live' : 'Close'}${data.cn_trade_date ? ' ' + data.cn_trade_date.slice(5) : ''}`
                                    : (data.cn_session_label || `A股: ${data.cn_trade_date ? data.cn_trade_date + ' ' : ''}${data.cn_market_status || '盘中'}`)}: <strong style="color: ${data.cn_momentum_1d_pct > 0 ? 'var(--color-up, #ef4444)' : (data.cn_momentum_1d_pct < 0 ? 'var(--color-down, #22c55e)' : 'inherit')};">${data.cn_momentum_1d_pct > 0 ? '+' : ''}${data.cn_momentum_1d_pct}%</strong>
                            </span>
                            ${data.us_ai_pe ? `<span class="ai-footer-pe">${i18n.pick('美股 AI 组合 PE:', 'US AI Basket PE:')} TTM <strong>${data.us_ai_pe}x</strong>${data.us_ai_pe_ntm != null ? ` · NTM <strong>${data.us_ai_pe_ntm}x</strong>` : ''} <span style="font-size: 9.5px; color: var(--text-tertiary);">(${i18n.pick('调和平均', 'Harmonic Mean')})</span></span>` : ''}
                        </div>
                    </div>

                    <!-- 中间：当前市场阶段 (简化轻量显示) -->
                    <div class="ai-cycle-box">
                        <div class="ai-badge-label" style="display: flex; align-items: center; justify-content: space-between;">
                            <span>${i18n.pick('当前市场阶段', 'Current Phase')}</span>
                            <span class="ai-stage-pill status-${cycle_status}">${shortStageLabel}</span>
                        </div>

                        <div class="ai-stage-title status-${cycle_status}">
                            ${displayPhase}
                        </div>

                        <!-- 4 阶段极简进度步进器 -->
                        <div class="ai-stage-stepper">
                            <div class="stage-step step-cooling ${cycle_status === 'cooling' ? 'active' : ''}">
                                <span class="step-dot"></span>${i18n.pick('降温', 'Cool')}
                            </div>
                            <div class="stage-step step-neutral ${cycle_status === 'neutral' ? 'active' : ''}">
                                <span class="step-dot"></span>${i18n.pick('探索', 'Early')}
                            </div>
                            <div class="stage-step step-active ${cycle_status === 'active' ? 'active' : ''}">
                                <span class="step-dot"></span>${i18n.pick('爆发', 'Active')}
                            </div>
                            <div class="stage-step step-warning ${cycle_status === 'warning' ? 'active' : ''}">
                                <span class="step-dot"></span>${i18n.pick('预警', 'High')}
                            </div>
                        </div>

                        <div class="ai-stage-focus status-${cycle_status}">
                            ${i18n.isEn() ? 'Rule-based composite of US & China AI supply-chain momentum and valuation.' : conciseFocus}
                        </div>
                    </div>

                    <!-- 右侧：四大核心验证信号 (2x2 微型卡片网格) -->
                    <div class="ai-signals-box">
                        <div class="ai-badge-label" style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 4px;">
                            <span>${i18n.pick('四大核心验证信号', '4 Core Validation Signals')}</span>
                            <span class="ai-update-tag" style="font-size: 11px; font-weight: 500; color: var(--text-secondary); display: inline-flex; align-items: center; gap: 4px;">
                                <span class="beacon-dot up" style="width: 6px; height: 6px; display: inline-block;"></span>
                                ${i18n.pick(`更新于 ${data.update_time ? data.update_time.slice(11, 16) : '--:--'} · ${data.market_statuses_summary || '中美异步合成'}`, `Updated ${data.update_time ? data.update_time.slice(11, 16) : '--:--'} · US/CN Composite`)}
                            </span>
                        </div>
                        <div class="ai-signals-grid">
        `;

        if (signals && signals.length > 0) {
            const icons = ['zap', 'cpu', 'database', 'cloud'];
            const mapSigTitle = (t) => {
                const raw = String(t || '').replace(/^信号\d：/, '');
                if (!i18n.isEn()) return raw;
                if (raw.includes('电力') || raw.includes('能源')) return 'Power & Grid';
                if (raw.includes('算力') || raw.includes('芯片')) return 'Compute & Silicon';
                if (raw.includes('存储') || raw.includes('代工') || raw.includes('互联')) return 'Memory & Foundry';
                if (raw.includes('云') || raw.includes('CapEx') || raw.includes('资本')) return 'Cloud CapEx';
                if (raw.includes('应用') || raw.includes('软件') || raw.includes('Agent')) return 'Apps & Agents';
                if (raw.includes('服务器') || raw.includes('液冷')) return 'Servers & Cooling';
                return raw;
            };
            const mapSigStatus = (s) => {
                if (!i18n.isEn()) return s;
                const str = String(s || '');
                if (str.includes('充足') || str.includes('充裕')) return 'Adequate';
                if (str.includes('紧张') || str.includes('紧缺') || str.includes('短缺')) return 'Tight';
                if (str.includes('看多') || str.includes('偏多')) return 'Bullish';
                if (str.includes('偏强')) return 'Firm';
                if (str.includes('稳健') || str.includes('稳定')) return 'Steady';
                if (str.includes('看空') || str.includes('偏空')) return 'Bearish';
                if (str.includes('走弱')) return 'Soft';
                if (str.includes('放缓') || str.includes('降温')) return 'Slowing';
                if (str.includes('强劲') || str.includes('爆发') || str.includes('加速') || str.includes('扩张')) return 'Strong';
                if (str.includes('走强') || str.includes('健康') || str.includes('验证') || str.includes('共振')) return 'Confirmed';
                if (str.includes('偏弱') || str.includes('回落') || str.includes('承压') || str.includes('警惕')) return 'Weak';
                if (str.includes('分歧') || str.includes('分化') || str.includes('震荡')) return 'Mixed';
                if (str.includes('中性') || str.includes('平稳')) return 'Neutral';
                return /[\u4e00-\u9fff]/.test(str) ? 'Neutral' : str;
            };
            const mapSigDesc = (d, idx) => {
                if (!i18n.isEn()) return d;
                const s = String(d || '');
                const pctMatch = s.match(/([+-]?\d+(?:\.\d+)?%)/);
                const pct = pctMatch ? ` (${pctMatch[1]})` : '';
                const fallbacks = [
                    `Power & grid basket momentum${pct}`,
                    `GPU / ASIC leaders avg move${pct}`,
                    `HBM, foundry & networking momentum${pct}`,
                    `Cloud hyperscaler CapEx trend${pct}`
                ];
                return fallbacks[idx % fallbacks.length];
            };
            signals.forEach((sig, idx) => {
                const iconName = icons[idx % icons.length];
                const isUp = sig.status_class === 'up';
                const badgeClass = isUp ? 'up' : 'down';
                const beaconClass = isUp ? 'up' : 'down';
                const dispTitle = mapSigTitle(sig.title);
                const dispStatus = mapSigStatus(sig.status);
                const dispDesc = mapSigDesc(sig.desc, idx);

                html += `
                    <div class="ai-signal-card">
                        <div class="ai-signal-card-head">
                            <span class="ai-signal-card-title">
                                <i data-lucide="${iconName}" width="14" style="vertical-align: middle;"></i>
                                ${dispTitle}
                            </span>
                            <span class="ai-signal-card-badge ${badgeClass}">
                                <span class="beacon-dot ${beaconClass}"></span>
                                ${dispStatus}
                            </span>
                        </div>
                        <div class="ai-signal-card-sub" title="${dispDesc}">${dispDesc}</div>
                    </div>
                `;
            });
        }

        html += `
                        </div>
                    </div>
                </div>
            </div>

            <!-- 2. AI 资金轮动健康度与扩散路径 (Capital Rotation) -->
            <div class="card ai-card-module">
                <div class="card-header" style="margin-bottom: 8px;">
                    <div class="card-title">
                        <i data-lucide="refresh-cw" width="16" style="vertical-align: middle;"></i> ${i18n.pick('AI 资金轮动健康度监测 (Capital Rotation)', 'AI Capital Rotation Monitor')}
                    </div>
                    <button class="info-btn" id="info-ai-rotation" title="${i18n.pick('轮动说明', 'Rotation Notes')}"><i data-lucide="help-circle" width="14"></i></button>
                </div>
                <div class="card-body">
                    <div class="rotation-box">
                        <div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px;">
                            <span class="rotation-badge rotation-${rotation_class}">${(() => {
                                if (!i18n.isEn()) return rotation_mode || '均衡传导 (扩散中)';
                                const rm = String(rotation_mode || '');
                                if (rm.includes('健康')) return 'Healthy Rotation (Core-Led)';
                                if (rm.includes('泡沫') || rm.includes('警惕') || rm.includes('尾部')) return 'Late-Cycle / Speculative';
                                if (rm.includes('防御') || rm.includes('降温') || rm.includes('退潮')) return 'Defensive / Cooling';
                                return 'Balanced Diffusion';
                            })()}</span>
                            <span style="font-size: 11px; color: var(--text-tertiary);">${i18n.pick('实时监测 L0~L6 各层动能分化与资金流向', 'Real-time L0–L6 momentum diffusion & flow')}</span>
                        </div>
                        <div class="rotation-desc" style="margin-top: 6px;">${i18n.isEn() ? (rotation_class === 'healthy' ? 'Capital is anchored in upstream power (L0) and compute silicon (L1) fundamentals.' : rotation_class === 'bubble' ? 'Outperformance concentrated in downstream/smaller tickers while core leaders lag.' : 'Momentum is diffusing across upstream hardware, cloud hyperscalers, and software layers.') : (rotation_desc || '--')}</div>
                        <div class="rotation-flow" style="margin-top: 10px;">
                            <div class="rotation-flow-group flow-group-upstream">
                                <span class="flow-step" style="background: rgba(16, 185, 129, 0.12); color: #059669; font-weight: 700;">${i18n.pick('L0 能源<span class="flow-step-ext">电力</span>', 'L0 Power')}</span>
                                <span class="flow-arrow">➔</span>
                                <span class="flow-step" style="background: rgba(59, 130, 246, 0.12); color: #2563eb; font-weight: 700;">${i18n.pick('L1 <span class="flow-step-ext">算力</span>芯片', 'L1 Compute')}</span>
                                <span class="flow-arrow">➔</span>
                                <span class="flow-step" style="background: rgba(59, 130, 246, 0.08); color: var(--text-primary);">${i18n.pick('L2 存储<span class="flow-step-ext">代工</span>', 'L2 Memory/Foundry')}</span>
                                <span class="flow-arrow">➔</span>
                                <span class="flow-step" style="background: rgba(59, 130, 246, 0.08); color: var(--text-primary);">${i18n.pick('L3 <span class="flow-step-ext">服务器</span>液冷', 'L3 Servers/Cooling')}</span>
                            </div>
                            <span class="flow-arrow flow-arrow-bridge">➔</span>
                            <div class="rotation-flow-group flow-group-downstream">
                                <span class="flow-sub-indicator">↳</span>
                                <span class="flow-step" style="background: rgba(59, 130, 246, 0.08); color: var(--text-primary);">${i18n.pick('L4 云计算<span class="flow-step-ext">巨头</span>', 'L4 Cloud')}</span>
                                <span class="flow-arrow">➔</span>
                                <span class="flow-step" style="background: rgba(168, 85, 247, 0.1); color: #9333ea;">${i18n.pick('L5 软件<span class="flow-step-ext">Agent</span>', 'L5 Apps/Agents')}</span>
                                <span class="flow-arrow">➔</span>
                                <span class="flow-step" style="background: rgba(239, 68, 68, 0.1); color: #dc2626;">${i18n.pick('L6 A股<span class="flow-step-ext">核心</span>', 'L6 CN Core')}</span>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
            </div>

            <div id="sec-ai-matrix" class="market-section anchor-section" tabindex="-1">
                <div class="section-head">
                    <div class="section-head-title">
                        <h3 class="subsection-title">${i18n.pick('中美对比与泡沫风险', 'US vs China & Bubble Risk')}</h3>
                    </div>
                </div>
            <!-- 3. 中美 AI 对比与泡沫风险 (对称双卡片栅格) -->
            <div class="ai-grid-row">
                <!-- 左卡：中美 AI 产业五维对比 -->
                <div class="card ai-card-module">
                    <div class="card-header" style="margin-bottom: 4px;">
                        <div class="card-title" style="display: flex; align-items: center; flex-wrap: wrap; gap: 6px;">
                            <span><i data-lucide="git-compare" width="16" style="vertical-align: middle;"></i> ${i18n.pick('中美 AI 产业五维对比', 'US vs China AI (5 Dimensions)')}</span>
                            <span style="font-size: 10px; font-weight: normal; color: var(--text-tertiary); background: rgba(0,0,0,0.04); padding: 1px 5px; border-radius: 4px;">${i18n.pick('宏观产业基准 · 100分制', 'Benchmark · 0–100')}</span>
                        </div>
                        <button class="info-btn" id="info-ai-matrix" title="${i18n.pick('模型说明', 'Info')}"><i data-lucide="help-circle" width="14"></i></button>
                    </div>
                    <div class="card-body" style="padding: 2px 6px 4px 6px; justify-content: center; align-items: center;">
                        ${(() => {
                            if (!us_cn_comparison) return '';
                            const keys = Object.keys(us_cn_comparison);
                            const cx = 150, cy = 82, r = 52;
                            const angles = [-Math.PI / 2, -Math.PI / 2 + (2 * Math.PI / 5), -Math.PI / 2 + (4 * Math.PI / 5), -Math.PI / 2 + (6 * Math.PI / 5), -Math.PI / 2 + (8 * Math.PI / 5)];

                            const labelConfigs = [
                                { anchor: 'middle', baseline: 'auto', dx: 0, dy: -9 },
                                { anchor: 'start', baseline: 'central', dx: 9, dy: 1 },
                                { anchor: 'start', baseline: 'hanging', dx: 4, dy: 14 },
                                { anchor: 'end', baseline: 'hanging', dx: -4, dy: 14 },
                                { anchor: 'end', baseline: 'central', dx: -9, dy: 1 }
                            ];

                            const usPoints = [];
                            const cnPoints = [];
                            const axisLines = [];
                            const gridPolys = [0.33, 0.66, 1.0];
                            const labels = [];

                            keys.forEach((key, idx) => {
                                const item = us_cn_comparison[key];
                                const angle = angles[idx];
                                const usRatio = Math.min(1.0, item.us / item.max);
                                const cnRatio = Math.min(1.0, item.cn / item.max);

                                const usX = cx + r * usRatio * Math.cos(angle);
                                const usY = cy + r * usRatio * Math.sin(angle);
                                usPoints.push(`${usX.toFixed(1)},${usY.toFixed(1)}`);

                                const cnX = cx + r * cnRatio * Math.cos(angle);
                                const cnY = cy + r * cnRatio * Math.sin(angle);
                                cnPoints.push(`${cnX.toFixed(1)},${cnY.toFixed(1)}`);

                                const axX = cx + r * Math.cos(angle);
                                const axY = cy + r * Math.sin(angle);
                                axisLines.push(`<line x1="${cx}" y1="${cy}" x2="${axX.toFixed(1)}" y2="${axY.toFixed(1)}" stroke="rgba(203,213,225,0.6)" stroke-dasharray="2 2"/>`);

                                const cfg = labelConfigs[idx] || { anchor: 'middle', baseline: 'auto', dx: 0, dy: 0 };
                                const lx = axX + cfg.dx;
                                const ly = axY + cfg.dy;
                                const radarLabelEn = {
                                    '算力供给': 'Compute',
                                    '资本投入': 'CapEx',
                                    '商业化落地': 'Adoption',
                                    '研发与生态': 'R&D / Eco',
                                    '产业链韧性': 'Resilience'
                                };
                                const displayRadarLabel = i18n.isEn() ? (radarLabelEn[item.label] || item.label) : item.label;
                                labels.push(`<text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="${cfg.anchor}" dominant-baseline="${cfg.baseline}" font-size="10" font-weight="600" fill="var(--text-secondary)">${displayRadarLabel}</text>`);
                            });

                            const webPolysHtml = gridPolys.map(scale => {
                                const pts = angles.map(a => `${(cx + r * scale * Math.cos(a)).toFixed(1)},${(cy + r * scale * Math.sin(a)).toFixed(1)}`).join(' ');
                                return `<polygon points="${pts}" fill="none" stroke="rgba(226,232,240,0.8)" stroke-width="1"/>`;
                            }).join('');

                            return `
                                <div class="svg-radar-layout" style="width: 100%;">
                                    <div class="svg-radar-chart-box" style="max-width: 290px; margin: 0 auto;">
                                        <svg viewBox="0 0 300 168" class="svg-radar-chart" style="max-height: 165px;">
                                            ${webPolysHtml}
                                            ${axisLines.join('')}
                                            <polygon points="${usPoints.join(' ')}" fill="rgba(59,130,246,0.22)" stroke="#3b82f6" stroke-width="1.8" class="radar-poly-us"/>
                                            <polygon points="${cnPoints.join(' ')}" fill="rgba(222,41,16,0.22)" stroke="#de2910" stroke-width="1.8" class="radar-poly-cn"/>
                                            ${labels.join('')}
                                        </svg>
                                        <div class="svg-radar-legend" style="margin-top: 2px; font-size: 11px; gap: 14px;">
                                <span class="legend-item"><span class="legend-dot-us"></span>${i18n.pick('美国 AI', 'US AI')}</span>
                                <span class="legend-item"><span class="legend-dot-cn"></span>${i18n.pick('中国 AI', 'China AI')}</span>
                                        </div>
                                    </div>
                                </div>
                            `;
                        })()}
                    </div>
                </div>

                <!-- 右卡：AI 泡沫温度计 -->
                <div class="card ai-card-module">
                    <div class="card-header" style="margin-bottom: 4px;">
                        <div class="card-title"><i data-lucide="thermometer" width="16" style="vertical-align: middle;"></i> ${i18n.pick('AI 泡沫温度计 (Bubble Risk)', 'AI Bubble Thermometer')}</div>
                        <button class="info-btn" id="info-ai-bubble" title="${i18n.pick('温度计说明', 'Info')}"><i data-lucide="help-circle" width="14"></i></button>
                    </div>
                    <div class="card-body" style="padding: 2px 6px 4px 6px; justify-content: space-between;">
                        ${(() => {
                            if (!bubble_meter) return '';
                            const usBM = bubble_meter.us || {};
                            const cnBM = bubble_meter.cn || {};
                            const usRisk = typeof usBM.bubble_risk === 'number' ? usBM.bubble_risk.toFixed(1) : (usBM.bubble_risk || 0);
                            const cnRisk = typeof cnBM.bubble_risk === 'number' ? cnBM.bubble_risk.toFixed(1) : (cnBM.bubble_risk || 0);

                            const renderThermoRow = (country, bm, riskVal, isCn) => {
                                const riskNum = Number(riskVal) || 0;

                                // 项目统一五阶段对称色标与状态映射 (0~25健康绿, 25~45平稳浅绿, 45~55中性金黄, 55~75偏高橙, 75~100预警红)
                                let dotColor = '#ca8a04';
                                let badgeClass = 'neutral';
                                let statusText = '中性平衡';

                                if (isGreenUp) {
                                    if (riskNum < 25) {
                                        dotColor = '#dc2626';
                                        badgeClass = 'warning';
                                        statusText = '健康扩张';
                                    } else if (riskNum < 45) {
                                        dotColor = '#ef4444';
                                        badgeClass = 'cool-light';
                                        statusText = '相对平稳';
                                    } else if (riskNum <= 55) {
                                        dotColor = '#ca8a04';
                                        badgeClass = 'neutral';
                                        statusText = '中性平衡';
                                    } else if (riskNum <= 75) {
                                        dotColor = '#22c55e';
                                        badgeClass = 'elevated';
                                        statusText = '估值偏高';
                                    } else {
                                        dotColor = '#16a34a';
                                        badgeClass = 'healthy';
                                        statusText = '泡沫预警';
                                    }
                                } else {
                                    if (riskNum < 25) {
                                        dotColor = '#16a34a';
                                        badgeClass = 'healthy';
                                        statusText = '健康扩张';
                                    } else if (riskNum < 45) {
                                        dotColor = '#22c55e';
                                        badgeClass = 'cool-light';
                                        statusText = '相对平稳';
                                    } else if (riskNum <= 55) {
                                        dotColor = '#ca8a04';
                                        badgeClass = 'neutral';
                                        statusText = '中性平衡';
                                    } else if (riskNum <= 75) {
                                        dotColor = '#ea580c';
                                        badgeClass = 'elevated';
                                        statusText = '估值偏高';
                                    } else {
                                        dotColor = '#dc2626';
                                        badgeClass = 'warning';
                                        statusText = '泡沫预警';
                                    }
                                }

                                if (bm.status_text) {
                                    statusText = bm.status_text;
                                }
                                if (i18n.isEn()) {
                                    const stMap = {
                                        '健康扩张': 'Healthy',
                                        '相对平稳': 'Mild',
                                        '中性平衡': 'Neutral',
                                        '估值偏高': 'Elevated',
                                        '泡沫预警': 'Warning',
                                        '低估': 'Low',
                                        '过热': 'Overheated',
                                        '偏高': 'Elevated'
                                    };
                                    statusText = stMap[statusText] || (riskNum < 25 ? 'Healthy' : riskNum < 45 ? 'Mild' : riskNum <= 55 ? 'Neutral' : riskNum <= 75 ? 'Elevated' : 'Warning');
                                }

                                const ntmPart = bm.pe_ntm != null ? ` · NTM <strong>${bm.pe_ntm}x</strong>` : '';
                                const peStr = bm.pe_ratio
                                    ? `PE: TTM <strong>${bm.pe_ratio}x</strong>${ntmPart} (${i18n.pick('标杆', 'Bench')} ${bm.pe_benchmark || '--'}x)`
                                    : `${i18n.pick('产业价值分:', 'Fundamental Score:')} <strong>${bm.value_score}</strong>`;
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
                                            <span>${i18n.pick('泡沫风险:', 'Bubble Risk:')} <strong style="font-family: var(--font-mono); font-weight: 700; color: ${dotColor};">${riskVal} / 100</strong></span>
                                        </div>
                                        <!-- 100% 全宽全谱连续平滑渐变色带 (50% 中性对称，刻度线 25%/50%/75%) -->
                                        <div class="thermo-bar-wrapper">
                                            <div class="thermo-bar-tick" style="left: 25%;"></div>
                                            <div class="thermo-bar-tick" style="left: 50%;"></div>
                                            <div class="thermo-bar-tick" style="left: 75%;"></div>
                                            <div class="thermo-bar-cursor" style="left: ${clampedRisk}%;"></div>
                                        </div>
                                        <div class="thermo-scale-labels">
                                            <span style="position: absolute; left: 0;" class="thermo-lbl color-cooling ${riskNum < 25 ? 'active' : ''}">${i18n.pick('0 健康', '0 Low')}</span>
                                            <span style="position: absolute; left: 25%; transform: translateX(-50%); white-space: nowrap;" class="thermo-lbl color-cool-light ${riskNum >= 25 && riskNum < 45 ? 'active' : ''}">${i18n.pick('25 平稳', '25 Mild')}</span>
                                            <span style="position: absolute; left: 50%; transform: translateX(-50%); white-space: nowrap;" class="thermo-lbl color-neutral ${riskNum >= 45 && riskNum <= 55 ? 'active' : ''}">${i18n.pick('50 中性', '50 Neutral')}</span>
                                            <span style="position: absolute; left: 75%; transform: translateX(-50%); white-space: nowrap;" class="thermo-lbl color-active ${riskNum > 55 && riskNum <= 75 ? 'active' : ''}">${i18n.pick('75 偏高', '75 High')}</span>
                                            <span style="position: absolute; right: 0;" class="thermo-lbl color-warning ${riskNum > 75 ? 'active' : ''}">${i18n.pick('100 预警', '100 Peak')}</span>
                                        </div>
                                    </div>
                                `;
                            };

                            return `
                                <div class="svg-thermo-container" style="gap: 2px;">
                                    ${renderThermoRow(i18n.pick('美国', 'US'), usBM, usRisk, false)}
                                    ${renderThermoRow(i18n.pick('中国', 'China'), cnBM, cnRisk, true)}
                                </div>
                                <div style="font-size: 10px; color: var(--text-tertiary); background: rgba(0,0,0,0.02); padding: 4px 8px; border-radius: 4px; text-align: center; border: 1px dashed var(--border-light); margin-top: 2px;">
                                    ${i18n.pick(`折现锚定：10Y 美债收益率 ${data.us_10y_yield || 4.25}% · 动态折现中枢`, `Discount Anchor: 10Y Treasury Yield ${data.us_10y_yield || 4.25}%`)}
                                </div>
                            `;
                        })()}
                    </div>
                </div>
            </div>
            </div>

            <div id="sec-ai-cycle" class="market-section anchor-section" tabindex="-1">
                <div class="section-head">
                    <div class="section-head-title">
                        <h3 class="subsection-title">${i18n.pick('科技周期与资本开支', 'Tech Cycle & Hyperscaler CapEx')}</h3>
                    </div>
                </div>
            <!-- 4. 宏观推演与资本开支底座 (Row 2: 对称双卡片栅格) -->
            <div class="ai-grid-row">
                <!-- 左卡：历史科技周期推演映射 (宏观坐标系) -->
                <div class="card ai-card-module">
                    <div class="card-header" style="margin-bottom: 6px;">
                        <div class="card-title"><i data-lucide="history" width="16" style="vertical-align: middle;"></i> ${i18n.pick('历史科技周期推演映射', 'Historical Tech Cycle Mapping')}</div>
                        <button class="info-btn" id="info-ai-history" title="${i18n.pick('推演模型说明', 'Cycle Mapping Notes')}"><i data-lucide="help-circle" width="14"></i></button>
                    </div>
                    <div class="card-body" style="padding-top: 2px;">
                        ${(() => {
                            const hm = data.historical_match;
                            if (!hm) return `<div class="text-secondary">${i18n.pick('暂无周期比对数据', 'No cycle mapping data')}</div>`;
                            const dispEra = i18n.isEn() ? (String(hm.matched_era || '').includes('1997') ? '1997 Mid-Internet Buildout' : String(hm.matched_era || '').includes('1999') ? '1999 Late Dot-Com' : 'Mid-Cycle Infrastructure Buildout') : (hm.matched_era || '1997年 互联网大建设中期');
                            const dispDist = i18n.isEn() ? 'Infrastructure Expansion Phase' : (hm.bubble_distance || '基础设施扩张特征明显');
                            const dispSummary = i18n.isEn() ? 'Global hyperscaler annualized CapEx and chip shipments closely resemble the mid-1990s infrastructure expansion phase.' : (hm.summary || '全球云巨头年化 CapEx 与芯片出货持续印证，行情更接近互联网基础设施大扩容红利阶段。');
                            const dispInsight = i18n.isEn() ? 'Comparable to the 1997 network buildout era where hardware orders peaked before broad application-layer monetization.' : (hm.historical_insight || '对标 1997 年思科与微软基建大扩容期，资本开支与硬件订单处于兑现高潮，应用层变现与盈利模式仍在加速探索阶段。');
                            return `
                                <div class="history-box">
                                    <div class="history-match-era" style="font-size: 13px; font-weight: 700; color: var(--text-primary);">
                                        ${dispEra}
                                    </div>
                                    <div class="history-sim-bar" style="display: flex; justify-content: space-between; align-items: center; background: rgba(0,0,0,0.03); padding: 5px 8px; border-radius: 4px;">
                                        <span style="font-size: 11px; color: var(--color-primary, #3b82f6); font-weight: 600;">${i18n.pick('周期相似度:', 'Cycle Similarity:')} ${hm.similarity_pct || 88.2}%</span>
                                        <span style="font-size: 10.5px; color: #059669; font-weight: 700; background: rgba(16, 185, 129, 0.12); padding: 1px 6px; border-radius: 4px;">${dispDist}</span>
                                    </div>
                                    <div style="font-size: 11px; color: var(--text-secondary); line-height: 1.4;">
                                        ${dispSummary}
                                    </div>
                                    <div style="font-size: 10.5px; color: var(--text-tertiary); background: var(--bg-subtle, #f8fafc); border-left: 3px solid var(--color-primary, #3b82f6); padding: 5px 8px; border-radius: 0 4px 4px 0; line-height: 1.35; display: flex; align-items: flex-start; gap: 4px;">
                                        <i data-lucide="lightbulb" width="14" style="color: #f59e0b; flex-shrink: 0; margin-top: 2px;"></i>
                                        <div><strong>${i18n.pick('历史启示：', 'Historical Note: ')}</strong> ${dispInsight}</div>
                                    </div>
                                </div>
                            `;
                        })()}
                    </div>
                </div>

                <!-- 右卡：全球四大云巨头 CapEx 资本开支晴雨表 (基本面底座) -->
                ${(() => {
                    const capex = data.hyperscaler_capex;
                    if (!capex) return `<div class="card ai-card-module"><div class="card-header"><div class="card-title">${i18n.pick('CapEx 资本开支', 'Hyperscaler CapEx')}</div></div><div class="card-body text-secondary">${i18n.pick('暂无数据', 'No data')}</div></div>`;
                    return `
                        <div class="card ai-card-module">
                            <div class="card-header" style="margin-bottom: 6px; flex-wrap: wrap; gap: 6px;">
                                <div class="card-title">
                                    <i data-lucide="bar-chart-3" width="16" style="vertical-align: middle;"></i> ${i18n.pick('四大云巨头 CapEx 晴雨表', 'Hyperscaler CapEx Barometer')}
                                </div>
                                <div style="display: flex; align-items: center; gap: 4px; margin-left: auto;">
                                    <span style="font-size: 10px; color: var(--text-tertiary); background: rgba(0,0,0,0.04); padding: 1px 5px; border-radius: 4px;">${i18n.isEn() ? 'Quarterly Filing' : (capex.benchmark_period || '季度财报基准')}</span>
                                    <span style="font-size: 10.5px; color: #059669; font-weight: 700; background: rgba(16, 185, 129, 0.12); padding: 1px 6px; border-radius: 4px; white-space: nowrap;">
                                        ${i18n.isEn() ? (String(capex.status || '').includes('扩张') || String(capex.status || '').includes('加速') ? 'Expanding' : 'Active') : capex.status}
                                    </span>
                                </div>
                            </div>
                            <div class="card-body" style="padding-top: 2px;">
                                <div style="font-size: 11.5px; color: var(--text-secondary); margin-bottom: 8px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 4px;">
                                    <span>${i18n.pick('全球年化运行率:', 'Annualized Run Rate:')} <strong style="color: var(--color-primary, #3b82f6); font-size: 13px;">$${capex.annual_run_rate_b}B</strong></span>
                                    <span>${i18n.pick('季度同比增速:', 'YoY Growth:')} <strong style="color: var(--color-up, #ef4444); font-size: 13px;">+${capex.yoy_growth_pct}% YoY</strong></span>
                                </div>
                                <div class="ai-capex-grid" style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px;">
                                    <div class="ai-capex-item">
                                        <div class="ai-capex-company">${i18n.pick('微软 (Azure)', 'Microsoft (Azure)')}</div>
                                        <div class="ai-capex-val font-mono">$${capex.msft_quarterly_capex_b}B <span style="font-size: 9.5px; font-weight: 500; color: var(--text-tertiary);">${i18n.pick('/季', '/Qtr')}</span></div>
                                        <div class="ai-capex-sub">${i18n.pick('数据中心与算力底座', 'Data centers & AI compute')}</div>
                                    </div>
                                    <div class="ai-capex-item">
                                        <div class="ai-capex-company">${i18n.pick('亚马逊 (AWS)', 'Amazon (AWS)')}</div>
                                        <div class="ai-capex-val font-mono">$${capex.amzn_quarterly_capex_b}B <span style="font-size: 9.5px; font-weight: 500; color: var(--text-tertiary);">${i18n.pick('/季', '/Qtr')}</span></div>
                                        <div class="ai-capex-sub">${i18n.pick('全球基建与自研芯片', 'Global infra & custom silicon')}</div>
                                    </div>
                                    <div class="ai-capex-item">
                                        <div class="ai-capex-company">${i18n.pick('谷歌 (GCP)', 'Alphabet (GCP)')}</div>
                                        <div class="ai-capex-val font-mono">$${capex.googl_quarterly_capex_b}B <span style="font-size: 9.5px; font-weight: 500; color: var(--text-tertiary);">${i18n.pick('/季', '/Qtr')}</span></div>
                                        <div class="ai-capex-sub">${i18n.pick('TPU集群与搜索AI化', 'TPU clusters & AI Search')}</div>
                                    </div>
                                    <div class="ai-capex-item">
                                        <div class="ai-capex-company">${i18n.pick('Meta (自建集群)', 'Meta Platforms')}</div>
                                        <div class="ai-capex-val font-mono">$${capex.meta_quarterly_capex_b}B <span style="font-size: 9.5px; font-weight: 500; color: var(--text-tertiary);">${i18n.pick('/季', '/Qtr')}</span></div>
                                        <div class="ai-capex-sub">${i18n.pick('Llama训练算力基座', 'Llama training clusters')}</div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    `;
                })()}
            </div>
            </div>

            <!-- 6. AI 产业链 7 层全景精简拆解 (L0 - L6 代表成分股) -->
            <div id="sec-ai-layers" class="market-section anchor-section" tabindex="-1">
                <div class="section-head">
                    <div class="section-head-title">
                        <h3 class="subsection-title">${i18n.pick('AI 产业链 7 层全景拆解', '7-Layer AI Supply Chain Breakdown')}</h3>
                        <span class="comparison-date-badge">${i18n.pick(`${layers ? layers.length : 7} 大层级 · ${(layers && layers.length > 0) ? layers.reduce((acc, l) => acc + (l.items ? l.items.length : 0), 0) : 34} 只核心标的`, `${layers ? layers.length : 7} Layers · ${(layers && layers.length > 0) ? layers.reduce((acc, l) => acc + (l.items ? l.items.length : 0), 0) : 34} Core Tickers`)}</span>
                        <button class="info-btn" id="info-ai-layers" title="${i18n.pick('拆解说明', 'Layer Guide')}" style="display: inline-flex;"><i data-lucide="help-circle" width="14"></i></button>
                    </div>
                </div>
                <div class="card ai-card-module">
                    <div class="card-body" style="padding: 2px 4px 4px 4px;">
                        <div class="ai-layers-stream">
                        ${(() => {
                            if (!layers || layers.length === 0) return `<div class="text-secondary" style="padding: 12px;">${i18n.pick('暂无产业链数据', 'No supply chain data')}</div>`;
                            const layerTitleEn = {
                                'L0': 'Power & Grid',
                                'L1': 'Compute & Silicon',
                                'L2': 'Memory, Foundry & Networking',
                                'L3': 'Servers & Liquid Cooling',
                                'L4': 'Cloud Hyperscalers',
                                'L5': 'AI Software & Agents',
                                'L6': 'China A-Share Core'
                            };
                            const cnNameEn = {
                                '寒武纪': 'Cambricon', '海光信息': 'Hygon', '海光': 'Hygon',
                                '中际旭创': 'Innolight', '旭创': 'Innolight', '新易盛': 'Eoptolink',
                                '工业富联': 'Foxconn Ind.', '浪潮信息': 'Inspur', '浪潮': 'Inspur',
                                '胜宏科技': 'Victory Giant', '胜宏': 'Victory Giant',
                                '科大讯飞': 'iFlytek', '讯飞': 'iFlytek',
                                '沪电股份': 'Wus Printed', '天孚通信': 'TFC Optical'
                            };
                            const impEn = (imp) => {
                                if (!i18n.isEn()) return imp;
                                const s = String(imp || '');
                                if (s.includes('核心') || s.includes('最高') || s.includes('极高')) return 'Core';
                                if (s.includes('瓶颈')) return 'Bottleneck';
                                if (s.includes('关键') || s.includes('高')) return 'Key';
                                if (s.includes('应用') || s.includes('下游')) return 'App';
                                if (s.includes('映射') || s.includes('弹性')) return 'A-Share';
                                return s.replace(/[\u4e00-\u9fa5]/g, '').trim() || 'Tier';
                            };
                            return layers.map(layer => {
                                const avgVal = layer.avg_change || 0.0;
                                const isAvgUp = avgVal > 0;
                                const avgClass = isAvgUp ? 'avg-up' : avgVal < 0 ? 'avg-down' : '';
                                const avgSign = isAvgUp ? '+' : '';

                                let stocksHtml = '';
                                if (layer.items && layer.items.length > 0) {
                                    stocksHtml = layer.items.map(item => {
                                        const changeVal = item.change_pct;
                                        const isCnStock = layer.layer_id === 'L6';
                                        const isUp = changeVal > 0;
                                        const chipClass = changeVal != null ? (isUp ? 'chip-up' : changeVal < 0 ? 'chip-down' : 'chip-neutral') : 'chip-neutral';
                                        const sign = isUp ? '+' : '';
                                        const changeStr = changeVal != null ? `${sign}${changeVal.toFixed(2)}%` : '--';
                                        const currency = isCnStock ? '¥' : '$';
                                        const priceStr = item.price != null ? `${currency}${item.price.toFixed(2)}` : '--';
                                        const peTtmPart = item.pe != null && item.pe > 0 ? `TTM ${item.pe.toFixed(1)}x` : '';
                                        const peNtmPart = item.pe_ntm != null && item.pe_ntm > 0 ? `NTM ${item.pe_ntm.toFixed(1)}x` : '';
                                        const peParts = [peTtmPart, peNtmPart].filter(Boolean);
                                        const peStr = peParts.length > 0 ? `PE: ${peParts.join(' · ')}` : '';
                                        const mcapStr = item.market_cap != null && item.market_cap > 0
                                            ? (isCnStock
                                                ? (i18n.isEn() ? `MCap: ¥${item.market_cap.toFixed(0)}B/10` : `市值: ${item.market_cap.toFixed(0)}亿`)
                                                : `${i18n.pick('市值:', 'MCap:')} $${(item.market_cap / 1000).toFixed(1)}B`)
                                            : '';

                                        const cleanNameZh = item.symbol === 'SMH' ? 'SMH半导体' :
                                            item.name
                                                .replace(/科技|架构|ASIC|AI服务器|液冷电源|核电|电力|电气|电脑|云/g, '')
                                                .trim() || item.name;
                                        const cleanName = i18n.isEn()
                                            ? (cnNameEn[item.name] || cnNameEn[cleanNameZh] || item.symbol || cleanNameZh)
                                            : cleanNameZh;

                                        const tooltip = i18n.isEn()
                                            ? `${cleanName} (${item.symbol})\nPrice: ${priceStr}  Chg: ${changeStr}${peStr ? '\n' + peStr : ''}${mcapStr && !isCnStock ? '\n' + mcapStr : ''}`
                                            : `${item.name} (${item.symbol})\n最新价: ${priceStr}  涨跌幅: ${changeStr}${peStr ? '\n' + peStr : ''}${mcapStr ? '\n' + mcapStr : ''}`;

                                        return `
                                            <span class="ai-stock-chip ${chipClass}" title="${tooltip}">
                                                <span class="ai-stock-chip-name">${cleanName}</span>
                                                <span class="ai-stock-chip-chg font-mono">${changeStr}</span>
                                            </span>
                                        `;
                                    }).join('');
                                }

                                const cleanTitle = i18n.isEn()
                                    ? (layerTitleEn[layer.layer_id] || layer.title.replace(/^.{2}：/, ''))
                                    : layer.title.replace(/^.{2}：/, '');

                                return `
                                    <div class="ai-stream-row">
                                        <div class="ai-stream-header">
                                            <div class="ai-stream-meta">
                                                <span class="ai-stream-badge font-mono">${layer.layer_id}</span>
                                                <span class="ai-stream-title">${cleanTitle}</span>
                                                <span class="ai-stream-tag">${impEn(layer.importance)}</span>
                                            </div>
                                            <div class="ai-stream-avg">
                                                <span class="ai-stream-avg-val ${avgClass}">${avgSign}${avgVal.toFixed(2)}%</span>
                                            </div>
                                        </div>
                                        <div class="ai-stream-stocks">
                                            ${stocksHtml}
                                        </div>
                                    </div>
                                `;
                            }).join('');
                        })()}
                    </div>
                </div>
            </div>
            </div>
        `;

        container.innerHTML = html;
        container.classList.remove('loading');

        // 绑定各 ? 按钮点击弹窗事件
        this.bindInfoButtons(data);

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

        // 1. AI Global Cycle Score 说明弹窗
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

                const weightsHtml = `
                    <div style="background: rgba(255, 255, 255, 0.02); border: 1px solid var(--border-color); border-radius: 6px; padding: 6px 8px; margin: 8px 0;">
                        <div style="font-weight: 600; font-size: 11.5px; margin-bottom: 6px; color: var(--text-primary); display: flex; align-items: center; gap: 4px;">
                            ${isEn ? 'Layer Weight Allocation' : '各层级因子算法权重分配'}
                        </div>
                        <table style="width: 100%; border-collapse: collapse; font-size: 11px;">
                            <thead>
                                <tr style="border-bottom: 1px solid var(--border-color); text-align: left; color: var(--text-secondary);">
                                    <th style="padding: 4px 6px; font-weight: 600;">${isEn ? 'Layer' : '层级'}</th>
                                    <th style="padding: 4px 6px; text-align: center; font-weight: 600;">${isEn ? 'Weight' : '权重'}</th>
                                    <th style="padding: 4px 6px; font-weight: 600;">${isEn ? 'Key Tickers' : '代表标的'}</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${weightsList.map(w => `
                                    <tr style="border-bottom: 1px solid rgba(255,255,255,0.03);">
                                        <td style="padding: 4px 6px; font-weight: 500; white-space: nowrap;">${w.layer}</td>
                                        <td style="padding: 4px 6px; text-align: center; color: var(--color-primary, #3b82f6); font-weight: 700;">${w.weight}</td>
                                        <td style="padding: 4px 6px; color: var(--text-secondary); word-break: break-word;">${w.targets}</td>
                                    </tr>
                                `).join('')}
                            </tbody>
                        </table>
                    </div>
                `;

                const bodyHtml = `
                    <div class="ai-info-modal" style="white-space: normal; font-size: 12px; color: var(--text-primary);">
                        <div style="background: rgba(255, 255, 255, 0.03); border: 1px solid var(--border-color); border-radius: 6px; padding: 8px 10px; margin-bottom: 8px;">
                            <div style="font-weight: 600; font-size: 12px; color: var(--color-primary, #3b82f6); margin-bottom: 4px;">${isEn ? '7-Factor Non-Linear Momentum Model' : '七因子非线性动能算法模型'}</div>
                            <div style="font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 10.5px; background: rgba(0,0,0,0.3); padding: 6px 8px; border-radius: 4px; color: #e2e8f0; margin-bottom: 6px; line-height: 1.45; word-break: break-word;">
                                <div><span style="color:#93c5fd;">weighted_pct</span> = L0×10% + L1×25% + L2×20% + L3×15% + L4×10% + L5×10% + L6×10%</div>
                                <div style="margin-top: 2px;"><span style="color:#fcd34d;">momentum_score</span> = 100 / (1 + exp(-0.28 × weighted_pct))</div>
                            </div>
                            <div style="font-size: 11px; color: var(--text-secondary); line-height: 1.4;">${isEn ? 'Logistic smoothing calibrated for AI/semiconductor volatility: 0% daily move maps to 50.0 (neutral), preventing hard saturation during sharp selloffs or rallies.' : '非线性平滑模型：基于半导体与算力资产波幅校准。0% 动能对应 50.0 分（多空平衡中枢）；在极端单日暴跌（如 -10%）时通过渐近曲线保留深度超卖刻度（约 6 分），杜绝硬归零饱和失真。'}</div>
                        </div>

                        ${weightsHtml}

                        <div style="background: rgba(255, 255, 255, 0.02); border-left: 3px solid var(--color-primary, #3b82f6); border-radius: 0 4px 4px 0; padding: 6px 10px; font-size: 11px; color: var(--text-secondary); margin-top: 8px; line-height: 1.45;">
                            <div><strong>${isEn ? 'Score Bands:' : '得分区间：'}</strong><span style="color: #4ade80;">70+</span> ${isEn ? 'Strong' : '爆发'} | <span style="color: #38bdf8;">50–70</span> ${isEn ? 'Steady' : '稳健'} | <span style="color: #f87171;">&lt;40</span> ${isEn ? 'Pullback' : '回调'}</div>
                            <div style="margin-top: 3px; color: var(--text-muted, #94a3b8); font-size: 10.5px;">${isEn ? 'Auto-refreshed every 10 minutes from public US & China market quotes.' : '数据抓取：直连美股与A股盘中实时行情，后台每 10 分钟自动更新。'}</div>
                        </div>
                    </div>
                `;
                utils.showInfoModal(isEn ? 'AI Market Momentum (7-Factor Model)' : (exp.title || 'AI 市场热度分（平滑七因子模型）'), bodyHtml);
            };
        }

        // 2. 中美 AI 5D 对比弹窗
        const matrixBtn = document.getElementById('info-ai-matrix');
        if (matrixBtn) {
            matrixBtn.onclick = (e) => {
                e.stopPropagation();
                const exp = explanations.us_cn_matrix || {};
                const enDims = [
                    { name: 'Compute Supply', max: 100, desc: 'Leading-edge AI accelerator capacity, foundry access, and hyperscale clusters.' },
                    { name: 'Capital Investment', max: 100, desc: 'Annualized cloud CapEx, venture funding, and sovereign AI infrastructure spend.' },
                    { name: 'Commercial Adoption', max: 100, desc: 'Enterprise SaaS monetization, developer API volume, and consumer AI penetration.' },
                    { name: 'R&D & Ecosystem', max: 100, desc: 'Frontier foundation models, open-weight ecosystems, and CUDA/tooling stack.' },
                    { name: 'Supply Chain Resilience', max: 100, desc: 'Domestic substitution, manufacturing depth, and grid/power buildout speed.' }
                ];
                const dimsSource = isEn ? enDims : (exp.dimensions || []);
                const dimsHtml = dimsSource.map(d => `
                    <div style="background: rgba(255,255,255,0.03); padding: 6px 8px; border-radius: 4px; border-left: 3px solid #3b82f6;">
                        <div style="font-weight: 600; color: var(--text-primary); display: flex; justify-content: space-between; font-size: 12px;">
                            <span>${d.name}</span>
                            <span style="color: var(--text-secondary); font-size: 11px;">${isEn ? `(Max ${d.max})` : `(满分 ${d.max} 分)`}</span>
                        </div>
                        <div style="font-size: 11px; color: var(--text-secondary); margin-top: 2px; line-height: 1.3;">${d.desc}</div>
                    </div>
                `).join('');
                const bodyHtml = `
                    <div class="ai-info-modal" style="white-space: normal; font-size: 12px; color: var(--text-primary);">
                        <div style="font-size: 11px; color: var(--text-secondary); margin-bottom: 8px;">
                            ${isEn ? 'Structural benchmark comparing US vs China AI ecosystems across 5 dimensions (0–100 scale):' : '从 5 大核心维度综合量化评估中美 AI 产业竞争力（统一 0-100 分制，剥离短期股价扰动与估值，聚焦产业实体能力）：'}
                        </div>
                        <div style="display: flex; flex-direction: column; gap: 6px;">
                            ${dimsHtml}
                        </div>
                    </div>
                `;
                utils.showInfoModal(isEn ? 'US vs China AI 5-Dimension Benchmark' : (exp.title || '中美 AI 产业五维对比模型评定标准'), bodyHtml);
            };
        }

        // 3. AI 泡沫温度计弹窗
        const bubbleBtn = document.getElementById('info-ai-bubble');
        if (bubbleBtn) {
            bubbleBtn.onclick = (e) => {
                e.stopPropagation();
                const exp = explanations.bubble_meter || {};
                const bodyHtml = `
                    <div class="ai-info-modal" style="white-space: normal; font-size: 12px; color: var(--text-primary); line-height: 1.4;">
                        <div style="background: rgba(255,255,255,0.03); border-radius: 4px; padding: 8px 10px; margin-bottom: 8px;">
                            <div style="font-weight: 600; color: var(--color-primary, #3b82f6); margin-bottom: 2px;">${isEn ? 'Two-Factor Valuation Framework' : '双维度剥离判定法则'}</div>
                            <div style="color: var(--text-secondary); font-size: 11px;">
                                ${isEn ? 'Separates fundamental industry strength from secondary-market valuation stretch:' : '系统将“产业真实价值分”与“二级市场估值泡沫风险分”分离计算：'}
                            </div>
                        </div>
                        <div style="display: flex; flex-direction: column; gap: 6px; font-size: 11px;">
                            <div style="padding: 6px 8px; background: rgba(34, 197, 94, 0.1); border-radius: 4px; color: #4ade80;">
                                <strong>${isEn ? 'Healthy Expansion:' : '健康资本扩张期：'}</strong> ${isEn ? 'Strong chip demand and rising cloud CapEx backed by earnings.' : '芯片需求饱满 + 云巨头 CapEx 资本开支激增，股价有强劲业绩支撑。'}
                            </div>
                            <div style="padding: 6px 8px; background: rgba(239, 68, 68, 0.1); border-radius: 4px; color: #f87171;">
                                <strong>${isEn ? 'Valuation Warning:' : '泡沫风险预警期：'}</strong> ${isEn ? 'Core leaders stall while speculative capital crowds into lower-quality names.' : '算力龙头滞涨，资金转向无业绩的边缘题材炒作，估值情绪过热。'}
                            </div>
                        </div>
                    </div>
                `;
                utils.showInfoModal(isEn ? 'AI Bubble Thermometer Notes' : (exp.title || 'AI 泡沫温度计说明'), bodyHtml);
            };
        }

        // 3.5 AI 资金轮动监测说明弹窗
        const rotationBtn = document.getElementById('info-ai-rotation');
        if (rotationBtn) {
            rotationBtn.onclick = (e) => {
                e.stopPropagation();
                const exp = explanations.rotation || {};
                const bodyHtml = `
                    <div class="ai-info-modal" style="white-space: normal; font-size: 12px; color: var(--text-primary); line-height: 1.5;">
                        <div style="background: var(--bg-tertiary, rgba(0,0,0,0.03)); border-radius: 6px; padding: 10px 12px; margin-bottom: 10px;">
                            <div style="font-weight: 600; color: var(--color-primary, #3b82f6); margin-bottom: 4px;">${isEn ? 'Capital Rotation Classification' : '资金轮动监测与动态判定原则'}</div>
                            <div style="color: var(--text-secondary); font-size: 12px;">
                                ${isEn ? 'Compares intraday/latest momentum across L0 (Power), L1 (Silicon), L5 (Apps), and L6 (CN Core).' : '基于 L0 (能源电力)、L1 (算力芯片)、L5 (应用) 和 L6 (边缘题材) 的盘中实时动能对比动态推演。'}
                            </div>
                        </div>
                        <div style="display: flex; flex-direction: column; gap: 8px; font-size: 12px;">
                            <div style="padding: 8px 12px; border-radius: 6px; display: flex; align-items: flex-start; gap: 6px; font-size: 12px;" class="rotation-badge rotation-healthy">
                                <span style="font-weight: 600; white-space: nowrap;">${isEn ? 'Healthy:' : '健康轮动：'}</span>
                                <span>${isEn ? 'Led by upstream power (L0) and core compute silicon (L1).' : '资金优先集中于电力基础设施 (L0) 与算力芯片 (L1)，硬件及能源动能强劲。'}</span>
                            </div>
                            <div style="padding: 8px 12px; border-radius: 6px; display: flex; align-items: flex-start; gap: 6px; font-size: 12px;" class="rotation-badge rotation-bubble">
                                <span style="font-weight: 600; white-space: nowrap;">${isEn ? 'Late-Cycle:' : '泡沫轮动：'}</span>
                                <span>${isEn ? 'Small/peripheral names spike while core silicon and power stall.' : '边缘小票 (L6) 狂热暴涨，而龙头芯片与能源停滞，警惕概念炒作近尾声。'}</span>
                            </div>
                            <div style="padding: 8px 12px; border-radius: 6px; display: flex; align-items: flex-start; gap: 6px; font-size: 12px;" class="rotation-badge rotation-neutral">
                                <span style="font-weight: 600; white-space: nowrap;">${isEn ? 'Balanced:' : '均衡传导：'}</span>
                                <span>${isEn ? 'Steady diffusion from power ➔ silicon ➔ memory ➔ cooling ➔ cloud ➔ apps.' : '资金沿“能源 ➔ 芯片 ➔ 存储 ➔ 液冷 ➔ 云计算 ➔ Agent 应用”平稳扩散。'}</span>
                            </div>
                        </div>
                    </div>
                `;
                utils.showInfoModal(isEn ? 'AI Capital Rotation Guide' : (exp.title || 'AI 资金轮动监测说明'), bodyHtml);
            };
        }

        // 4. 产业链 7 层拆解说明弹窗
        const layersBtn = document.getElementById('info-ai-layers');
        if (layersBtn) {
            layersBtn.onclick = (e) => {
                e.stopPropagation();
                const bodyHtml = isEn ? `
                    <div class="ai-info-modal" style="white-space: normal; font-size: 12px; color: var(--text-primary);">
                        <div style="font-weight: 600; font-size: 12px; margin-bottom: 6px; color: var(--text-primary);">7-Layer AI Supply Chain Structure (L0–L6):</div>
                        <div style="display: flex; flex-direction: column; gap: 5px; font-size: 11px;">
                            <div style="padding: 5px 8px; background: rgba(255,255,255,0.03); border-radius: 4px;"><strong style="color: var(--color-primary, #3b82f6);">L0 Power & Grid</strong>: GEV, CEG, VST, ETN — power bottleneck infrastructure.</div>
                            <div style="padding: 5px 8px; background: rgba(255,255,255,0.03); border-radius: 4px;"><strong style="color: var(--color-primary, #3b82f6);">L1 Compute & Silicon</strong>: NVDA, AMD, AVGO, ARM, MRVL & SMH ETF.</div>
                            <div style="padding: 5px 8px; background: rgba(255,255,255,0.03); border-radius: 4px;"><strong style="color: var(--color-primary, #3b82f6);">L2 Memory, Foundry & Networking</strong>: MU, TSM, ASML, ANET.</div>
                            <div style="padding: 5px 8px; background: rgba(255,255,255,0.03); border-radius: 4px;"><strong style="color: var(--color-primary, #3b82f6);">L3 Servers & Liquid Cooling</strong>: SMCI, VRT, DELL.</div>
                            <div style="padding: 5px 8px; background: rgba(255,255,255,0.03); border-radius: 4px;"><strong style="color: var(--color-primary, #3b82f6);">L4 Cloud Hyperscalers</strong>: MSFT, GOOGL, AMZN, META, ORCL.</div>
                            <div style="padding: 5px 8px; background: rgba(255,255,255,0.03); border-radius: 4px;"><strong style="color: var(--color-primary, #3b82f6);">L5 AI Software & Agents</strong>: PLTR, NOW, CRM.</div>
                            <div style="padding: 5px 8px; background: rgba(255,255,255,0.03); border-radius: 4px;"><strong style="color: var(--color-primary, #3b82f6);">L6 China A-Share Core</strong>: Cambricon, Hygon, Innolight, Eoptolink, Foxconn Ind., Inspur, Victory Giant, iFlytek.</div>
                        </div>
                    </div>` : `
                    <div class="ai-info-modal" style="white-space: normal; font-size: 12px; color: var(--text-primary);">
                        <div style="font-weight: 600; font-size: 12px; margin-bottom: 6px; color: var(--text-primary);">AI 产业链 7 层结构与传导逻辑 (L0 - L6)：</div>
                        <div style="display: flex; flex-direction: column; gap: 5px; font-size: 11px;">
                            <div style="padding: 5px 8px; background: rgba(255,255,255,0.03); border-radius: 4px;">
                                <strong style="color: var(--color-primary, #3b82f6);">L0 能源电力基建</strong>：GEV (电气)、CEG (核电)、VST 及 ETN，2026 AI 瓶颈红利。
                            </div>
                            <div style="padding: 5px 8px; background: rgba(255,255,255,0.03); border-radius: 4px;">
                                <strong style="color: var(--color-primary, #3b82f6);">L1 算力芯片与架构</strong>：包含 NVDA, AMD, AVGO, ARM, MRVL 及费半 ETF，资本最核心风向标。
                            </div>
                            <div style="padding: 5px 8px; background: rgba(255,255,255,0.03); border-radius: 4px;">
                                <strong style="color: var(--color-primary, #3b82f6);">L2 存储代工与互联</strong>：美光 HBM 内存、台积电 CoWoS 封装及 Arista 集群网络，体现真实硬件产能供需。
                            </div>
                            <div style="padding: 5px 8px; background: rgba(255,255,255,0.03); border-radius: 4px;">
                                <strong style="color: var(--color-primary, #3b82f6);">L3 数据中心基建</strong>：服务器与液冷/电源（SMCI / VRT / DELL），反映基建落地开支。
                            </div>
                            <div style="padding: 5px 8px; background: rgba(255,255,255,0.03); border-radius: 4px;">
                                <strong style="color: var(--color-primary, #3b82f6);">L4 云计算四大巨头</strong>：微软/谷歌/亚马逊/Meta/甲骨文，其 AI 资本开支是全产业链上限。
                            </div>
                            <div style="padding: 5px 8px; background: rgba(255,255,255,0.03); border-radius: 4px;">
                                <strong style="color: var(--color-primary, #3b82f6);">L5 Agent 与应用</strong>：Palantir、ServiceNow、Salesforce 等 SaaS 软件，体现商业化变现成果。
                            </div>
                            <div style="padding: 5px 8px; background: rgba(255,255,255,0.03); border-radius: 4px;">
                                <strong style="color: var(--color-primary, #3b82f6);">L6 A股核心标的</strong>：涵盖寒武纪/海光(芯片)、旭创/新易盛(光模块)、工业富联/浪潮(服务器)、胜宏(PCB)及科大讯飞(大模型)。
                            </div>
                        </div>
                    </div>
                `;
                utils.showInfoModal(isEn ? '7-Layer AI Supply Chain Breakdown' : 'AI 产业链 7 层深度拆解说明', bodyHtml);
            };
        }

        if (window.lucide) {
            lucide.createIcons();
        }
    }
}
