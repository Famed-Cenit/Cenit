# Entrega en AWS (EC2 + Systems Manager)

AWS es el destino de entrega. La configuración usa un nodo EC2 ARM `t4g.small` en São Paulo (sa-east-1) para staging y producción, cada uno con su proyecto Compose, base, secretos y puerto loopback (8082 staging, 8081 producción). Caddy publica HTTPS en 80/443.

## Entornos de GitHub

El workflow `Cenit Release` entrega `develop` mediante `aws-staging` y `main` mediante `aws-production`. Los archivos compartidos de Compose y OCR siguen en `deploy/azure`. Las imágenes se construyen y verifican en `linux/arm64`; la ruta heredada de Azure (amd64) no puede desplegarlas.

Con `CENIT_AWS_PUBLIC_VERIFY=true` el job AWS comprueba además `https://<dominio>/health/ready`. Activarla sólo cuando el DNS apunte al nodo AWS.

## Configuración versionada

[`config.json`](config.json) fija la región, el documento de SSM, la ruta base del parámetro de GHCR, los dominios y los puertos. `run-command-aws.py` genera el Caddyfile y los orígenes autorizados desde ese archivo. Cada entorno protegido aporta el ID exacto de la instancia.

## Peso y caché del sitio

Caddy comprime las respuestas (`zstd` o `gzip`). La aplicación deja que el navegador guarde un año los archivos de `/assets/`, que cambian de nombre cuando cambia su contenido; la página, el API y los errores van con `Cache-Control: no-store`, así que una entrega nueva se ve al recargar.

## Recursos (lista cerrada)

Instancia EC2 `cenit-aws` (Ubuntu 24.04, ARM64, disco gp3 cifrado de 30 GB, IMDSv2 obligatorio), una Elastic IP, el grupo de seguridad `cenit-aws` (sólo TCP 80/443, sin SSH), el rol/perfil `cenit-ec2-node`, un bucket S3 privado para volcados, la identidad IAM de entrega y un AWS Budget. [`provision.sh`](provision.sh) crea el rol, el grupo, la instancia y la IP de forma idempotente.

El SCP vigente durante la instalación impedía crear el proveedor OIDC. El flujo preparado usa credenciales IAM separadas en los entornos GitHub `aws-staging` y `aws-production`. Antes de habilitarlo, configurar y comprobar:

| Configuración | Staging | Producción |
| --- | --- | --- |
| Ramas autorizadas del entorno | Sólo `develop` | Sólo `main` |
| Secretos de entorno | `CENIT_AWS_ACCESS_KEY_ID` y `CENIT_AWS_SECRET_ACCESS_KEY` del usuario IAM de staging | Los mismos nombres con una identidad de producción |
| Variables | `CENIT_AWS_ACCOUNT_ID`, `CENIT_AWS_INSTANCE_ID`, `CENIT_BACKUP_BUCKET` y `CENIT_BACKUP_AGE_RECIPIENT` del entorno | Las mismas variables para producción |

Tras mover las credenciales y confirmar el corte, retirar las copias de nivel repositorio y revocar las llaves anteriores mediante una operación autorizada. Comprobar que una rama de tarea no puede iniciar un job que use esos entornos. Los dos jobs autorizados aún ejecutan como root en un nodo compartido. La separación de entornos en GitHub **no aísla** uno del otro en el host.

## Entrega

1. `deploy/aws/run-command-aws.py` valida: sólo `push` a `main`/`develop` de `Famed-Cenit/Cenit`, imágenes de Cenit fijadas por digest.
2. Guarda el token de lectura de GHCR del workflow en Parameter Store como `SecureString` bajo `/cenit/aws/ghcr-pull-token/<entorno>`. El texto del comando nunca lo contiene.
3. Envía `AWS-RunShellScript` al ID exacto de EC2 configurado. Comprueba que la única invocación correcta corresponde a ese ID.
4. [`deploy.sh`](deploy.sh) comparte los invariantes de Azure: verifica etiquetas de las imágenes, respaldo previo a migrar, migración con `deploy/migrate.cjs`, readiness local y Caddy. Si el esquema pudo cambiar y la activación falla, conserva la configuración candidata y requiere una imagen de recuperación compatible fijada por digest; no arranca la imagen anterior automáticamente.
5. Con la entrega ya confirmada, [`clean-images.sh`](clean-images.sh) borra las imágenes de Cenit que ningún entorno necesita, para que no se llene el disco. Conserva la instalada y la anterior de staging y de producción. No hace prune ni toca volúmenes u otras imágenes, y no borra nada si algún entorno tiene `recovery-required.json` o `migration-blocked`. Si la limpieza falla, la entrega sigue siendo válida.

Aplicar y verificar en IAM por identidad de entrega:

| Acción | Recurso |
| --- | --- |
| `ssm:SendCommand` | Sólo `arn:aws:ssm:sa-east-1::document/AWS-RunShellScript` y `arn:aws:ec2:sa-east-1:<cuenta>:instance/<id>` |
| `ssm:ListCommandInvocations` | `*` con condición de región `aws:RequestedRegion=sa-east-1`. La acción no admite un ARN de invocación |
| `ssm:PutParameter` | Sólo `arn:aws:ssm:sa-east-1:<cuenta>:parameter/cenit/aws/ghcr-pull-token/<entorno>` |

