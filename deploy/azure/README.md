# Operar Cenit en Azure

El workflow actual entrega en AWS. Esta guía conserva la referencia de la instalación Azure en **Chile Central** y los procedimientos compartidos de Compose, configuración, carga académica y recuperación que usa la guía de AWS. Las direcciones y los comandos `az` siguientes corresponden a Azure. [Entrega vigente en AWS](../aws/README.md).

| Rama protegida | Entorno | Dirección |
| --- | --- | --- |
| `main` | Producción de la demostración | `https://cenit.dpdns.org` |
| `develop` | Staging | `https://develop.cenit.dpdns.org` |

Staging también puede accederse por `https://cenit-famed.chilecentral.cloudapp.azure.com`, nombre DNS de la IPv4 estática de Azure. El nombre de Azure debe estar asociado a `cenit-ip` antes de entregar el cambio; Caddy solicita y renueva su certificado. La disponibilidad desde la red UCN depende de sus políticas y de la confianza en su inspección HTTPS, y debe verificarse desde esa red.

Una sola B2als v2, Linux/amd64, 2 vCPU y 4 GiB; SSD estándar de 64 GiB e IPv4 fija. Ambos entornos tienen contenedores, redes, volúmenes PostgreSQL, contraseñas y claves de procedencia independientes. Cada uno incluye su propia versión OCR. Se usa Docker Compose en esta VM dedicada para reutilizar el inicializador y los secretos del Compose ya ensayado; la instalación Podman de la VM compartida y el entorno local se conservan durante la transición. Caddy del host termina HTTPS y renueva certificados. Sólo 80/443 tienen entrada pública; API, PostgreSQL y OCR no publican puertos externos. Administración mediante el agente Azure.

## Importación de estudiantes desde el respaldo académico

