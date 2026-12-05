import { useInfiniteQuery, useQueries } from '@tanstack/react-query';
import type { SyntheticEvent } from 'react';
import { useState } from 'react';
import { useGetIdentity } from 'ra-core';
import { Link } from 'react-router';
import { AdminMeSchema } from './generated/contracts.js';
import type { AdminAuditEvent, AdminAuditEventsQuery } from './generated/contracts.js';
import { adminAdministratorDetail, adminAuditEvents, ApiError } from './api.js';
import { Button } from './kit/components/ui/button.js';
import { Input } from './kit/components/ui/input.js';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from './kit/components/ui/table.js';

const PAGE_SIZE = 25;

interface AuditFilterDraft {
  readonly actorId: string;
  readonly readerId: string;
  readonly action: string;
  readonly result: '' | 'success' | 'failure';
  readonly from: string;
  readonly to: string;
}

type AppliedAuditFilters = Omit<AdminAuditEventsQuery, 'limit' | 'cursor'>;

const EMPTY_FILTERS: AuditFilterDraft = {
  actorId: '',
  readerId: '',
  action: '',
  result: '',
  from: '',
  to: '',
};

function auditErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return 'No pudimos cargar la auditoría administrativa.';
  if (error.status === 401 && error.code === 'unauthenticated') {
    return 'La sesión terminó. Inicia sesión de nuevo para consultar la auditoría.';
  }
  if (error.status === 403 && error.code === 'administrator-disabled') {
    return 'La cuenta Administrator está deshabilitada.';
  }
  if (error.status === 403 && error.code === 'forbidden') {
    return 'No tienes permiso para consultar la auditoría administrativa.';
  }
  if (error.status === 400 && error.code === 'bad-request') {
    return 'Los filtros no son válidos. Revísalos e inténtalo de nuevo.';
  }
  if (error.status === 500 && error.code === 'internal-error') {
    return 'No pudimos completar la consulta. Tu sesión se conserva.';
  }
  return 'No pudimos cargar la auditoría administrativa. Tu sesión se conserva.';
}

function toIsoDateTime(value: string): string | undefined {
  if (value.length === 0) return undefined;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : undefined;
}

