# Nutrición: códigos sin definición y cursos de otra malla

Fecha del cotejo: 2026-12-22. Estado: pendientes de revisión con el jefe de carrera.

Fuente: respaldo `bi_salud-20261126.archive`, colección `courses` contrastada con `curriculums` y referencias de `studenthistories`. Se usó el lector de sólo lectura [argos_archive.py](../deploy/scripts/argos_archive.py), sin restaurar MongoDB ni ejecutar una importación.

SHA-256 del respaldo: `748dcf96ee1c806a3dea2ed9c216c70eb7adab39c4545eccf5a102b099814e5b`.

Este documento conserva únicamente información curricular y conteos agregados. No incluye nombres de estudiantes, RUT, correos, notas ni filas individuales de historial. Los identificadores necesarios para agrupar por catálogo se procesaron sólo en memoria. No se modificaron datos de origen, el piloto ni catálogos publicados.

## Alcance e interpretación

- Se revisaron los 166 estudiantes de Nutrición del respaldo: 110 adscritos al catálogo `201810` y 56 al `202610`. No son exclusivamente las 164 cuentas cargadas en el piloto; el conjunto incluye estudiantes que no se importaron por falta de correo. Los conteos no deben atribuirse directamente a la interfaz desplegada.
- Una fila de historial representa un registro de origen, no una persona ni una aprobación. Las filas excluidas se identifican aparte; las restantes no se declaran automáticamente válidas ni acreditadas.
- **Sin definición:** el código aparece en una referencia pero no existe como `courses.code` en esta copia del respaldo. No significa que el ramo no exista en el Argos operativo. No se completará su nombre por semejanza.
- **Otra malla:** el código sí tiene ficha y pertenece al conjunto base del otro catálogo. Puede estar admitido como opción en la malla del alumno; eso se indica expresamente. No se convierte en una equivalencia nueva.
- Ambos conjuntos base están completos: 55 ramos/bloques del `201810` y 52 del `202610`, todos con definición y nombre. Sus conjuntos base no comparten códigos. También se comprobaron sin faltantes los conjuntos base `200610` y `201520` presentes en el respaldo.
- Los códigos de historial examinados no son nulos. Las ausencias de las secciones siguientes no se resolvieron normalizando mayúsculas o espacios.

## Resumen

| Hallazgo | Catálogo de adscripción | Códigos distintos | Filas de historial | Excluidas |
| --- | --- | ---: | ---: | ---: |
| Sin definición en historial | `201810` | 35 | 38 | 1 |
| Sin definición en historial | `202610` | 6 | 8 | 0 |
| Curso del conjunto base de la otra malla | `201810` | 3 | 230 | 4 |
| Curso del conjunto base de la otra malla | `202610` | 12 | 125 | 8 |

Hay además dos opciones sin ficha, presentes en ambos catálogos: `ECIN-00904` y `ECIN-01330`. No se observaron en los historiales de los 166 estudiantes examinados. Las referencias sin definición en prerrequisitos y `equivalents` se separan al final; sus conteos no se suman como si fueran nuevos ramos.

## 1. Códigos de historial sin definición

En todos estos casos falta el registro en `courses`. Solicitar definición oficial y catálogo de origen, y aclarar si corresponde conservar sólo el antecedente o existe una equivalencia autorizada. No asignar nombres, créditos ni destinos de malla por inferencia.

### Alumnos adscritos a `201810`

