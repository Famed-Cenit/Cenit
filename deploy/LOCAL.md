# Instalar y ejecutar Cenit localmente

Esta guía permite preparar una base de demostración, trabajar en desarrollo y ejecutar la aplicación compilada con OCR. Los comandos se ejecutan desde la raíz del repositorio. Docker Desktop se utiliza en macOS; en Windows puede utilizarse Podman con un proveedor Compose compatible.

La base local conserva sus datos en un volumen. Las preparaciones que siguen son para datos ficticios de demostración, no para una base real. Las [pruebas automatizadas](../Docs/PRUEBAS-Y-ACEPTACION.md) usan bases descartables separadas.

## Atajo: levantar desarrollo local

Desde la raíz del repo, comprobar las versiones de Node y npm indicadas en `.node-version` y `package.json`. En una instalación nueva, ejecutar `python3 deploy/scripts/setup-local.py`, completar las tres `CENIT_DEMO_*_PASSWORD` en el `.env` privado y ejecutar `npm ci` una vez. Estos pasos conservan los secretos existentes.

Iniciar o reutilizar PostgreSQL local con `docker compose up -d db`, y luego ejecutar `npm run dev`. El supervisor comprueba que conecta a `cenit_demo` por loopback con el rol `cenit_app`, prepara/verifica las tres cuentas ficticias y abre el API en `3000` y Vite en `5173`. No aplica migraciones ni carga catálogo o compras de ejemplo. Si informa que faltan migraciones, confirmar que se trata de la base local de demostración y seguir [Preparar PostgreSQL](#preparar-postgresql-y-las-cuentas) con el rol migrador antes de volver a iniciar.

Abrir [http://127.0.0.1:5173/login](http://127.0.0.1:5173/login) y usar las cuentas ficticias guardadas localmente. `Ctrl+C` cierra API y web; PostgreSQL queda iniciado y conserva su volumen. La demo compilada de `8081`, si está activa, es independiente.

En Windows, el reinicio automático del API observa `apps/api/src` y los contratos compilados; excluye las dependencias para evitar reinicios por eventos de sincronización de OneDrive. Tras instalar o cambiar dependencias, detener y volver a ejecutar `npm run dev`.

La copia automática a Google Sheets es opcional y viene apagada. Para revisar ese flujo hacen falta una planilla dedicada de pruebas, su ID y la credencial privada de la cuenta de servicio; seguir [Conectar una planilla de pruebas](#conectar-una-planilla-de-pruebas). Crear un registro ficticio desde Cenit y esperar el estado «Sincronizado»; los cambios de Sheets no se importan a Cenit.

## Herramientas y configuración

Comprobar Node/npm fijados por `.node-version` y `package.json`, Python 3 y el motor de contenedores. El proveedor Compose debe admitir perfiles, secretos de archivo y dependencias por salud/finalización.

```sh
node --version
npm --version
python3 --version
docker info
python3 deploy/scripts/setup-local.py
npm ci
```

En Windows, usar `python` o `py -3` según la instalación y `podman compose` en los comandos Compose de esta guía. Podman Desktop debe tener su máquina/proveedor configurados. Para seleccionar un proveedor distinto, usar `PODMAN_COMPOSE_PROVIDER` sólo con la ruta real de esa instalación; no es necesario cambiar el motor ni otros proyectos.

El preparador crea `.env` si falta y secretos en `.local/secrets`, conservando los existentes. Completar las tres variables privadas `CENIT_DEMO_*_PASSWORD` de `.env` con las claves acordadas para las cuentas ficticias, de 12–128 caracteres. No publicar `.env`, archivos de cuentas o URLs de conexión.

| Archivo privado | Uso |
| --- | --- |
| `.local/secrets/postgres-password` | Preparación administrativa de PostgreSQL local |
| `.local/secrets/app-local-url` | Conexión del API ejecutado en el host, con rol `cenit_app` |
| `.local/secrets/migrator-local-url` | Migración y preparación explícita desde el host |
| `.local/secrets/app-url`, `migrator-url` | Conexiones usadas por los contenedores |
| `.local/secrets/auth-demo.json` | Cuentas originales y credenciales ficticias |
| `.local/secrets/academic-demo-accounts.json` | Dos cuentas adicionales de estudiantes ficticios |
| `.local/secrets/capture-receipt-key` | Clave de firma de procedencia de capturas |

PostgreSQL local se publica sólo en loopback, por defecto `55432`; HTTP compilado, en `8081`. Cambiar `CENIT_DB_PORT`/`CENIT_HTTP_PORT` en `.env` antes de preparar si hay conflictos. Un archivo de contraseña nuevo no cambia la contraseña de una base ya existente.

## Configuración del runtime y puertos

`.env.example` corresponde al Compose/supervisor **local**, no a Azure. `setup-local.py` genera archivos privados; `npm run dev` lee `.env` y configura sus procesos hijos. Un `npm start` ejecutado en otra terminal sólo recibe las variables de esa terminal. Compose usa `.env` para interpolar su YAML y transmite únicamente las variables declaradas en `environment`/`secrets`; no exporta todo el archivo al API.

| Variable | Uso y ejemplo sin secretos |
| --- | --- |
| `NODE_ENV` | `production` sirve `apps/web/dist`; desarrollo usa Vite. El build faltante impide el arranque de producción |
| `APP_ENV` | `demo` en contenedores de demostración, `development` con el supervisor y `test` en QA. No cambia la duración de la sesión |
| `HOST`, `PORT` | API: `127.0.0.1` y `3000` en el host; `0.0.0.0` y `3000` dentro del contenedor |
| `DATABASE_URL_FILE` | Archivo con conexión privada PostgreSQL. Host: `.local/secrets/app-local-url`; contenedor: `/run/secrets/app-url`. El migrador utiliza su archivo independiente |
| `DATABASE_URL` | Alternativa directa para herramientas/QA; `DATABASE_URL_FILE` tiene prioridad. No escribir la URL real en ejemplos, historial de comandos o Git |
| `AUTH_ALLOWED_ORIGINS` | Lista separada por comas, sin rutas ni comodines. El supervisor admite `127.0.0.1` y `localhost` con HTTP en `5173` y `3000`; un `npm start` directo requiere configurar el origen exacto elegido |
| `AUTH_COOKIE_SECURE` | `true` por defecto y en HTTPS Azure. `false` sólo para HTTP explícito de demo/desarrollo/test; requiere `APP_ENV` compatible |
| `AUTH_GOOGLE_ENABLED`, `AUTH_GOOGLE_CLIENT_ID` | Google opcional; requiere `true` y un ID web terminado en `.apps.googleusercontent.com`. Ausencia/configuración inválida lo deshabilita y conserva el login local. El ID es público y no se usa un client secret para validar ID tokens |
| `OCR_URL` | Base HTTP privada del procesador: `http://127.0.0.1:8090` desde el host o `http://ocr:8090` dentro de la red Compose |
| `CAPTURE_RECEIPT_KEY_FILE` | Archivo privado de al menos 32 bytes para HMAC de procedencia. Sin él o sin procesador configurado, extraer devuelve 503; login/compras siguen siendo independientes |
| `CENIT_API_PROXY` | Destino de `/api` en Vite; el supervisor fija `http://127.0.0.1:3000` |
| `COMPOSE_PROJECT_NAME`, `CENIT_DB_PORT`, `CENIT_HTTP_PORT` | Identidad/puertos de la demo local. Defaults de `.env.example`: `cenit-local`, `55432`, `8081` |
| `CENIT_NGINX_CONFIG` | `./deploy/nginx/bootstrap.conf` para preparación, `./deploy/nginx/cenit.conf` tras readiness de la aplicación |
| `CENIT_TRUSTED_PROXY_IP` | IP exacta del proxy inmediato que Cenit puede confiar para derivar la IP del cliente; no aceptar una dirección enviada por el cliente |
| `CENIT_DEMO_*_PASSWORD` | Las tres claves ficticias se completan sólo en `.env` privado o en la terminal de preparación. No son variables de arranque del runtime compilado ni de CD |

No regenerar una clave de procedencia o contraseña para resolver indisponibilidad. Cambiar la clave invalida recibos anteriores; cambiar un archivo de contraseña no rota la credencial de PostgreSQL.

| Modo | Entrada web | API y servicios |
| --- | --- | --- |
| Desarrollo local | `http://127.0.0.1:5173` | Vite hace proxy al API en `3000`; PostgreSQL en loopback `55432`; OCR optativo en loopback `8090` |
| Demo local compilada | `http://127.0.0.1:8081` | Nginx hacia `app:3000`; no necesita Vite. API sin puerto externo propio |
| Azure staging | `https://develop.cenit.dpdns.org` | Caddy hacia loopback `8082`; red/BD/secretos propios |
| Azure producción demo | `https://cenit.dpdns.org` | Caddy hacia loopback `8081`; red/BD/secretos propios |

Los puertos coincidentes pertenecen a máquinas o interfaces diferentes. La VM anterior compartida usa Cenit en `8081`; su `8080` corresponde a Jenkins y no debe modificarse.

## Acceso Google opcional

El acceso con Google y su vinculación están disponibles para cuentas Cenit existentes y autorizadas explícitamente cuando `GET /api/v1/auth/google` confirma que el proveedor está habilitado. Con Google apagado, el login muestra el botón deshabilitado y permite entrar con correo y contraseña. Los [contratos y el recorrido](../Docs/ARQUITECTURA.md#acceso-opcional-con-google) describen la verificación del servidor.

1. Aplicar las migraciones con el procedimiento habitual y rol migrador, separado del runtime. No se crean autorizaciones ni identidades automáticamente.
2. Crear un cliente OAuth de tipo **Aplicación web** en Google Auth Platform y completar su pantalla de consentimiento. Registrar los orígenes JavaScript exactos usados para probar, por ejemplo `http://localhost:5173` y `http://localhost` en desarrollo, o el origen HTTPS de staging. Configurar el mismo origen en `AUTH_ALLOWED_ORIGINS`, además de `AUTH_GOOGLE_ENABLED=true` y `AUTH_GOOGLE_CLIENT_ID` en el entorno del API. Reiniciar el API. El supervisor local y Compose transmiten estas dos variables. Azure requiere configuración explícita de su operador. El API necesita salida HTTPS a los certificados de Google y reloj correcto. Seguir la [configuración oficial](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid), incluyendo usuarios de prueba cuando corresponda al estado del cliente. El recorrido usa callback en ventana emergente.
3. Preparar un archivo JSON privado bajo `.local/secrets`, con un array de `{ "accountId": "<UUID de cuenta existente>", "googleEmail": "<correo Google exacto autorizado>" }`. No versionar el archivo. El correo Google puede ser distinto del correo local y debe pertenecer a un dominio permitido o una excepción local explícita. Esta es una alternativa operativa para cuentas existentes; las altas habituales se realizan desde Usuarios.
4. Configurar `DATABASE_URL_FILE` con la conexión privada de operación que permita actualizar autorizaciones y sesiones. Ejecutar explícitamente desde el repositorio:

```sh
npm run auth:google-authorizations -- authorize .local/secrets/google-authorizations.json
```

En la imagen compilada, el equivalente es `node operations/db/seeds/google-authorizations.js authorize /run/secrets/google-authorizations.json`, montando archivos privados de conexión y autorizaciones en sólo lectura en un contenedor de operación. El archivo debe ser regular, sin enlaces simbólicos, y de hasta 256 KiB. Los controles de archivo y acción recuperan el aporte de Ignacio en `15a1e36` (SCRUM-124), adaptado al contrato de correo Google exacto. Un lote inválido revierte completo. Repetir el mismo lote es idempotente; una autorización distinta requiere revisión explícita.

Para retirar el permiso, ejecutar el mismo comando con `revoke` en lugar de `authorize`. Invalida todas las sesiones existentes, conserva el correo autorizado y el sub asociado, y mantiene cuentas, roles y contraseñas. Las cuentas con contraseña pueden volver a entrar localmente. No elimina la asociación para reasignarla a otra persona.

El primer ingreso ya no requiere una sesión local previa. Desde el login, GIS obtiene el desafío `login` y entrega la credencial a `POST /api/v1/auth/google/login`. El servidor vincula y crea sesión sólo para cuentas activas con autorización exacta. La opción `link` del perfil permanece disponible, pero no es un requisito. Las escrituras usan JSON, cookies y Origin autorizado; tras un error se solicita otro desafío.

Para comprobarlo en pantalla, autorizar una cuenta, cerrar cualquier sesión y pulsar **Iniciar sesión con Google** sin haberla vinculado antes. Verificar identidad, rol y foto; cerrar sesión y repetir el ingreso. Probar también correo no autorizado, conflicto, cancelación y vencimiento. Los dominios permitidos son `ucn.cl`, `ce.ucn.cl` y `alumnos.ucn.cl`; el dominio no reemplaza la autorización individual.

Para correos personales de prueba, configurar en el `.env` privado `AUTH_GOOGLE_LOCAL_EMAILS` con correos exactos separados por coma y reiniciar `npm run dev`. Sólo se admite con APP_ENV de desarrollo/test/demo, todos los orígenes en loopback y NODE_ENV distinto de producción. Una configuración de excepciones fuera de esas condiciones impide el arranque. Para el staging desplegado se usa su [configuración privada de acceso Google](azure/README.md#habilitar-google-en-un-entorno).

### Administrador inicial y gestión de usuarios

Después de aplicar la migración habitual, el operador puede designar explícitamente la primera cuenta administradora. Debe elegir un UUID de cuenta existente, activa, no estudiantil y con contraseña local, y configurar `DATABASE_URL_FILE` para la base que ha verificado antes de ejecutar:

```sh
npm run auth:bootstrap-administrator -- --account-id UUID
```

No es una semilla ni forma parte del despliegue automático. Conserva contraseña, cierra las sesiones anteriores y no promueve una segunda cuenta si ya existe un administrador activo. En la imagen compilada, el equivalente es `node operations/db/seeds/bootstrap-administrator.js --account-id UUID`, con la conexión privada de operación montada como archivo. El comando es repetible para la misma cuenta administradora.

Volver a iniciar sesión y abrir **Administrar › Cuentas**. Crear cuentas con nombre, correo exacto y rol; no se entrega contraseña nueva. El panel permite editar, activar/desactivar y habilitar/retirar Google, conservando el correo y vínculo previos. Las altas de estudiantes desde el dump permanecen pendientes. Retirar Google, desactivar o cambiar rol desde el panel cierra todas las sesiones de la cuenta afectada. La cuenta administrativa de demo original es distinta del administrador del sistema; no se promueve automáticamente. Si el operador la promueve explícitamente, la preparación local conserva el rol revisado, igual que los cambios de nombre o estado administrados en el panel; no los restablece al reiniciar.


Consultar `GET /api/v1/auth/session` comprueba la sesión emitida. Un error `GOOGLE_DISABLED` permite usar el login local; `GOOGLE_UNAVAILABLE` permite reintentar con un desafío nuevo. No pegar credenciales, JWT ni cookies en tickets o logs. Las pruebas automatizadas verifican tokens firmados con claves ficticias, PostgreSQL descartable y estados de interfaz con dobles del proveedor. La comprobación con un cliente Google real debe registrarse por separado. Si se añade CSP en el proxy, permitir las rutas GIS indicadas en la documentación oficial. Revisar también COOP para permitir la ventana emergente.

## Preparar PostgreSQL y las cuentas

Iniciar la base y comprobar que está saludable:

```sh
docker compose up -d db
docker compose ps
```

Aplicar las migraciones mediante el rol separado:

```sh
DATABASE_URL_FILE=.local/secrets/migrator-local-url npm run db:migrate
```

Preparar las tres cuentas ficticias, cargando las variables privadas de `.env` en esa terminal:

```sh
(
  set -a
  . ./.env
  set +a
  APP_ENV=demo DATABASE_URL_FILE=.local/secrets/migrator-local-url npm run auth:prepare-demo
)
```

En PowerShell, configurar las variables privadas de contraseña en la terminal y establecer `APP_ENV`/`DATABASE_URL_FILE` antes del comando. Para migrar, basta la conexión del migrador:

```powershell
$env:DATABASE_URL_FILE = (Resolve-Path '.local/secrets/migrator-local-url').Path
npm run db:migrate
$env:APP_ENV = 'demo'
npm run auth:prepare-demo
Remove-Item Env:APP_ENV
Remove-Item Env:DATABASE_URL_FILE
```

La preparación conserva cuentas compatibles y no rota sus claves; una discrepancia detiene la operación. Las credenciales se consultan localmente en el archivo privado generado.

Para disponer de la malla y tres historiales ficticios:

El [recorrido de revisión académica](../Docs/PRUEBAS-Y-ACEPTACION.md#preparar-la-revisión-académica--scrum-112) indica qué comprobar y registrar después de esta preparación.

```sh
APP_ENV=demo DATABASE_URL_FILE=.local/secrets/migrator-local-url npm run academic:prepare-demo
```

El catálogo de trabajo es `diagrama-r2`, basado en la imagen y el cotejo del equipo, sin año oficial confirmado. `npm run catalog:check` verifica sus fuentes antes de cargarlo. Si ya hay historiales adscritos a `2027-r1`, la preparación rechaza trasladarlos: para consultar la malla vigente, usar la carga explícita `APP_ENV=demo DATABASE_URL_FILE=.local/secrets/migrator-local-url npm run catalog:load`. Esta operación no altera historiales; los de otra versión no se muestran sobre la malla. No ejecutar sobre una base ajena a la demo local. El PDF retirado sólo es referencia histórica del catálogo anterior.

El comando publica el catálogo de trabajo, conserva las tres cuentas originales y crea sólo dos estudiantes adicionales únicos. Repetirlo conserva identidades e intentos. Si una demo antigua tiene los RUT ficticios anteriores, la opción explícita `--normalize-ruts` corrige únicamente los valores anteriores esperados; no es una operación pública de edición de perfiles.

Las compras de ejemplo son opcionales:

```sh
APP_ENV=demo DATABASE_URL_FILE=.local/secrets/migrator-local-url npm run purchases:prepare-demo
```

Prepara 74 compras ficticias editables, distribuidas por los meses de 2024 y 2025 y de enero a octubre de 2026. Toman las categorías de compra de la planilla de referencia; folios y montos son inventados, y los nombres, RUT, estados de pago y códigos institucionales no validados quedan fuera o vacíos. La carga crea registros de ingreso manual, no ejemplos de contrato, por eso se pueden corregir desde el detalle. Sus fechas de incorporación se distribuyen de forma repetible en los últimos 30 días para que el gráfico de actividad del Inicio muestre movimiento.

Los bienes ficticios (inventario, entregas, préstamos y responsables inventados) se preparan con `APP_ENV=demo DATABASE_URL_FILE=.local/secrets/migrator-local-url npm run assets:prepare-demo`, después de aplicar las migraciones. Si ya están cargados, no modifica nada.

Si las compras ficticias ya están cargadas, se pueden distribuir únicamente sus fechas de incorporación con `APP_ENV=demo DATABASE_URL_FILE=.local/secrets/migrator-local-url npm run purchases:prepare-demo -- --spread-activity-only`. La opción sólo actualiza `created_at` de las operaciones reservadas a esta semilla en `cenit_demo` local; no crea ni reemplaza compras ni modifica su contenido.

En la primera ejecución, la carga reemplaza sólo los ejemplos antiguos que coincidan con sus operaciones fijas y la cuenta administrativa de demo. Conserva cualquier otra compra; una diferencia inesperada en esos registros detiene la preparación. Repetir conserva contenido y revisión, y puede volver a crear un registro de la semilla que se haya eliminado. Estos comandos están limitados a la demo local y no forman parte de CD.

## Piloto académico con datos autorizados

Los datos reales autorizados se cargan únicamente en `cenit_academic_pilot`, separada de `cenit_demo`, con PostgreSQL persistente. Las conexiones privadas del piloto están en `.local/academic/pilot/migration-url` y `runtime-url`, con usuarios distintos para migrar y ejecutar. No añadir estos archivos ni el respaldo a Git. No usar `npm run dev` para este piloto: prepara cuentas ficticias y está dirigido a la demo.

### Repetir la carga en otro equipo

Se utiliza **el mismo respaldo original**, no un dump nuevo de la base de Víctor. El PR entrega el código y estas instrucciones; no contiene estudiantes ni ejecuta la importación al integrar o desplegar. Obtener el respaldo por el medio privado autorizado y trabajar desde la raíz del repositorio con la versión integrada que contiene `academic:import-pilot` y `academic:review-pilot`.

Las carpetas `.local/academic/argos/original/` y `.local/academic/argos/extracted/` se conservan en Git mediante archivos `.gitkeep` vacíos. Sólo esos dos marcadores están permitidos: los respaldos y el resto de `.local/` siguen ignorados. El extractor conserva además su comprobación y creación automática por si se eliminan las carpetas.

Requisitos previos: versiones de Node/npm fijadas en `package.json`, dependencias instaladas con `npm ci`, Python 3 y PostgreSQL operativo. Antes de cargar, el operador debe preparar una base `cenit_academic_pilot` vacía de estudiantes, un esquema `cenit` propiedad de su rol migrador y un rol runtime separado. El runtime necesita conexión, uso del esquema y permisos de aplicación sobre las tablas; las migraciones se ejecutan sólo con el migrador. Los archivos privados de conexión contienen las URL PostgreSQL propias de ese equipo, con host local y el nombre de esta base. No copiar contraseñas ni archivos de conexión de otro integrante. El puerto local usado en esta instalación es `55432`; verificar el publicado en el equipo de destino.

La preparación de base, roles y conexiones es un requisito previo del operador: **los comandos siguientes no crean esos recursos**. Si la base ya contiene identidades incompatibles, el importador revierte el lote personal y se debe revisar el conflicto; no vaciarla para forzar la carga. Las cuentas de docentes y administradores del entorno también se preparan por separado; no forman parte de este respaldo académico ni se copian las sesiones locales.

El archivo **`.archive` descomprimido debe ubicarse en `.local/academic/argos/extracted/`**. Para los comandos de esta guía, la ruta completa es:

```text
.local/academic/argos/extracted/bi_salud-20261126.archive
```

Si ya se recibió el `.archive`, colocarlo directamente ahí y continuar con la comprobación de su hash. La carpeta `original/` se utiliza para el respaldo comprimido `.gz`: `.local/academic/argos/original/bi_salud-20261126.archive.gz`. Si sólo se dispone de ese archivo comprimido, crear su copia descomprimida una sola vez:

```powershell
@'
import gzip
import shutil
from pathlib import Path
source = Path('.local/academic/argos/original/bi_salud-20261126.archive.gz')
target = Path('.local/academic/argos/extracted/bi_salud-20261126.archive')
target.parent.mkdir(parents=True, exist_ok=True)
with gzip.open(source, 'rb') as incoming, target.open('xb') as outgoing:
    shutil.copyfileobj(incoming, outgoing)
'@ | python -
```

Si ya existe el archivo descomprimido, omitir ese paso y comprobarlo. No restaurarlo en MongoDB ni ejecutar su contenido como SQL: el adaptador lee únicamente las colecciones y campos necesarios. Verificar la fuente antes de importar:

```powershell
$archivePath = '.local/academic/argos/extracted/bi_salud-20261126.archive'
$archiveHash = (Get-FileHash -LiteralPath $archivePath -Algorithm SHA256).Hash.ToLowerInvariant()
if ($archiveHash -ne '748dcf96ee1c806a3dea2ed9c216c70eb7adab39c4545eccf5a102b099814e5b') {
  throw 'El respaldo no coincide con el cotejado. Detener la carga y revisar la fuente.'
}
```

### Importar ambos programas con sus electivos

El comando conjunto prepara Nutrición `202610` y `201810` desde el mismo `.archive`, valida ambas selecciones antes de conectar y aplica automáticamente el cotejo de cursos elegidos y sus nombres. Conserva las fechas y transformaciones de los lotes anteriores. No hace falta ejecutar aparte `academic:review-options`. Los comandos por catálogo `academic:import-pilot` también incluyen ahora esa revisión.

Primero validar sin escribir:

```powershell
npm run academic:import-nutrition -- --archive .local/academic/argos/extracted/bi_salud-20261126.archive
```

Con las migraciones vigentes y la conexión privada del piloto:

```powershell
$env:DATABASE_URL_FILE = '.local/academic/pilot/migration-url'
npm run academic:import-nutrition -- --archive .local/academic/argos/extracted/bi_salud-20261126.archive --database-name cenit_academic_pilot --apply
```

El alcance revisado contiene 56 estudiantes nuevos y 108 antiguos, con dos identidades antiguas omitidas por falta de correo. El cotejador reconoce 52 intentos del programa nuevo y 603 del antiguo, incluidos 528 casos antiguos adicionales de bloque con una única opción. Estos últimos requieren que el avance no proyectado muestre el mismo código cursado y que coincida un único intento no excluido por curso, período, NRC, estado y nota. Un código compartido por bloques sigue requiriendo el bloque explícito de Argos. No se deduce una asignación por nombre.

La carga de cuentas/historial base y el cotejo son etapas idempotentes por catálogo. Si falla la segunda, la primera puede estar confirmada; repetir el mismo comando completa lo pendiente sin reemplazar datos. Las dos cohortes no forman una transacción global. Los conteos `projectedAttempts` y `dispositions` describen la extracción base; `electives` informa la revisión posterior. Tras aplicar todo el cotejo se esperan 664 intentos nuevos y 4258 antiguos, 4922 en total; 141 y 67 registros sin correspondencia, respectivamente. Las opciones ambiguas, los excluidos y las notas incompatibles permanecen pendientes.

Para un despliegue de staging se usa la [operación dedicada](azure/README.md#carga-académica-en-staging), no la conexión del piloto ni un cambio de sus protecciones.

### Validar e importar sólo los 56 estudiantes

El extractor ETL es `deploy/scripts/extract_argos.py`, invocado por `npm run academic:import-pilot` mediante `db/import/cli-argos.ts`. Al ejecutarse comprueba y crea, si faltan, `.local/academic/argos/original/` y `.local/academic/argos/extracted/`, incluidos sus directorios superiores. Rechaza enlaces en esas carpetas; no sobrescribe archivos ni crea un respaldo vacío. Si falta el `.archive`, informa dónde colocarlo. La descompresión del `.gz` sigue siendo el paso explícito anterior; crear carpetas no descomprime ni importa datos automáticamente.

El adaptador selecciona Nutrición, catálogo `202610`, y exige exactamente 56 estudiantes; no importa las otras carreras ni los otros catálogos. La selección se prepara en memoria, sin generar CSV, JSON ni reportes con datos personales. Mantener `--reviewed-at 2026-11-29`: es la fecha del cotejo, no una fecha que deba cambiar en cada ejecución. Primero comprobar sin escribir:

```powershell
npm run academic:import-pilot -- --archive .local/academic/argos/extracted/bi_salud-20261126.archive --career "NUTRICION Y DIETETICA" --catalog 202610 --expected-students 56 --reviewed-at 2026-11-29
```

Resultado esperado de esa validación:

| Dato | Cantidad |
| --- | --- |
| Estudiantes | 56 |
| Asignaturas base | 52 |
| Registros de historial conservados | 1209 |
| Intentos con correspondencia directa | 612 |
| Registros excluidos por la fuente | 402 |
| Registros sin correspondencia directa | 193 |
| Registros en conflicto | 2 |

Si difieren los conteos o falla la validación, no ejecutar `--apply`. Los 193 registros sin correspondencia describen la extracción base. El mismo comando aplica después las opciones cuyo bloque se comprueba en Argos; no se imputan ambiguamente a Electiva I/II ni se cuentan dos veces.

Con la base y el esquema preparados por el operador, aplicar las migraciones mediante el migrador separado. Luego la importación exige conexión local y nombre de base coincidente:

```powershell
$env:DATABASE_URL_FILE = '.local/academic/pilot/migration-url'
npm run db:migrate
npm run academic:import-pilot -- --archive .local/academic/argos/extracted/bi_salud-20261126.archive --career "NUTRICION Y DIETETICA" --catalog 202610 --expected-students 56 --reviewed-at 2026-11-29 --database-name cenit_academic_pilot --apply
```

El resultado sólo imprime conteos: `status: loaded` en la primera carga base y `status: unchanged` al repetir los mismos argumentos; `electives` informa las asignaciones y los nombres aplicados automáticamente después. Prepara las 56 cuentas activas con rol estudiante, autorización Google por correo institucional exacto, perfil académico e historial. No genera contraseñas locales ni copia identidades Google del respaldo: la identidad se verifica al ingresar por primera vez con Google. Repetir conserva el lote; no cambia identidades existentes ni rehace el historial. Una transformación incompatible requiere revisión, nunca borrar la base para forzarla. El catálogo del respaldo se publica separado antes de la transacción de estudiantes. Los historiales parciales conservan registros excluidos, sin correspondencia o conflictivos como evidencia, sin convertirlos en intentos válidos ni inventar equivalencias.

### Añadir el catálogo antiguo 201810 al mismo piloto

El mismo respaldo contiene 110 estudiantes de Nutrición adscritos a `201810`, 55 asignaturas o bloques y 301 créditos de origen. El [catastro y comparación por semestre](../Docs/NUTRICION-CATALOGO-201810.md) distingue esos bloques de sus 112 códigos de opción. No reemplazar ni trasladar las matrículas del catálogo `202610`.

Dos de los 110 estudiantes no tienen correo institucional en la fuente. La selección sigue exigiendo 110 registros, pero `--skip-missing-email` permite omitir esos dos explícitamente: se preparan 108 cuentas estudiantiles autorizadas por su correo exacto, sin contraseña local. Los pendientes no reciben cuenta ni un correo inventado; confirmar sus correos institucionales y revisar una carga complementaria antes de intentar incorporarlos. No cambiar la transformación de un lote ya aplicado para forzar esa incorporación.

Primero validar sin conexión ni escritura en PostgreSQL:

```powershell
npm run academic:import-pilot -- --archive .local/academic/argos/extracted/bi_salud-20261126.archive --career "NUTRICION Y DIETETICA" --catalog 201810 --expected-students 110 --reviewed-at 2026-12-14 --skip-missing-email
```

La preparación cotejada devuelve 108 estudiantes, 55 asignaturas, 5000 filas de historial: 3655 incluidas, 664 excluidas por la fuente, 670 sin correspondencia y 11 en conflicto; `skippedMissingEmail: 2`. Los once conflictos contienen una nota 10 asociada a estado aprobado: se conserva el valor como evidencia, sin convertirlo a la escala 1–7 ni proyectarlo. Los prerrequisitos del plan antiguo permanecen pendientes; no se le aplica el cotejo de `202610`.

Antes de aplicar, detenerse si cambian los conteos. Verificar el destino local existente y usar su conexión migradora privada:

```powershell
$env:DATABASE_URL_FILE = '.local/academic/pilot/migration-url'
npm run db:migrate
npm run academic:import-pilot -- --archive .local/academic/argos/extracted/bi_salud-20261126.archive --career "NUTRICION Y DIETETICA" --catalog 201810 --expected-students 110 --reviewed-at 2026-12-14 --skip-missing-email --database-name cenit_academic_pilot --apply
```

La migración `0019_academic_import_scopes` cambia la unicidad del lote a respaldo/carrera/catálogo y conserva los lotes anteriores. No reescribe SQL aplicado, matrículas, cuentas ni intentos. Repetir exactamente la carga antigua devuelve `unchanged`; usar el mismo respaldo para otro catálogo no se considera una repetición de la carga nueva. Una identidad incompatible sigue revirtiendo el lote completo.

Para cotejar opciones del plan antiguo, usar el mismo alcance de identidad:

```powershell
npm run academic:review-options -- --archive .local/academic/argos/extracted/bi_salud-20261126.archive --database-name cenit_academic_pilot --catalog 201810 --skip-missing-email
```

Revisar `added`, `alreadyApplied` y `blocked`; agregar `--apply` sólo para aplicar esa revisión. El cotejo ampliado encuentra 603 candidatos del catálogo antiguo: 75 de la revisión inicial y 528 adicionales de bloque/opción únicos, todos comprobados también contra el avance. Tras aplicarlos se esperan 4258 intentos antiguos y 67 registros sin correspondencia. Repetir devuelve `added: 0` y `alreadyApplied: 603`. Los bloques ocupados o con varios candidatos quedan pendientes. El cotejador exige que el intento no esté excluido, tenga escala válida y coincida con el avance no proyectado de Argos; no asigna las opciones compartidas por su código solamente. Mantiene las opciones `ECIN-00904` y `ECIN-01330` sin definición como pendientes, no inventa asignaturas.

En una base que ya contenía los 56 estudiantes de `202610`, la carga antigua añade 108, para 164 cuentas estudiantiles en total. Comprobar las matrículas agrupadas por `academic_versions.version`, los lotes por `source_catalog` y las autorizaciones exactas; el catálogo nuevo y sus intentos deben conservarse. La consulta docente encuentra ambos grupos y cada cuenta estudiantil usa la versión de su matrícula. El acceso sigue siendo sólo al piloto local y requiere comprobar el origen OAuth y el ingreso Google real con una cuenta autorizada.

### Aplicar el cotejo de prerrequisitos

La revisión autorizada de las coincidencias de prerrequisitos se aplica como operación separada, después de la carga. Comprueba el hash del respaldo y el de `diagrama-r2` con los saltos de línea del cotejo original, publica `argos-202610-r2` y cambia la versión de matrículas/intentos conservando sus IDs y notas en una transacción. Repetirla no vuelve a cambiar matrículas. Los seis casos discrepantes y cuatro sin correspondencia clara quedan pendientes del jefe de carrera; no modificar el catálogo publicado original para resolverlos.

```powershell
$env:DATABASE_URL_FILE = '.local/academic/pilot/migration-url'
npm run academic:review-pilot -- --archive .local/academic/argos/extracted/bi_salud-20261126.archive --reviewed-at 2026-11-29
```

Las pruebas ficticias del cotejo y de la extracción se ejecutan con `npm run test:academic-import`; `tests/integration/argos-import.test.ts` verifica conservación de notas, reversión ante fallo y reintento sobre PostgreSQL descartable. La operación no lee ni exporta datos personales del respaldo.

En la primera aplicación del cotejo se esperan `studentsUpdated: 56`, `attemptsPreserved: 612`, `matched: 42`, `different: 6` y `unmatched: 4`. Al repetir, los dos primeros valores deben ser cero porque las matrículas ya apuntan a la revisión. Las diez asignaturas pendientes se detallan en [el documento de consulta curricular](../Docs/NUTRICION-PRERREQUISITOS-PENDIENTES.md).

### Revisar electivas con bloque confirmado por Argos

Con el lote cargado y las migraciones aplicadas, ejecutar la vista previa sobre la base piloto. Agregar `--apply` sólo después de revisar los conteos.

```powershell
$env:DATABASE_URL_FILE = '.local/academic/pilot/migration-url'
npm run academic:review-options -- --archive .local/academic/argos/extracted/bi_salud-20261126.archive --database-name cenit_academic_pilot
```

La revisión exige coincidencia en estudiante, código cursado, período, NRC, estado y nota con un intento observado en el avance de Argos. Sólo usa bloques vigentes de la malla donde ese código figura como electiva. Si un bloque ya tiene un intento o hay varios candidatos al mismo bloque, los registros quedan pendientes. La operación conserva código y nota originales, registra el bloque de destino y se puede repetir sin duplicar intentos. Con la migración `0020_academic_elective_names` también conserva el nombre del curso elegido desde la colección curricular. El mismo comando completa los nombres de asignaciones anteriores: `namesUpdated` informa esas actualizaciones, sin sumar intentos ni cambiar sus notas. Un segundo reintento devuelve cero. El nombre se presenta en la tarjeta y en el detalle, con el bloque curricular como referencia.

### Comprobar el resultado y abrir Cenit

Con una conexión de lectura al piloto, esta consulta permite comprobar los conteos sin imprimir datos personales:

```sql
SELECT
  (SELECT count(*) FROM cenit.academic_students) AS estudiantes,
  (SELECT count(*) FROM cenit.academic_attempts) AS intentos,
  (SELECT count(*) FROM cenit.academic_import_records) AS registros_fuente,
  (SELECT count(*) FROM cenit.accounts WHERE role = 'estudiante' AND active
    AND google_access_enabled AND password_hash IS NULL) AS cuentas_google_activas,
  (SELECT count(*) FROM cenit.google_authorizations g
    JOIN cenit.academic_students s ON s.account_id = g.account_id) AS correos_autorizados,
  (SELECT count(*) FROM cenit.academic_enrollments e
    JOIN cenit.academic_versions v ON v.id = e.version_id
    WHERE v.plan_id = 'nutricion-dietetica' AND v.version = 'argos-202610-r2') AS matriculas_revisadas;
```

En el piloto separado se esperan, en ese orden, **56, 612, 1209, 56, 56, 56** después del cotejo de prerrequisitos. Tras el cotejo de electivas, los intentos suben a **664** y quedan **141** registros sin correspondencia. No publicar resultados con nombres, RUT, correos, notas ni capturas privadas. Para abrir el piloto preparado:

```powershell
npm run build
npm run start:academic-pilot
```

Acceso en `http://127.0.0.1:5173`, usando la cuenta operadora local preparada explícitamente para el piloto. En esta instalación conserva las credenciales administrativas privadas de `.local/secrets/auth-demo.json`; sólo en el piloto tiene rol de administrador del sistema. Para consultar académico se preparó por separado la cuenta docente local del mismo archivo; el administrador no tiene acceso académico. Las 56 cuentas estudiantiles usan su correo institucional autorizado con Google. El ingreso real requiere el origen exacto en el cliente OAuth y las autorizaciones correspondientes en Google Cloud; la prueba local del API no acredita ese recorrido.

Después de recompilar la web, detener el piloto con `Ctrl+C` y volver a ejecutar `npm run start:academic-pilot`: el servidor registra los archivos disponibles al arrancar y una compilación nueva cambia sus nombres. Mantener el proceso anterior puede dejar la página en «Cargando Cenit…» por un JavaScript con respuesta 404.

El iniciador no migra, importa ni siembra; mantiene el acceso en loopback, usa exclusivamente la conexión piloto y deja OCR/Sheets desconectados. Reutiliza sólo la configuración pública `AUTH_GOOGLE_ENABLED` y `AUTH_GOOGLE_CLIENT_ID` de `.env`. No compartir capturas de estudiantes reales como evidencia de QA; las pruebas usan datos ficticios.

### Límite de esta guía: despliegue

Los comandos anteriores siguen protegidos para el piloto local. Para staging existe una [operación específica](azure/README.md#carga-académica-en-staging), preparada para la imagen revisada y ejecutada por el operador después de la entrega normal. Usa vista previa, confirmación por huella, respaldo previo y el migrador separado del entorno. No se ejecuta desde CD ni durante un merge, no siembra la demo y no admite producción. La prueba local con datos ficticios no acredita que se haya ejecutado en el servidor real.

## Trabajar en desarrollo

```sh
npm run dev
```

El supervisor lee `.env`, verifica la conexión runtime y las tablas, comprueba/prepara las tres cuentas originales con las claves privadas y arranca API `3000` y Vite `5173`. No migra ni carga catálogo, historiales o compras. Si un puerto está ocupado, informa el problema sin detener procesos ajenos.

Abrir [http://127.0.0.1:5173/login](http://127.0.0.1:5173/login). `Ctrl+C` cierra los procesos del supervisor; PostgreSQL permanece iniciado. El modo desarrollo y la demo compilada tienen puertos distintos: cerrar desarrollo antes de una presentación si no se va a usar.

El supervisor compila los contratos al arrancar y mantiene su compilación y el API en observación; Vite actualiza la web. Así los cambios de contratos y API se reflejan en desarrollo sin conservar una respuesta anterior en memoria. No ejecuta migraciones de forma automática.

Para OCR desde desarrollo, preparar la clave e imagen según la siguiente sección, ejecutar `docker compose --profile ocr up -d --build ocr`, configurar en `.env` `OCR_URL=http://127.0.0.1:8090` y `CAPTURE_RECEIPT_KEY_FILE` con la ruta de la clave. Reiniciar el supervisor para leer esa configuración. Si `OCR_URL` está configurado y el procesador no responde, el arranque avisa cómo iniciarlo antes de abrir la web. Repetir la construcción del servicio cuando cambie el extractor; el supervisor Node no recarga Python. Comprobar `http://127.0.0.1:8090/health/live` además de la salud del API.

## Ejecutar el build de demostración con OCR

Los dos modelos ONNX de runtime están en `apps/ocr/models`; comprobarlos con los hashes de [Modelos](../apps/ocr/MODELS.md). No se descargan durante una solicitud. Si faltan, preparar y verificar los pesos con las herramientas existentes; no sustituirlos por archivos sin verificar.

En Bash, el preparador usado por la entrega descarga y verifica los pesos fijados (necesita conexión sólo durante esta preparación):

```sh
python3 deploy/azure/prepare-ocr-models.py
```

Esta ejecución escribe modelos ignorados por Git en `apps/ocr/models`; no despliega recursos Azure.

Crear la clave de procedencia sólo si todavía no existe:

```sh
mkdir -p .local/secrets
if [ ! -f .local/secrets/capture-receipt-key ]; then openssl rand -out .local/secrets/capture-receipt-key 32; fi
chmod 600 .local/secrets/capture-receipt-key
```

En Windows, [prepare-ocr.ps1](scripts/prepare-ocr.ps1) permite preparar pesos verificados y la clave usando `-ModelsPath` hacia los modelos disponibles; revisar sus requisitos antes de ejecutarlo.

Seleccionar en `.env` el proxy de la aplicación:

```dotenv
CENIT_NGINX_CONFIG=./deploy/nginx/cenit.conf
```

Construir e iniciar los servicios; el migrador se ejecuta con sus credenciales separadas:

```sh
docker compose -f compose.yaml -f compose.ocr.yaml --profile application --profile ocr up -d --build db migrate app ocr
docker compose -f compose.yaml -f compose.ocr.yaml --profile application --profile ocr ps -a
```

El migrador debe terminar con código 0 y el API estar listo antes de activar el proxy:

```sh
docker compose -f compose.yaml -f compose.ocr.yaml --profile application --profile ocr up -d --force-recreate proxy
proxy_id=$(docker compose -f compose.yaml -f compose.ocr.yaml --profile application --profile ocr ps -q proxy)
proxy_ip=$(docker inspect --format '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' "$proxy_id")
python3 - "$proxy_ip" <<'PY'
import ipaddress,sys
from pathlib import Path
address = ipaddress.ip_address(sys.argv[1])
path = Path('.env')
lines = [line for line in path.read_text().splitlines() if not line.startswith('CENIT_TRUSTED_PROXY_IP=')]
lines.append('CENIT_TRUSTED_PROXY_IP='+str(address))
path.write_text('\n'.join(lines)+'\n')
PY
docker compose -f compose.yaml -f compose.ocr.yaml --profile application --profile ocr up -d --force-recreate app
docker compose -f compose.yaml -f compose.ocr.yaml --profile application --profile ocr restart proxy
curl -fsS http://127.0.0.1:8081/health/ready
curl -fsSI http://127.0.0.1:8081/login
```

Esperar `{"status":"ready"}` y HTTP 200 para login. Abrir [http://127.0.0.1:8081/login](http://127.0.0.1:8081/login). La aplicación compilada no necesita Vite abierto y no publica `3000` en el host. El OCR auxiliar usa `8090` sólo en loopback. PowerShell puede comprobar readiness con `Invoke-RestMethod`.

En los siguientes arranques se pueden reutilizar las imágenes, quitando `--build`. Reconstruirlas cuando cambie el código. El overlay `compose.ocr.yaml` conecta `app` con `http://ocr:8090` y monta la clave; sin él, la extracción no está configurada y devuelve 503.

Si se recrea el proxy y cambia su IP, repetir su identificación y la recreación del API antes de comprobar el límite de login.

Para una captura ficticia, seguir la [preparación de muestras](../experiments/purchases/README.md#capturas-con-formato-de-referencia). En «Registro de compras → Registrar capturas» elegir o arrastrar una o varias imágenes. Cenit las lee de a una y arma la fila de cada compra; comparar recuadros y campos, corregir y usar «Guardar y seguir» (o Enter). Sólo ese botón guarda la compra.

## Conectar una planilla de pruebas

La sincronización con Sheets empieza apagada. No usa las credenciales del plugin de Drive ni el login de Cenit. Para ensayar el conector real:

1. Habilitar Google Sheets API en un proyecto de pruebas y preparar una cuenta de servicio con su credencial de servidor. No requiere delegación general sobre el dominio.
2. Crear una planilla **nativa de Google Sheets y dedicada de pruebas** (un Excel abierto desde Drive requiere primero una copia convertida) y compartirla como editora sólo con la cuenta de servicio que escribirá. Usar cuentas autorizadas para la consulta. No seleccionar el histórico existente ni copiar datos reales para QA.
3. Guardar el JSON privado como `.local/secrets/purchase-sheets-key.json`, fuera de Git y con acceso limitado al operador/proceso. En contenedores, asegurar que el UID de la aplicación puede leer el secreto montado sin exponer el directorio completo de secretos.
4. Para `npm run dev`, configurar en `.env` `CENIT_PURCHASE_SHEETS_SYNC_ENABLED=true`, `CENIT_PURCHASE_SHEETS_ID` con el ID del archivo y `CENIT_PURCHASE_SHEETS_KEY_FILE` con esa ruta. Reiniciar y recargar.
5. Para el build local en Compose, añadir `-f compose.sheets.yaml` a los archivos usados para **app**, conservando los overlays OCR que correspondan. Definir `CENIT_PURCHASE_SHEETS_ID` en `.env`; el overlay monta sólo la credencial de Sheets y activa la integración explícitamente. No usarlo al ejecutar el migrador, que no necesita Google.
6. Guardar una copia ficticia con varios ítems y códigos con ceros, esperar «Sincronizado» y comprobar «Compras»/«Ítems». Ensayar una indisponibilidad y una baja confirmada. Las celdas vacías tras una baja son intencionales; no compactar ni ordenar físicamente las filas administradas. Usar vistas de filtro u otras pestañas.

El estado se consulta también mediante `GET /api/v1/purchases/sheets-sync` con sesión administrativa; `purchaseId` limita la consulta a una copia existente. Mientras Google falle, el registro sigue guardado en Cenit y los reintentos continúan. Una cabecera cambiada, fila ajena o protección retirada requiere corregir la estructura antes del siguiente reintento. Apagar la flag detiene envíos; la cola se conserva para reactivarla.

Esta configuración no modifica Azure ni activa integración en la planilla del cliente. Su activación allí debe incorporarse mediante la entrega versionada y secretos propios del entorno; el Compose Azure vigente deja Sheets apagado.

## Verificar el build o una imagen

```sh
npm run typecheck
npm run lint
npm run catalog:check
npm run test:unit
npm run build
```

Integración y navegador requieren la conexión exclusiva de pruebas de la [matriz](../Docs/PRUEBAS-Y-ACEPTACION.md). Para revisar una imagen candidata con el verificador existente:

```sh
cenit_revision=$(git rev-parse HEAD)
docker build --platform linux/arm64 --file Containerfile --build-arg "VCS_REF=$cenit_revision" --tag localhost/cenit-local:verified .
python3 deploy/scripts/verify-image.py --engine docker --image localhost/cenit-local:verified --revision "$cenit_revision"
```

Con Podman, usar `podman build --format docker` para conservar el HEALTHCHECK y `--engine podman` en el verificador. Éste prepara recursos propios, verifica roles limitados, migrador repetible, HTML/readiness, proxy y recuperación de PostgreSQL. Una imagen de un árbol con cambios sin commit es sólo una candidata; su etiqueta no acredita publicación.

Para ejecutar fuera de contenedores con `npm start`, preparar primero el build y configurar `NODE_ENV=production`, `APP_ENV=demo`, `DATABASE_URL_FILE` del runtime, orígenes y cookie. Las variables de Compose no se aplican a otra terminal. La excepción HTTP local no se convierte en política de una instalación institucional.

Ejemplo Bash, después de migrar y preparar las cuentas explícitamente según esta guía:

```sh
NODE_ENV=production APP_ENV=demo HOST=127.0.0.1 PORT=3000 \
DATABASE_URL_FILE=.local/secrets/app-local-url \
AUTH_ALLOWED_ORIGINS=http://127.0.0.1:3000 AUTH_COOKIE_SECURE=false npm start
```

En ese modo abrir `http://127.0.0.1:3000/login`. Sin las dos variables de OCR, este ejemplo comprueba web/login/compras/catálogo, no extracción real. `npm run build` compila contratos, API, cargador operativo y frontend; no migra, prepara cuentas ni publica el catálogo.

### Comprobar salud sin confundirla con aceptación

| Consulta | Resultado correcto | Qué acredita |
| --- | --- | --- |
| API `/health/live` | 200, `{"status":"live"}` | El proceso atiende; no prueba PostgreSQL |
| API `/health/ready` | 200, `{"status":"ready"}` | PostgreSQL, ledger y tablas/columnas/permisos requeridos. 503 devuelve `{"status":"unavailable"}` |
| OCR privado `/health/live` | 200, `{"status":"live"}` | Proceso auxiliar; no acredita calidad de extracción |
| Nginx `/health/proxy` en bootstrap | 200, `{"status":"ok","mode":"bootstrap"}` | Sólo preparación del proxy local/anterior; no está implementado como health del despliegue Azure |

Readiness usa una conexión separada con límites de un segundo para conexión y consulta; admite migraciones posteriores compatibles. No exige usuarios, compras ni un catálogo publicado y no comprueba OCR. Una malla vacía con readiness correcto puede requerir carga explícita, no otra migración. Comprobar además login, consulta por rol, persistencia y OCR con una muestra ficticia; [Pruebas y aceptación](../Docs/PRUEBAS-Y-ACEPTACION.md) distingue esos recorridos.

## Detener y resolver problemas

Detener la demo conservando su volumen:

```sh
docker compose -f compose.yaml -f compose.ocr.yaml --profile application --profile ocr stop proxy app ocr db
```

`docker compose down` también conserva los volúmenes mientras no se añada `--volumes`. No borrar un volumen ni cambiar sus secretos para resolver un fallo de acceso.

- **Faltan tablas:** revisar el resultado del migrador y aplicar las migraciones con su conexión; no recrear la base.
- **Procesador no disponible:** comprobar contenedor `ocr`, overlay y clave de procedencia; evitar dos inferencias simultáneas. Los límites son una extracción, 5 MiB, veinte megapíxeles y sesenta segundos.
- **Puerto ocupado:** detener sólo el proceso propio que lo utiliza o ajustar la configuración; no cerrar servicios de otro proyecto.
- **Proxy en preparación:** `/health/proxy` indica bootstrap, no disponibilidad de la aplicación. Comprobar `migrate`, `app` y `CENIT_NGINX_CONFIG`.
- **Readiness falla:** revisar base, esquema e historial con sus roles adecuados; no simular la respuesta de salud.
- **Malla no disponible:** comprobar versiones publicadas mediante el API autenticado. Cargar el catálogo explícitamente, sin recrear tablas ni preparar historiales para ocultar el problema; en Azure seguir [su operación de catálogo](azure/README.md#publicar-el-catálogo-académico-operación-explícita).

Consultar logs localmente sin compartir credenciales, capturas o datos de formularios. El volumen y los secretos pertenecen al proyecto local; no se copian a otra instalación como parte de una entrega habitual.