export function AuditList() {
  const identity = AdminMeSchema.safeParse(useGetIdentity().data);
  const [draft, setDraft] = useState<AuditFilterDraft>(EMPTY_FILTERS);
  const [filters, setFilters] = useState<AppliedAuditFilters>({});
  const query = useInfiniteQuery({
    queryKey: ['admin-audit-events', filters],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      adminAuditEvents(
        {
          limit: PAGE_SIZE,
          ...filters,
          ...(pageParam === undefined ? {} : { cursor: pageParam }),
        },
        signal,
      ),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    retry: false,
  });
  const events = query.data?.pages.flatMap((page) => page.items) ?? [];
  const administratorIds = [
    ...new Set(
      events.flatMap((event) => [
        // Public/system invitation attempts carry no actor identifier. Never
        // borrow the current Administrator identity or synthesize a lookup id.
        ...(event.actor.realm === 'administrator' && event.actor.id !== undefined
          ? [event.actor.id]
          : []),
        ...(event.subject?.realm === 'administrator' ? [event.subject.id] : []),
      ]),
    ),
  ];
  const currentAdministratorId = identity.success ? identity.data.id : undefined;
  const lookupIds = administratorIds.filter((id) => id !== currentAdministratorId);
  const administratorLookups = useQueries({
    queries: lookupIds.map((administratorId) => ({
      queryKey: ['admin-audit-administrator', administratorId],
      queryFn: () => adminAdministratorDetail(administratorId),
      retry: false,
      staleTime: 60_000,
    })),
  });
  const administratorLabel = (administratorId: string): string => {
    if (identity.success && administratorId === identity.data.id) return identity.data.email;
    const lookupIndex = lookupIds.indexOf(administratorId);
    const lookup = administratorLookups[lookupIndex];
    if (lookup?.data !== undefined) return lookup.data.email;
    if (lookup?.isPending) return 'Cargando Administrator…';
    return `Administrator (${administratorId})`;
  };
  const actorLabel = (actor: AdminAuditEvent['actor']): string => {
    if (actor.realm === 'anonymous') return 'Sistema público';
    if (actor.realm === 'reader') return 'Reader (datos redactados)';
    if (actor.id === undefined) return 'Administrator sin identificador';
    return administratorLabel(actor.id);
  };
  const applyFilters = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    const from = toIsoDateTime(draft.from);
    const to = toIsoDateTime(draft.to);
    setFilters({
      ...(draft.actorId.trim().length === 0 ? {} : { actorId: draft.actorId.trim() }),
      ...(draft.readerId.trim().length === 0 ? {} : { readerId: draft.readerId.trim() }),
      ...(draft.action.trim().length === 0 ? {} : { action: draft.action.trim() }),
      ...(draft.result === '' ? {} : { result: draft.result }),
      ...(from === undefined ? {} : { from }),
      ...(to === undefined ? {} : { to }),
    });
  };
  const clearFilters = () => {
    setDraft(EMPTY_FILTERS);
    setFilters({});
  };
  const retryAudit = () => (query.hasNextPage ? query.fetchNextPage() : query.refetch());
  const subjectLabel = (subject: (typeof events)[number]['subject']): string => {
    if (subject === null) return 'Sin sujeto';
    if (subject.realm === 'administrator') return administratorLabel(subject.id);
    return `Reader (${subject.id})`;
  };
  const eventActionLabel = (event: AdminAuditEvent): string =>
    event.type === 'reader-erasure-completed' ? 'Eliminación completada' : event.type;

  return (
    <section className="space-y-6 py-4" aria-labelledby="audit-title">
      <div>
        <h1 id="audit-title" className="text-2xl font-bold tracking-tight">
          Auditoría administrativa
        </h1>
        <p className="text-muted-foreground">
          Comandos autenticados registrados en el Event Ledger.
        </p>
      </div>
      <form
        className="grid gap-4 rounded-md border p-4 sm:grid-cols-2 lg:grid-cols-3"
        aria-label="Filtros de auditoría"
        onSubmit={applyFilters}
      >
        <label className="flex flex-col gap-1">
          <span>Administrator actor ID</span>
          <Input
            value={draft.actorId}
            maxLength={128}
            onChange={(event) => {
              setDraft((current) => ({ ...current, actorId: event.target.value }));
            }}
          />
        </label>
        <label className="flex flex-col gap-1">
          <span>ID exacto de Reader eliminado</span>
          <Input
            value={draft.readerId}
            maxLength={128}
            onChange={(event) => {
              setDraft((current) => ({ ...current, readerId: event.target.value }));
            }}
          />
        </label>
        <p className="text-xs text-muted-foreground sm:col-span-2 lg:col-span-3">
          Los intentos públicos no tienen actor ID. Fíltralos por acción, por ejemplo
          administrator-invitation-attempt.
        </p>
        <label className="flex flex-col gap-1">
          <span>Acción (tipo exacto)</span>
          <Input
            value={draft.action}
            maxLength={128}
            placeholder="access-attempt"
            onChange={(event) => {
              setDraft((current) => ({ ...current, action: event.target.value }));
            }}
          />
        </label>
        <label className="flex flex-col gap-1">
          <span>Resultado</span>
          <select
            aria-label="Resultado"
            className="h-9 rounded-md border border-input bg-background px-2.5 text-sm"
            value={draft.result}
            onChange={(event) => {
              const result = event.target.value;
              if (result === '' || result === 'success' || result === 'failure') {
                setDraft((current) => ({ ...current, result }));
              }
            }}
          >
            <option value="">Todos</option>
            <option value="success">Éxito</option>
            <option value="failure">Fallo</option>
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span>Desde</span>
          <Input
            type="datetime-local"
            value={draft.from}
            onChange={(event) => {
              setDraft((current) => ({ ...current, from: event.target.value }));
            }}
          />
        </label>
        <label className="flex flex-col gap-1">
          <span>Hasta</span>
          <Input
            type="datetime-local"
            value={draft.to}
            onChange={(event) => {
              setDraft((current) => ({ ...current, to: event.target.value }));
            }}
          />
        </label>
        <div className="flex flex-wrap items-end gap-2">
          <Button type="submit">Aplicar filtros</Button>
          <Button type="button" variant="outline" onClick={clearFilters}>
            Limpiar filtros
          </Button>
        </div>
      </form>
      {query.isPending ? <p role="status">Cargando auditoría…</p> : null}
      {query.error !== null && query.data === undefined ? (
        <div role="alert" className="space-y-3">
          <p>{auditErrorMessage(query.error)}</p>
          <Button disabled={query.isFetching} onClick={() => void query.refetch()}>
            {query.isFetching ? 'Cargando…' : 'Reintentar'}
          </Button>
          {query.error instanceof ApiError && query.error.status === 401 ? (
            <Link to="/login">Iniciar sesión</Link>
          ) : null}
        </div>
      ) : null}
      {query.error !== null && query.data !== undefined && events.length === 0 ? (
        <div role="alert" className="space-y-3">
          <p>{auditErrorMessage(query.error)}</p>
          <Button disabled={query.isFetching} onClick={() => void retryAudit()}>
            {query.isFetching ? 'Cargando…' : 'Reintentar'}
          </Button>
        </div>
      ) : null}
      {!query.isPending && query.error === null && events.length === 0 ? (
        query.hasNextPage ? (
          <div role="status" className="space-y-3">
            <p>No hay eventos visibles en esta página. Continúa para consultar los siguientes.</p>
            <Button
              variant="outline"
              disabled={query.isFetchingNextPage}
              aria-busy={query.isFetchingNextPage}
              onClick={() => void query.fetchNextPage()}
            >
              {query.isFetchingNextPage ? 'Cargando…' : 'Cargar más'}
            </Button>
          </div>
        ) : (
          <p role="status">No hay eventos de auditoría para estos filtros.</p>
        )
      ) : null}
      {events.length > 0 ? (
        <div className="space-y-4">
          <Table className="table-fixed" aria-label="Eventos de auditoría">
            <TableHeader>
              <TableRow>
                <TableHead className="w-[19%] whitespace-normal break-words text-xs sm:text-sm">
                  Fecha
                </TableHead>
                <TableHead className="w-[19%] whitespace-normal break-words text-xs sm:text-sm">
                  Acción
                </TableHead>
                <TableHead className="w-[19%] whitespace-normal break-words text-xs sm:text-sm">
                  Actor
                </TableHead>
                <TableHead className="w-[19%] whitespace-normal break-words text-xs sm:text-sm">
                  Cuenta afectada
                </TableHead>
                <TableHead className="w-[12%] whitespace-normal break-words text-xs sm:text-sm">
                  Resultado
                </TableHead>
                <TableHead className="w-[12%] whitespace-normal break-words text-xs sm:text-sm">
                  Detalles
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {events.map((event) => (
                <TableRow key={event.id}>
                  <TableCell className="whitespace-normal break-words p-2 text-xs sm:text-sm">
                    <time dateTime={event.occurredAt}>
                      {new Intl.DateTimeFormat('es', {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      }).format(new Date(event.occurredAt))}
                    </time>
                  </TableCell>
                  <TableCell className="whitespace-normal break-words p-2 text-xs sm:text-sm">
                    <span className="font-medium">{eventActionLabel(event)}</span>
                    <span className="block text-muted-foreground">v{String(event.version)}</span>
                  </TableCell>
                  <TableCell className="whitespace-normal break-all p-2 text-xs sm:text-sm">
                    {event.actor.realm === 'anonymous' ? (
                      <span>
                        Sistema público{' '}
                        <span className="text-muted-foreground">(sin identificador)</span>
                      </span>
                    ) : (
                      actorLabel(event.actor)
                    )}
                  </TableCell>
                  <TableCell className="whitespace-normal break-all p-2 text-xs sm:text-sm">
                    {event.deletedReaderId !== null ? (
                      <span>Cuenta eliminada ({event.deletedReaderId})</span>
                    ) : event.actor.realm === 'reader' ? (
                      'Reader (datos redactados)'
                    ) : (
                      subjectLabel(event.subject)
                    )}
                  </TableCell>
                  <TableCell className="whitespace-normal break-words p-2 text-xs sm:text-sm">
                    <span
                      className={
                        event.result === 'success'
                          ? 'font-medium text-foreground'
                          : 'font-medium text-destructive'
                      }
                    >
                      {event.result === 'success' ? 'Éxito' : 'Fallo'}
                    </span>
                  </TableCell>
                  <TableCell className="whitespace-normal break-words p-2 text-xs sm:text-sm">
                    <details className="group">
                      <summary className="cursor-pointer rounded-sm text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                        Ver
                      </summary>
                      <dl className="mt-2 max-h-72 w-[min(18rem,calc(100vw-2rem))] overflow-auto rounded-md border bg-muted/40 p-3 text-xs sm:max-h-none sm:w-64">
                        <div>
                          {event.requestId !== null ? (
                            <div>
                              <dt className="font-medium">Request ID</dt>
                              <dd className="break-all">{event.requestId}</dd>
                            </div>
                          ) : null}
                          {event.deletedReaderId !== null ? (
                            <div className="mt-2">
                              <dt className="font-medium">ID de cuenta eliminada</dt>
                              <dd className="break-all">{event.deletedReaderId}</dd>
                            </div>
                          ) : null}
                        </div>
                        {event.problemCode !== null ? (
                          <div className="mt-2">
                            <dt className="font-medium">Código de problema</dt>
                            <dd className="break-words">{event.problemCode}</dd>
                          </div>
                        ) : null}
                        <div className="mt-2">
                          <dt className="font-medium">Versión</dt>
                          <dd>{String(event.version)}</dd>
                        </div>
                        {event.metadata !== null ? (
                          <div className="mt-2">
                            <dt className="font-medium">Metadata segura</dt>
                            <dd className="break-all">
                              {Object.entries(event.metadata)
                                .map(([key, value]) => `${key}: ${String(value)}`)
                                .join(' · ')}
                            </dd>
                          </div>
                        ) : null}
                      </dl>
                    </details>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {query.error !== null ? (
            <div role="alert" className="space-y-3">
              <p>{auditErrorMessage(query.error)}</p>
              <Button disabled={query.isFetching} onClick={() => void retryAudit()}>
                {query.isFetching ? 'Cargando…' : 'Reintentar'}
              </Button>
            </div>
          ) : null}
          {query.hasNextPage && query.error === null ? (
            <div className="flex justify-end">
              <Button
                variant="outline"
                disabled={query.isFetchingNextPage}
                aria-busy={query.isFetchingNextPage}
                onClick={() => {
                  void retryAudit();
                }}
              >
                {query.isFetchingNextPage ? 'Cargando…' : 'Cargar más'}
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
