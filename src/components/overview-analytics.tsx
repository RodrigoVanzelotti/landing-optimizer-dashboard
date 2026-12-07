'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { api, type AnalyticsDateRange, type AnalyticsReport, type AnalyticsTimeframe, type ReportMetrics } from '@/lib/api';
import { analyticsPeriodQuery, changeLabel, timeframeLabels, metricDelta } from '@/lib/analytics';
import { Card } from '@/components/ui/card';
import { DataState } from '@/components/data-state';
import { Button } from '@/components/ui/button';
import { TrendChart, dateSpan, metricValue, reportDate } from '@/components/trend-chart';
import { ExperimentImpact } from '@/components/experiment-impact';
import { JourneyReport } from '@/components/journey-report';

export function OverviewAnalytics({ siteId, timeframe, onTimeframeChange, refreshKey }: { siteId: string; timeframe: AnalyticsTimeframe; onTimeframeChange: (value: AnalyticsTimeframe) => void; refreshKey: number }) {
  const [resource, setResource] = useState<{ data?: AnalyticsReport; error?: boolean; scope?: string }>({});
  const [attempt, setAttempt] = useState(0);
  const [metric, setMetric] = useState<keyof ReportMetrics>('pageViews');
  const [editingDates, setEditingDates] = useState(false);
  const [dates, setDates] = useState<AnalyticsDateRange>();
  const [dateError, setDateError] = useState('');
  const lastCompleteDate = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
  const period = analyticsPeriodQuery(timeframe, dates);
  const scope = `${siteId}-${period}-${refreshKey}-${attempt}`;

  function applyDates(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const start = String(fields.get('start') ?? '');
    const end = String(fields.get('end') ?? '');
    const duration = Date.parse(end) - Date.parse(start);
    if (!Number.isFinite(duration) || duration < 0 || duration >= 366 * 864e5 || end > lastCompleteDate) {
      setDateError('Escolha até 366 dias completos, com a data final igual ou posterior à inicial.');
      return;
    }
    setDateError('');
    setDates({ start, end });
  }
  useEffect(() => {
    let active = true;
    setResource({ scope });
    api.get<AnalyticsReport>(`/analytics/report?siteId=${encodeURIComponent(siteId)}&${period}`)
      .then(data => { if (active) setResource({ data, scope }); })
      .catch(() => { if (active) setResource({ error: true, scope }); });
    return () => { active = false; };
  }, [siteId, period, scope]);
  const report = resource.scope === scope ? resource.data : undefined;
  const periodDates = report ? {
    start: report.range.from.slice(0, 10),
    end: new Date(Date.parse(report.range.to) - 864e5).toISOString().slice(0, 10),
  } : undefined;
  const retry = () => setAttempt(value => value + 1);
  const choices: { key: keyof ReportMetrics; label: string }[] = [
    { key: 'pageViews', label: 'Visualizações' }, { key: 'sessions', label: 'Sessões' },
    { key: 'formStarts', label: 'Inícios de formulário' }, { key: 'formSubmits', label: 'Envios de formulário' },
    { key: 'conversions', label: 'Conversões' }, { key: 'ctaClicks', label: 'Cliques em CTA' },
  ];
  const selected = choices.find(choice => choice.key === metric)!;
  const comparable = report?.coverage.currentComplete && report.coverage.previousComplete;
  const current = report?.current;
  const previous = report?.previous;
  const metrics = current && previous ? [
    { label: 'Sessões', value: current.sessions, previous: previous.sessions },
    { label: 'Visualizações', value: current.pageViews, previous: previous.pageViews },
    { label: 'Conversões', value: current.conversions, previous: previous.conversions },
    { label: 'Conversões / visualização', value: current.pageViews ? current.conversions / current.pageViews : null, previous: previous.pageViews ? previous.conversions / previous.pageViews : null, rate: true },
    { label: 'Cliques em CTA', value: current.ctaClicks, previous: previous.ctaClicks },
    { label: 'CTA / visualização', value: current.pageViews ? current.ctaClicks / current.pageViews : null, previous: previous.pageViews ? previous.ctaClicks / previous.pageViews : null, rate: true },
    { label: 'Inícios de formulário', value: current.formStarts, previous: previous.formStarts },
    { label: 'Formulários concluídos', value: current.formCompletions, previous: previous.formCompletions },
    { label: 'Taxa de conclusão', value: current.formCompletionRate, previous: previous.formCompletionRate, rate: true },
  ] : [];
  return <div>
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <h2 className="text-xl font-semibold tracking-tight">Indicadores</h2>
      <div className="w-full shrink-0 sm:w-52">
        <label htmlFor="overview-timeframe" className="mb-2 block text-sm font-medium">Período</label>
        <select id="overview-timeframe" value={editingDates ? 'custom' : timeframe} onChange={event => {
          const value = event.target.value;
          setEditingDates(value === 'custom');
          if (value === 'custom') return;
          setDateError('');
          setDates(undefined);
          onTimeframeChange(value as AnalyticsTimeframe);
        }} className="h-11 w-full rounded-md border border-border bg-background px-3 text-sm">
          {Object.entries(timeframeLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          <option value="custom">Personalizado</option>
        </select>
      </div>
    </div>
    {editingDates && <form onSubmit={applyDates} className="mb-8 grid gap-4 sm:flex sm:flex-wrap sm:items-end sm:justify-end" aria-label="Período personalizado">
      {([{ name: 'start', label: 'Data inicial' }, { name: 'end', label: 'Data final' }] as const).map(({ name, label }) => <div key={name} className="min-w-0">
        <label htmlFor={`overview-${name}`} className="mb-2 block text-sm font-medium">{label}</label>
        <input id={`overview-${name}`} name={name} type="date" required max={lastCompleteDate}
          defaultValue={dates?.[name] ?? periodDates?.[name]}
          className="h-11 w-full min-w-0 rounded-md border border-border bg-background px-3 text-sm" />
      </div>)}
      <Button type="submit" className="h-11">Aplicar período</Button>
      {dateError && <p role="alert" className="text-sm text-destructive sm:basis-full sm:text-right">{dateError}</p>}
    </form>}
    <ExperimentImpact siteId={siteId} timeframe={timeframe} dates={dates} refreshKey={refreshKey} />
    <JourneyReport key={siteId} siteId={siteId} timeframe={timeframe} dates={dates} refreshKey={refreshKey} />
    {resource.scope === scope && resource.error ? <DataState error title="Resultados indisponíveis" description="Confira a conexão e tente novamente." onRetry={retry} />
      : !report || !current || !previous ? <DataState loading title="Carregando indicadores…" /> : <>
        <p className="mb-4 text-xs text-muted-foreground">{dateSpan(report.range.from, report.range.to)} · comparado a {dateSpan(report.range.previousFrom, report.range.previousTo)}</p>
        {!comparable && <div role="status" className="mb-6 rounded-md border border-border bg-muted/40 p-4 text-sm">Histórico parcial desde {reportDate(report.coverage.availableFrom)}. Comparação indisponível.</div>}
        {!report.events.length && !previous.pageViews && <DataState title="Sem eventos no período" description="Amplie o período ou confira a instalação." href={`/sites/${siteId}`} action="Conferir instalação" />}
        <dl className="mb-10 mt-6 grid grid-cols-2 gap-x-6 gap-y-6 lg:grid-cols-3">
          {metrics.map(item => {
            const rawDelta = comparable ? metricDelta(item.value, item.previous, item.rate) : null;
            const delta = rawDelta === null ? null : Math.round(rawDelta * 10) / 10;
            return <div key={item.label} className="min-w-0 border-b border-border pb-4">
              <dt className="text-sm text-muted-foreground">{item.label}</dt>
              <dd className="mt-2 break-words text-3xl font-semibold tracking-tight tabular-nums">{metricValue(item.value, item.rate)}</dd>
              <dd className={`mt-2 text-sm font-semibold tabular-nums ${delta !== null && delta > 0 ? 'text-green-700' : delta !== null && delta < 0 ? 'text-red-700' : 'text-muted-foreground'}`}>{comparable ? changeLabel(item.value, item.previous, item.rate) : 'Sem comparação'}</dd>
              <dd className="mt-1 text-xs tabular-nums text-muted-foreground">Anterior: {metricValue(item.previous, item.rate)}</dd>
            </div>;
          })}
        </dl>
        <section aria-labelledby="traffic-heading" className="mb-10">
          <div className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"><h3 id="traffic-heading" className="text-lg font-semibold">Evolução</h3><div className="w-full sm:max-w-64"><label htmlFor="trend-metric" className="mb-2 block text-sm font-medium">Métrica</label><select id="trend-metric" value={metric} onChange={event => setMetric(event.target.value as keyof ReportMetrics)} className="h-11 w-full rounded-md border border-border bg-background px-3 text-sm">{choices.map(choice => <option key={choice.key} value={choice.key}>{choice.label}</option>)}</select></div></div>
          <Card className="shadow-none"><TrendChart report={report} metric={metric} label={selected.label} /></Card>
        </section>
        <SectionViews report={report} />
        <details className="mt-8 text-xs leading-relaxed text-muted-foreground"><summary className="min-h-11 cursor-pointer py-3">Definições e cobertura</summary><p>Dias completos em UTC, excluindo hoje e bots conhecidos. Histórico ausente é uma lacuna, não zero. Taxas de eventos = eventos / visualizações; ações podem se repetir. A conclusão usa sessões que iniciaram e enviaram o mesmo formulário; agrupamento pela data do primeiro início. Mudanças de taxas em pontos percentuais. Contagem anterior zero não tem variação percentual finita.</p></details>
      </>}
  </div>;
}

function SectionViews({ report }: { report: AnalyticsReport }) {
  const current = new Map(report.sections.map(row => [row.section, row]));
  const previous = new Map(report.previousSections?.map(row => [row.section, row.views]));
  const currentTotal = report.sections.reduce((sum, row) => sum + row.views, 0);
  const previousTotal = [...previous.values()].reduce((sum, views) => sum + views, 0);
  const comparable = report.coverage.currentComplete && report.coverage.previousComplete && previousTotal > 0;
  const names = new Set(current.keys());
  if (comparable) for (const [section, views] of previous) if (views > 0) names.add(section);
  if (!names.size) return <DataState title="Sem dados por seção" description="Identifique as seções nos eventos do código de rastreamento." />;

  return <Card className="shadow-none">
      <table className="w-full table-fixed text-left text-sm" aria-describedby="section-metric-description">
        <caption className="sr-only">Desempenho por seção no período selecionado</caption>
        <thead className="border-b border-border text-muted-foreground"><tr>
          <th scope="col" className="w-1/2 pb-4 pr-2 font-medium sm:pr-4">Seção / visualizações</th>
          <th scope="col" className="w-[30%] pb-4 pr-2 font-medium sm:pr-4">Clique sem sucesso</th>
          <th scope="col" className="break-words pb-4 font-medium">Atenção total</th>
        </tr></thead>
        <tbody className="divide-y divide-border tabular-nums">
          {[...names].map(section => {
            const row = current.get(section);
            const share = currentTotal ? (row?.views ?? 0) / currentTotal : null;
            const priorShare = comparable ? (previous.get(section) ?? 0) / previousTotal : null;
            return <tr key={section}>
              <th scope="row" className="py-4 pr-2 font-normal sm:pr-4">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-2">
                  <span className="break-words font-medium">{section}</span>
                  <span className="font-semibold">{metricValue(share, true)}</span>
                </div>
                <div className="mt-1 text-xs text-muted-foreground">
                  {priorShare === null ? 'Sem comparação' : `Anterior: ${metricValue(priorShare, true)} · ${changeLabel(share, priorShare, true)}`}
                </div>
              </th>
              <td className="py-4 pr-2 sm:pr-4">{metricValue(row?.unsuccessfulClickRate ?? null, true)}</td>
              <td className="py-4">{metricValue(Math.round((row?.dwellMs ?? 0) / 1000))} s</td>
            </tr>;
          })}
        </tbody>
      </table>
    <p id="section-metric-description" className="mt-3 text-xs leading-relaxed text-muted-foreground">
      O percentual de visualizações indica a participação de cada seção no total de visualizações de seções do período.
      A taxa de cliques malsucedidos mede as visualizações com pelo menos um clique sem resposta ou repetido entre aquelas com rastreamento compatível.
    </p>
  </Card>;
}
