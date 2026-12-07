# BOT WTS — Micro-App SaaS Multi-Tenant (`tuappideal.store`)

**BOT WTS** es una micro-app SaaS multi-tenant para gestión de clientes, agenda de citas, potenciales Kanban, bandeja compartida de WhatsApp y asistente de IA con OpenRouter, diseñada para desplegarse **100 % en Vercel + Supabase PostgreSQL + WhatsApp Cloud API oficial de Meta**.

---

## Arquitectura

- **Frontend y Backend**: Next.js 15 (App Router, TypeScript, Tailwind CSS, shadcn/ui) — 100 % serverless-ready en **Vercel** (sin sockets persistentes ni archivos locales).
- **Base de datos**: **Supabase PostgreSQL** con Prisma ORM (`DATABASE_URL` con PgBouncer + `DIRECT_URL` para migraciones). Aislamiento estricto por `workspaceId`.
- **WhatsApp oficial**: **Meta Cloud API (Graph API v21.0)** con webhook `GET/POST /api/webhooks/whatsapp`, validación de firma HMAC-SHA256 (`X-Hub-Signature-256`) y deduplicación por `wamid`.
- **IA**: Cuenta única de **OpenRouter** con descuento atómico de cuota mensual por negocio (`monthlyAiUsed < monthlyAiLimit`), modelo por defecto `google/gemini-2.5-flash-lite` y 7 herramientas adaptadas al rubro (`WORKSHOP`, `CLINIC`, `GENERAL`).
- **Recordatorios automáticos**: Vercel Cron (`vercel.json`) ejecutando `/api/cron/reminders` cada mañana.

---

## Pasos para ponerlo en marcha (Vercel + Supabase + Meta)

### 1. Crear base de datos en Supabase
1. Crea un proyecto gratuito en [supabase.com](https://supabase.com).
2. Ve a **Project Settings → Database → Connection String** y copia:
   - **Transaction Pooler (puerto 6543)** → úsalo como `DATABASE_URL` (asegúrate de incluir `?pgbouncer=true`).
   - **Direct connection (puerto 5432)** → úsalo como `DIRECT_URL`.

### 2. Configurar variables de entorno
Copia `.env.example` a `.env` (o configúralas en **Vercel → Project Settings → Environment Variables**):

| Variable | Descripción |
| :--- | :--- |
| `DATABASE_URL` | URL Transaction Pooler de Supabase (puerto 6543, `?pgbouncer=true`) |
| `DIRECT_URL` | URL directa de Supabase (puerto 5432) |
| `AUTH_SECRET` | Secreto aleatorio de mínimo 32 caracteres para firmar cookies JWT |
| `ADMIN_EMAIL` | Correo del `SUPER_ADMIN` global de la plataforma |
| `ADMIN_PASSWORD` | Contraseña del `SUPER_ADMIN` global |
| `OPENROUTER_API_KEY` | Tu clave única de OpenRouter (nunca se expone al navegador) |
| `META_WEBHOOK_VERIFY_TOKEN` | Token secreto que pegarás en Meta Developers al verificar el webhook |
| `META_APP_SECRET` | App Secret de tu app en Meta Developers (valida la firma de los webhooks) |
| `CRON_SECRET` | Secreto para proteger `/api/cron/reminders` en Vercel Cron |
| `APP_URL` | URL pública desplegada (ej. `https://bot.tuappideal.store`) |

### 3. Sincronizar esquema y crear el Super-Admin
```bash
npm install
npx prisma db push
npm run db:seed
```
Esto crea las tablas limpias en Supabase (0 datos ficticios) y únicamente tu cuenta `SUPER_ADMIN`.

### 4. Desplegar en Vercel y conectar dominio `tuappideal.store`
1. Sube el repositorio a GitHub e impórtalo en **Vercel**.
2. Añade las variables de entorno del paso 2.
3. En **Vercel → Domains**, añade tu subdominio (ej. `bot.tuappideal.store`) y crea el registro `CNAME` apuntando a `cname.vercel-dns.com` en el DNS de `tuappideal.store`.
4. Enlaza el botón de registro desde `tuappideal.store` hacia `https://bot.tuappideal.store/registro`.

### 5. Conectar WhatsApp Cloud API (para cada negocio)
1. El cliente entra en `https://bot.tuappideal.store/registro` y completa el **Onboarding de 3 pasos**.
2. En el **Paso 3** (o desde **Asistente de IA → WhatsApp**), copia la **URL del Webhook** y el **Verify Token** en su app de Meta for Developers (*WhatsApp → Configuración → Webhook*, suscribiéndose al campo `messages`).
3. Pega su **Phone Number ID** y su **Access Token permanente** y pulsa **Verificar y Conectar**.

---

## Pruebas automatizadas y build
```bash
npm test         # Suite de pruebas unitarias y de seguridad multi-tenant (Vitest)
npm run build    # Prisma generate + Next.js production build
```