| Código sin definición | Filas | Excluidas | No excluidas |
| --- | ---: | ---: | ---: |
| `DCAC-00106` | 1 | 0 | 1 |
| `DCBM-00103` | 1 | 0 | 1 |
| `DCBM-00119` | 1 | 0 | 1 |
| `DCBM-00202` | 1 | 0 | 1 |
| `DCBM-00203` | 1 | 0 | 1 |
| `DCBM-00204` | 1 | 0 | 1 |
| `DCBM-00216` | 1 | 0 | 1 |
| `DCCB-00105` | 1 | 0 | 1 |
| `DCCB-00106` | 1 | 0 | 1 |
| `DCCB-00107` | 2 | 0 | 2 |
| `DCCB-00117` | 1 | 0 | 1 |
| `DCCB-00118` | 1 | 0 | 1 |
| `DCCB-00206` | 1 | 0 | 1 |
| `DCCB-00207` | 1 | 0 | 1 |
| `DCCB-00208` | 1 | 0 | 1 |
| `DCCB-00209` | 1 | 0 | 1 |
| `DCCB-00214` | 1 | 0 | 1 |
| `DCCB-00215` | 1 | 0 | 1 |
| `DCCB-00301` | 1 | 0 | 1 |
| `DCCB-00401` | 1 | 0 | 1 |
| `DCCB-00500` | 1 | 0 | 1 |
| `DCTE-00002` | 2 | 0 | 2 |
| `DCTE-00004` | 1 | 0 | 1 |
| `ECIN-00100` | 1 | 0 | 1 |
| `ECIN-00200` | 2 | 1 | 1 |
| `ECIN-00300` | 1 | 0 | 1 |
| `ECIN-00400` | 1 | 0 | 1 |
| `ECIN-00404` | 1 | 0 | 1 |
| `ECIN-00600` | 1 | 0 | 1 |
| `SSED-00100` | 1 | 0 | 1 |
| `SSED-00101` | 1 | 0 | 1 |
| `SSED-00102` | 1 | 0 | 1 |
| `SSED-00200` | 1 | 0 | 1 |
| `SSED-00302` | 1 | 0 | 1 |
| `SSED-00402` | 1 | 0 | 1 |

### Alumnos adscritos a `202610`

| Código sin definición | Filas | Excluidas | No excluidas |
| --- | ---: | ---: | ---: |
| `DCCB-00103` | 2 | 0 | 2 |
| `ECCE-00100` | 1 | 0 | 1 |
| `ECCE-00101` | 1 | 0 | 1 |
| `ECCE-00102` | 1 | 0 | 1 |
| `ECCE-00104` | 1 | 0 | 1 |
| `SSED-04183` | 2 | 0 | 2 |

## 2. Opciones sin definición

| Código | Catálogo | Bloques que lo enumeran en `options` | Observado en historial de Nutrición |
| --- | --- | --- | --- |
| `ECIN-00904` | `201810` | `UNFP-85261`, `UNFP-85262`, `UNFP-85263`, `UNFP-85264`, `UNFP-85265` | 0 filas |
| `ECIN-00904` | `202610` | `UNFP-18526`, `UNFP-28526`, `UNFP-38526`, `UNFP-48526` | 0 filas |
| `ECIN-01330` | `201810` | `UNFP-85261`, `UNFP-85262`, `UNFP-85263`, `UNFP-85264`, `UNFP-85265` | 0 filas |
| `ECIN-01330` | `202610` | `UNFP-18526`, `UNFP-28526`, `UNFP-38526`, `UNFP-48526` | 0 filas |

**Qué confirmar:** nombre y definición de estas opciones, su vigencia y si deben seguir en la lista. No convertir la lista de opciones en oferta vigente por período.

## 3. Cursos definidos que pertenecen al conjunto base de la otra malla

Esta clasificación identifica pertenencia al catálogo; no afirma que exista una convalidación ni que el alumno deba cambiarse de plan. Mostrar el curso realmente registrado y conservar su procedencia; no usar su nota para aprobar otro curso sin evidencia validada.

### Historial de alumnos `201810` con cursos del conjunto base `202610`

| Código cursado | Nombre literal de `courses` | Filas | Excluidas | No excluidas | Opciones de la malla del alumno |
| --- | --- | ---: | ---: | ---: | --- |
| `DCTE-00000` | IDENTIDAD, UNIV. Y EQ. DE GÉN. | 2 | 0 | 2 | No figura como opción de sus bloques |
| `SSED-01184` | INGLÉS 1 | 115 | 3 | 112 | `UNFI-01184` |
| `SSED-02184` | INGLÉS 2 | 113 | 1 | 112 | `UNFI-02184` |