El importador versionado reutiliza el respaldo privado recibido y selecciona los 56 estudiantes de Nutrición `202610` y los 108 autorizables de `201810`; dos registros sin correo institucional quedan pendientes. No se entrega un nuevo dump del piloto ni se incluyen datos personales en Git. La carga conjunta incorpora automáticamente los cursos elegidos comprobados. El [procedimiento local](../LOCAL.md#piloto-académico-con-datos-autorizados) conserva sus protecciones de destino.

Integrar el PR o desplegar la aplicación no carga estudiantes. Para staging se preparó una [operación explícita](#carga-académica-en-staging) desde la imagen revisada, con vista previa, respaldo previo y confirmación por huella. No se ha acreditado su ejecución en el servidor real. Producción queda fuera de ese procedimiento.

## Costos consultados

Referencia histórica de la API oficial [Azure Retail Prices](https://learn.microsoft.com/en-us/rest/api/cost-management/retail-prices/azure-retail-prices), USD, Chile Central, consultada el 17 de octubre de 2026. Revisar precios y saldo antes de ampliar recursos:

| Recurso | Precio consultado | Estimación para 730 h |
| --- | --- | --- |
| B2als v2 Linux | USD 0,0526/h | USD 38,40 |
| SSD E6 LRS, 64 GiB | USD 6,72/mes | USD 6,72 |
| IPv4 pública estándar | USD 0,005/h | USD 3,65 |

Base aproximada: **USD 49/mes**, o **USD 120–130 del 17 de octubre al 31 de diciembre**. Agregar operaciones del disco, tráfico e impuestos aplicables. No hay PostgreSQL administrado, ACR, balanceador ni segunda VM. Un presupuesto de Azure sirve para avisar; **no detiene el consumo**. La fecha `expires` de las etiquetas tampoco apaga recursos. La duración real y el saldo del crédito se verifican en la cuenta, no se deducen del importe inicial.

Los límites suman 3,25 GiB para los seis contenedores; los procesos normalmente consumen menos. Hay consumo adicional del host y del migrador temporal. Medir ambas extracciones simultáneas y durante una entrega antes de acreditar capacidad. Staging comparte CPU/disco con producción. No se promete alta disponibilidad ni ausencia de interrupciones.

## Infraestructura reproducible

`main.bicep` contiene red, NSG, IPv4 y su nombre DNS, VM, identidad y federación. `cloud-init.yaml` prepara Docker Compose y Caddy desde paquetes Ubuntu. En cada entrega de staging se valida e instala el `Caddyfile` versionado y se recarga Caddy; ante un fallo del script se intenta recuperar el archivo anterior. El script no instala runners de PR en la VM ni hace builds allí.

Con Azure CLI autenticado en la cuenta y suscripción del proyecto, comprobar el destino antes de aprovisionar:

```bash
az account show --query '{id:id,user:user.name}'
az group create --name cenit-azure --location chilecentral
az deployment group validate --resource-group cenit-azure \
  --template-file deploy/azure/main.bicep --parameters @.local/azure/parameters.json
az deployment group create --name cenit-initial --resource-group cenit-azure \
  --template-file deploy/azure/main.bicep --parameters @.local/azure/parameters.json
```

El archivo privado de parámetros contiene una clave SSH pública y una versión exacta de Ubuntu; la clave privada permanece en `.local/azure`, ignorada por Git. No habilitar SSH público para las entregas. `config.json` conserva sólo IDs públicos y nombres de recursos obtenidos del output Bicep, sin tokens ni contraseñas.

## GitHub Actions

Tras revisión e integración por PR, un push a `develop`/`main` ejecuta CI completo del SHA integrado, construye/verifica la aplicación, descarga los dos pesos OCR con sus SHA-256 ya existentes, verifica inferencia real sin red y publica ambas imágenes por digest en GHCR. Un fallo impide desplegar.

Azure Login usa OIDC con sujetos exactos `repo:Menderin@167567835/Cenit@1340887682:environment:azure-production` y `repo:Menderin@167567835/Cenit@1340887682:environment:azure-staging`. Antes de usar esta ruta, habilitar los entornos protegidos con sólo `main` y `develop`, respectivamente. Configurar los nuevos sujetos y retirar los antiguos tras comprobar la entrega. La identidad tiene Virtual Machine Contributor sólo sobre la VM compartida, que permite ejecutar como root. [Formato inmutable de GitHub](https://docs.github.com/en/actions/reference/security/oidc#immutable-subject-claims).

`run-command.py` vuelve a exigir repositorio/evento/rama y digests esperados. Envía el token efímero de GHCR como parámetro protegido del agente, nunca como parte del script. El host usa un directorio temporal de autenticación y lo elimina al terminar. No se guardan PAT ni claves Azure permanentes para las entregas.

Las entregas se serializan en el host. Cada entorno rechaza runs anteriores al instalado, verifica las etiquetas OCI de ambas imágenes, conserva las credenciales existentes y crea/verifica `pg_dump` antes del migrador separado. No se ejecutan semillas, cargas de catálogo, cuentas ni resets. La aplicación recibe como proxy de confianza la puerta de enlace de la red Compose; el operador debe confirmar que ésta es la IP inmediata observada desde el contenedor ante el Caddy del host. Una migración fallida o interrumpida conserva `migration-blocked`; si el esquema pudo cambiar y falla la activación, también conserva la configuración candidata y registra `recovery-required.json`. No se reinicia automáticamente una imagen anterior incompatible. Verificar el ledger y desplegar explícitamente una imagen de recuperación fijada por digest y acreditada sobre ese esquema; nunca restaurar datos automáticamente.

Estado, Compose, credenciales y backups viven en `/opt/cenit/production` o `/opt/cenit/staging`, con acceso privado de root. Los backups locales no protegen frente a pérdida del disco/VM; exportar un respaldo verificado fuera del host antes del retiro definitivo del servidor anterior. No ejecutar `down --volumes`, prune global ni borrar volúmenes para resolver fallos.

El workflow comprueba readiness por HTTPS al terminar. Sin DNS/certificado válido la entrega no se declara exitosa. Primera preparación de cuentas/catálogo o transferencia de datos: operación privada explícita separada, conservando identidades y credenciales; nunca incluirla en CD.

### Flujo de una entrega y controles

```mermaid
flowchart TD
    Rama["Rama de tarea"] --> PR["PR hacia develop y revisión independiente"]
    PR --> CI["ci.yml: tipos, lint, pruebas y build"]
    CI --> Gate{"CI required correcto"}
    Gate -->|No| Bloqueo["Corregir; no integrar ni desplegar"]
    Gate -->|Sí| Merge["Líder integra en develop"]
    Merge --> Release["release.yml: CI del SHA integrado"]
    Release --> Imagenes["Construir y verificar API/web y OCR"]
    Imagenes --> Registro["GHCR: dos imágenes por digest"]
    Registro --> Identidad["OIDC y agente Azure"]
    Identidad --> Lock["Lock del host y destino según rama"]
    Lock --> Backup["Verificar imágenes y respaldo PostgreSQL"]
    Backup --> Migrar["Migrador separado; sin semillas"]
    Migrar --> Activar["Activar aplicación y comprobar readiness local"]
    Activar --> Estado["Registrar current.json"]
    Estado --> HTTPS["Comprobar readiness por HTTPS público"]
    HTTPS --> Recorridos["Verificar recorridos y aceptación del incremento"]
    Recorridos --> Promocion["PR de promoción develop → main"]
    Promocion --> Origen["Main source branch y CI required"]
    Origen --> Release
    Operador["Operador: carga de catálogo por separado"] -.-> Lock
```

Las ramas de tarea se integran únicamente en `develop`, que despliega staging. Producción demo recibe sólo el PR de promoción desde `develop` del mismo repositorio; ese PR debe pasar `Main source branch` ([main-source.yml](../../.github/workflows/main-source.yml)) y `CI required` antes de integrarse, y su push a `main` repite el flujo con destino producción. Ver [CONTRIBUTING](../../CONTRIBUTING.md#ramas-y-commits).

`ci.yml` se ejecuta para PR hacia `develop`/`main`, pushes de las ramas configuradas y llamadas reutilizables. `CI required` reúne los resultados aplicables de Prerequisites, Infrastructure y Application; Academic foundation es una variante histórica condicionada por el verificador. Un job omitido sólo es válido si el gate lo permite; no equivale a una prueba ejecutada. La aplicación completa se comprueba con tipos, lint, unitarias, integración PostgreSQL, build, navegador compilado y verificación de imagen. La publicación añade el ensayo OCR real sin red con muestras ficticias.

`release.yml` sólo despliega tras un push a una rama permanente: abrir o aprobar el PR no despliega. `develop` selecciona staging y `main` producción demo. El workflow actual no usa `CENIT_RELEASE_ENABLED`, GitHub Releases ni el timer del servidor anterior. Un éxito de CI en la rama de tarea no acredita la entrega del SHA integrado.

El token de GHCR es temporal y protegido; Azure recibe identidad federada, no una contraseña guardada en el YAML. Los digests y el SHA permiten comprobar qué se probó/instaló. No se usa `latest`, no se hace `git pull` ni se compila en la VM. Una carga de catálogo o cuentas requiere su propia operación, aunque la aplicación ya esté saludable.

### Configuración por entorno

No copiar `.env` local a Azure. `deploy.sh` genera en cada directorio privado las variables de Compose y conserva los secretos existentes. Los valores públicos están en `config.json` y en el mapeo de `run-command.py`; las versiones de imágenes base, en `deploy/images.lock.json`.

| Configuración | Staging | Producción demo |
| --- | --- | --- |
| `CENIT_ENV` | `staging` | `production` |
| `CENIT_ORIGIN` / `AUTH_ALLOWED_ORIGINS` | `https://develop.cenit.dpdns.org,https://cenit-famed.chilecentral.cloudapp.azure.com` | `https://cenit.dpdns.org` |
| `CENIT_HTTP_PORT` en loopback | `8082` | `8081` |
| Directorio privado | `/opt/cenit/staging` | `/opt/cenit/production` |
| `CENIT_APP_IMAGE`, `CENIT_OCR_IMAGE` | Digests verificados de la entrega de `develop` | Digests verificados de la entrega de `main` |
| Runtime | `NODE_ENV=production`, `APP_ENV=demo`, `AUTH_COOKIE_SECURE=true`, puerto interno `3000` | Misma configuración de runtime; la base y los secretos son independientes |

`APP_ENV=demo` identifica el producto de demostración; no obliga a usar HTTP ni contradice el nombre del entorno de producción. La configuración completa del runtime está en [Entorno local](../LOCAL.md#configuración-del-runtime-y-puertos), con sus diferencias por destino.

| Referencia privada relativa al directorio del entorno | Consumidor |
| --- | --- |
| `.local/secrets/postgres-password`, `app-password`, `migrator-password` | Inicialización PostgreSQL; no se rotan por cambiar el archivo |
| `.local/secrets/app-url` → `/run/secrets/app-url` | API con `cenit_app` |
| `.local/secrets/migrator-url` → `/run/secrets/migrator-url` | Migrador y cargador de catálogo con `cenit_migrator` |
| `.local/secrets/capture-receipt-key` | API para firmar procedencia; OCR no recibe este secreto ni acceso a la BD |

Los archivos privados no se incluyen en Git, imágenes ni artefactos públicos. El runtime no recibe las claves ficticias de login para arrancar. Antes de usar una cuenta en un entorno nuevo, su preparación/transferencia debe comprobarse de forma explícita; el deploy no acredita que exista.

## Verificar seguridad del entorno

El workflow vigente entrega en AWS. Para verificar su red, cifrado y accesos, seguir la [guía AWS](../aws/README.md#verificación-de-seguridad). Las consultas de esta sección documentan el entorno Azure anterior.

El operador registra destino, entorno, fecha y SHA/digests instalados de `current.json`. Los bloques siguientes muestran metadatos seleccionados de Azure y de la VM. Compartir únicamente la salida acotada; evitar dumps completos de `.env`, `docker inspect` o logs privados.

Comprobar HTTPS con validación normal del certificado en cada dirección configurada, salud, rechazo de Origin ajeno y cookie `Secure`, `HttpOnly` y `SameSite=Lax` con una cuenta ficticia autorizada. Revisar por separado la cookie de inicio y su borrado al cerrar sesión. Ante un fallo TLS, contrastar DNS, certificado y configuración instalada de Caddy conservando la validación del certificado.

### Consultas de Azure para el operador

En **Azure Cloud Shell, Bash**, con la sesión del operador y el destino de `config.json`, ejecutar:

```bash
set -euo pipefail
CENIT_SUBSCRIPTION=cf3ca67f-590d-41ab-9ca9-e22406de4baa
az vm show --subscription "$CENIT_SUBSCRIPTION" -g cenit-azure -n cenit \
  --query '{name:name,size:hardwareProfile.vmSize,encryptionAtHost:securityProfile.encryptionAtHost,osDisk:storageProfile.osDisk,dataDisks:storageProfile.dataDisks,nics:networkProfile.networkInterfaces[].id}' -o json
CENIT_DISK_ID=$(az vm show --subscription "$CENIT_SUBSCRIPTION" -g cenit-azure -n cenit --query storageProfile.osDisk.managedDisk.id -o tsv)
az disk show --ids "$CENIT_DISK_ID" \
  --query '{name:name,encryption:encryption,securityProfile:securityProfile}' -o json
CENIT_NIC_IDS=$(az vm show --subscription "$CENIT_SUBSCRIPTION" -g cenit-azure -n cenit --query 'networkProfile.networkInterfaces[].id' -o tsv)
while IFS= read -r CENIT_NIC_ID; do
  [[ -n "$CENIT_NIC_ID" ]]
  az network nic list-effective-nsg --ids "$CENIT_NIC_ID" -o json
done <<< "$CENIT_NIC_IDS"
az network public-ip show --subscription "$CENIT_SUBSCRIPTION" \
  -g cenit-azure -n cenit-ip --query '{fqdn:dnsSettings.fqdn,state:provisioningState}' -o json
```

Registrar también el cifrado de cada disco de datos que devuelva la VM, si existe, usando `az disk show --ids` con su ID. Contrastar las reglas efectivas de la NIC con la entrada pública necesaria de 80/443 y con las publicaciones del host. Una consulta sin permisos o un valor ausente queda pendiente de comprobar.

El cifrado del disco administrado, su tipo de clave, la caché y los discos temporales se evalúan por separado. El Bicep actual no declara `encryptionAtHost`; su valor efectivo requiere la consulta anterior. Las claves de plataforma las gestiona Microsoft. El cifrado en el host tiene requisitos propios y puede requerir desasignar y reasignar una VM existente; cualquier cambio requiere una ventana acordada y revisión de compatibilidad/costo. Fuentes oficiales de [cifrado de discos](https://learn.microsoft.com/en-us/azure/virtual-machines/disk-encryption) y [cifrado en el host](https://learn.microsoft.com/en-us/azure/virtual-machines/linux/disks-enable-host-based-encryption-cli).

### Diagnóstico acotado en la VM

En **VM → Run command → RunShellScript**, ejecutar este bloque. Consulta ambos entornos y sólo imprime los campos seleccionados. Requiere que las entregas y Docker Compose ya existan. El mismo bloque puede ejecutarse mediante Systems Manager en el nodo AWS, que conserva `/opt/cenit/<entorno>` y el Compose compartido. Sus resultados describen el host consultado.

```bash
python3 <<'CENIT_SECURITY'
import json, stat, subprocess
from pathlib import Path
from urllib.parse import unquote, urlsplit

def command(args):
    return subprocess.check_output(args, stderr=subprocess.DEVNULL, timeout=20).decode()

for environment in ('staging', 'production'):
    root = Path('/opt/cenit') / environment
    report = {'environment': environment}
    try:
        if any(path.is_symlink() for path in (*root.parents, root, root / '.local', root / '.local/secrets')):
            raise ValueError('Directorio privado enlazado')
        current = json.loads((root / 'current.json').read_text())
        report['release'] = {key: current.get(key) for key in ('commit', 'image', 'ocrImage')}
        dc = ['docker', 'compose', '--env-file', str(root / '.env'), '-f', str(root / 'compose.yaml')]
        report['services'] = {}
        for service in ('app', 'db', 'ocr'):
            ids = command(dc + ['ps', '-q', service]).split()
            if not ids:
                report['services'][service] = {'running': False}
                continue
            item = json.loads(command(['docker', 'inspect', ids[0]]))[0]
            data = {'running': item['State']['Running'], 'ports': item['NetworkSettings']['Ports'], 'networks': list(item['NetworkSettings']['Networks'])}
            if service == 'app':
                env = dict(value.split('=', 1) for value in item['Config'].get('Env', []) if '=' in value)
                data['auth'] = {key: env.get(key) for key in ('AUTH_COOKIE_SECURE', 'AUTH_ALLOWED_ORIGINS')}
                data['sheetsEnabled'] = env.get('CENIT_PURCHASE_SHEETS_SYNC_ENABLED', 'false')
                data['sheetsKeyFileConfigured'] = bool(env.get('CENIT_PURCHASE_SHEETS_KEY_FILE'))
                data['googleEnabled'] = env.get('AUTH_GOOGLE_ENABLED') == 'true'
                data['googleClientConfigured'] = bool(env.get('AUTH_GOOGLE_CLIENT_ID'))
            report['services'][service] = data
        report['permissions'] = {}
        for relative in ('.', '.local', '.local/secrets', 'backups', '.local/google.env', '.local/secrets/app-url', '.local/secrets/migrator-url', '.local/secrets/capture-receipt-key'):
            path = root / relative
            if path.exists() or path.is_symlink():
                info = path.lstat()
                report['permissions'][relative] = {'mode': oct(stat.S_IMODE(info.st_mode)), 'uid': info.st_uid, 'gid': info.st_gid, 'symlink': path.is_symlink()}
        paths = [root / '.local/secrets' / name for name in ('app-url', 'migrator-url')]
        if all(path.is_file() and not path.is_symlink() for path in paths):
            app_url, migrator_url = [urlsplit(path.read_text().strip()) for path in paths]
            report['databaseCredentials'] = {'appRole': app_url.username, 'migratorRole': migrator_url.username, 'distinctRoles': app_url.username != migrator_url.username, 'nonEmptyPasswords': bool(app_url.password and migrator_url.password), 'distinctPasswords': unquote(app_url.password or '') != unquote(migrator_url.password or '')}
        query = "SELECT json_agg(json_build_object('role',rolname,'superuser',rolsuper,'createDatabase',rolcreatedb,'createRole',rolcreaterole,'bypassRls',rolbypassrls)) FROM pg_roles WHERE rolname IN ('cenit_app','cenit_migrator');"
        report['databaseRoles'] = json.loads(command(dc + ['exec', '-T', 'db', 'psql', '-X', '-U', 'cenit_admin', '-d', 'cenit_demo', '-At', '-v', 'ON_ERROR_STOP=1', '-c', query]))
        report['localDumpCount'] = len(list((root / 'backups').glob('*.dump')))
    except Exception as error:
        report['incomplete'] = type(error).__name__
    print(json.dumps(report, ensure_ascii=False))
CENIT_SECURITY
```

Esperado en la instalación descrita: aplicación publicada sólo en `127.0.0.1:8082`/`8081`, PostgreSQL y OCR sin bindings públicos, redes diferentes por entorno, cookie segura y Origins exactos, directorios privados de root y roles distintos sin superusuario, creación de bases/roles ni bypass RLS. Revisar la cadena de directorios junto al archivo montado; un archivo 0644 dentro de directorios 0700 debe evaluarse con esa cadena completa. Los datos de archivos y roles no acreditan por sí solos que sus contraseñas autentiquen correctamente. Completar con readiness y login ficticio autorizado del runtime.

### Custodia y cambios de secretos

| Secreto o credencial | Referencia y consumidor | Acceso y cambios |
| --- | --- | --- |
| PostgreSQL | `.local/secrets/postgres-password`, `app-password`, `migrator-password`, `app-url`, `migrator-url`, separados por entorno; API y migrador reciben archivos distintos | Operador con acceso privado de root. Rotar exige coordinar contraseña del rol y archivos/URLs, y verificar el servicio; editar sólo el archivo no cambia PostgreSQL |
| Procedencia de captura | `.local/secrets/capture-receipt-key`, montada sólo en API | Operador y responsable backend. Cambiarla invalida comprobantes firmados con la clave anterior; acordar el momento y comprobar extracción/revisión |
| Google Sheets | `CENIT_PURCHASE_SHEETS_KEY_FILE`, cuando la integración está habilitada; el Compose Azure versionado no declara esa credencial | Comprobar si hay un montaje privado adicional y quién puede leerlo. Rotar la clave en Google y actualizar el archivo requiere verificar una planilla ficticia autorizada |
| Acceso Google | `.local/google.env` privado por entorno con `AUTH_GOOGLE_ENABLED` e ID público `AUTH_GOOGLE_CLIENT_ID`; autorizaciones exactas y vínculos en PostgreSQL | Operador custodia el archivo `0600` y el acceso al proyecto Google. El ID público identifica al cliente web; este flujo usa ID tokens verificados sin secreto de cliente OAuth. Preparar o revocar cuentas mediante [el comando existente](../LOCAL.md#acceso-google-opcional); los ID tokens y cookies del navegador se mantienen privados |
| Publicación y Azure | Token GHCR efímero y OIDC; la identidad federada puede ejecutar sobre la VM | Revisar accesos efectivos a la VM y sujetos federados. Las ramas permanentes comparten esa capacidad operativa sobre el host. AWS usa las credenciales y Parameter Store descritos en [su guía](../aws/README.md#verificación-de-seguridad) |
| Respaldos | `backups/*.dump` privado por entorno; `deploy.sh` ejecuta `pg_dump -Fc` y verifica su índice | El código revisado no aplica cifrado de archivo ni define una clave de respaldo. El cifrado de archivo, la copia privada fuera de la VM y la restauración comprobada requieren su procedimiento operativo |

Registrar el resultado de las consultas y los accesos autorizados en la evidencia de revisión del entorno. Mantener explícitos los valores que no se pudieron comprobar. Contrastar el resultado con esta guía antes de decidir cambios de red, cifrado o credenciales.

## Habilitar Google en un entorno

Cada entorno admite un archivo opcional `/opt/cenit/<entorno>/.local/google.env`, leído únicamente por `app`. Compose debe admitir `env_file.required` (Docker Compose 2.24 o posterior). Si el archivo falta, el proveedor permanece deshabilitado y el acceso local sigue disponible. El archivo pertenece al entorno de la VM y se conserva entre entregas; `deploy.sh` regenera `.env` sin sobrescribirlo.

El operador crea o edita ese archivo con permisos `0600`, dentro del directorio privado del entorno, con estos valores de ejemplo. El ID se sustituye por el ID público del cliente web del proyecto.

```dotenv
AUTH_GOOGLE_ENABLED=true
AUTH_GOOGLE_CLIENT_ID=123456789-example.apps.googleusercontent.com
```

Registrar el origen HTTPS exacto del entorno en Google Auth Platform y añadir las cuentas de prueba si la aplicación sigue en modo de pruebas. El cliente usa Google Identity Services con callback en ventana emergente; las URLs de redirección se dejan vacías. Sólo se configura el ID público del cliente. La autorización exacta de correos se prepara antes del primer ingreso directo con Google mediante el [procedimiento Google](../LOCAL.md#acceso-google-opcional). Cada base conserva sus propias autorizaciones y vínculos.

En staging, el archivo privado admite además `AUTH_GOOGLE_STAGING_EMAILS` con los correos exactos aprobados, separados por coma. Compose identifica el entorno mediante `CENIT_ENV`. Una lista de staging en otro entorno impide el arranque. Cada correo de la lista todavía requiere una autorización individual asociada a una cuenta Cenit activa con su rol.

Aplicar la configuración mediante la siguiente entrega habitual de Actions al entorno. Comprobar `GET /api/v1/auth/google` después de la entrega. Debe devolver `enabled: true` y el ID esperado. Un `404` indica que el destino todavía no publica ese endpoint; `enabled: false` requiere revisar configuración y formato del ID. Un readiness correcto acredita salud del runtime, mientras que el recorrido Google se comprueba con una cuenta autorizada.

Para aceptar el recorrido, autorizar previamente una cuenta institucional activa y entrar directamente con Google sin vinculación local previa; cerrar sesión y repetir el ingreso. No configurar excepciones personales locales en este entorno. Verificar cuenta, rol, permisos y foto en perfil y menú lateral; cerrar sesión y comprobar que el API vuelve a rechazar consultas protegidas. Registrar fecha, entorno, SHA entregado, casos y resultados, sin JWT, cookies ni credenciales. Las pruebas automáticas con identidades ficticias complementan este recorrido. La aprobación de otro integrante se registra en el PR o Jira.

Para deshabilitar Google en una entrega posterior, establecer `AUTH_GOOGLE_ENABLED=false` en el archivo del entorno y realizar la entrega habitual. Retirar el permiso de una cuenta concreta requiere además el comando explícito `revoke`, que invalida sus sesiones Google según el contrato documentado.

## Publicar el catálogo académico (operación explícita)

Responsable: quien opera el despliegue Azure, con revisión del catálogo por el equipo académico/backend. La entrega instala el cargador compilado, `diagrama-r2` y sólo sus fuentes de imagen/cotejo en la misma imagen de aplicación. No necesita `tsx`, dependencias de desarrollo, clonar el repositorio ni compilar en la VM. El servicio `catalog` usa un perfil explícito y la credencial de `cenit_migrator`; no se ejecuta al arrancar la aplicación ni durante CD.

Primero integrar estos cambios y esperar la entrega correcta de `develop` para staging. Producción requiere su propia entrega revisada a `main` y una carga separada: las bases son independientes. Una imagen anterior no contiene este cargador; no improvisar INSERTs ni cambiar la credencial de la aplicación para resolverlo.

En Azure Portal, abrir la VM confirmada en `config.json`, **Run command → RunShellScript** (ejecuta como root). También puede usarse el agente Azure con la CLI autenticada del operador; no habilitar SSH público. Ejecutar el siguiente bloque completo, comenzando con `staging`. Para producción cambiar únicamente `CENIT_TARGET=production`, después de revisar y autorizar ese destino.

El bloque se serializa con las entregas, verifica la imagen instalada, comprueba el catálogo sin escribir, crea/verifica un respaldo y luego publica en una transacción. Si falta la herramienta o falla la verificación, se detiene antes de cargar. No imprime credenciales.

```bash
bash <<'CENIT_CATALOG'
set -Eeuo pipefail
umask 077
CENIT_TARGET=staging
[[ $EUID == 0 && $CENIT_TARGET =~ ^(staging|production)$ ]]
exec 9>/run/lock/cenit-azure.lock
flock -w 600 9
cd "/opt/cenit/$CENIT_TARGET"
[[ -f current.json && -f .env && -f compose.yaml && ! -f migration-blocked ]]
dc() { docker compose --env-file .env -f compose.yaml "$@"; }

# El proyecto y la imagen efectivos deben coincidir con la entrega instalada.
dc --profile catalog config --format json > /run/cenit-catalog-config.json
python3 - "$CENIT_TARGET" <<'PY'
import json, sys
from pathlib import Path
config = json.loads(Path('/run/cenit-catalog-config.json').read_text())
current = json.loads(Path('current.json').read_text())
assert config['name'] == 'cenit-' + sys.argv[1], 'Proyecto incorrecto'
assert config['services']['catalog']['image'] == current['image'], 'Imagen incorrecta'
print('Destino:', sys.argv[1], 'Commit:', current['commit'], 'Imagen:', current['image'])
PY
rm /run/cenit-catalog-config.json
dc config --quiet
dc run --rm --no-deps --pull never catalog --check

install -d -m 700 backups
backup="backups/catalog-$(date -u +%Y%m%dT%H%M%SZ).dump"
dc exec -T db pg_dump -U cenit_admin -d cenit_demo -Fc > "$backup.partial"
dc exec -T db pg_restore --list < "$backup.partial" >/dev/null
mv "$backup.partial" "$backup"
printf 'Respaldo verificado: %s\n' "$backup"

dc run --rm --no-deps --pull never catalog --publish
dc exec -T db psql -U cenit_admin -d cenit_demo -v ON_ERROR_STOP=1 -c "
SELECT v.version, v.status,
 (SELECT count(*) FROM cenit.academic_courses c WHERE c.version_id=v.id) AS asignaturas,
 (SELECT count(*) FROM cenit.academic_prerequisite_edges e WHERE e.version_id=v.id) AS relaciones,
 (SELECT sum(credits) FROM cenit.academic_courses c WHERE c.version_id=v.id) AS sct
FROM cenit.academic_versions v
WHERE v.plan_id='nutricion-dietetica' AND v.version='diagrama-r2';"
CENIT_CATALOG
```

Resultado esperado: `diagrama-r2`, `published`, **52 asignaturas, 43 relaciones y 305 SCT**. Repetir la carga del mismo contenido devuelve `unchanged`, sin duplicar. Una versión existente con contenido diferente se rechaza; no editar SQL, borrar versiones ni forzar sobrescrituras. Ante fallo, conservar el respaldo y revisar el estado; no restaurarlo automáticamente. El `--check` verifica estructura y hashes, no certifica aceptación institucional.

Comprobación funcional: iniciar sesión como docente o estudiante en el entorno elegido y abrir `/academico`; pulsar «Volver a consultar» o recargar. Si ya estaba publicada `2027-r1`, seleccionar `diagrama-r2` en «Versión del plan»: la selección inicial no cambia automáticamente. Revisar Inocuidad, APS y Módulo integrador. La API autenticada `GET /api/v1/academic/plans` debe incluir la versión y `GET /api/v1/academic/plans/nutricion-dietetica/versions/diagrama-r2` debe devolver su contenido. Un administrativo no tiene acceso a estas consultas.

La operación no crea usuarios, historiales ni adscripciones y no mueve los existentes. Si un estudiante tiene historial de otra versión aparecerá el aviso correspondiente; si no tiene historial, no se inventa uno para mostrar avance. El año oficial y la aceptación institucional de las reglas siguen pendientes. Para una versión futura, preparar y revisar sus archivos/fuentes en otra entrega; este procedimiento publica únicamente el catálogo empaquetado y verificado.

## Diagnóstico y recuperación

Responsable: operador del destino, con revisión backend/BD si hay migraciones o datos afectados. Usar Azure Run Command sobre la VM confirmada; conservar privados los logs y correlacionar errores de API mediante `X-Request-Id`, sin copiar formularios, cookies o credenciales a tickets. No compartir `.env` ni las URLs de conexión.

### Inspección sin modificar datos

Ejecutar este bloque completo desde RunShellScript en la VM confirmada. Elegir el entorno explícitamente; los comandos no detienen ni recrean servicios:

```bash
bash <<'DIAGNOSTICO'
set -eu
CENIT_TARGET=staging
case "$CENIT_TARGET" in staging) CENIT_CHECK_PORT=8082;; production) CENIT_CHECK_PORT=8081;; *) exit 1;; esac
cd "/opt/cenit/$CENIT_TARGET"
dc() { docker compose --env-file .env -f compose.yaml "$@"; }
python3 - <<'PY'
import json
from pathlib import Path
current = json.loads(Path('current.json').read_text())
print({key: current[key] for key in ('commit', 'runNumber', 'image', 'ocrImage')})
print('migration-blocked:', Path('migration-blocked').exists())
PY
dc ps -a
df -h /opt/cenit
docker stats --no-stream
systemctl --no-pager status docker caddy || true
curl --max-time 5 -i "http://127.0.0.1:$CENIT_CHECK_PORT/health/live"
curl --max-time 5 -i "http://127.0.0.1:$CENIT_CHECK_PORT/health/ready"
DIAGNOSTICO
```

Si es la primera entrega y aún no existe `current.json`, revisar la ejecución fallida en Azure; no crear ese archivo manualmente. Para logs privados: `dc logs --tail 80 app db ocr` y `journalctl -u caddy -n 80 --no-pager`. Para comprobar OCR desde su propia red/proceso: `dc exec -T ocr python -c "import urllib.request; print(urllib.request.urlopen('http://127.0.0.1:8090/health/live', timeout=3).read().decode())"`. Los [health y sus límites](../LOCAL.md#comprobar-salud-sin-confundirla-con-aceptación) explican por qué readiness correcto no acredita OCR ni un catálogo cargado.

| Síntoma | Diagnóstico y siguiente paso |
| --- | --- |
| CI o construcción fallidos | No se publica una nueva entrega. Corregir la rama y repetir CI; no instalar manualmente una imagen para eludirlo |
| `AADSTS700213`, descarga GHCR o agente fallidos | Comprobar rama/sujeto OIDC, permisos acotados, digests y ejecución Azure. El estado de ARM por sí solo no acredita que el script haya terminado |
| Readiness local 503 | Revisar PostgreSQL, ledger, permisos y columnas requeridas. No ejecutar semillas, modificar hashes ni recrear la base |
| Readiness local 200 y HTTPS público falla | Revisar DNS, certificado, Caddy y loopback del entorno. El último paso HTTPS del workflow ocurre después de `current.json`; su fallo no dispara el rollback interno del script |
| Login 401 / escritura 403 | Sesión ausente o credencial rechazada / rol u Origin no autorizado. Comprobar cuentas preparadas, origen exacto y cookie Secure sobre HTTPS. No confundir 504 con contraseña incorrecta |
| 502/504, reinicios o lentitud | Revisar estado, logs, memoria, disco y procesos de ambos entornos antes de reiniciar. No aumentar recursos ni detener servicios ajenos sin decisión del operador |
| Extracción 503 con compras disponibles | Revisar salud/capacidad de OCR, `OCR_URL`, clave y tiempo máximo. Reintentar de forma controlada; no reemplazar la respuesta por un ejemplo |
| Malla vacía | Confirmar versión publicada mediante el API y ejecutar la carga explícita si falta. No migrar historiales ni crear alumnos para simular disponibilidad |

### Recuperación de aplicación y migraciones

1. Revisar Actions y el Run Command fallido, el SHA/digests, `current.json` y el estado de los contenedores. La entrega mantiene el lock `/run/lock/cenit-azure.lock`; no interrumpir ni competir con una migración en curso.
2. Si el migrador llegó a iniciarse, `deploy.sh` conserva la configuración candidata, deja `migration-blocked` y escribe `recovery-required.json`; no restaura ni arranca la imagen previa. No retirar esos marcadores para habilitar otra entrega.
3. El responsable de BD contrasta ledger, hashes, copia y resultado de la transacción con las migraciones empaquetadas. La imagen de `origin/main` en `c6f9189` consulta columnas retiradas por `0014`. Seleccionar los digests de aplicación y OCR de un artefacto revisado que haya pasado el ensayo sobre el esquema exacto resultante. La identificación y el ensayo de ese artefacto son condiciones de entrega.
4. En una recuperación autorizada, tomar el lock de entrega del proveedor y usar el Compose y el entorno conservados. Verificar que los digests están disponibles y que sus etiquetas OCI corresponden al SHA revisado. Activar exclusivamente `app` y su OCR con esos digests, conservando los secretos y el volumen existente. `docker compose --env-file .env -f compose.yaml up -d --pull never --wait app` aplica los valores de imagen exportados para la operación. Sólo después de comprobar salud y recorridos, registrar los digests activos y el resultado y retirar explícitamente `migration-blocked`/`recovery-required.json`. Conservar `current.json` como evidencia de la última entrega completa. La siguiente entrega revisada usa un número de ejecución posterior.
5. Tras recuperar, comprobar readiness local y HTTPS, login de los tres roles, compras conservadas, catálogo y OCR ficticio. Registrar el resultado en la revisión/incidencia con SHA/digests; no declararlo correcto sólo porque un contenedor está `running`.

### Respaldo y pérdida de datos

La entrega y la carga de catálogo crean dumps privados y comprueban su índice con `pg_restore --list`. Eso acredita un archivo legible, no un ensayo completo de restauración ni protección frente a perder la VM. Exportar un respaldo verificado fuera del host mediante el canal privado acordado; no incluirlo en el repositorio o en artefactos públicos.

Una restauración de datos requiere acordar destino, punto de recuperación y tratamiento de escrituras posteriores. Debe ensayarse primero en PostgreSQL separado, revisar integridad/roles y recorridos, y autorizar cualquier intervención sobre la base de aplicación. No hay restaurador automático ni un ensayo completo en Azure acreditado aquí; tampoco un objetivo de recuperación temporal acordado. Mantener ese trabajo como pendiente del operador, sin inventar un RTO/RPO ni ofrecer un comando que sobrescriba producción.

## DNS y transición

En el editor DNS que administra la zona de DigitalPlat, crear dos registros **A** hacia la IPv4 fija confirmada por Azure: nombre `@` y nombre `develop`, TTL 300–3600. Conservar los NS existentes. No asumir que cambiar NS crea esos registros. Antes de modificar otros A/AAAA/CNAME, revisar cuáles existen; un AAAA anterior puede enviar clientes a otro servidor. Para HTTPS directo, ambos nombres deben resolver a la VM y permitir 80/443.

Las ramas de tarea no despliegan. El líder crea los PR y promueve `develop` a `main`, con revisión independiente y CI.

Antes de retirar la instalación anterior: obtener un respaldo, transferir/verificar cuentas y datos necesarios, comprobar login de los tres roles, búsqueda/guardado/revisión de compras, malla, OCR real, HTTPS y persistencia tras recrear contenedores/reiniciar. Ensayar recuperación de aplicación fallida. Registrar commit/digests, tiempos y memoria de OCR en Chile.

Sólo después, detener los timers y servicios **de Cenit** en la VM compartida. Conservar respaldo y posibilidad de recuperación; no tocar Zableke, Jenkins, Tailscale del host ni borrar la base. La [guía de la instalación anterior](../README.md) reúne sus procedimientos de transición; su polling de releases no corresponde al workflow Azure.

## Instalación y comprobaciones

La instalación registrada usa el grupo `cenit-azure`, VM `cenit` B2als v2 en Chile Central, IPv4 fija **57.156.63.4**, SSD de 64 GiB e identidad/OIDC para `main` y `develop`. Consultar `config.json` y Azure antes de intervenir: un valor documentado no sustituye comprobar el recurso vigente.

Presupuesto Azure `cenit-until-december`: USD 180 trimestrales para octubre-diciembre, avisos al correo de la cuenta en 50/80/100 % (USD 90/144/180). No es un corte automático. Los IDs públicos están en `config.json`.

La integración del PR #22 en `develop`, commit `82452bd2fc45101b00eeeeadde833148511d8897`, tiene [CI correcto](https://github.com/Menderin/Cenit/actions/runs/39157939078) y [entrega correcta](https://github.com/Menderin/Cenit/actions/runs/39157939205) del 18 de octubre de 2026, incluida inferencia OCR sin red, despliegue y readiness HTTPS. Es evidencia de esa ejecución; no acredita por sí sola todos los recorridos con usuarios ni la recuperación de datos.

Al diagnosticar `AADSTS700213`, comparar el sujeto OIDC exacto de la rama con la federación; no ampliar roles ni admitir PRs para resolverlo. Bicep serializa las escrituras de federación con `@batchSize(1)`. Si Docker rechaza las opciones del tmpfs OCR, conservarlas como un único valor YAML entre comillas; CI comprueba la creación real del contenedor antes de entregar.

Antes de dar por completada la transición, verificar transferencia de cuentas/datos, recorridos con los tres roles, OCR con carga y recursos compartidos, recuperación y retiro del servidor anterior. Registrar los resultados en la ejecución o revisión correspondiente; mantener esta guía centrada en el procedimiento vigente.

## Carga académica en staging

Después de integrar y desplegar la imagen revisada por el procedimiento habitual, el operador puede cargar los dos programas de Nutrición y sus cursos elegidos desde el mismo respaldo autorizado. La operación es explícita y separada de CD: no se ejecuta por un merge y no admite producción. Se aplica al proyecto Compose `cenit-staging`, bajo `/opt/cenit/staging`; no utilizar la conexión local del piloto ni exponer PostgreSQL para ejecutarla.

Requisitos: respaldo `.archive` privado recibido por el canal autorizado; Python 3.11 o posterior en el nodo; Docker Compose; imagen del servicio `migrate` idéntica a la de `app`; migraciones de esa imagen ya aplicadas por la entrega normal; y un respaldo previo verificable del destino, con su recuperación ensayada. La imagen incorpora el importador compilado y los lectores Python; no requiere instalar Node, npm, tsx ni paquetes Python en el host. No construir imágenes ni hacer `git pull` en la VM para esta operación.

Obtener el script de la misma imagen que está ejecutándose, sin copiar datos del piloto:

```bash
cd /opt/cenit/staging
app=$(docker compose --project-name cenit-staging --env-file .env -f compose.yaml ps -q app)
docker cp "$app:/app/deploy/import-nutrition-staging.sh" ./import-nutrition-staging.sh
sudo bash ./import-nutrition-staging.sh /ruta/privada/bi_salud-20261126.archive preview
```

La vista previa verifica ambos catálogos, la huella de la fuente, las identidades y los lotes existentes. Sólo imprime conteos y una `confirmation`; no crea cuentas ni catálogos. Si hay identidades incompatibles o una transformación anterior diferente, detenerse y revisarlas; no borrar datos para forzar la carga. Los prerrequisitos permanecen pendientes salvo una revisión curricular separada ya aplicada; el importador no crea equivalencias nuevas ni cambia la matrícula de cuentas existentes.

Tras revisar los resultados, usar la confirmación exacta y la ruta del respaldo previo que el operador haya verificado:

```bash
sudo bash ./import-nutrition-staging.sh /ruta/privada/bi_salud-20261126.archive apply CONFIRMATION_SHA256 /ruta/privada/respaldo-staging-verificado.age
```

El script comprueba el proyecto de los contenedores `app` y `db`, usa los locks de entrega AWS/Azure y el secreto migrador del servicio `migrate`. La base debe ser `cenit_demo`, host interno `db`, rol `cenit_migrator` y contexto `staging`. La huella del respaldo previo se registra en el resultado; esto no reemplaza su ensayo de recuperación. No aplica migraciones ni usa credenciales runtime para cargar.

El respaldo se lee en memoria y la entrada privada viaja por una tubería al contenedor temporal; no se crean JSON/CSV con personas. Sólo se copian lectores de código a un directorio temporal privado, retirado al terminar. No usar `tee`, redirecciones de la entrada privada, trazas de shell ni logs con filas personales. Los resultados del importador son agregados.

Se esperan 56 estudiantes de `202610` y 108 de `201810`; dos identidades sin correo institucional quedan fuera. El cotejo puede incorporar 52 intentos del programa nuevo y 603 del antiguo, con su nombre de origen cuando está definido. Los bloques ambiguos u ocupados se informan y conservan pendientes. Cada lote base y su cotejo son etapas idempotentes: si una etapa falla, puede haber otras ya confirmadas; repetir con el mismo respaldo y confirmación completa lo pendiente sin duplicar ni sobrescribir notas.

Comprobar después por el API la búsqueda docente, una matrícula de cada catálogo, el nombre del electivo en tarjeta/detalle y el primer acceso Google autorizado del destino. En la vista sin estudiante se conservan los nombres genéricos de los bloques. Las pruebas de QA no sustituyen esta verificación ni la revisión independiente sobre el SHA integrado.
