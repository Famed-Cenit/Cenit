# Cenit en Dokploy UCN

Destino preparado: `https://eic-proyectos.ucn.cl/fasol/cenit/`, desde la rama `feat/dokploy-cenit`. Es un despliegue adicional y separado del de AWS; conserva su propia base, volumen, credenciales e imágenes. Esta guía prepara la operación; no acredita que EIC haya encaminado la ruta, que Dokploy sea accesible desde Actions ni que se haya desplegado en el servidor.

## Aplicación y ruta

La imagen de Dokploy se compila con `--build-arg CENIT_BASE_PATH=/fasol/cenit`. Vite antepone ese prefijo a los archivos y a las peticiones API; React Router lo usa como `basename`. El servidor recibe las rutas internas sin el prefijo, porque el proxy lo retira. El mismo valor queda en la imagen para emitir y eliminar las cookies de sesión y Google dentro de su ruta pública. No cambiarlo sólo mediante una variable runtime: cambiar el montaje exige reconstruir la imagen. El valor por defecto `/` conserva los destinos actuales.

En Dokploy, dentro del proyecto **Cenit**, entorno **staging**, crear **Docker Compose**, tipo **Docker Compose**, proveedor **Raw**. Mantener el nombre del servicio y el proyecto estables para reutilizar el volumen. No conectar el repositorio con autodespliegue por cada push: la publicación de este destino pasa primero por Actions. Usar Docker Compose 2.23.1 o posterior, con soporte de `configs.content` y secretos procedentes del entorno.

El Compose generado incluye `app`, PostgreSQL, OCR y dos operaciones explícitas: `migrate` y `academic-import`. Sólo `app:3000` se conecta al dominio; PostgreSQL y OCR no publican puertos en el host. La preparación inicial crea roles separados y el esquema vacío, sin usuarios de Cenit, compras ni historiales. El migrador usa su propio secreto.

## Imagen y Compose portables

El workflow **Cenit Dokploy** llama primero al CI habitual y después prueba el build prefijado en Chromium detrás de un proxy que retira el prefijo. Compila/verifica la imagen sin publicarla mientras no se habilite la publicación. Para publicar, configurar el entorno GitHub **dokploy-staging**:

| Variable | Valor |
| --- | --- |
| `CENIT_DOKPLOY_PUBLISH_ENABLED` | `true` después de preparar el entorno |
| `CENIT_DOKPLOY_OCR_IMAGE` | Digest de una imagen OCR ya comprobada: `ghcr.io/famed-cenit/cenit-ocr@sha256:…` |

Autorizar el permiso de publicación en GHCR. La imagen adicional se llama `ghcr.io/famed-cenit/cenit-dokploy`; su etiqueta identifica SHA/ejecución/intento y el Compose utiliza su digest. El workflow no modifica las imágenes ni el destino de `release.yml`. La exclusión de esta rama en el push del workflow habitual evita ejecutar CI dos veces; **Cenit Dokploy** lo invoca mediante `workflow_call`. Los PR siguen ejecutando el CI habitual.

Descargar el artefacto `cenit-dokploy-<SHA>` y pegar su `compose.yaml` en el editor Raw. Contiene imágenes fijadas y el inicializador versionado incorporado como configuración; no requiere clonar el repositorio ni montar rutas del PC. No contiene credenciales. Guardar el Compose y configurar en Dokploy acceso de lectura a GHCR si los paquetes son privados.

También puede prepararse el mismo archivo desde un checkout de la rama, indicando los dos digests revisados:

```powershell
python deploy/dokploy/prepare.py --app-image "ghcr.io/famed-cenit/cenit-dokploy@sha256:<digest-app>" --ocr-image "ghcr.io/famed-cenit/cenit-ocr@sha256:<digest-ocr>" --output tmp/dokploy/compose.yaml
```

## Credenciales y primera instalación

Generar una configuración NUEVA para este destino, una sola vez:

```powershell
python deploy/dokploy/prepare.py --private-env .local/dokploy/dokploy.env
```

El archivo es privado e ignorado por Git. Sus seis variables contienen contraseñas hexadecimales distintas, las dos conexiones internas y la clave de procedencia de capturas. El comando se niega a sobrescribirlo; no imprimirlo en logs ni adjuntarlo al PR. Copiar su contenido al apartado **Environment** del servicio Dokploy por el canal privado del equipo. Conservarlo en el gestor de secretos acordado. No reutilizar los secretos del piloto ni cambiar contraseñas de un volumen existente desde la interfaz: eso no actualiza las cuentas PostgreSQL.

El primer despliegue arranca PostgreSQL y OCR. El API puede permanecer sin readiness hasta aplicar el esquema. Con la ruta y el proyecto Compose que muestra el log de Dokploy, ejecutar la operación separada del **mismo archivo e imagen**:

```bash
docker compose --project-name <proyecto-dokploy> --env-file <archivo-env-dokploy> -f <compose-generado-dokploy> --profile migration run --rm migrate
```

Usar la terminal del servidor y los nombres/rutas exactos de su despliegue; no utilizar `cenit-local` ni `cenit-staging` por suposición. Verificar el resultado del migrador y `/health/ready` dentro de `app`. Repetir las migraciones es idempotente. Las entregas posteriores que añadan SQL requieren la misma operación explícita y un respaldo previo verificado; el botón Deploy y la API de entrega no ejecutan el perfil `migration`. No hay semillas ni resets automáticos. Las cuentas iniciales y la importación académica son operaciones separadas.