### Historial de alumnos `202610` con cursos del conjunto base `201810`

| Código cursado | Nombre literal de `courses` | Filas | Excluidas | No excluidas | Opciones de la malla del alumno |
| --- | --- | ---: | ---: | ---: | --- |
| `DCBI-00101` | ANATOMÍA Y MORFOLOGÍA | 17 | 2 | 15 | No figura como opción de sus bloques |
| `DCBI-00102` | PROCESOS BIOLÓGICOS | 27 | 3 | 24 | No figura como opción de sus bloques |
| `DCBI-00201` | FISIOLOGÍA | 10 | 1 | 9 | No figura como opción de sus bloques |
| `DCBI-00203` | PROCESOS DIGESTIVOS | 1 | 0 | 1 | No figura como opción de sus bloques |
| `DCSP-00101` | BIOESTADÍSTICA I | 14 | 0 | 14 | No figura como opción de sus bloques |
| `DCSP-00102` | CIENCIAS SOCIALES DE LA SALUD | 14 | 0 | 14 | No figura como opción de sus bloques |
| `DCSP-00103` | INT. A NUTRICIÓN Y DIETÉTICA | 13 | 0 | 13 | No figura como opción de sus bloques |
| `DCSP-00201` | BIOESTADÍSTICA II | 11 | 0 | 11 | No figura como opción de sus bloques |
| `DCSP-00202` | SEG. SOCIAL Y SIST. DE SALUD | 15 | 2 | 13 | No figura como opción de sus bloques |
| `DCSP-00301` | EDUCACIÓN PARA LA SALUD | 1 | 0 | 1 | No figura como opción de sus bloques |
| `DCSP-00302` | EPIDEMIOLOGÍA | 1 | 0 | 1 | No figura como opción de sus bloques |
| `DCSP-00401` | DIAGNO. DE SALUD PARTICIPATIVO | 1 | 0 | 1 | No figura como opción de sus bloques |

En el plan antiguo, los códigos de Inglés que también forman parte del conjunto base nuevo ya aparecen como opciones de los bloques de Globalización indicados en la tabla. Esa relación existe en el respaldo: no debe clasificarse como falta de definición ni requiere inventar una nueva asociación. El uso de cada intento sigue sujeto a la evidencia de asignación y a los controles de exclusión/conflicto del importador.

**Qué confirmar para las restantes correspondencias:** si se conserva sólo el curso de origen o se reconoce una equivalencia; código de destino, catálogo al que aplica, condiciones y efecto sobre créditos. La existencia de dos nombres parecidos, un semestre o un código listado en `equivalents` no sustituye la validación institucional.

## 4. Referencias sin definición en prerrequisitos y equivalencias

Se revisaron los arrays `prerequisites` y `equivalents` de los ramos base y de sus opciones con definición. Es un cotejo de referencias directas, no una expansión recursiva de todas las carreras, ni una interpretación de `rules`, condiciones de nivel o expresiones libres. No se deducen operadores AND/OR de estas listas.

### Referencias originadas en ramos base

| Catálogo | Ramo que referencia | Campo de origen | Código referenciado sin definición |
| --- | --- | --- | --- |
| `201810` | `UNFE-01001` - FORMACIÓN GENERAL ELECTIVA | `equivalents` | `UNFE-00001` |
| `202610` | `DCTE-00000` - IDENTIDAD, UNIV. Y EQ. DE GÉN. | `equivalents` | `DATE-00015` |
| `202610` | `SSED-01184` - INGLÉS 1 | `equivalents` | `DDOC-01184` |
| `202610` | `SSED-01184` - INGLÉS 1 | `equivalents` | `EAIN-01184` |
| `202610` | `SSED-01184` - INGLÉS 1 | `equivalents` | `SSED-11849` |
| `202610` | `SSED-02184` - INGLÉS 2 | `prerequisites` | `DDOC-01184` |
| `202610` | `SSED-02184` - INGLÉS 2 | `prerequisites` | `EAIN-01184` |
| `202610` | `SSED-02184` - INGLÉS 2 | `prerequisites` | `UNFI-01001` |
| `202610` | `SSED-02184` - INGLÉS 2 | `equivalents` | `EAIN-02184` |
| `202610` | `UNFV-02002` - FORMACIÓN GENERAL VALÓRICA 2 | `equivalents` | `UNFV-00002` |
| `202610` | `UNFV-03003` - FORMACIÓN GENERAL VALÓRICA 3 | `equivalents` | `UNFV-00003` |

