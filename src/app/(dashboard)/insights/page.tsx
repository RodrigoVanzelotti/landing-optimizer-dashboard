'use client';

import { toast } from '@/components/ui/toast';

import type * as React from 'react';
import { useSession } from '@/lib/session';
import { canEdit } from '@/lib/permissions';
import { Suspense, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { api, type InsightSuggestion } from '@/lib/api';
import { useSites } from '@/lib/use-sites';
import { Card, Badge } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/page-header';
import { DataState } from '@/components/data-state';
import { InsightEvidence } from '@/components/insight-evidence';
import { experimentStatusLabels } from '@/lib/experiments';
import { InsightPreparationNotice } from '@/components/insight-preparation-notice';
import { userErrorMessage } from '@/lib/errors';

const stages = {
  pending: { label: 'Aguardando aprovação', tone: 'amber' },
  generating: { label: 'Experimentos sendo gerados', tone: 'amber' },
  accepted: { label: 'Experimentos prontos', tone: 'green' },
  rejected: { label: 'Rejeitados', tone: 'red' },
} as const;
type Stage = keyof typeof stages;
const stageKeys = Object.keys(stages) as Stage[];

function insightStage(insight: InsightSuggestion): Stage {
  if (insight.rejectedAt) return 'rejected';
  if (!insight.approvedAt) return 'pending';
  return insight.experimentsReadyAt ? 'accepted' : 'generating';
}

const riskLabels: Record<string, string> = { low: 'baixo', medium: 'médio', high: 'alto' };
const suggestionKindLabels: Record<string, string> = {
  hypothesis: 'Hipótese', headline: 'Título', cta: 'Chamada para ação',
  friction: 'Dificuldade de uso', section: 'Seção', score: 'Pontuação', plan: 'Plano',
};

export default function InsightsPage(): React.ReactElement {
  return <Suspense fallback={<DataState loading title="Carregando insights…" />}><InsightsRoute /></Suspense>;
}

function InsightsRoute() {
  const params = useSearchParams();
  const insightId = params.get('insight');
  const { siteId } = useSites();
  return <InsightsContent key={`${siteId}:${insightId ?? 'all'}`} insightId={insightId} />;
}

function InsightsContent({ insightId }: { insightId: string | null }): React.ReactElement {
  const editable = canEdit(useSession().role);
  const { siteId, loading: sitesLoading, error: sitesError } = useSites();
  const [suggestions, setSuggestions] = useState<InsightSuggestion[]>([]);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const pending = useRef(false);
  const request = useRef(0);
  const [decision, setDecision] = useState<'approve' | 'reject'>('approve');
  const [confirmReject, setConfirmReject] = useState<string | null>(null);
  const [filter, setFilter] = useState<Stage | 'all'>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  function load(id: string): Promise<void> {
    const version = ++request.current;
    setLoading(true); setError(false);
    return api
      .get<InsightSuggestion[]>(`/sites/${id}/ai/suggestions${insightId ? `?insightId=${encodeURIComponent(insightId)}` : ''}`)
      .then(items => { if (version === request.current) setSuggestions(items.filter(item => !['synthetic-demo', 'stub-v1'].includes(item.model) && !item.payload.title?.startsWith('[MOCK]'))); })
      .catch(() => { if (version === request.current) setError(true); })
      .finally(() => { if (version === request.current) setLoading(false); });
  }

  useEffect(() => {
    if (siteId) load(siteId);
    return () => { request.current++; };
  }, [siteId, insightId]);

  async function decideInsight(id: string, action: 'approve' | 'reject'): Promise<void> {
    if (!editable || pending.current) return;
    pending.current = true;
    request.current++;
    setLoading(false);
    setDecision(action); setPendingId(id);
    try {
      const result = await api.post<Partial<InsightSuggestion>>(`/ai/suggestions/${id}/${action}`);
      setSuggestions(items => items.map(item => item.id === id ? { ...item, ...result } : item));
      setConfirmReject(null);
      toast.success(action === 'reject' ? 'Insight rejeitado. Ele está disponível no filtro Rejeitados.' : result.experimentsReadyAt ? 'Insight aprovado. Os experimentos vinculados estão disponíveis na aba Experimentos.' : 'Insight aprovado. Os experimentos ficarão prontos em até 24 horas e já estarão aprovados.');
    } catch (e) {
      toast.error(userErrorMessage(e));
    } finally {
      pending.current = false;
      setPendingId(null);
    }
  }

  const groups: Record<Stage, InsightSuggestion[]> = { pending: [], generating: [], accepted: [], rejected: [] };
  for (const suggestion of suggestions) groups[insightStage(suggestion)].push(suggestion);
  const compact = !insightId && filter === 'all';

  return (
    <div>
      <PageHeader
        title="Insights de IA"
      />
      {insightId && <div role="status" className="mb-6 flex flex-wrap items-center gap-4 text-sm"><p>Exibindo o insight de origem dos experimentos.</p><Link href="/insights" className="inline-flex min-h-11 items-center text-primary underline underline-offset-4">Ver todos os insights</Link></div>}

      {sitesError || error ? <DataState error title="Não foi possível consultar os insights" description="Confira sua conexão e tente novamente." onRetry={() => siteId ? load(siteId) : window.location.reload()} />
        : sitesLoading ? <DataState loading title="Preparando seus insights…" />
        : !siteId ? <DataState title="Primeiro, conecte seu site" description="A análise precisa de um site cadastrado para gerar propostas de melhoria." href="/sites" action="Ir para sites" />
        : loading && !suggestions.length ? <DataState loading title="Consultando sugestões…" />
        : insightId && suggestions.length === 0 ? <DataState title="Insight indisponível neste site" description="Confira o site selecionado no topo da página ou consulte a lista de insights." href="/insights" action="Ver todos os insights" />
        : suggestions.length === 0 ? (
        <DataState title="Seus insights aparecerão aqui" description="Os insights serão gerados conforme os dados do seu site forem recebidos. Mantenha o código de rastreamento instalado para coletar as interações dos visitantes." />
      ) : (
        <div>
          {!insightId && <div role="group" aria-label="Filtrar insights por etapa" className="mb-4 flex flex-wrap gap-2 rounded-lg border border-border bg-card p-3">
            {(['all', ...stageKeys] as const).map(value => <Button key={value} className="min-h-11 max-w-full whitespace-normal text-left" variant={filter === value ? 'default' : 'outline'} aria-pressed={filter === value} onClick={() => { setFilter(value); setConfirmReject(null); }}>
              {value === 'all' ? 'Todas as etapas' : stages[value].label}{' '}
              <span className="ml-2 tabular-nums">{value === 'all' ? suggestions.length : groups[value].length}</span>
            </Button>)}
          </div>}
          <div role="region" aria-label="Pipeline de insights" className={compact ? 'grid items-start gap-3 sm:grid-cols-2 xl:grid-cols-4' : 'grid gap-3'}>
          {(insightId ? [insightStage(suggestions[0])] : filter === 'all' ? stageKeys : [filter]).map(stage => {
            const items = groups[stage];
            return <section key={stage} aria-labelledby={`insights-stage-${stage}`} className="min-w-0 rounded-lg border border-border bg-muted/40">
              <header className="flex min-h-11 items-center justify-between gap-2 border-b border-border px-3 py-2">
                <h2 id={`insights-stage-${stage}`} className="text-sm font-semibold">{stages[stage].label}</h2>
                <Badge tone={stages[stage].tone} className="shrink-0 tabular-nums">{items.length}</Badge>
              </header>
              <div className="grid gap-3 p-2 sm:p-3">
                {!items.length && <p className="px-1 py-3 text-sm text-muted-foreground">Nenhum insight nesta etapa.</p>}
          {items.map((s) => {
            const experiments = s.experiments ?? [];
            const proposals: NonNullable<InsightSuggestion['payload']['experimentProposals']> = s.payload.experimentProposals ?? (s.payload.selector && s.payload.proposedValue ? [{ selector: s.payload.selector, proposedValue: s.payload.proposedValue }] : []);
            return <Card key={s.id} id={`insight-${s.id}`} className="p-0">
              <details className="group" open={insightId === s.id ? true : undefined}>
              <summary className={`list-none cursor-pointer rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary [&::-webkit-details-marker]:hidden ${compact ? 'p-3' : 'p-5 sm:p-6'}`}>
              <div className={`flex flex-col gap-3 ${compact ? '' : 'sm:flex-row sm:items-start sm:justify-between'}`}>
                <div className="min-w-0">
                  <h3 className={`break-words font-semibold tracking-tight ${compact ? 'text-sm' : 'text-lg'}`}>{s.payload.title ?? suggestionKindLabels[s.kind] ?? 'Sugestão'}</h3>
                  <div className="mt-3 flex items-start gap-2 text-sm leading-relaxed">
                    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" className="mt-0.5 h-5 w-5 shrink-0 text-amber-700"><path d="M9 18h6m-5 3h4M8.5 15a6 6 0 1 1 7 0c-1 1-1 2-1 3h-5c0-1 0-2-1-3Z" /></svg>
                    <p className={`min-w-0 break-words ${compact ? 'line-clamp-4 group-open:line-clamp-none' : ''}`}><span className="font-medium">Hipótese da IA: </span>{s.payload.detail || 'A hipótese detalhada não foi registrada neste insight.'}</p>
                  </div>
                </div>
                <div className="flex shrink-0 items-start">
                  <Badge tone={s.riskLevel === 'high' ? 'red' : s.riskLevel === 'medium' ? 'amber' : s.riskLevel === 'low' ? 'green' : 'default'}>
                    Risco {riskLabels[s.riskLevel] ?? 'não informado'}
                  </Badge>
                </div>
              </div>
              <div className="mt-5 flex items-center gap-2 text-xs font-medium text-muted-foreground"><span className="group-open:hidden">Ver detalhes e evidências</span><span className="hidden group-open:inline">Recolher detalhes</span><svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" className="h-4 w-4 group-open:rotate-180"><path d="m5 7 5 5 5-5" /></svg></div>
              </summary>
              <div className={`border-t border-border ${compact ? 'px-3 pb-4' : 'px-5 pb-5 sm:px-6 sm:pb-6'}`}>
              <InsightEvidence payload={s.payload} />
              {s.expectedImpact && <p className="mt-4 break-words text-xs leading-relaxed text-muted-foreground">Impacto esperado (hipótese da IA): {s.expectedImpact}</p>}
              {proposals.length > 0 && <section aria-label="Propostas de experimento" className="mt-5 border-t border-border pt-4">
                <h4 className="text-sm font-semibold">Propostas de experimento ({proposals.length})</h4>
                <ol className={`mt-3 grid list-none gap-2 text-sm ${compact ? '' : 'sm:grid-cols-2'}`}>{proposals.map((proposal, index) => <li key={index} className="min-w-0 rounded-md border border-border bg-muted/40 p-3">
                  <h5 className="break-words font-medium">{proposal.name ?? `Proposta ${index + 1}`}</h5>
                  <p className="mt-1 break-all text-xs text-muted-foreground">Elemento <code>{proposal.selector}</code></p>
                  {proposal.originalValue && <p className="mt-2 break-words text-muted-foreground">Texto atual: {proposal.originalValue}</p>}
                  <p className="mt-2 break-words">Texto proposto: {proposal.proposedValue}</p>
                </li>)}</ol>
              </section>}
              {experiments.length > 0 && <section aria-label="Experimentos deste insight" className="mt-5 border-t border-border pt-4">
                <h4 className="text-sm font-semibold">Experimentos deste insight ({experiments.length})</h4>
                <ul className="mt-3 grid gap-2">{experiments.map(experiment => <li key={experiment.id} className="flex min-w-0 flex-wrap items-center gap-x-3 rounded-md border border-border px-3 text-sm">
                  <Link href={`/experiments?review=${encodeURIComponent(experiment.id)}`} className="inline-flex min-h-11 min-w-0 items-center break-words text-primary underline underline-offset-4 [overflow-wrap:anywhere]">{experiment.name}</Link>
                  <Badge>{experimentStatusLabels[experiment.status] ?? experiment.status}</Badge>
                </li>)}</ul>
                <Link href="/experiments" className="mt-2 inline-flex min-h-11 items-center text-sm text-primary underline underline-offset-4">Ver todos na aba Experimentos</Link>
              </section>}
              {s.experimentsReadyAt && !experiments.length && <p className="mt-4 text-xs text-muted-foreground">A preparação foi concluída, mas nenhum experimento está disponível nesta lista.</p>}
              </div>
              </details>
              {!s.approvedAt && !s.rejectedAt && <div className={`border-t border-border py-4 ${compact ? 'px-3' : 'px-5 sm:px-6'}`}>
                <p className="text-xs leading-relaxed text-muted-foreground">{compact ? 'Após a aprovação, os experimentos ficam prontos para iniciar em até 24 horas.' : 'Ao aprovar este insight, os experimentos serão preparados em até 24 horas e ficarão aprovados, prontos para iniciar. Os experimentos já vinculados serão preservados.'}</p>
                {editable && (confirmReject === s.id ? <div className="mt-4" role="group" aria-label="Confirmar rejeição do insight">
                  <p className="text-sm font-medium">Rejeitar este insight?</p>
                  <p className="mt-1 text-sm text-muted-foreground">Ele ficará em Rejeitados e não autorizará novos experimentos. Os experimentos já vinculados serão preservados.</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button autoFocus className="min-h-11" variant="outline" disabled={pendingId !== null} onClick={() => { setConfirmReject(null); requestAnimationFrame(() => document.getElementById(`reject-${s.id}`)?.focus()); }}>Cancelar</Button>
                    <Button className="min-h-11" variant="destructive" disabled={pendingId !== null} aria-busy={pendingId === s.id} onClick={() => decideInsight(s.id, 'reject')}>{pendingId === s.id ? 'Rejeitando insight…' : 'Confirmar rejeição'}</Button>
                  </div>
                </div> : <div className="mt-4 flex flex-wrap gap-2">
                  <Button className="min-h-11" disabled={pendingId !== null} aria-busy={pendingId === s.id && decision === 'approve'} onClick={() => decideInsight(s.id, 'approve')}>{pendingId === s.id ? 'Aprovando insight…' : 'Aprovar insight'}</Button>
                  <Button id={`reject-${s.id}`} variant="outline" className="min-h-11 text-red-700" disabled={pendingId !== null} onClick={() => setConfirmReject(s.id)}>Rejeitar insight</Button>
                </div>)}
              </div>}
              {s.approvedAt && !s.rejectedAt && !s.experimentsReadyAt && <div className={`border-t border-border ${compact ? 'px-3 pb-4' : 'px-5 pb-5 sm:px-6 sm:pb-6'}`}>
                <InsightPreparationNotice approvedAt={s.approvedAt} compact={compact} />
                <div className="mt-3 flex flex-wrap items-center gap-4">
                  <Button className="min-h-11" variant="outline" disabled={pendingId !== null || loading} onClick={() => siteId && load(siteId)}>{loading ? 'Atualizando situação…' : 'Atualizar situação'}</Button>
                  <Link href="/experiments" className="inline-flex min-h-11 items-center text-sm text-primary underline underline-offset-4">Acompanhar na aba Experimentos</Link>
                </div>
              </div>}
            </Card>;
          })}
              </div>
            </section>;
          })}
          </div>
        </div>
      )}
    </div>
  );
}
