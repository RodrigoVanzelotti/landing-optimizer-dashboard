import * as React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { metricDelta, conversionDrivers } from '../src/lib/analytics';
import { OverviewAnalytics } from '../src/components/overview-analytics';
import { BarChart } from '../src/components/bar-chart';
import { JourneyReport } from '../src/components/journey-report';
import { api, type AnalyticsReport } from '../src/lib/api';

vi.mock('../src/lib/api', () => ({ api: { get: vi.fn(), patch: vi.fn() } }));
vi.mock('../src/lib/session', () => ({ useSession: () => ({ role: 'editor' }) }));
vi.mock('../src/components/ui/toast', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('../src/components/trend-chart', () => ({
  TrendChart: () => React.createElement('div', { 'data-testid': 'trend' }),
  metricValue: (value: number | null, rate = false) => value === null ? 'Sem dados' : rate ? `${(value * 100).toFixed(1)}%` : String(value),
  dateSpan: () => 'Período', reportDate: () => '01/01/2026',
}));

afterEach(() => vi.resetAllMocks());

describe('dashboard transfer', () => {
  it('distinguishes rate points, count growth and missing baselines', () => {
    expect(metricDelta(120, 100)).toBe(20);
    expect(metricDelta(.12, .1, true)).toBeCloseTo(2);
    expect(metricDelta(10, 0)).toBeNull();
    expect(metricDelta(null, 10)).toBeNull();
    expect(metricDelta(0, 0)).toBe(0);
  });
  it('keeps traffic plus rate contributions equal to the conversion difference', () => {
    const result = conversionDrivers({ pageViews: 1200, conversions: 90 }, { pageViews: 1000, conversions: 100 })!;
    expect(result.traffic).toBe(20);
    expect(result.rate).toBe(-30);
    expect(result.traffic + result.rate).toBe(-10);
    expect(conversionDrivers({ pageViews: 100, conversions: 10 }, { pageViews: 0, conversions: 0 })).toBeNull();
  });
  it('keeps bar scales shared and renders true zero and missing values without infinite widths', () => {
    const markup = renderToStaticMarkup(React.createElement(BarChart, { title: 'Comparação', reference: { label: 'Controle', value: 100 }, rows: [{ id: 'a', label: 'A', value: 50 }, { id: 'b', label: 'B', value: null }] }));
    expect(markup).toContain('width:50%');
    expect(markup).toContain('Sem dados');
    expect(markup).not.toMatch(/NaN|Infinity/);
  });
  it('keeps section shares and failed click rates visible when comparisons are unavailable', async () => {
    const metrics = { pageViews: 1000, sessions: 800, ctaClicks: 200, conversions: 60, formStarts: 100, formCompletions: 70, formSubmits: 80, formCompletionRate: .7 };
    const report: AnalyticsReport = {
      timeframe: '30d', timezone: 'UTC', granularity: 'day',
      range: { from: '2026-10-01T00:00:00Z', to: '2026-10-31T00:00:00Z', previousFrom: '2026-09-01T00:00:00Z', previousTo: '2026-10-01T00:00:00Z' },
      coverage: { currentComplete: true, previousComplete: false, availableFrom: '2026-09-15T00:00:00Z' },
      current: metrics, previous: metrics, series: [], events: [{ event: 'page_view', count: 1000 }],
      sections: [
        { section: 'Introdução', views: 30, deadClicks: 4, rageClicks: 4, dwellMs: 3000, unsuccessfulClickRate: .25 },
        { section: 'Oferta', views: 10, deadClicks: 0, rageClicks: 0, dwellMs: 1000 },
      ],
      previousSections: [{ section: 'Introdução', views: 40 }],
    };
    vi.mocked(api.get).mockImplementation(async path => path.startsWith('/analytics/journey?')
      ? { journey: { steps: [] }, steps: [], truncated: false }
      : path.endsWith('/goals') ? [] : report);
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    const container = document.createElement('div');
    const root = createRoot(container);
    try {
      await act(async () => root.render(React.createElement(OverviewAnalytics, { siteId: 'site', timeframe: '30d', onTimeframeChange: vi.fn(), refreshKey: 0 })));
      expect(container.textContent).toContain('Histórico parcial');
      expect(container.textContent).toContain('Sem comparação');
      expect(container.textContent).not.toContain('Variação nas conversões');
      expect(container.textContent).not.toContain('Conclusão de formulários');
      expect(container.querySelector('a[href="/experiments"]')).toBeNull();
      expect(container.querySelectorAll('[data-testid="trend"]')).toHaveLength(1);
      const row = container.querySelector('tbody tr')!;
      expect(row.textContent).toContain('75.0%');
      expect(row.textContent).toContain('25.0%');
      expect(row.textContent).toContain('Sem comparação');
      expect(row.textContent).not.toContain('Anterior');
    } finally { await act(async () => root.unmount()); }
  });
  it('saves a route family and a global event from the journey configuration', async () => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    vi.mocked(api.get).mockResolvedValue({ journey: { steps: [] }, steps: [], truncated: false });
    vi.mocked(api.patch).mockResolvedValue(undefined);
    const host = document.createElement('div');
    const root = createRoot(host);
    try {
      await act(async () => root.render(React.createElement(JourneyReport, { siteId: 'site', timeframe: '30d', refreshKey: 0 })));
      const open = [...host.querySelectorAll('button')].find(button => button.textContent === 'Configurar jornada')!;
      await act(async () => open.click());
      const fields = [host.querySelector('textarea')!, ...host.querySelectorAll('input')];
      await act(async () => fields.forEach((field, index) => {
        const prototype = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(field, ['/produto/*\n/checkout\nevent:compra', 'purchase', 'compra'][index]);
        field.dispatchEvent(new Event('input', { bubbles: true }));
      }));
      await act(async () => host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
      expect(api.patch).toHaveBeenCalledWith('/analytics/journey/site', {
        steps: ['/produto/*', '/checkout', 'event:compra'], globalEvent: { source: 'purchase', goal: 'compra' },
      });
      expect(host.textContent).not.toContain('Copiar credencial');
    } finally { await act(async () => root.unmount()); }
  });
});