### Referencias originadas en opciones

Las opciones pueden corresponder a cursos de otras áreas y a bloques compartidos. Esta tabla registra el faltante del maestro en la copia recibida; no incorpora sus requisitos a la malla de Nutrición ni convierte esas opciones en obligatorias.

| Catálogo | Código referenciado sin definición | Campo | Opciones que lo referencian |
| --- | --- | --- | --- |
| `201810` | `DDOC-01013` | `prerequisites` | `DDOC-00136` |
| `201810` | `DDOC-01184` | `equivalents` | `SSED-01184` |
| `201810` | `DDOC-01184` | `prerequisites` | `SSED-02184` |
| `201810` | `DDOC-02184` | `prerequisites` | `DDOC-00136` |
| `201810` | `EAIN-01184` | `equivalents` | `SSED-01184` |
| `201810` | `EAIN-01184` | `prerequisites` | `SSED-02184` |
| `201810` | `EAIN-02184` | `equivalents` | `SSED-02184` |
| `201810` | `EAIN-03183` | `equivalents` | `SSED-03183` |
| `201810` | `ECIN-00074` | `equivalents` | `MNOR-00044` |
| `201810` | `ECIN-00200` | `prerequisites` | `MNOR-00047`, `MNOR-00059` |
| `201810` | `ECIN-00307` | `equivalents` | `MNOR-00059` |
| `201810` | `ECIN-00336` | `prerequisites` | `MNOR-00066`, `MNOR-00069` |
| `201810` | `ECIN-00361` | `prerequisites` | `MNOR-00047`, `MNOR-00051`, `MNOR-00055` |
| `201810` | `ECIN-00402` | `equivalents` | `MNOR-00066` |
| `201810` | `ECIN-00402` | `prerequisites` | `MNOR-00043` |
| `201810` | `ECIN-00404` | `equivalents` | `MNOR-00063` |
| `201810` | `ECIN-00407` | `prerequisites` | `MNOR-00047`, `MNOR-00051`, `MNOR-00055` |
| `201810` | `ECIN-00427` | `equivalents` | `MNOR-00060` |
| `201810` | `ECIN-00500` | `equivalents` | `MNOR-00069` |
| `201810` | `ECIN-00500` | `prerequisites` | `MNOR-00047`, `MNOR-00051` |
| `201810` | `ECIN-00504` | `equivalents` | `MNOR-00070` |
| `201810` | `ECIN-00505` | `equivalents` | `MNOR-00071` |
| `201810` | `ECIN-00507` | `equivalents` | `MNOR-00061` |
| `201810` | `ECIN-00508` | `equivalents` | `MNOR-00064` |
| `201810` | `ECIN-00520` | `equivalents` | `MNOR-00051` |
| `201810` | `ECIN-00521` | `equivalents` | `MNOR-00055` |
| `201810` | `ECIN-00522` | `equivalents` | `MNOR-00047` |
| `201810` | `ECIN-00603` | `equivalents` | `MNOR-00068` |
| `201810` | `ECIN-00603` | `prerequisites` | `MNOR-00045` |
| `201810` | `ECIN-00605` | `equivalents` | `MNOR-00067` |
| `201810` | `ECIN-00618` | `equivalents` | `MNOR-00062` |
| `201810` | `ECIN-00620` | `equivalents` | `MNOR-00052` |
| `201810` | `ECIN-00621` | `equivalents` | `MNOR-00056` |
| `201810` | `ECIN-00622` | `equivalents` | `MNOR-00048` |
| `201810` | `ECIN-00700` | `equivalents` | `MNOR-00072` |
| `201810` | `ECIN-00706` | `equivalents` | `MNOR-00065` |
| `201810` | `ECIN-00720` | `equivalents` | `MNOR-00053` |
| `201810` | `ECIN-00721` | `equivalents` | `MNOR-00057` |
| `201810` | `ECIN-00722` | `equivalents` | `MNOR-00049` |
| `201810` | `ECIN-00820` | `equivalents` | `MNOR-00054` |
| `201810` | `ECIN-00821` | `equivalents` | `MNOR-00058` |
| `201810` | `ECIN-00822` | `equivalents` | `MNOR-00050` |
| `201810` | `ECIN-00899` | `equivalents` | `MNOR-00043` |
| `201810` | `ECIN-00900` | `equivalents` | `MNOR-00045` |
| `201810` | `ECIN-00985` | `equivalents` | `MNOR-00046` |
| `201810` | `SSED-00003` | `equivalents` | `SSED-03183` |
| `201810` | `SSED-00402` | `prerequisites` | `DDOC-00136` |
| `201810` | `SSED-11849` | `equivalents` | `SSED-01184` |
| `201810` | `UNFG-02182` | `prerequisites` | `SSED-03183` |
| `201810` | `UNFI-01001` | `prerequisites` | `SSED-02184`, `SSED-03183` |
| `201810` | `UNFI-03001` | `prerequisites` | `SSED-03183` |
| `201810` | `UNFI-04002` | `prerequisites` | `SSED-03183` |
| `202610` | `DATE-00015` | `prerequisites` | `DCTE-02001`, `DCTE-02002`, `DCTE-02003`, `DCTE-02004`, `DCTE-02005` |
| `202610` | `DATE-02001` | `prerequisites` | `DCTE-03001`, `DCTE-03002`, `DCTE-03003`, `DCTE-03004`, `DCTE-03005` |
| `202610` | `DATE-02002` | `prerequisites` | `DCTE-03001`, `DCTE-03002`, `DCTE-03003`, `DCTE-03004`, `DCTE-03005` |
| `202610` | `DATE-02003` | `prerequisites` | `DCTE-03001`, `DCTE-03002`, `DCTE-03003`, `DCTE-03004`, `DCTE-03005` |
| `202610` | `DATE-02004` | `prerequisites` | `DCTE-03001`, `DCTE-03002`, `DCTE-03003`, `DCTE-03004`, `DCTE-03005` |
| `202610` | `DATE-02005` | `prerequisites` | `DCTE-03001`, `DCTE-03002`, `DCTE-03003`, `DCTE-03004`, `DCTE-03005` |
| `202610` | `DDOC-01013` | `prerequisites` | `DDOC-00135` |
| `202610` | `DDOC-02184` | `prerequisites` | `DDOC-00135` |
| `202610` | `ECIN-00074` | `equivalents` | `MNOR-00044` |
| `202610` | `ECIN-00200` | `prerequisites` | `MNOR-00047`, `MNOR-00059` |
| `202610` | `ECIN-00307` | `equivalents` | `MNOR-00059` |
| `202610` | `ECIN-00336` | `prerequisites` | `MNOR-00066`, `MNOR-00069` |
| `202610` | `ECIN-00361` | `prerequisites` | `MNOR-00047`, `MNOR-00051`, `MNOR-00055` |
| `202610` | `ECIN-00402` | `equivalents` | `MNOR-00066` |
| `202610` | `ECIN-00402` | `prerequisites` | `MNOR-00043` |
| `202610` | `ECIN-00404` | `equivalents` | `MNOR-00063` |
| `202610` | `ECIN-00407` | `prerequisites` | `MNOR-00047`, `MNOR-00051`, `MNOR-00055` |
| `202610` | `ECIN-00427` | `equivalents` | `MNOR-00060` |
| `202610` | `ECIN-00500` | `equivalents` | `MNOR-00069` |
| `202610` | `ECIN-00500` | `prerequisites` | `MNOR-00047`, `MNOR-00051` |
| `202610` | `ECIN-00504` | `equivalents` | `MNOR-00070` |
| `202610` | `ECIN-00505` | `equivalents` | `MNOR-00071` |
| `202610` | `ECIN-00507` | `equivalents` | `MNOR-00061` |
| `202610` | `ECIN-00508` | `equivalents` | `MNOR-00064` |
| `202610` | `ECIN-00520` | `equivalents` | `MNOR-00051` |
| `202610` | `ECIN-00521` | `equivalents` | `MNOR-00055` |
| `202610` | `ECIN-00522` | `equivalents` | `MNOR-00047` |
| `202610` | `ECIN-00603` | `equivalents` | `MNOR-00068` |
| `202610` | `ECIN-00603` | `prerequisites` | `MNOR-00045` |
| `202610` | `ECIN-00605` | `equivalents` | `MNOR-00067` |
| `202610` | `ECIN-00618` | `equivalents` | `MNOR-00062` |
| `202610` | `ECIN-00620` | `equivalents` | `MNOR-00052` |
| `202610` | `ECIN-00621` | `equivalents` | `MNOR-00056` |
| `202610` | `ECIN-00622` | `equivalents` | `MNOR-00048` |
| `202610` | `ECIN-00700` | `equivalents` | `MNOR-00072` |
| `202610` | `ECIN-00706` | `equivalents` | `MNOR-00065` |
| `202610` | `ECIN-00720` | `equivalents` | `MNOR-00053` |
| `202610` | `ECIN-00721` | `equivalents` | `MNOR-00057` |
| `202610` | `ECIN-00722` | `equivalents` | `MNOR-00049` |
| `202610` | `ECIN-00820` | `equivalents` | `MNOR-00054` |
| `202610` | `ECIN-00821` | `equivalents` | `MNOR-00058` |
| `202610` | `ECIN-00822` | `equivalents` | `MNOR-00050` |
| `202610` | `ECIN-00899` | `equivalents` | `MNOR-00043` |
| `202610` | `ECIN-00900` | `equivalents` | `MNOR-00045` |
| `202610` | `ECIN-00985` | `equivalents` | `MNOR-00046` |
| `202610` | `SSED-00402` | `prerequisites` | `DDOC-00135` |

