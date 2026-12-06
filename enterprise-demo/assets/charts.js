/** ECharts renderers for the enterprise demo. Colors come from the page CSS variables. */
(function () {
  const style = getComputedStyle(document.documentElement);
  const css = (name) => style.getPropertyValue(name).trim();
  const palette = {
    primary: css('--primary') || '#0f5c55',
    accent: css('--accent') || '#c9772b',
    rule: css('--rule') || '#e2e8f0',
    muted: css('--muted') || '#64748b',
    ink: css('--ink') || '#16202b',
    bg2: css('--bg2') || '#ffffff',
    cInk: css('--c-ink') || '#f3f3f4',
    cMuted: css('--c-muted') || '#9b9ba3',
    cRule: css('--c-rule') || '#303036',
    cAccent: css('--c-accent') || '#5eead4',
    cWarn: css('--c-warn') || '#fbbf24',
    blue: '#3b82a0',
    violet: '#7c6f9f'
  };

  const axisLabel = (color) => ({ color, fontSize: 11 });
  const splitLine = (color) => ({ lineStyle: { color, opacity: 0.8 } });

  const definitions = [
    {
      id: 'chart-admin-usage',
      option: () => ({
        animation: false,
        color: [palette.primary, palette.accent],
        tooltip: { trigger: 'axis', appendToBody: true },
        legend: { bottom: 0, left: 'center', itemWidth: 9, itemHeight: 9, textStyle: { color: palette.muted, fontSize: 11 } },
        grid: { left: 42, right: 42, top: 30, bottom: 44 },
        xAxis: {
          type: 'category',
          boundaryGap: false,
          data: ['11-23', '11-24', '11-25', '11-26', '11-27', '11-28', '11-29', '11-30', '12-01', '12-02', '12-03', '12-04', '12-05', '12-06'],
          axisLabel: axisLabel(palette.muted),
          axisLine: { lineStyle: { color: palette.rule } },
          axisTick: { show: false }
        },
        yAxis: [
          { type: 'value', name: 'Token（B）', nameTextStyle: { color: palette.muted, fontSize: 10 }, axisLabel: axisLabel(palette.muted), splitLine: splitLine(palette.rule) },
          { type: 'value', name: '请求（K）', nameTextStyle: { color: palette.muted, fontSize: 10 }, axisLabel: axisLabel(palette.muted), splitLine: { show: false } }
        ],
        series: [
          {
            name: 'Token',
            type: 'line',
            smooth: true,
            symbol: 'circle',
            symbolSize: 4,
            lineStyle: { width: 2 },
            areaStyle: { color: palette.primary, opacity: 0.10 },
            data: [1.6, 1.72, 1.65, 1.88, 1.96, 2.1, 2.02, 2.2, 2.3, 2.18, 2.45, 2.58, 2.7, 2.84]
          },
          {
            name: '请求',
            type: 'line',
            yAxisIndex: 1,
            smooth: true,
            symbol: 'circle',
            symbolSize: 3,
            lineStyle: { width: 1.5, type: 'dashed' },
            data: [28, 30, 29, 33, 35, 37, 36, 39, 41, 39, 44, 46, 47, 48.2]
          }
        ]
      })
    },
    {
      id: 'chart-admin-models',
      option: () => ({
        animation: false,
        color: [palette.primary, palette.accent, palette.blue, palette.violet],
        tooltip: { trigger: 'item', appendToBody: true, formatter: '{b}<br/>{c}%' },
        legend: { bottom: 0, left: 'center', itemWidth: 9, itemHeight: 9, textStyle: { color: palette.muted, fontSize: 11 } },
        series: [{
          type: 'pie',
          radius: ['52%', '72%'],
          center: ['50%', '44%'],
          avoidLabelOverlap: true,
          itemStyle: { borderColor: palette.bg2, borderWidth: 2 },
          label: { show: false },
          data: [
            { value: 62, name: 'DeepSeek-V4' },
            { value: 18, name: 'DeepSeek-R1' },
            { value: 12, name: '私有 Qwen' },
            { value: 8, name: '自定义模型' }
          ]
        }],
        graphic: [{
          type: 'text', left: 'center', top: '38%',
          style: { text: '2.84B', fill: palette.ink, fontSize: 20, fontWeight: 700, textAlign: 'center' }
        }, {
          type: 'text', left: 'center', top: '49%',
          style: { text: '本月 Token', fill: palette.muted, fontSize: 10, textAlign: 'center' }
        }]
      })
    },
    {
      id: 'chart-admin-versions',
      option: () => ({
        animation: false,
        color: [palette.primary],
        tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, appendToBody: true, formatter: '{b}<br/>{c}% 设备' },
        grid: { left: 58, right: 30, top: 14, bottom: 22 },
        xAxis: { type: 'value', max: 80, axisLabel: { color: palette.muted, fontSize: 10, formatter: '{value}%' }, splitLine: splitLine(palette.rule) },
        yAxis: { type: 'category', data: ['其他', '0.2.1', '0.2.2', '0.2.3'], axisLabel: axisLabel(palette.muted), axisLine: { show: false }, axisTick: { show: false } },
        series: [{
          type: 'bar',
          barWidth: 12,
          itemStyle: { borderRadius: [0, 6, 6, 0] },
          label: { show: true, position: 'right', color: palette.muted, fontSize: 10, formatter: '{c}%' },
          data: [3, 8, 21, 68]
        }]
      })
    },
    {
      id: 'chart-usage-dept',
      option: () => ({
        animation: false,
        color: [palette.primary, palette.accent, palette.blue],
        tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, appendToBody: true },
        legend: { top: 0, right: 0, itemWidth: 9, itemHeight: 9, textStyle: { color: palette.muted, fontSize: 11 } },
        grid: { left: 42, right: 18, top: 34, bottom: 26 },
        xAxis: { type: 'category', data: ['研发中心', '产品中心', '海外事业部', '职能中心'], axisLabel: axisLabel(palette.muted), axisLine: { lineStyle: { color: palette.rule } }, axisTick: { show: false } },
        yAxis: { type: 'value', name: 'Token（M）', nameTextStyle: { color: palette.muted, fontSize: 10 }, axisLabel: axisLabel(palette.muted), splitLine: splitLine(palette.rule) },
        series: [
          { name: 'DeepSeek-V4', type: 'bar', stack: 'total', barWidth: 26, itemStyle: { borderRadius: [0, 0, 0, 0] }, data: [26.4, 7.8, 6.2, 3.1] },
          { name: 'DeepSeek-R1', type: 'bar', stack: 'total', data: [9.2, 1.2, 1.4, 0.8] },
          { name: '私有/自定义', type: 'bar', stack: 'total', itemStyle: { borderRadius: [4, 4, 0, 0] }, data: [12.6, 0.4, 1.3, 0.9] }
        ]
      })
    },
    {
      id: 'chart-usage-model',
      option: () => ({
        animation: false,
        color: [palette.primary, palette.accent],
        tooltip: { trigger: 'axis', appendToBody: true },
        legend: { top: 0, right: 0, itemWidth: 9, itemHeight: 9, textStyle: { color: palette.muted, fontSize: 11 } },
        grid: { left: 42, right: 18, top: 34, bottom: 26 },
        xAxis: { type: 'category', boundaryGap: false, data: ['11-30', '12-01', '12-02', '12-03', '12-04', '12-05', '12-06'], axisLabel: axisLabel(palette.muted), axisLine: { lineStyle: { color: palette.rule } }, axisTick: { show: false } },
        yAxis: { type: 'value', name: 'Token（M）', nameTextStyle: { color: palette.muted, fontSize: 10 }, axisLabel: axisLabel(palette.muted), splitLine: splitLine(palette.rule) },
        series: [
          { name: 'DeepSeek-V4', type: 'line', smooth: true, symbol: 'circle', symbolSize: 3, areaStyle: { color: palette.primary, opacity: 0.10 }, data: [180, 210, 198, 240, 260, 250, 284] },
          { name: 'DeepSeek-R1', type: 'line', smooth: true, symbol: 'circle', symbolSize: 3, data: [40, 45, 42, 55, 60, 58, 72] }
        ]
      })
    },
    {
      id: 'chart-client-usage',
      option: () => ({
        animation: false,
        color: [palette.cAccent],
        tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, appendToBody: true, formatter: '{b}<br/>{c}M tokens' },
        grid: { left: 36, right: 12, top: 16, bottom: 22 },
        xAxis: { type: 'category', data: ['11-30', '12-01', '12-02', '12-03', '12-04', '12-05', '12-06'], axisLabel: { color: palette.cMuted, fontSize: 10 }, axisLine: { lineStyle: { color: palette.cRule } }, axisTick: { show: false } },
        yAxis: { type: 'value', axisLabel: { color: palette.cMuted, fontSize: 10 }, splitLine: { lineStyle: { color: palette.cRule } } },
        series: [{
          type: 'bar',
          barWidth: 14,
          itemStyle: { borderRadius: [4, 4, 0, 0], color: palette.cAccent, opacity: 0.85 },
          data: [1.1, 1.4, 0.9, 1.6, 1.2, 1.5, 1.28]
        }]
      })
    }
  ];

  const instances = new Map();

  function ensureCharts() {
    definitions.forEach((definition) => {
      if (instances.has(definition.id)) return;
      const element = document.getElementById(definition.id);
      if (!element || element.clientWidth === 0 || element.clientHeight === 0) return;
      if (typeof echarts === 'undefined') return;
      const chart = echarts.init(element, null, { renderer: 'svg' });
      chart.setOption(definition.option());
      instances.set(definition.id, chart);
    });
  }

  function resizeCharts() {
    ensureCharts();
    instances.forEach((chart) => chart.resize());
  }

  window.__resizeCharts = resizeCharts;
  window.addEventListener('resize', resizeCharts);
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(resizeCharts, 60));
  } else {
    setTimeout(resizeCharts, 60);
  }
})();
