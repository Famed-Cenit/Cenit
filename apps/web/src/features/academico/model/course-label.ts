import { capitalizeFirst, isAllCaps } from '../../../shared/lib/text-case.js';

// Etiquetas de presentación; el catálogo y el detalle conservan el nombre recibido.
const labels = new Map<string, string>([
  ['Ciencia de los alimentos', 'Cs. alimentos'],
  ['Estructura y función aplicada a la nutrición I', 'Estructura y función I'],
  ['Fundamentos biológicos para la nutrición', 'Fund. biológicos'],
  ['Introducción a la carrera', 'Intro. a la carrera'],
  ['Formación general electiva I', 'Form. general I'],
  ['Formación gral globalización 1', 'Form. gral. globalización 1'],
  ['Formación gral globalización 2', 'Form. gral. globalización 2'],
  ['Formación gral globalización 3', 'Form. gral. globalización 3'],
  ['Formación en identidad UCN nivel 1: Identidad, Universidad y Equidad de género', 'Identidad UCN 1'],
  ['Estructura y función aplicada a la nutrición II', 'Estructura y función II'],
  ['Bases bioquímicas de la nutrición', 'Bases bioquímicas'],
  ['Tecnología y evaluación sensorial de alimentos', 'Tecnol. y eval. sensorial'],
  ['Análisis alimentario y antropometría', 'Análisis y antropometría'],
  ['Introducción a los determinantes sociales de la salud y salud pública', 'Det. sociales y salud pública'],
  ['Bioestadística aplicada a la nutrición', 'Bioestadística aplicada'],
  ['Formación general electiva II', 'Form. general II'],
  ['Innovación y creatividad en nutrición', 'Innovación y creatividad'],
  ['Economía y comercialización de los alimentos', 'Economía y comercialización'],
  ['Diagnóstico nutricional integrado', 'Diagnóstico nutricional'],
  ['Planificación alimentaria nutricional', 'Planificación alimentaria'],
  ['Promoción en salud interdisciplinario', 'Promoción en salud'],
  ['Formación en identidad UCN nivel 2: Diálogo, cristianismo y culturas', 'Identidad UCN 2'],
  ['Gestión, liderazgo y talento humano en salud', 'Gestión y liderazgo'],
  ['Dietética en el curso de vida', 'Dietética: curso de vida'],
  ['Modelo de intervención en salud', 'Intervención en salud'],
  ['Metodología de la investigación', 'Metodol. de investigación'],
  ['Electivo profesional I', 'Electivo prof. I'],
  ['Formación en identidad UCN nivel 3: Diálogo, Fe y Ciencias', 'Identidad UCN 3'],
  ['Gestión estratégica y calidad en salud', 'Gestión y calidad en salud'],
  ['Nutrición clínica del adulto y personas mayores', 'Nutr. clínica: adulto y mayores'],
  ['Políticas públicas asociadas a la nutrición', 'Políticas públicas'],
  ['Módulo interdisciplinario APS', 'Módulo APS'],
  ['Proyecto de investigación I', 'Proyecto invest. I'],
  ['Electivo profesional II', 'Electivo prof. II'],
  ['Proyecto de innovación y emprendimiento en nutrición y salud', 'Innovación y emprendimiento'],
  ['Gestión estratégica de sistemas de alimentación', 'Gestión de sist. alimentarios'],
  ['Nutrición clínica materno infanto juvenil', 'Nutr. materna, infantil y juvenil'],
  ['Educación y nutrición comunitaria', 'Educ. y nutrición comunitaria'],
  ['Proyecto de investigación II', 'Proyecto invest. II'],
  ['Electivo profesional III', 'Electivo prof. III'],
  ['Módulo integrador práctico profesional', 'Módulo integrador práctico'],
  ['Módulo interdisciplinario clínico', 'Módulo clínico'],
  ['Proyecto de intervención comunitaria', 'Intervención comunitaria'],
  ['Proyecto de investigación III', 'Proyecto invest. III'],
  ['Electivo profesional IV', 'Electivo prof. IV'],
  ['Internado en gestión del rubro alimentario', 'Internado: gestión alimentaria'],
  ['Internado en nutrición clínica', 'Internado: nutr. clínica'],
  ['Internado de APS interdisciplinario', 'Internado APS'],
]);