**Qué confirmar:** si son códigos legados, definiciones omitidas del respaldo o referencias que deban corregirse; solicitar su ficha o referencia oficial. No reemplazarlos por códigos actuales por intuición.

## 5. Registro de resolución con el jefe de carrera

Para cada caso, registrar en el medio acordado con el área académica:

| Dato a confirmar | Respuesta |
| --- | --- |
| Código de origen y catálogo al que aplica | POR COMPLETAR |
| Nombre oficial y referencia del catálogo fuente | POR COMPLETAR |
| Tratamiento: antecedente histórico, opción, equivalencia, exclusión o corrección | POR COMPLETAR |
| Código de destino y condiciones, si existe equivalencia | POR COMPLETAR |
| Créditos de origen/destino | Unidad SCT confirmada para ambas mallas; equivalencias pendientes |
| Responsable académico que confirma, fecha y evidencia | POR COMPLETAR |

El responsable confirmó que los créditos antiguos corresponden a SCT; esta confirmación de unidad no establece equivalencias entre asignaturas. La resolución requiere conservar la procedencia del intento y comprobar que no se dupliquen asignaturas ni créditos.

Este documento complementa, sin cerrar ni sustituir, los [diez pendientes de prerrequisitos y correspondencias](NUTRICION-PRERREQUISITOS-PENDIENTES.md) y el [catastro antiguo](NUTRICION-CATALOGO-201810.md). No constituye una auditoría de la rama de malla híbrida de Gael, que no estaba publicada al comprobarla; estos hallazgos proceden del respaldo.