## Dominio, proxy y Google

Coordinar con EIC el encaminamiento de **sólo** `/fasol/cenit` al Dokploy correcto, conservando host y consulta. La ruta del navegador debe seguir incluyendo el prefijo y el prefijo debe retirarse exactamente una vez antes de llegar a `app`. Si EIC ya lo retira, acordar la configuración del proxy intermedio antes de añadir otro Strip Path.

En **Domains** del servicio Compose, configurar:

| Campo | Valor |
| --- | --- |
| Host | `eic-proyectos.ucn.cl` |
| Path | `/fasol/cenit` |
| Service | `app` |
| Container port | `3000` |
| Internal path | `/` |
| Strip Path | Activado cuando este Dokploy recibe el prefijo completo |
| HTTPS | Según el certificado/terminación que administre EIC |

Redeplegar después de cambiar dominios de un Compose. Comprobar también la dirección sin barra final y la recarga directa de `/fasol/cenit/academico`. No apropiarse del dominio raíz ni de las rutas de otros proyectos.

Configurar `CENIT_TRUSTED_PROXY_IP` sólo con la IP verificada del proxy inmediato si se necesita distinguir clientes para límites de acceso. Dejarlo vacío conserva la desconfianza en cabeceras reenviadas; no habilitar confianza global en proxies. Con varios usuarios, revisar este punto antes de la marcha blanca porque compartirían el límite del proxy.

El origen permitido por Cenit es `https://eic-proyectos.ucn.cl`, sin ruta. En el cliente OAuth web de Google registrar ese mismo origen JavaScript y los usuarios de prueba si corresponden. Definir `AUTH_GOOGLE_ENABLED=true` y el ID público en `AUTH_GOOGLE_CLIENT_ID` de Dokploy. El flujo vigente usa una ventana emergente, sin callback nuevo por el prefijo. La lista de usuarios autorizados sigue gestionándose en Cenit y no se deduce del dominio.

## Entrega automática opcional

Una vez instalada y verificada la primera versión, la API puede actualizar sólo el Compose del servicio Raw y solicitar Deploy. Configurar estas variables del entorno GitHub **dokploy-staging** y su secreto:

| Configuración | Valor |
| --- | --- |
| `DOKPLOY_URL` | Origen HTTPS del panel, sin `/api` ni ruta |
| `DOKPLOY_COMPOSE_ID` | ID del servicio Compose de Cenit |
| `DOKPLOY_ENVIRONMENT_ID` | ID del entorno staging de ese servicio |
| Secreto `DOKPLOY_API_KEY` | Clave del operador con acceso al servicio |
| `CENIT_DOKPLOY_DEPLOY_ENABLED` | `true` sólo tras verificar instalación, red y primera entrega |

El servicio debe conservar el marcador `# Cenit Dokploy /fasol/cenit` del Compose generado. `deliver.py` comprueba ID, entorno, tipo Raw y marcador antes de cambiarlo. No envía variables privadas, dominios ni ajustes de volumen. Solicita Deploy con `freshVolumes: false`; no aplica SQL ni importa estudiantes. Una respuesta correcta acredita **solicitud**, no disponibilidad ni identidad de la versión servida: verificar logs, SHA/digests del contenedor y el recorrido público. Si se actualizó el Compose pero falló la solicitud, comprobar el panel antes de repetir. Para volver a una imagen anterior, reutilizar su artefacto revisado y evaluar antes compatibilidad de esquema; no restaurar ni borrar volúmenes automáticamente.

El runner de Actions debe alcanzar el panel por HTTPS. Si Dokploy sólo es accesible en la red UCN, mantener la entrega automática apagada y realizar la primera instalación con el artefacto; acordar después un runner de entrega con acceso a esa red, separado de los PR. No exponer el panel ni instalar un runner genérico por iniciativa de este procedimiento.

## Estudiantes y comprobación

Usar el mismo `.archive` privado autorizado y [los lectores de ambos catálogos](../LOCAL.md#importar-ambos-programas-con-sus-electivos). No transferir la base del PC ni subir el dump a Git. La operación `academic-import` recibe el paquete privado por entrada estándar, con `preview` o `apply CONFIRMATION_SHA256 BACKUP_SHA256`; conserva las restricciones del receptor de staging. Copiar los lectores desde la misma imagen y ejecutarlos en memoria como explica la [operación académica](../azure/README.md#carga-académica-en-staging), sustituyendo únicamente el wrapper de proyecto fijo por el Compose y perfil `academic-import` de Dokploy. El wrapper `import-nutrition-staging.sh` tiene destino `/opt/cenit/staging` y no debe ejecutarse sin adaptar en Dokploy. Una carga real requiere su revisión de conteos y respaldo, separada de Deploy.

Antes de declarar operativo: comprobar archivos sin 404, acceso local, perfil, cierre y expiración, acceso Google real, recarga de rutas, compra ficticia/OCR y una matrícula de cada catálogo después de su carga autorizada. Probar la sesión y que no se envíe a rutas de otros proyectos. Sheets queda apagado en este Compose hasta configurar y verificar su destino propio. La prueba local usa sólo datos ficticios y no confirma DNS, TLS, recursos del nodo ni credenciales reales.

Referencias: [Compose y dominios](https://docs.dokploy.com/docs/core/docker-compose/domains), [API Compose](https://docs.dokploy.com/docs/api/compose).
