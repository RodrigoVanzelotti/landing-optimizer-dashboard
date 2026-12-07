import Link from 'next/link';
import type { InsightKpi, InsightSuggestion } from '@/lib/api';
import { dateSpan, metricValue, reportDate } from '@/components/trend-chart';
import { changeLabel } from '@/lib/analytics';
import { Badge } from '@/components/ui/card';

function kpiValue(kpi: InsightKpi, value: number | null): string {
  return `${metricValue(value, kpi.unit === 'ratio')}${value !== null && kpi.unit === 'milliseconds' ? ' ms' : ''}`;
}

export function InsightEvidence({ payload }: { payload: InsightSuggestion['payload'] }) {
  const { kpis, designContext: design, analysisPeriod: period } = payload;
  if (!kpis?.length && !design) return <p className="mt-4 text-xs leading-relaxed text-muted-foreground">Este insight não possui KPIs ou elementos de suporte registrados. Sua explicação ainda não pode ser conferida nos dados.</p>;

  return <section aria-label="Fundamentação do insight" className="pt-4">
    {!!kpis?.length && <h4 className="text-sm font-semibold">
      {kpis.some(kpi => kpi.value !== null && kpi.previousValue != null) ? 'O que mudou nos dados' : 'Indicadores analisados'}
    </h4>}
    {period && <div className="mt-2 space-y-1 text-xs leading-relaxed text-muted-foreground">
      <p>Período analisado: {dateSpan(period.from, period.to)} (UTC)</p>
      {period.comparison && <p>Período anterior: {dateSpan(period.comparison.from, period.comparison.to)} (UTC)</p>}
      {period.partial && <p>Cobertura parcial a partir de {reportDate(period.observedFrom)}.</p>}
    </div>}
    {!!kpis?.length && <dl aria-label="KPIs relacionados" className="mt-3 divide-y divide-border border-y border-border">
        {kpis.map(kpi => {
          const previous = kpi.previousValue ?? null;
          const comparable = kpi.value !== null && previous !== null;
          return <div key={kpi.key} className="py-3">
            <dt className="break-words text-sm font-medium">{kpi.label}</dt>
            <dd className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-1 tabular-nums">
              <strong className="text-lg">{kpiValue(kpi, kpi.value)}</strong>
              <span className="text-sm text-muted-foreground">{comparable ? `ante ${kpiValue(kpi, previous)} no período anterior` : 'Sem comparação com o período anterior'}</span>
              {comparable && (previous !== 0 || kpi.unit === 'ratio' || kpi.value === 0) && <Badge>{changeLabel(kpi.value, previous, kpi.unit === 'ratio')}</Badge>}
            </dd>
          </div>;
        })}
    </dl>}
    {design && <section aria-label="Elemento relacionado" className="mt-4 text-sm leading-relaxed">
      <h4 className="font-semibold">Hipótese sobre o elemento</h4>
      {design.text && <p className="mt-2 break-words text-muted-foreground">Texto registrado: “{design.text}”</p>}
      {design.observation && <p className="mt-1 break-words">{design.observation}</p>}
      <p className="mt-2 break-words text-xs text-muted-foreground">Página {design.pagePath} · <code className="break-all">{design.selector}</code></p>
    </section>}
    <details className="mt-2">
      <summary className="min-h-11 cursor-pointer py-3 text-sm font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">Como os dados foram obtidos</summary>
      <div className="space-y-4 text-sm leading-relaxed">
        {period && <p className="text-muted-foreground">{period.sessions.toLocaleString('pt-BR')} sessões e {period.pageViews.toLocaleString('pt-BR')} visualizações no período analisado.</p>}
        {!!kpis?.length && <dl className="space-y-4">
          {kpis.map(kpi => <div key={kpi.key}>
            <dt className="font-medium">{kpi.label}</dt>
            <dd className="mt-1 text-muted-foreground">{kpi.definition}
              {kpi.denominator !== undefined && <> Base de cálculo: {kpi.numerator?.toLocaleString('pt-BR')} / {kpi.denominator.toLocaleString('pt-BR')}.</>}
            </dd>
          </div>)}
        </dl>}
        {design && <p className="text-xs text-muted-foreground">Elemento registrado em {new Date(design.capturedAt).toLocaleString('pt-BR', { timeZone: 'UTC' })} (UTC). A hipótese considera o site como estava nessa data.</p>}
        <Link href="/overview?tab=data" className="inline-flex min-h-11 items-center text-primary underline underline-offset-4">Consultar indicadores atuais do site</Link>
      </div>
    </details>
  </section>;
}
