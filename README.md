# Cenit

Cenit es una plataforma web para organizar información administrativa y facilitar la consulta académica de Nutrición y Dietética en la Facultad de Medicina de la Universidad Católica del Norte, sede Coquimbo.

El Project Charter contempla Compras, Personal, Bienes y consulta académica. Los cuatro están disponibles en la aplicación; los campos y reglas de Personal y Bienes son una propuesta que falta validar con la Facultad.

## Qué se puede consultar

- **Compras:** recuperar candidatos desde una captura PNG/JPEG con OCR local, revisarlos y conservar explícitamente una copia; buscar, filtrar, consultar, validar localmente y eliminar desde el detalle con confirmación.
- **Inicio administrativo:** contadores y monto pendiente de las compras guardadas, actualizados desde PostgreSQL.
- **Personal:** Comisión de servicios y Solicitud de permiso, con sugerencias de funcionarios, vista previa y PDF de una hoja carta para firmar. El contenido de cada solicitud no se guarda.
- **Bienes:** inventario con ficha e historial, entregas y préstamos con su documento para firmar, devoluciones y responsables.
- **Académico:** malla de Nutrición por semestre, detalle de asignaturas e historiales ficticios; el estudiante consulta su propio avance y el docente busca estudiantes por nombre/RUT.
- **Administrar:** el administrador del sistema gestiona las cuentas, define quién ingresa con Google y crea o edita las mallas; también consulta qué módulos abre cada rol.
- **Acceso:** cuentas con contraseña local o con Google, un rol por cuenta (administrativo, docente, estudiante o administrador del sistema) y sesión fija de dos horas. No hay registro público; el administrador puede habilitar que un estudiante obtenga su cuenta al entrar con su correo UCN.

Cenit complementa los sistemas institucionales: no usa la API de Oracle, no cambia sus registros ni realiza pagos o aprobaciones oficiales. La extracción requiere revisión humana y no guarda automáticamente. Los prerrequisitos cuya interpretación no está validada se muestran como pendientes; la malla no evalúa habilitación ni ofrece simulación. Los datos de demostración y de pruebas son ficticios.

## Por dónde empezar

| Necesidad | Documento |
| --- | --- |
| Instalar, configurar y ejecutar localmente | [Entorno local](deploy/LOCAL.md) |
| Comprender módulos, componentes, contratos y límites | [Diseño de software (SDD)](Docs/ARQUITECTURA.md) y [mapa de composición](Docs/ARQUITECTURA.md#composición-y-dependencias-entre-módulos) |
| Consultar el índice del SDD restaurado y el mapa del código | [SDD](AGENTS/SDD.md) y [Estructura](AGENTS/ESTRUCTURA.md) |
| Revisar criterios, pruebas y resultados | [Pruebas y aceptación](Docs/PRUEBAS-Y-ACEPTACION.md) |
| Entender CI/CD y el flujo de una release | [Entrega en AWS](deploy/aws/README.md#entrega) |
| Diagnosticar y recuperar el destino | [Verificación en AWS](deploy/aws/README.md#verificación-de-seguridad) y [respaldo y recuperación](deploy/aws/README.md#respaldo-cifrado-y-recuperación) |
| Cargar los catálogos de Nutrición en staging | [Operación académica explícita](deploy/aws/README.md#importar-nutrición-en-staging) |
| Contribuir, preparar commits y revisar cambios | [Guía de colaboración](CONTRIBUTING.md) |
| Trabajar con un agente | [Instrucciones para agentes](AGENTS.md) |
| Reproducir la investigación OCR | [Experimentos de compras](experiments/purchases/README.md) |
| Consultar modelos OCR y licencias | [Modelos](apps/ocr/MODELS.md) |
| Mantener el servidor anterior durante la transición | [Instalación anterior](deploy/README.md) |

La documentación se actualiza con el producto; las versiones anteriores se consultan en Git. Jira conserva el backlog y las asignaciones. El Charter y las actas del proyecto definen el alcance acordado y la aceptación de los responsables; este repositorio conserva las instrucciones de la versión y su evidencia técnica. El formato de entrega documental confirmado es **Markdown del repositorio**, incluidos diagramas Mermaid editables; no se generan copias PDF/Word con otra versión de las decisiones.

## Herramientas

Frontend React/Vite/TypeScript; API REST Fastify; PostgreSQL y Drizzle; contratos TypeBox compartidos. OCR auxiliar Python/ONNX separado de las reglas de persistencia. Se usan npm workspaces y un único lockfile. Las versiones exactas se fijan en `.node-version`, `package.json`, `package-lock.json` y `deploy/images.lock.json`.

Antes de ejecutar comandos, preparar la conexión y las cuentas ficticias siguiendo la guía local. Los ejemplos siguientes no preparan una base nueva:

```sh
npm ci
npm run dev
```

Desarrollo abre Vite en `http://127.0.0.1:5173`; la API usa `3000`. La demo compilada se presenta en `http://127.0.0.1:8081`, con configuración y servicios descritos en [Entorno local](deploy/LOCAL.md). Las credenciales se consultan sólo en los archivos privados de preparación; no se incorporan a Git ni a capturas.

Para verificar código:

```sh
npm run typecheck
npm run lint
npm run test:unit
npm run build
```

Integración y navegador necesitan PostgreSQL exclusivo de pruebas; consultar sus requisitos antes de ejecutar `npm run test:integration` o `npm run test:e2e`. El catálogo se valida sin publicarlo con `npm run catalog:check`. Build compila contratos, API, cargador operativo y web; no migra ni prepara datos. El [verificador de imagen](deploy/LOCAL.md#verificar-el-build-o-una-imagen) usa recursos descartables propios.

## Estructura

| Carpeta | Contenido |
| --- | --- |
| `apps/web` | Interfaz y navegación |
| `apps/api` | API, reglas y consultas por módulo |
| `apps/ocr` | Inferencia auxiliar |
| `packages/contracts` | Contratos públicos de solicitudes y respuestas |
| `db` | Esquema, migraciones y preparación ficticia |
| `catalogs/academic` | Catálogo y fuentes versionadas |
| `tests` | Integración, recorridos de navegador, infraestructura y OCR |
| `deploy` | Configuración y operación |
| `Docs` | Arquitectura, aceptación y fuentes recibidas |
| `experiments` | Investigación reproducible fuera del runtime |

## Entregas y pendientes

`develop` integra y entrega staging. `main` entrega producción de la demostración, mediante PR, revisión y CI. Los dominios que usa el workflow están en la configuración versionada de AWS. Comprobar los recorridos y la recuperación en el destino junto al SHA instalado. [Configuración de AWS](deploy/aws/config.json).

El [estado de implementación del SDD](Docs/ARQUITECTURA.md#estado-de-la-implementación) separa funciones implementadas, herramientas preparadas y pendientes. Que el despliegue esté listo no acredita cuentas ni malla cargadas: su preparación es explícita por entorno. `/health/ready` comprueba PostgreSQL y esquema, no datos de demo ni la disponibilidad de OCR. El catálogo vigente interpreta el diagrama mediante revisión del equipo; eso no equivale a aceptación institucional.

La exactitud OCR con muestras y criterios acordados con el cliente y la interpretación oficial de prerrequisitos siguen requiriendo validación. Personal y Bienes están implementados como propuesta: sus campos, reglas y formatos falta validarlos con la Facultad. La matriz mantiene los casos sin cobertura y las dependencias de esas validaciones.
