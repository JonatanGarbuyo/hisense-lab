import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { adminReaderDeletionInbox, ApiError } from './api.js';
import { Button, buttonVariants } from './kit/components/ui/button.js';

const pageSize = 10;

export function DeletionRequestInbox() {
  const [state, setState] = useState<'pending_review' | 'approved'>('pending_review');
  const [offset, setOffset] = useState(0);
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
      <div className="flex flex-wrap gap-2" aria-label="Estado de solicitudes">
        <Button
          variant={state === 'pending_review' ? 'default' : 'outline'}
          onClick={() => {
            setState('pending_review');
            setOffset(0);
          }}
        >
          Pendientes
        </Button>
        <Button
          variant={state === 'approved' ? 'default' : 'outline'}
          onClick={() => {
            setState('approved');
            setOffset(0);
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
                    to={`/users/${encodeURIComponent(item.userId)}`}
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
                setOffset(Math.max(0, offset - pageSize));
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
                setOffset(offset + pageSize);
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