const sourceLabels: [string,string][] = [
  ['ESTRUCT. Y FUNC. NUTRICIÓN 1', 'Estructura y función I'],
  ['ESTRUCT. Y FUNC. NUTRICIÓN 2', 'Estructura y función II'],
  ['FUND.BIOLÓGICOS PARA NUTRICIÓN', 'Fund. biológicos'],
  ['IDENTIDAD, UNIV. Y EQ. DE GÉN.', 'Identidad y equidad'],
  ['BASES BIOQUÍMICAS DE NUTRICIÓN', 'Bases bioquímicas'],
  ['TECN. Y EVAL. SENSORIAL ALIM.', 'Tecnol. y eval. sensorial'],
  ['ANÁLISIS ALIMENT. Y ANTROPOM.', 'Análisis y antropometría'],
  ['INTRODUCCIÓN A SALUD PÚBLICA', 'Intro. a salud pública'],
  ['BIOEST. APLICADA A NUTRICIÓN', 'Bioestadística aplicada'],
  ['FORMACIÓN GENERAL VALÓRICA 2', 'Form. valórica 2'],
  ['FORMACIÓN GENERAL VALÓRICA 3', 'Form. valórica 3'],
  ['DIETÉTICA EN CURSO DE LA VIDA', 'Dietética: curso de vida'],
  ['GEST.LIDERAZGO Y TALENT.HUMANO', 'Gestión y liderazgo'],
  ['MODELO INTERVENCIÓN EN SALUD', 'Intervención en salud'],
  ['METODOLOGÍAS DE INVESTIGACIÓN', 'Metodol. de investigación'],
  ['NUT. CLÍN. ADUL. Y PERS. MAY.', 'Nutr. clínica: adulto y mayores'],
  ['MO. INTERDISCIPLINARIO APS', 'Módulo APS'],
  ['GEST. ESTRAT. CALIDAD EN SALUD', 'Gestión y calidad en salud'],
  ['POLÍT. PÚBL. ASOC. A NUTRICIÓN', 'Políticas públicas'],
  ['NUT. CLÍN. MAT. INFAN. JUVENIL', 'Nutr. materna, infantil y juvenil'],
  ['PR. INNOV. EMPR. NUTR. Y SALUD', 'Innovación y emprendimiento'],
  ['GEST. ESTRAT. SIST. ALIMENT.', 'Gestión de sist. alimentarios'],
  ['EDUCAC. Y NUTRIC. COMUNITARIA', 'Educ. y nutrición comunitaria'],
  ['MO. INTERDISCIPLINARIO CLÍNICO', 'Módulo clínico'],
  ['MO. INTEGR. PRÁCT. PROFESIONAL', 'Módulo integrador práctico'],
  ['PROY. INTERVENCIÓN COMUNITARIA', 'Intervención comunitaria'],
  ['DIAGNÓS. NUTRICIONAL INTEGRADO', 'Diagnóstico nutricional'],
  ['PROMOCIÓN SALUD INTERDISCIPL.', 'Promoción en salud'],
  ['INNOV. Y CREATIV. EN NUTRICIÓN', 'Innovación y creatividad'],
  ['ECON. Y COMERC. DE ALIMENTOS', 'Economía y comercialización'],
  ['PLAN. ALIMENTARIA NUTRICIONAL', 'Planificación alimentaria'],
  ['INTERN. APS INTERDISCIPLINARIO', 'Internado APS'],
  ['CIENCIAS SOCIALES DE LA SALUD', 'Cs. sociales de la salud'],
  ['GESTIÓN Y PROGRAMAS DE SALUD', 'Gestión y prog. de salud'],
  ['NUT Y ALIM MATERNO INFANTO-JUV', 'Nut y alim mat. infanto-juv'],
  ['EC. Y COMERCIALIZACIÓN DE ALIM', 'Ec. y comerc. de alim'],
];
const academicLocale = 'es-CL';
const compactLabels = new Map([...labels, ...sourceLabels].map(([name, label]) => [name.toLocaleLowerCase(academicLocale), label]));
const academicAbbreviations = /\b(?:aps|sct|ucn|i{1,3}|iv|v|vi{1,3}|ix|x)\b/g;

