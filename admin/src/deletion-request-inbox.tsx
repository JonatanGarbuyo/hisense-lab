import { useQuery } from '@tanstack/react-query';
import { Link, useLocation, useSearchParams } from 'react-router';
import { adminReaderDeletionInbox, ApiError } from './api.js';
import { Button, buttonVariants } from './kit/components/ui/button.js';

const pageSize = 10;
type InboxState = 'pending_review' | 'approved';

function reviewPath(userId: string, state: InboxState, offset: number): string {
  const returnTo = `/users/deletion-requests?${new URLSearchParams({
    state,
    offset: String(offset),
  }).toString()}`;
  const search = new URLSearchParams({
    tab: 'lifecycle',
    focus: 'deletion-request',
    returnTo,
  });
  return `/users/${encodeURIComponent(userId)}?${search.toString()}`;
}

export function DeletionRequestInbox() {
  const location = useLocation();
  const locationState: unknown = location.state;
  const readerErasureCompleted =
    locationState !== null &&
    typeof locationState === 'object' &&
    Reflect.get(locationState, 'readerErasureCompleted') === true;
  const [searchParams, setSearchParams] = useSearchParams();
  const state = searchParams.get('state') === 'approved' ? 'approved' : 'pending_review';
  const parsedOffset = Number(searchParams.get('offset') ?? 0);
  const offset = Number.isSafeInteger(parsedOffset) && parsedOffset >= 0 ? parsedOffset : 0;
  const setFilters = (nextState: typeof state, nextOffset: number) => {
    setSearchParams({ state: nextState, offset: String(nextOffset) }, { replace: true });
  };
  const query = useQuery({
    queryKey: ['admin-reader-deletion-inbox', state, offset],
    queryFn: ({ signal }) => adminReaderDeletionInbox({ state, limit: pageSize, offset }, signal),
    retry: false,
    staleTime: 0,
    refetchOnMount: 'always',
  });

  return (
    <section className="space-y-4 py-4" aria-labelledby="deletion-inbox-title">
      <h1 id="deletion-inbox-title" className="text-2xl font-bold tracking-tight">
        Solicitudes de eliminación
      </h1>
      {readerErasureCompleted ? <p role="status">El Reader se eliminó definitivamente.</p> : null}
      <div className="flex flex-wrap gap-2" aria-label="Estado de solicitudes">
        <Button
          variant={state === 'pending_review' ? 'default' : 'outline'}
          aria-pressed={state === 'pending_review'}
          onClick={() => {
            setFilters('pending_review', 0);
          }}
        >
          Pendientes
        </Button>
        <Button
          variant={state === 'approved' ? 'default' : 'outline'}
          aria-pressed={state === 'approved'}
          onClick={() => {
            setFilters('approved', 0);
          }}
        >
          Aprobadas
        </Button>
      </div>
      {query.isPending ? <p role="status">Cargando solicitudes…</p> : null}
      {query.error !== null ? (
        <div role="alert">
          <p>
            {query.error instanceof ApiError && query.error.status === 403
              ? 'Acceso denegado.'
              : 'No pudimos cargar las solicitudes. Tu sesión se conserva.'}
          </p>
          <Button
            onClick={() => {
              void query.refetch();
            }}
          >
            Reintentar
          </Button>
        </div>
      ) : null}
      {query.data !== undefined ? (
        <>
          <p role="status">
            {state === 'pending_review'
              ? `${String(query.data.pendingCount)} solicitudes pendientes de revisión`
              : `${String(query.data.total)} solicitudes aprobadas`}
          </p>
          {query.data.items.length === 0 ? (
            <p role="status">
              {state === 'pending_review'
                ? 'No hay solicitudes pendientes de revisión.'
                : 'No hay solicitudes aprobadas.'}
            </p>
          ) : (
            <ul className="divide-y rounded-md border">
              {query.data.items.map((item) => (
                <li
                  key={item.requestId}
                  className="flex flex-wrap items-center justify-between gap-3 p-4"
                >
                  <div>
                    <p className="font-medium">{item.email}</p>
                    <p className="text-sm text-muted-foreground">
                      {new Intl.DateTimeFormat('es', {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      }).format(new Date(item.createdAt))}
                    </p>
                    <p className="text-sm">
                      {state === 'approved'
                        ? 'Aprobada · cuenta no eliminada'
                        : 'Pendiente de revisión'}
                    </p>
                  </div>
                  <Link
                    className={buttonVariants({ variant: 'outline' })}
                    to={reviewPath(item.userId, state, offset)}
                    state={{ fromDeletionInbox: true }}
                  >
                    Revisar solicitud
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <div className="flex items-center justify-between">
            <Button
              variant="outline"
              disabled={offset === 0}
              onClick={() => {
                setFilters(state, Math.max(0, offset - pageSize));
              }}
            >
              Anteriores
            </Button>
            <span>
              {query.data.total === 0 ? 0 : offset + 1}–
              {Math.min(offset + pageSize, query.data.total)} de {query.data.total}
            </span>
            <Button
              variant="outline"
              disabled={offset + pageSize >= query.data.total}
              onClick={() => {
                setFilters(state, offset + pageSize);
              }}
            >
              Siguientes
            </Button>
          </div>
        </>
      ) : null}
    </section>
  );
}
