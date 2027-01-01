/**
 * X-Data Lightweight Bilingual i18n Engine (Auto-detect: Browser Language | Fallback: EN)
 *
 * Resolution order:
 * 1. URL query ?lang=en|zh
 * 2. Legacy shared link ?tab=qdii (without explicit ?lang=en) -> 'zh'
 * 3. localStorage.getItem('xdata_lang')
 * 4. Browser primary language (navigator.languages[0] / navigator.language): zh* -> 'zh', else 'en'
 * 5. Fallback: 'en'
 */
(function () {
    const STORAGE_KEY = 'xdata_lang';

    const LANGUAGES = [
        { code: 'en', short: 'EN', label: 'English' },
        { code: 'zh', short: '中文', label: '简体中文' }
    ];

    function isSupportedLang(code) {
        return LANGUAGES.some(l => l.code === code);
    }

    function detectBrowserLang() {
        try {
            const primary = (
                (Array.isArray(navigator.languages) && navigator.languages.length > 0
                    ? navigator.languages[0]
                    : (navigator.language || navigator.userLanguage || '')) || ''
            ).toLowerCase();
            if (primary.startsWith('zh')) return 'zh';
        } catch (e) {}
        return 'en';
    }

    function resolveInitialLang() {
        try {
            const params = new URLSearchParams(window.location.search);
            const urlLang = (params.get('lang') || '').toLowerCase();
            if (isSupportedLang(urlLang)) return urlLang;
            const urlTab = (params.get('tab') || '').toLowerCase();
            if (urlTab === 'qdii') return 'zh';
            const saved = (localStorage.getItem(STORAGE_KEY) || '').toLowerCase();
            if (isSupportedLang(saved)) return saved;
        } catch (e) {}
        return detectBrowserLang();
    }

    const DICT = {
        en: {
            'meta.title': 'Data.XeraFun | Global Macro, SEC 13F, Valuation & AI',
            'meta.desc': 'Open-source dashboard for global macro, SEC 13F holdings, 10Y index valuation, FX, rates, AI & gold.',
            'nav.home': 'Home',
            'nav.refresh_time': 'Last updated',
            'nav.refresh': 'Refresh',
            'nav.refreshing': 'Refreshing...',
            'nav.refresh_title': 'Refresh current tab data',
            'nav.share_x': 'Share',
            'nav.share_x_title': 'Share current view on X',
            'nav.main_aria': 'Main navigation',
            'nav.info': 'Info',
            'global.indices_title': 'Global Indices Comparison',
            'global.compare_label': 'Indices:',
            'global.btn_default': 'Default',
            'global.btn_all': 'All',
            'global.val_title': 'Index Valuation Thermometer',
            'global.val_overview': 'Valuation Overview',
            'global.fx_rates_title': 'Global FX Rates',
            'global.fx_info_title': 'Global FX rates info',
            'global.cn_rates_title': 'China Rates · LPR & CGB',
            'global.cn_policy_title': 'China Policy & Deposit Rates',
            'global.cn_bonds_sub': 'China Gov. Bond Yields',
            'global.us_rates_title': 'US Rates · Fed Funds & Treasuries',
            'global.us_policy_title': 'US Policy & Treasury Yields',
            'global.us_bonds_sub': 'US Treasury Yields',
            'global.dot_plot_sub': 'FOMC Rate Projection Dot Plot',
            'global.rates_switcher_aria': 'Select country or region rates',
            'global.rates_section_title': 'Sovereign Rates',
            'global.rates_section_badge': '10Y Gov. Bond Yield',
            'period.6m': '6M',
            'period.ytd': 'YTD',
            'period.1y': '1Y',
            'period.3y': '3Y',
            'period.20d': '20D',
            'period.60d': '60D',
            'period.y': 'Y',
            'period.m': 'M',
            'period.1m': '1M',
            'gold.sec_price': 'Prices & Technicals',
            'gold.metals_title': 'Major Metals',
            'gold.metals_info_title': 'Spot vs futures pricing notes',
            'gold.heat_title': 'Gold Technical Heat',
            'gold.ratio_title': 'Gold / Silver Ratio',
            'gold.corr_title': '10Y Yield vs Gold',
            'gold.corr_calc': 'Calculating...',
            'gold.corr_info_title': '10Y Yield & DXY vs Gold notes',
            'gold.anchor_dxy': 'DXY',
            'gold.anchor_us10y': '10Y Yield',
            'gold.mode_norm': 'Return %',
            'gold.mode_dual': 'Price (Inv.)',
            'gold.m1_label': '10Y Treasury Yield',
            'gold.m1_sub': 'Risk-free long rate',
            'gold.m2_label': 'COMEX Gold',
            'gold.m2_sub': 'Gold futures',
            'gold.m3_label': 'Correlation (r)',
            'gold.m3_sub': 'Daily correlation',
            'gold.m4_label': 'Real Yield (10Y-CPI)',
            'gold.m4_sub': 'Inflation-adjusted',
            'gold.sec_flows': 'Flows & Fundamentals',
            'gold.pboc_title': 'PBOC Gold Reserves',
            'gold.pboc_sub': 'Annual Net Change (t)',
            'gold.spdr_title': 'Global Gold ETF (SPDR)',
            'gold.spdr_sub': 'Year-End Holdings (t)',
            'gold.sec_sov': 'Global Gold & US Treasury Holders',
            'gold.sov_gold_title': 'Official Gold Reserves Top 10',
            'gold.sov_tic_title': 'Foreign US Treasury Holders Top 10',
            'footer.about': 'About',
            'footer.privacy': 'Privacy',
            'footer.disclaimer': 'Disclaimer: All market quotes, index valuations, fund holdings, and quantitative data displayed on this site are sourced from publicly available information channels for research and educational purposes only. Nothing herein constitutes investment advice.',
            'common.loading': 'Loading...',
            'common.loading_data': 'Loading data...',
            'common.close': 'Close',
            'common.stale': 'Data may be delayed. Click Refresh to retry.',
            'idx.NDX': 'Nasdaq 100',
            'idx.SP500': 'S&P 500',
            'idx.KOSPI': 'KOSPI',
            'idx.HSI': 'Hang Seng',
            'idx.HSTECH': 'Hang Seng Tech',
            'idx.SH000300': 'CSI 300',
            'idx.SH000015': 'CSI Dividend',
            'idx.SH000688': 'STAR 50',
            'idx.SZ399006': 'ChiNext',
            'idx.SH000905': 'CSI 500',
            'idx.SH000016': 'SSE 50',
            'idx.SH000932': 'CSI Consumer',
            'toc.label': 'On this page',
            'toc.aria': 'On this page navigation',
            'toc.top': 'Top',
            'toc.global.indices': 'Indices',
            'toc.global.valuation': 'Valuation',
            'toc.global.fx': 'FX Rates',
            'toc.global.rates': 'Sovereign Rates',
            'toc.13f.rankings': 'Filers',
            'toc.13f.comparison': 'Performance',
            'toc.13f.consensus': 'Overlap',
            'toc.ai.momentum': 'Momentum & Valuation',
            'toc.ai.layers': '7-Layer Trends',
            'toc.ai.models': 'Benchmarks',
            'toc.gold.prices': 'Prices & Heat',
            'toc.gold.macro': '10Y Yield vs Gold',
            'toc.gold.flows': 'PBOC & ETF',
            'toc.gold.reserves': 'Global Top 10',
            'toc.qdii.quota': 'Approval Quota',
            'toc.qdii.funds': 'Fund Picker'
        },
        zh: {
            'meta.title': 'Data.XeraFun | 全球宏观 · 13F持仓 · 指数估值 · AI产业链 · 贵金属 · QDII基金',
            'meta.desc': 'Data.XeraFun：美股 13F 公开机构持仓、大类资产比价、指数估值分位、AI 产业链与 QDII 跨境基金公开数据看板，聚合公开市场流动性与宏观数据。',
            'nav.home': '回到首页',
            'nav.refresh_time': '数据刷新时间',
            'nav.refresh': '刷新',
            'nav.refreshing': '刷新中...',
            'nav.refresh_title': '刷新当前页数据',
            'nav.share_x': '分享',
            'nav.share_x_title': '分享当前页面到 X',
            'nav.main_aria': '主导航',
            'nav.info': '说明',
            'global.indices_title': '全球主要指数对比',
            'global.compare_label': '对比指数:',
            'global.btn_default': '默认',
            'global.btn_all': '全选',
            'global.val_title': '指数估值温度计',
            'global.val_overview': '估值概览',
            'global.fx_rates_title': '全球汇率',
            'global.fx_info_title': '全球主要汇率说明',
            'global.cn_rates_title': '中国利率 · LPR 与国债',
            'global.cn_policy_title': '中国基准与存款利率',
            'global.cn_bonds_sub': '中国国债收益率',
            'global.us_rates_title': '美国利率 · 联邦基金与美债',
            'global.us_policy_title': '美国政策利率与美债',
            'global.us_bonds_sub': '美债收益率',
            'global.dot_plot_sub': '美联储利率预测点阵图',
            'global.rates_switcher_aria': '切换国家或地区利率',
            'global.rates_section_title': '全球利率',
            'global.rates_section_badge': '10年期国债收益率',
            'period.6m': '近半年',
            'period.ytd': '今年以来',
            'period.1y': '近1年',
            'period.3y': '近3年',
            'period.20d': '20日',
            'period.60d': '60日',
            'period.y': '年',
            'period.m': '月',
            'period.1m': '近1月',
            'gold.sec_price': '价格与技术面',
            'gold.metals_title': '主流金属',
            'gold.metals_info_title': '现货与期货差异说明',
            'gold.heat_title': '黄金技术热度',
            'gold.ratio_title': '金银比',
            'gold.corr_title': '10Y 美债与黄金联动',
            'gold.corr_calc': '计算中...',
            'gold.corr_info_title': '10Y 美债 & 美元指数与黄金联动说明',
            'gold.anchor_dxy': '美元指数',
            'gold.anchor_us10y': '10Y 美债',
            'gold.mode_norm': '涨跌幅 %',
            'gold.mode_dual': '价格对照(倒置)',
            'gold.m1_label': '10Y 美债收益率',
            'gold.m1_sub': '无风险长端利率',
            'gold.m2_label': 'COMEX 黄金',
            'gold.m2_sub': '国际黄金期货',
            'gold.m3_label': '金债相关系数 (r)',
            'gold.m3_sub': '日相关性',
            'gold.m4_label': '实际利率 (10Y-CPI)',
            'gold.m4_sub': '通胀调整后收益',
            'gold.sec_flows': '资金与基本面',
            'gold.pboc_title': '中国央行黄金储备',
            'gold.pboc_sub': '年度净增持量 (吨)',
            'gold.spdr_title': '全球黄金 ETF 持仓 (SPDR)',
            'gold.spdr_sub': '年度期末持仓总量 (吨)',
            'gold.sec_sov': '全球黄金与美债持有对照',
            'gold.sov_gold_title': '官方黄金储备 Top 10',
            'gold.sov_tic_title': '海外美债持有 Top 10',
            'footer.about': '关于本站',
            'footer.privacy': '隐私政策',
            'footer.disclaimer': '免责声明：本站展示的所有金融市场行情、指数估值、基金持仓及量化数据均来源于公开合法信息渠道，仅供技术研究与交流参考，不构成任何形式的投资建议或买卖依据。市场有风险，投资需谨慎。',
            'common.loading': '加载中...',
            'common.loading_data': '数据加载中...',
            'common.close': '关闭',
            'common.stale': '数据可能存在延迟，请点击刷新重试。',
            'idx.NDX': '纳指100',
            'idx.SP500': '标普500',
            'idx.KOSPI': '韩国综合',
            'idx.HSI': '恒生指数',
            'idx.HSTECH': '恒生科技',
            'idx.SH000300': '沪深300',
            'idx.SH000015': '中证红利',
            'idx.SH000688': '科创50',
            'idx.SZ399006': '创业板指',
            'idx.SH000905': '中证500',
            'idx.SH000016': '上证50',
            'idx.SH000932': '中证消费',
            'toc.label': '本页',
            'toc.aria': '本页目录导航',
            'toc.top': '回顶',
            'toc.global.indices': '指数走势',
            'toc.global.valuation': '估值温度计',
            'toc.global.fx': '全球汇率',
            'toc.global.rates': '全球利率',
            'toc.13f.rankings': '机构榜单',
            'toc.13f.comparison': '走势对比',
            'toc.13f.consensus': '重仓共识',
            'toc.ai.momentum': '动能与估值',
            'toc.ai.layers': '7层走势与拆解',
            'toc.ai.models': '模型能力榜',
            'toc.gold.prices': '价格与技术',
            'toc.gold.macro': '美债联动',
            'toc.gold.flows': '央行与ETF',
            'toc.gold.reserves': '全球储备',
            'toc.qdii.quota': '审批额度',
            'toc.qdii.funds': '基金精选'
        }
    };

    const INDEX_NAME_EN = {
        NDX: 'Nasdaq 100',
        SP500: 'S&P 500',
        SPX: 'S&P 500',
        DJI: 'Dow Jones',
        SH000300: 'CSI 300',
        SSEC: 'SSE Composite',
        SH000001: 'SSE Composite',
        STAR50: 'STAR 50',
        SH000688: 'STAR 50',
        TWII: 'TAIEX',
        HSI: 'Hang Seng',
        HSTECH: 'Hang Seng Tech',
        GOLD: 'Spot Gold',
        XAU: 'Spot Gold',
        N225: 'Nikkei 225',
        KS11: 'KOSPI',
        KOSPI: 'KOSPI',
        GDAXI: 'DAX 40',
        DAX: 'DAX 40',
        FTSE: 'FTSE 100',
        FCHI: 'CAC 40',
        CAC: 'CAC 40',
        BSESN: 'BSE SENSEX',
        SENSEX: 'BSE SENSEX',
        SH000015: 'CSI Dividend',
        SZ399006: 'ChiNext',
        SH000905: 'CSI 500',
        SH000016: 'SSE 50',
        SH000932: 'CSI Consumer'
    };

    const REGION_EN = {
        '美国': 'US',
        '中国': 'China',
        '欧元区': 'Eurozone',
        '德国': 'Germany',
        '法国': 'France',
        '意大利': 'Italy',
        '西班牙': 'Spain',
        '英国': 'UK',
        '日本': 'Japan',
        '澳大利亚': 'Australia',
        '新西兰': 'New Zealand',
        '加拿大': 'Canada',
        '瑞士': 'Switzerland',
        '韩国': 'South Korea',
        '印度': 'India',
        '中国台湾': 'Taiwan, China',
        '台湾': 'Taiwan, China',
        'Taiwan': 'Taiwan, China',
        '中国香港': 'Hong Kong, China',
        '香港': 'Hong Kong, China',
        'Hong Kong': 'Hong Kong, China',
        '中国澳门': 'Macao, China',
        '澳门': 'Macao, China',
        'Macao': 'Macao, China',
        'Macau': 'Macao, China',
        '新加坡': 'Singapore',
        '俄罗斯': 'Russia',
        '巴西': 'Brazil',
        '墨西哥': 'Mexico',
        '南非': 'South Africa'
    };

    const CALENDAR_EXACT_EN = [
        [/一年期贷款市场报价利率\s*LPR/i, '1Y Loan Prime Rate (LPR)'],
        [/五年期贷款市场报价利率\s*LPR/i, '5Y Loan Prime Rate (LPR)'],
        [/LPR/i, 'Loan Prime Rate (LPR)'],
        [/非农就业人口(?:变动)?/i, 'Nonfarm Payrolls'],
        [/ADP就业人数/i, 'ADP Employment Change'],
        [/初请失业金人数/i, 'Initial Jobless Claims'],
        [/续请失业金人数/i, 'Continuing Jobless Claims'],
        [/失业率/i, 'Unemployment Rate'],
        [/就业人数变动/i, 'Employment Change'],
        [/平均每小时工资.*年率/i, 'Avg. Hourly Earnings YoY'],
        [/平均每小时工资.*月率/i, 'Avg. Hourly Earnings MoM'],
        [/JOLTs职位空缺/i, 'JOLTS Job Openings'],
        [/核心\s*PCE\s*物价指数.*年率/i, 'Core PCE Price Index YoY'],
        [/核心\s*PCE\s*物价指数.*月率/i, 'Core PCE Price Index MoM'],
        [/PCE\s*物价指数.*年率/i, 'PCE Price Index YoY'],
        [/PCE\s*物价指数.*月率/i, 'PCE Price Index MoM'],
        [/核心\s*CPI.*年率/i, 'Core CPI YoY'],
        [/核心\s*CPI.*月率/i, 'Core CPI MoM'],
        [/CPI.*年率/i, 'CPI YoY'],
        [/CPI.*月率/i, 'CPI MoM'],
        [/核心\s*PPI.*年率/i, 'Core PPI YoY'],
        [/核心\s*PPI.*月率/i, 'Core PPI MoM'],
        [/PPI.*年率/i, 'PPI YoY'],
        [/PPI.*月率/i, 'PPI MoM'],
        [/GDP.*季率终值/i, 'GDP QoQ (Final)'],
        [/GDP.*季率修正值/i, 'GDP QoQ (Revised)'],
        [/GDP.*季率初值/i, 'GDP QoQ (Advance)'],
        [/GDP.*年化季率/i, 'GDP QoQ Annualized'],
        [/GDP.*年率/i, 'GDP YoY'],
        [/GDP.*季率/i, 'GDP QoQ'],
        [/GDP.*月率/i, 'GDP MoM'],
        [/GDP/i, 'GDP'],
        [/ISM\s*制造业\s*PMI/i, 'ISM Manufacturing PMI'],
        [/ISM\s*非制造业\s*PMI|ISM\s*服务业\s*PMI/i, 'ISM Services PMI'],
        [/芝加哥\s*PMI/i, 'Chicago PMI'],
        [/官方\s*制造业\s*PMI/i, 'NBS Manufacturing PMI'],
        [/官方\s*非制造业\s*PMI/i, 'NBS Non-Manufacturing PMI'],
        [/官方\s*综合\s*PMI/i, 'NBS Composite PMI'],
        [/财新\s*制造业\s*PMI/i, 'Caixin Manufacturing PMI'],
        [/财新\s*服务业\s*PMI/i, 'Caixin Services PMI'],
        [/财新\s*综合\s*PMI/i, 'Caixin Composite PMI'],
        [/标普全球\s*制造业\s*PMI/i, 'S&P Global Manufacturing PMI'],
        [/标普全球\s*服务业\s*PMI/i, 'S&P Global Services PMI'],
        [/标普全球\s*综合\s*PMI/i, 'S&P Global Composite PMI'],
        [/制造业\s*PMI/i, 'Manufacturing PMI'],
        [/服务业\s*PMI|非制造业\s*PMI/i, 'Services PMI'],
        [/综合\s*PMI/i, 'Composite PMI'],
        [/纽约联储制造业指数/i, 'NY Empire State Manufacturing Index'],
        [/费城联储制造业指数/i, 'Philadelphia Fed Manufacturing Index'],
        [/达拉斯联储.*指数/i, 'Dallas Fed Manufacturing Index'],
        [/里士满联储.*指数/i, 'Richmond Fed Manufacturing Index'],
        [/成屋签约销售/i, 'Pending Home Sales MoM'],
        [/工厂订单/i, 'Factory Orders MoM'],
        [/批发销售/i, 'Wholesale Sales MoM'],
        [/ZEW经济景气指数/i, 'ZEW Economic Sentiment'],
        [/IFO商业景气指数/i, 'IFO Business Climate'],
        [/出口.*年率/i, 'Exports YoY'],
        [/进口.*年率/i, 'Imports YoY'],
        [/褐皮书/i, 'Fed Beige Book'],
        [/核心零售销售.*月率/i, 'Core Retail Sales MoM'],
        [/零售销售.*月率/i, 'Retail Sales MoM'],
        [/零售销售.*年率/i, 'Retail Sales YoY'],
        [/社会消费品零售总额/i, 'Retail Sales YoY'],
        [/耐用品订单.*月率/i, 'Durable Goods Orders MoM'],
        [/工业产出.*月率/i, 'Industrial Production MoM'],
        [/规模以上工业增加值/i, 'Industrial Production YoY'],
        [/密歇根大学消费者信心指数/i, 'U. of Michigan Consumer Sentiment'],
        [/谘商会消费者信心指数|消费者信心指数/i, 'Consumer Confidence'],
        [/央行利率决议投票比/i, 'Rate Decision Vote Split'],
        [/欧洲央行主要再融资利率|主要再融资利率/i, 'ECB Main Refinancing Rate'],
        [/存款机制利率/i, 'ECB Deposit Facility Rate'],
        [/边际贷款利率/i, 'ECB Marginal Lending Rate'],
        [/美联储利率决议|利率决议|央行利率决议/i, 'Interest Rate Decision'],
        [/货币政策声明/i, 'Monetary Policy Statement'],
        [/货币政策摘要/i, 'Monetary Policy Summary'],
        [/货币政策会议纪要|会议纪要/i, 'Meeting Minutes'],
        [/新闻发布会/i, 'Press Conference'],
        [/贸易帐|贸易差额/i, 'Trade Balance'],
        [/经常帐/i, 'Current Account'],
        [/EIA原油库存/i, 'EIA Crude Oil Inventories'],
        [/新屋销售/i, 'New Home Sales'],
        [/成屋销售/i, 'Existing Home Sales'],
        [/营建许可/i, 'Building Permits'],
        [/新屋开工/i, 'Housing Starts'],
        [/房价指数/i, 'House Price Index'],
        [/社融|社会融资规模/i, 'Total Social Financing (TSF)'],
        [/M2货币供应/i, 'M2 Money Supply YoY'],
        [/新增人民币贷款/i, 'New Yuan Loans'],
        [/外汇储备/i, 'FX Reserves']
    ];

    const MONTH_EN = {
        '1': 'Jan', '2': 'Feb', '3': 'Mar', '4': 'Apr', '5': 'May', '6': 'Jun',
        '7': 'Jul', '8': 'Aug', '9': 'Sep', '10': 'Oct', '11': 'Nov', '12': 'Dec'
    };

    const i18n = {
        languages: LANGUAGES,
        lang: resolveInitialLang(),
        _dropdownGlobalsBound: false,

        isEn() { return this.lang === 'en'; },
        isZh() { return this.lang === 'zh'; },

        pick(zhStr, enStr) {
            return this.lang === 'en' ? enStr : zhStr;
        },

        t(key, params) {
            const table = DICT[this.lang] || DICT.en;
            let str = table[key];
            if (str === undefined) str = DICT.en[key] ?? DICT.zh[key] ?? key;
            if (params && typeof str === 'string') {
                Object.keys(params).forEach(k => {
                    str = str.replace(new RegExp(`\\{${k}\\}`, 'g'), params[k]);
                });
            }
            return str;
        },

        formatMoney(val) {
            if (val === null || val === undefined || isNaN(val)) return '--';
            const num = parseFloat(val);
            if (this.lang === 'en') {
                const abs = Math.abs(num);
                const sign = num < 0 ? '-' : '';
                if (abs >= 1e12) return `${sign}$${(abs / 1e12).toFixed(2)}T`;
                if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(1)}B`;
                if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(1)}M`;
                if (abs >= 1e3) return `${sign}$${(abs / 1e3).toFixed(1)}K`;
                return `${sign}$${Number(abs).toLocaleString('en-US')}`;
            }
            if (num >= 1e8) return `$${(num / 1e8).toFixed(1)} 亿`;
            if (num >= 1e4) return `$${(num / 1e4).toFixed(1)} 万`;
            return `$${Number(num).toLocaleString()}`;
        },

        indexName(code, fallback) {
            if (this.lang === 'zh') return fallback || code || '--';
            return INDEX_NAME_EN[code] || fallback || code || '--';
        },

        translateRegion(region) {
            const raw = String(region || '').trim();
            if (this.lang === 'zh') return raw;
            return REGION_EN[raw] || raw;
        },

        translateCalendarEvent(title) {
            const raw = String(title || '').trim();
            if (this.lang === 'zh' || !raw) return raw;
            let monthPrefix = '';
            const mMatch = raw.match(/^(?:(\d{1,2})月)/);
            if (mMatch && MONTH_EN[mMatch[1]]) {
                monthPrefix = `${MONTH_EN[mMatch[1]]} `;
            }
            const cleaned = raw.replace(/\([^)]*%\)|（[^）]*%）|%/g, '').trim();
            for (const [regex, enLabel] of CALENDAR_EXACT_EN) {
                if (regex.test(cleaned)) {
                    const hasPct = raw.includes('%');
                    const pctSuffix = hasPct && !enLabel.includes('Rate') && !enLabel.includes('YoY') && !enLabel.includes('MoM') && !enLabel.includes('QoQ') ? ' (%)' : '';
                    const qMatch = cleaned.match(/第([一二三四1234])季度|Q([1-4])/i);
                    const qMap = { '一': '1', '二': '2', '三': '3', '四': '4' };
                    const qPrefix = qMatch ? `Q${qMap[qMatch[1]] || qMatch[1] || qMatch[2]} ` : '';
                    return `${qPrefix}${monthPrefix}${enLabel}${pctSuffix}`.trim();
                }
            }
            // Fallback: strip any stray unit suffix cleanly, keeping original if no rule matched
            return raw;
        },

        applyDom() {
            const isEn = this.lang === 'en';
            document.documentElement.lang = isEn ? 'en' : 'zh-CN';
            document.title = this.t('meta.title');
            const descMeta = document.querySelector('meta[name="description"]');
            if (descMeta) descMeta.setAttribute('content', this.t('meta.desc'));

            document.querySelectorAll('[data-i18n]').forEach(el => {
                const key = el.getAttribute('data-i18n');
                if (key) el.textContent = this.t(key);
            });

            document.querySelectorAll('[data-i18n-title]').forEach(el => {
                const key = el.getAttribute('data-i18n-title');
                if (key) el.setAttribute('title', this.t(key));
            });

            document.querySelectorAll('[data-i18n-aria]').forEach(el => {
                const key = el.getAttribute('data-i18n-aria');
                if (key) el.setAttribute('aria-label', this.t(key));
            });

            this.renderDropdowns();

            document.querySelectorAll('[data-zh-only]').forEach(el => {
                if (isEn) {
                    el.style.display = 'none';
                    el.setAttribute('aria-hidden', 'true');
                } else {
                    el.style.display = '';
                    el.removeAttribute('aria-hidden');
                }
            });
        },

        closeAllDropdowns() {
            document.querySelectorAll('[data-lang-dropdown].open').forEach(dd => {
                dd.classList.remove('open');
                const trigger = dd.querySelector('.lang-trigger');
                if (trigger) trigger.setAttribute('aria-expanded', 'false');
            });
        },

        bindDropdownGlobals() {
            if (this._dropdownGlobalsBound) return;
            this._dropdownGlobalsBound = true;

            document.addEventListener('click', (e) => {
                if (!e.target.closest('[data-lang-dropdown]')) {
                    this.closeAllDropdowns();
                }
            });

            document.addEventListener('keydown', (e) => {
                if (e.key === 'Escape') {
                    this.closeAllDropdowns();
                }
            });
        },

        renderDropdowns() {
            this.bindDropdownGlobals();
            const currentMeta = LANGUAGES.find(l => l.code === this.lang) || LANGUAGES[0];

            document.querySelectorAll('[data-lang-dropdown]').forEach(dd => {
                const currentEl = dd.querySelector('.lang-current');
                if (currentEl) currentEl.textContent = currentMeta.short;

                const trigger = dd.querySelector('.lang-trigger');
                if (trigger && !trigger.dataset.langBound) {
                    trigger.dataset.langBound = '1';
                    trigger.addEventListener('click', (e) => {
                        e.stopPropagation();
                        const willOpen = !dd.classList.contains('open');
                        this.closeAllDropdowns();
                        if (willOpen) {
                            dd.classList.add('open');
                            trigger.setAttribute('aria-expanded', 'true');
                        }
                    });
                }

                const menu = dd.querySelector('.lang-menu');
                if (menu) {
                    menu.innerHTML = LANGUAGES.map(l => {
                        const isActive = l.code === this.lang;
                        return `<button type="button" class="lang-option${isActive ? ' active' : ''}" role="option" aria-selected="${isActive}" data-lang="${l.code}"><span class="lang-option-label">${l.label}</span><span class="lang-option-check" aria-hidden="true">✓</span></button>`;
                    }).join('');
                    menu.querySelectorAll('.lang-option').forEach(opt => {
                        opt.addEventListener('click', (e) => {
                            e.stopPropagation();
                            const targetLang = opt.dataset.lang;
                            this.closeAllDropdowns();
                            this.setLang(targetLang);
                        });
                    });
                }
            });
        },

        setLang(newLang) {
            const candidate = String(newLang || '').toLowerCase();
            const normalized = isSupportedLang(candidate) ? candidate : 'en';
            if (this.lang === normalized) return;
            this.lang = normalized;
            try {
                localStorage.setItem(STORAGE_KEY, normalized);
            } catch (e) {}

            try {
                const url = new URL(window.location.href);
                if (normalized === 'en') {
                    url.searchParams.delete('lang');
                } else {
                    url.searchParams.set('lang', normalized);
                }
                if (normalized !== 'zh' && (url.searchParams.get('tab') || '').toLowerCase() === 'qdii') {
                    url.searchParams.delete('tab');
                }
                const targetHref = url.toString();
                if (targetHref !== window.location.href) {
                    window.location.assign(targetHref);
                } else {
                    window.location.reload();
                }
            } catch (e) {
                window.location.reload();
            }
        }
    };

    window.i18n = i18n;

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => i18n.applyDom());
    } else {
        i18n.applyDom();
    }
})();
