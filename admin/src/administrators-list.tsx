import { useListContext } from 'ra-core';
import type { ComponentProps, ReactElement } from 'react';
import { Link, useLocation } from 'react-router';
import type { AdminAdministrator } from './generated/contracts.js';
import { ApiError } from './api.js';
import { DataTable } from './kit/components/admin/data-table.js';
import { List } from './kit/components/admin/list.js';
import { ListPagination } from './kit/components/admin/list-pagination.js';
import { SearchInput } from './kit/components/admin/search-input.js';
import { Button, buttonVariants } from './kit/components/ui/button.js';

const perPage = 10;

function EmailSearchInput(props: ComponentProps<typeof SearchInput>) {
  return (
    <label className="flex flex-col gap-1">
      <span>Buscar por correo electrónico</span>
      <SearchInput {...props} aria-label="Buscar por correo electrónico" />
    </label>
  );
}

const filters: ReactElement[] = [
  <EmailSearchInput key="email" source="email" alwaysOn maxLength={254} />,
];

function AdministratorsListContent() {
  const { data, total, error, isPending, isFetching, refetch } =
    useListContext<AdminAdministrator>();
  const location = useLocation();
  if (isPending || isFetching) return <p role="status">Cargando administradores…</p>;
  if (error !== null) {
    return (
      <div role="alert" className="space-y-3">
        <p>
          {error instanceof ApiError && error.status === 403
            ? 'Acceso denegado'
            : 'No pudimos cargar los administradores. Tu sesión se conserva.'}
        </p>
        <Button onClick={() => void refetch()}>Reintentar</Button>
      </div>
    );
  }
  if (data.length === 0) {
    return (
      <div role="status" className="py-16 text-center">
        <h2 className="text-xl font-semibold">Sin resultados</h2>
        <p className="text-muted-foreground">
          No hay administradores que coincidan con esta búsqueda.
        </p>
      </div>
    );
  }
  return (
    <>
      <p role="status" className="mb-2">
        {total} {total === 1 ? 'administrador' : 'administradores'} en total
      </p>
      <DataTable<AdminAdministrator>
        bulkActionButtons={false}
        rowClick={false}
        tableLabel="Listado de administradores"
      >
        <DataTable.Col source="email" label="Correo electrónico" />
        <DataTable.Col
          label="Verificación"
          render={(record) => (record.emailVerified ? 'Correo verificado' : 'Correo sin verificar')}
        />
        <DataTable.Col<AdminAdministrator>
          label="Acceso"
          render={(record) => (record.access.state === 'active' ? 'Activo' : 'Deshabilitado')}
        />
        <DataTable.Col
          label="Acciones"
          render={(record) => (
            <Link
              className={buttonVariants({ variant: 'outline' })}
              to={`/administrators/${encodeURIComponent(record.id)}`}
              state={{ fromList: location.search }}
            >
              Ver detalle
            </Link>
          )}
        />
      </DataTable>
    </>
  );
}

export function AdministratorsList() {
  return (
    <List
      title="Administradores"
      perPage={perPage}
      sort={{ field: 'email', order: 'ASC' }}
      filters={filters}
      actions={false}
      pagination={<ListPagination rowsPerPageOptions={[perPage]} />}
      queryOptions={{ retry: false, staleTime: 0 }}
    >
      <AdministratorsListContent />
    </List>
  );
}