El perfil del nodo lee los dos parámetros y tiene permisos de respaldo limitados a los prefijos previstos. Confirmar el IAM efectivo, incluidas políticas heredadas y permisos KMS según la custodia de cada parámetro. Probar el rechazo de otra instancia, de otro documento y del parámetro del otro entorno antes de acreditar el control. [Referencia de autorización de SSM](https://docs.aws.amazon.com/service-authorization/latest/reference/list_awssystemsmanager.html).

## Respaldo cifrado y recuperación

Para una entrega AWS se detiene la aplicación antes de tomar la copia. Acordar la ventana y pausar las escrituras de operadores por fuera del API durante el corte. El volcado temporal se guarda en una carpeta privada, se comprueba con `pg_restore --list` y se cifra con `age`. El migrador sólo se inicia si S3 acepta el archivo cifrado y la lectura de vuelta coincide byte por byte. El script conserva una copia local cifrada y registra la ubicación externa en `current.json` o en el estado de fallo posterior al inicio del migrador.

Instalar `age` en el nodo existente durante la preparación autorizada. Configurar un bucket privado con bloqueo de acceso público, TLS y cifrado del lado de S3. Acotar el perfil EC2 a `s3:PutObject`, `s3:GetObject` y `s3:AbortMultipartUpload` sobre `arn:aws:s3:::<bucket>/cenit/<entorno>/*` para cada destino. Validar la propiedad del bucket antes de autorizar su uso. Entregar al nodo sólo el destinatario público de `age`. Custodiar y comprobar el uso de la clave privada fuera del nodo y de GitHub Actions. La copia consume almacenamiento S3 y operaciones de subida y lectura. Acordar la retención operacional según el presupuesto y la política del equipo. [Controles de S3](https://docs.aws.amazon.com/AmazonS3/latest/userguide/security.html).

### Copia diaria

El objetivo acordado es perder hasta 24 horas de cambios y recuperar el servicio en un máximo de 24 horas. El [timer](cenit-backup@.timer) lanza a las 06:00 UTC la [unidad de respaldo](cenit-backup@.service) para cada entorno habilitado. Usa el mismo bloqueo que la entrega y un volcado consistente de PostgreSQL con la aplicación en servicio. La unidad confirma la lectura desde S3 y registra la URI y SHA-256 en el journal. La copia diaria queda en S3 y se limpia del disco local temporal al terminar.

Para habilitar staging, instalar `backup.sh` en `/usr/local/lib/cenit/backup.sh` y las dos unidades en `/etc/systemd/system/` desde el SHA revisado. Crear `/etc/cenit/backup/staging.env` con propietario root y modo 0600. Definir `CENIT_AWS_REGION`, `CENIT_BACKUP_BUCKET` y `CENIT_BACKUP_AGE_RECIPIENT` con los valores del destino. Ejecutar `systemctl daemon-reload`, `systemctl start cenit-backup@staging.service` y verificar el journal y la copia. Después habilitar `cenit-backup@staging.timer` con `systemctl enable --now`. Repetir de forma independiente para producción cuando se autorice.

Configurar una alerta si falta una copia verificada antes de superar el objetivo de 24 horas. Verificar también un fallo del servicio y el reintento de la copia. Preparar dos copias al mes en otra custodia y comprobar al menos una restauración desde ese destino. Activar registros de acceso y CloudTrail para el bucket y métricas de CloudWatch para operación según la retención acordada. Las copias adicionales, las lecturas de verificación y el registro de eventos tienen costo. [Consistencia de pg_dump](https://www.postgresql.org/docs/17/app-pgdump.html) · [Precios de S3](https://aws.amazon.com/s3/pricing/).

Para ensayar la restauración, recuperar una copia cifrada de QA desde otro equipo, cotejar su SHA-256 con `backupSha256` y descifrarla con la identidad de QA. Verificar `pg_restore --list` y preparar PostgreSQL exclusivo de QA con los roles del arnés existente. Restaurar con `--single-transaction --exit-on-error` en una base vacía del mismo servidor de QA, sin precrear el esquema incluido en el dump. Comparar ledger, permisos y los IDs ficticios esperados. Repetir acceso, listado y nueva escritura con los roles separados. Registrar duración, hash, punto de recuperación y prueba de lectura desde fuera del nodo. Recomendar la entrega exige ese ensayo.

Para recuperar una aplicación después de `0014`, conservar PostgreSQL y comprobar qué migraciones se confirmaron. Seguir la recuperación por imagen compatible fijada por digest en la guía compartida. Las escrituras posteriores al respaldo permanecen en la base cuando se recupera la aplicación. Si una incidencia también impide usar esa base, determinar y conciliar esas escrituras antes de autorizar una restauración real. Este volcado anterior al corte no acredita recuperación a un punto posterior. [Recuperación de aplicación y migraciones](../azure/README.md#recuperación-de-aplicación-y-migraciones).

## Transferir compras ficticias a staging

[`transfer-staging-purchases.mjs`](transfer-staging-purchases.mjs) mueve sólo cabeceras y líneas de Compras. Desde la raíz del repositorio, preparar un directorio privado fuera de Git y usar el archivo de conexión `DATABASE_URL_FILE` de cada entorno. Ejecutar `node deploy/aws/transfer-staging-purchases.mjs export ARCHIVO` contra el origen local verificado. El archivo nuevo queda con modo 0600. Cifrarlo antes de llevarlo a otro host y descifrarlo en un directorio privado temporal del destino.

Después de migrar el destino al esquema vigente y verificar un respaldo restaurable, usar el proyecto Compose `cenit-staging` desde `/opt/cenit/staging`. Ejecutar la herramienta en un contenedor temporal del servicio `app`, con su conexión habitual a PostgreSQL y el script revisado y el archivo montados como sólo lectura. El UID del servicio debe poder leer el archivo privado. Para la vista previa, sustituir las rutas y el UUID de la cuenta administrativa activa que figurará como responsable de las altas nuevas:

```bash
docker compose --project-name cenit-staging --env-file .env -f compose.yaml \
  run --rm --no-deps -T \
  -v /ruta/revisada/transfer-staging-purchases.mjs:/app/deploy/transfer-staging-purchases.mjs:ro \
  -v /ruta/privada/compras.json:/run/cenit-transfer.json:ro \
  app node /app/deploy/transfer-staging-purchases.mjs preview /run/cenit-transfer.json UUID_CUENTA
```

Confirmar los totales y los cambios de cabecera de la vista previa. Ejecutar el mismo comando en el mismo destino con `apply /run/cenit-transfer.json UUID_CUENTA HUELLA` en lugar de `preview /run/cenit-transfer.json UUID_CUENTA`.

La aplicación vuelve a comprobar la huella con las tablas bloqueadas durante el cambio. Detiene la carga si encuentra compras exclusivas del destino, diferencias en líneas compartidas o una operación ya eliminada para la cuenta importadora. Actualiza la versión de las cabeceras que cambian y conserva la autoría, las líneas y los identificadores de las compras existentes. Las cuentas, las sesiones y la configuración quedan fuera de la transferencia. Comprobar los totales al terminar y eliminar el archivo temporal de la operación. Producción arranca con el esquema migrado y la tabla de Compras vacía mediante su preparación explícita. El workflow de entrega conserva los datos existentes.

## Verificación en el nodo

Con ambos entornos activos, medir memoria (`free -m`, `docker stats --no-stream`) y repetir la medición del OCR con la imagen vigente antes de dar la capacidad por buena. El nodo crea 2 GB de swap como margen.

## Verificación de seguridad

Registrar fecha, destino AWS, entorno, SHA e imágenes de `current.json` y la ejecución de Actions. Revisar si el paso `Verify public HTTPS` se ejecutó; su omisión requiere comprobar HTTPS por separado en los dominios de `config.json`, con validación del certificado. Comprobar salud, acceso con cuenta ficticia autorizada, cookie `Secure`/`HttpOnly`/`SameSite=Lax`, cierre y rechazo de Origin ajeno.

El [diagnóstico acotado del host](../azure/README.md#diagnóstico-acotado-en-la-vm) también sirve en este nodo mediante Systems Manager, porque ambos destinos usan la misma estructura `/opt/cenit/<entorno>` y Compose. Comprueba SHA/digests, puertos, redes, permisos de archivos y separación de credenciales de aplicación/migrador sin imprimir contraseñas. Los comandos `az` corresponden al destino Azure.

El operador debe aportar además la configuración efectiva de EC2/EBS y sus grupos de seguridad. Contrastar discos adjuntos, cifrado EBS y referencia de clave KMS, IMDSv2, entrada de 80/443 y ausencia de exposición pública de PostgreSQL/OCR. El disco cifrado declarado en `provision.sh` requiere cotejo con el volumen instalado. El run 46098529629 sobre `974b405` registró ejecución correcta de Systems Manager y omitió HTTPS público. Quedan pendientes los digests instalados, el respaldo externo y la restauración de SCRUM-130/131.

La [custodia de secretos compartidos](../azure/README.md#custodia-y-cambios-de-secretos) cubre PostgreSQL, procedencia, Google y Sheets. Para AWS, registrar responsables y referencias de las credenciales de entorno y de la clave privada de respaldo por el canal privado de operación.

## Importar Nutrición en staging

La [operación académica compartida](../azure/README.md#carga-académica-en-staging) incorpora ambos catálogos y sus electivos desde el respaldo autorizado, con vista previa y confirmación. Se ejecuta después de la entrega normal, bajo el lock del nodo, usando el secreto migrador de `cenit-staging`. No carga producción, no copia la base del piloto ni ejecuta semillas desde CD. Consultar allí los requisitos, comandos y verificaciones; no omitir el respaldo previo.