## 6. Indicios en la documentación del paquete de Argos

Se revisaron el README y el código del paquete entregado `FAEDUC-etl-entrega (1).zip`, sin ejecutarlo ni abrir su configuración privada. Sus archivos no están incorporados al repositorio de Cenit; las referencias siguientes identifican rutas internas del ZIP.

| Evidencia | Qué permite concluir | Qué no demuestra |
| --- | --- | --- |
| `FAEDUC-etl/README.md`, sección «Consultas de origen», y `src/argos.js`, líneas 64–88 | Asignaturas, prerrequisitos, equivalencias, historiales y transferencias proceden de consultas distintas | Que los códigos del historial tengan necesariamente ficha en la consulta de una malla concreta |
| `src/argos.js`, líneas 65–71, y `src/etl.js`, líneas 60–76 | Las mallas se consultan por carrera y catálogo. El paquete recorre los catálogos devueltos para esa carrera | Que ese resultado sea un maestro universal de cursos históricos o de otras carreras |
| `src/argos.js`, métodos `studentTransfers` y `studentTransferCourses` | Existen consultas separadas para transferencias y sus cursos | Que los 41 códigos sin ficha procedan de transferencias; no se comprobó esa causa por registro |
| `src/etl.js`, líneas 44–48, y README, sección de persistencia | El modo `resume` reutiliza archivos guardados; `refresh` vuelve a consultar. El visor conserva la última malla completa si falla una actualización | Que nuestro respaldo se haya generado con caché antigua o con un fallo. No se encontró un manifiesto que lo acredite |
| `src/etl.js`, método `career`, y `src/argos.js` | No hay una operación general de búsqueda por código que complete automáticamente toda referencia ausente del historial, de prerrequisitos u opciones | Que el código no exista en el sistema institucional o que deba asociarse a otro por similitud |
| README, línea 155, y `src/storage.js` | Este paquete persiste artefactos JSON. No contiene el procedimiento que genera el archivo MongoDB `.archive` recibido | Cómo se seleccionaron o poblaron las definiciones de `bi_salud.courses` en ese respaldo |

