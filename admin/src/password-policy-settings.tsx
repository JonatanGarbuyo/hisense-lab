import { useQuery } from '@tanstack/react-query';
import { Alert, AlertDescription, AlertTitle } from './kit/components/ui/alert.js';
import { Button } from './kit/components/ui/button.js';
import { Card, CardContent, CardHeader, CardTitle } from './kit/components/ui/card.js';
import { adminEffectivePasswordPolicy } from './api.js';

const rules = [
  ['minLength', 'Longitud mínima'],
  ['maxLength', 'Longitud máxima'],
  ['minUppercase', 'Mayúsculas mínimas'],
  ['minLowercase', 'Minúsculas mínimas'],
  ['minDigits', 'Dígitos mínimos'],
  ['minSymbols', 'Símbolos mínimos'],
] as const;

export function PasswordPolicySettings() {
  const query = useQuery({
    queryKey: ['admin', 'settings', 'password-policy'],
    queryFn: ({ signal }) => adminEffectivePasswordPolicy(signal),
    retry: false,
  });

  return (
    <main
      className="mx-auto w-full min-w-0 max-w-4xl space-y-6 overflow-x-clip p-4 sm:p-6"
      aria-labelledby="password-policy-title"
    >
      <header>
        <p className="text-sm text-muted-foreground">Configuración</p>
        <h1 id="password-policy-title" className="text-2xl font-semibold">
          Política de contraseñas
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Estas reglas se aplican sólo al crear o reemplazar contraseñas. No se vuelven a comprobar
          al iniciar sesión.
        </p>
      </header>

      {query.isPending && <p role="status">Cargando política…</p>}
      {query.isError && (
        <Alert role="alert" variant="destructive">
          <AlertTitle>No pudimos consultar la política</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
            <span>No se muestra una política alternativa. Vuelve a intentarlo.</span>
            <Button type="button" variant="outline" onClick={() => void query.refetch()}>
              Reintentar
            </Button>
          </AlertDescription>
        </Alert>
      )}
      {query.data && !query.isError && (
        <Card>
          <CardHeader>
            <CardTitle>Reglas vigentes</CardTitle>
            <p className="text-sm text-muted-foreground">
              Origen:{' '}
              {query.data.source === 'database'
                ? 'Política guardada en D1'
                : 'Configuración del despliegue'}
            </p>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2">
              {rules.map(([key, label]) => (
                <div key={key} className="flex items-baseline justify-between gap-4 border-b pb-2">
                  <dt className="text-sm text-muted-foreground">{label}</dt>
                  <dd className="font-medium tabular-nums">{query.data.policy[key]}</dd>
                </div>
              ))}
            </dl>
          </CardContent>
        </Card>
      )}
    </main>
  );
}