// Nombres del respaldo que llegan abreviados: en la ficha se escriben completos, con las mismas palabras.
const sourceTitles = new Map([
  ['ESTRUCT. Y FUNC. NUTRICIÓN 1', 'Estructura y función de la nutrición 1'],
  ['ESTRUCT. Y FUNC. NUTRICIÓN 2', 'Estructura y función de la nutrición 2'],
  ['FUND.BIOLÓGICOS PARA NUTRICIÓN', 'Fundamentos biológicos para nutrición'],
  ['IDENTIDAD, UNIV. Y EQ. DE GÉN.', 'Identidad, universidad y equidad de género'],
  ['TECN. Y EVAL. SENSORIAL ALIM.', 'Tecnología y evaluación sensorial de alimentos'],
  ['ANÁLISIS ALIMENT. Y ANTROPOM.', 'Análisis alimentario y antropometría'],
  ['BIOEST. APLICADA A NUTRICIÓN', 'Bioestadística aplicada a nutrición'],
  ['DIAGNÓS. NUTRICIONAL INTEGRADO', 'Diagnóstico nutricional integrado'],
  ['PROMOCIÓN SALUD INTERDISCIPL.', 'Promoción de salud interdisciplinaria'],
  ['INNOV. Y CREATIV. EN NUTRICIÓN', 'Innovación y creatividad en nutrición'],
  ['ECON. Y COMERC. DE ALIMENTOS', 'Economía y comercialización de alimentos'],
  ['PLAN. ALIMENTARIA NUTRICIONAL', 'Planificación alimentaria nutricional'],
  ['DIETÉTICA EN CURSO DE LA VIDA', 'Dietética en el curso de la vida'],
  ['GEST.LIDERAZGO Y TALENT.HUMANO', 'Gestión, liderazgo y talento humano'],
  ['MODELO INTERVENCIÓN EN SALUD', 'Modelo de intervención en salud'],
  ['NUT. CLÍN. ADUL. Y PERS. MAY.', 'Nutrición clínica del adulto y personas mayores'],
  ['MO. INTERDISCIPLINARIO APS', 'Módulo interdisciplinario APS'],
  ['GEST. ESTRAT. CALIDAD EN SALUD', 'Gestión estratégica y calidad en salud'],
  ['POLÍT. PÚBL. ASOC. A NUTRICIÓN', 'Políticas públicas asociadas a nutrición'],
  ['NUT. CLÍN. MAT. INFAN. JUVENIL', 'Nutrición clínica materno infanto juvenil'],
  ['PR. INNOV. EMPR. NUTR. Y SALUD', 'Proyecto de innovación y emprendimiento en nutrición y salud'],
  ['GEST. ESTRAT. SIST. ALIMENT.', 'Gestión estratégica de sistemas de alimentación'],
  ['EDUCAC. Y NUTRIC. COMUNITARIA', 'Educación y nutrición comunitaria'],
  ['MO. INTERDISCIPLINARIO CLÍNICO', 'Módulo interdisciplinario clínico'],
  ['MO. INTEGR. PRÁCT. PROFESIONAL', 'Módulo integrador práctico profesional'],
  ['PROY. INTERVENCIÓN COMUNITARIA', 'Proyecto de intervención comunitaria'],
  ['INTERN. APS INTERDISCIPLINARIO', 'Internado APS interdisciplinario'],
  // Errata del catálogo 201810: los internados I, II, IV y V dicen «PROFESIONAL». Los demás nombres abreviados de esa malla no tienen fuente completa.
  ['INTERNADO PROFESONAL III', 'Internado profesional III'],
  ['GEST. DEL RUBRO ALIMENTARIO I', 'Gestión del rubro alimentario I'],
  ['GEST. DEL RUBRO ALIMENTARIO II', 'Gestión del rubro alimentario II'],
  ['ANTROPOLOGIA CRISTIANA', 'Antropología cristiana'],
]);

function normalCase(name: string) {
  if (!isAllCaps(name)) return name;
  return capitalizeFirst(name.toLocaleLowerCase(academicLocale).replace(academicAbbreviations, abbreviation => abbreviation.toLocaleUpperCase(academicLocale)));
}

/** Nombre completo para leer: sin mayúsculas sostenidas ni abreviaturas del respaldo. */
export const courseTitle = (name: string) => sourceTitles.get(name) ?? normalCase(name);

/** Nombre corto para las tarjetas de la malla. */
export function courseLabel(name: string) {
  return compactLabels.get(name.toLocaleLowerCase(academicLocale)) ?? courseTitle(name);
}