Las consultas curriculares documentadas son `110 / Mallas` (asignaturas), `109 / Mallas` (prerrequisitos) y `108 / Mallas` (equivalencias), parametrizadas por carrera y catálogo. Son referencias para el encargado técnico; no se ejecutaron durante esta revisión.

**Interpretación:** hay una explicación compatible con los hallazgos: las referencias históricas y las definiciones curriculares pueden tener alcances distintos. El README no documenta expresamente el motivo de cada ausencia y el paquete no acredita el origen del `.archive`; por tanto no permite elegir entre una exportación parcial, códigos legados u otra causa.

### Qué consultar primero al contacto técnico de Argos

1. ¿Cómo se generó `bi_salud-20261126.archive` y qué filtros o fuentes poblaron `courses`? ¿Incluye los cursos históricos y los procedentes de otras carreras, además de los planes actuales?
2. Para los códigos de las secciones 1 y 2, ¿puede recuperar código, nombre, créditos, catálogo/carrera de origen y vigencia desde la fuente institucional completa?
3. ¿Existen tablas o consultas adicionales de cursos históricos, alias o transferencias que debamos usar para completar las definiciones? Solicitar la fuente, sin asumir que un alias equivale académicamente a otro ramo.
4. ¿Qué consulta permite resolver los códigos referenciados que no devuelve `110 / Mallas` para Nutrición? ¿Puede proporcionar una exportación curricular complementaria, sin datos personales de alumnos?

El contacto técnico puede aclarar la extracción y recuperar las fichas. Después, el área académica confirma las equivalencias, sus condiciones y los créditos. No se pide al jefe de carrera que diagnostique MongoDB ni el ETL.
