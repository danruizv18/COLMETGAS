# COLMETGAS INGENIERÍA SAS — Sistema de gestión

Next.js 16 + Supabase. Mantenimiento de tanques GLP, redes de gas, recipientes a presión y estructura metálica.

## Los cuatro portales

| Rol | Entra a | Qué hace |
|---|---|---|
| **Administrador** | `/admin` | Clientes, activos, órdenes, materiales, personal, calendario, usuarios y roles |
| **Ingeniero** | `/engineer` (+ módulos de `/admin`) | Inspecciones vencidas/próximas, órdenes en ejecución, activos, trazabilidad |
| **Técnico** | `/staff` | Sus órdenes asignadas, sus documentos y paz y salvo |
| **Cliente** | `/portal` | Solo consulta (espectador): sus órdenes, activos y PDFs |

El enrutamiento por rol está en `src/proxy.ts` y `src/lib/auth/roles.ts`. Cada acción del servidor valida el rol
con `requireRole()`.

## Cómo se enlaza todo

Cliente → Activos → Inspecciones (con quién las hizo) → Órdenes de trabajo (con técnicos asignados) →
Consumo de materiales por lote (trazabilidad) → PDFs/recibos. El personal (`profiles` + `employee_records`)
se vincula a activos (técnico asignado), inspecciones, órdenes y consumos.

## Altas

- **Cliente nuevo:** se crea su acceso de solo consulta y recibe correo con contraseña temporal.
- **Personal nuevo:** se toman todos los datos; el correo debe ser real (es el usuario y recibe la bienvenida con
  contraseña temporal). Si el correo no se puede enviar, el alta se deshace.
- En ambos casos el sistema obliga a cambiar la contraseña en el primer ingreso.

## Base de datos (Supabase)

1. **Proyecto con datos (ya en uso):** en *SQL Editor* ejecuta solo `supabase/migrations/016_schema_sync.sql`.
   Es idempotente y no borra nada. (Si aún no tienes aplicadas 010–015, ejecútalas antes, en orden.)
2. **Proyecto nuevo:** ejecuta `001` … `016` en orden y luego `supabase/seed.sql` si quieres datos de ejemplo.
3. **Primer administrador:** regístralo en *Authentication → Users* y ejecuta:
   ```sql
   update profiles set role = 'admin'
   where id = (select id from auth.users where email = 'TU_CORREO');
   ```
4. *Authentication → URL Configuration:* en **Site URL** pon la URL de producción.

## Variables de entorno

Ver `.env.example`. En Vercel se cargan en *Settings → Environment Variables* (las cuatro de Supabase/URL y las
dos de Gmail).

## Publicar en Vercel

1. Sube el código a GitHub (sin `.env.local`; ya está en `.gitignore`).
2. En vercel.com → *Add New Project* → importa el repositorio (detecta Next.js solo).
3. Carga las variables de entorno y pulsa *Deploy*.
4. Copia la URL resultante en `NEXT_PUBLIC_SITE_URL` (Vercel) y en *Site URL* (Supabase), y redespliega.

**Límite:** Vercel acepta cuerpos de hasta ~4,5 MB por solicitud, por eso los archivos subidos (fotos, PDFs)
deben pesar menos de 4 MB.

## Desarrollo

```bash
npm install
cp .env.example .env.local   # y completa los valores
npm run dev                   # http://localhost:3000
npm run lint && npx tsc --noEmit && npm test
```
