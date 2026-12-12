import type { AssetKind } from '@cenit/contracts/assets';
import { ArchiveIcon } from '@phosphor-icons/react/dist/csr/Archive';
import { ArmchairIcon } from '@phosphor-icons/react/dist/csr/Armchair';
import { BackpackIcon } from '@phosphor-icons/react/dist/csr/Backpack';
import { BatteryFullIcon } from '@phosphor-icons/react/dist/csr/BatteryFull';
import { BedIcon } from '@phosphor-icons/react/dist/csr/Bed';
import { BoneIcon } from '@phosphor-icons/react/dist/csr/Bone';
import { BooksIcon } from '@phosphor-icons/react/dist/csr/Books';
import { BuildingsIcon } from '@phosphor-icons/react/dist/csr/Buildings';
import { CalculatorIcon } from '@phosphor-icons/react/dist/csr/Calculator';
import { CameraIcon } from '@phosphor-icons/react/dist/csr/Camera';
import { ChairIcon } from '@phosphor-icons/react/dist/csr/Chair';
import { ChalkboardIcon } from '@phosphor-icons/react/dist/csr/Chalkboard';
import { ClockIcon } from '@phosphor-icons/react/dist/csr/Clock';
import { CouchIcon } from '@phosphor-icons/react/dist/csr/Couch';
import { DeskIcon } from '@phosphor-icons/react/dist/csr/Desk';
import { DesktopIcon } from '@phosphor-icons/react/dist/csr/Desktop';
import { DesktopTowerIcon } from '@phosphor-icons/react/dist/csr/DesktopTower';
import { DeviceTabletIcon } from '@phosphor-icons/react/dist/csr/DeviceTablet';
import { DnaIcon } from '@phosphor-icons/react/dist/csr/Dna';
import { DoorIcon } from '@phosphor-icons/react/dist/csr/Door';
import { EngineIcon } from '@phosphor-icons/react/dist/csr/Engine';
import { FanIcon } from '@phosphor-icons/react/dist/csr/Fan';
import { FireExtinguisherIcon } from '@phosphor-icons/react/dist/csr/FireExtinguisher';
import { FirstAidKitIcon } from '@phosphor-icons/react/dist/csr/FirstAidKit';
import { FlaskIcon } from '@phosphor-icons/react/dist/csr/Flask';
import { GaugeIcon } from '@phosphor-icons/react/dist/csr/Gauge';
import { HardDriveIcon } from '@phosphor-icons/react/dist/csr/HardDrive';
import { HardDrivesIcon } from '@phosphor-icons/react/dist/csr/HardDrives';
import { HeadsetIcon } from '@phosphor-icons/react/dist/csr/Headset';
import { HeartbeatIcon } from '@phosphor-icons/react/dist/csr/Heartbeat';
import { KeyIcon } from '@phosphor-icons/react/dist/csr/Key';
import { KeyboardIcon } from '@phosphor-icons/react/dist/csr/Keyboard';
import { LadderIcon } from '@phosphor-icons/react/dist/csr/Ladder';
import { LampIcon } from '@phosphor-icons/react/dist/csr/Lamp';
import { LaptopIcon } from '@phosphor-icons/react/dist/csr/Laptop';
import { LecternIcon } from '@phosphor-icons/react/dist/csr/Lectern';
import { LightningIcon } from '@phosphor-icons/react/dist/csr/Lightning';
import { LockersIcon } from '@phosphor-icons/react/dist/csr/Lockers';
import { LockKeyIcon } from '@phosphor-icons/react/dist/csr/LockKey';
import { MicrophoneIcon } from '@phosphor-icons/react/dist/csr/Microphone';
import { MicroscopeIcon } from '@phosphor-icons/react/dist/csr/Microscope';
import { MonitorIcon } from '@phosphor-icons/react/dist/csr/Monitor';
import { MouseIcon } from '@phosphor-icons/react/dist/csr/Mouse';
import { OfficeChairIcon } from '@phosphor-icons/react/dist/csr/OfficeChair';
import { OvenIcon } from '@phosphor-icons/react/dist/csr/Oven';
import { PackageIcon } from '@phosphor-icons/react/dist/csr/Package';
import { PhoneIcon } from '@phosphor-icons/react/dist/csr/Phone';
import { PlugChargingIcon } from '@phosphor-icons/react/dist/csr/PlugCharging';
import { PlugsConnectedIcon } from '@phosphor-icons/react/dist/csr/PlugsConnected';
import { PrinterIcon } from '@phosphor-icons/react/dist/csr/Printer';
import { ProjectorScreenIcon } from '@phosphor-icons/react/dist/csr/ProjectorScreen';
import { RulerIcon } from '@phosphor-icons/react/dist/csr/Ruler';
import { ScalesIcon } from '@phosphor-icons/react/dist/csr/Scales';
import { ScanIcon } from '@phosphor-icons/react/dist/csr/Scan';
import { SnowflakeIcon } from '@phosphor-icons/react/dist/csr/Snowflake';
import { SolarPanelIcon } from '@phosphor-icons/react/dist/csr/SolarPanel';
import { SpeakerHifiIcon } from '@phosphor-icons/react/dist/csr/SpeakerHifi';
import { StairsIcon } from '@phosphor-icons/react/dist/csr/Stairs';
import { StethoscopeIcon } from '@phosphor-icons/react/dist/csr/Stethoscope';
import { SyringeIcon } from '@phosphor-icons/react/dist/csr/Syringe';
import { TableIcon } from '@phosphor-icons/react/dist/csr/Table';
import { TelevisionIcon } from '@phosphor-icons/react/dist/csr/Television';
import { TestTubeIcon } from '@phosphor-icons/react/dist/csr/TestTube';
import { ThermometerIcon } from '@phosphor-icons/react/dist/csr/Thermometer';
import { ToolboxIcon } from '@phosphor-icons/react/dist/csr/Toolbox';
import { ToothIcon } from '@phosphor-icons/react/dist/csr/Tooth';
import { UsbIcon } from '@phosphor-icons/react/dist/csr/Usb';
import { VanIcon } from '@phosphor-icons/react/dist/csr/Van';
import { VideoCameraIcon } from '@phosphor-icons/react/dist/csr/VideoCamera';
import { WarehouseIcon } from '@phosphor-icons/react/dist/csr/Warehouse';
import { WashingMachineIcon } from '@phosphor-icons/react/dist/csr/WashingMachine';
import { WebcamIcon } from '@phosphor-icons/react/dist/csr/Webcam';
import { WheelchairIcon } from '@phosphor-icons/react/dist/csr/Wheelchair';
import { WifiHighIcon } from '@phosphor-icons/react/dist/csr/WifiHigh';
import { kinds, type AssetIcon } from './labels.js';

// Ícono de cada bien: lo sugiere la descripción y, si nada coincide, queda el del tipo. Es sólo presentación: no se guarda.
// Gana la palabra que aparece primero («Candado para notebook» es un candado); a igual posición, la regla anterior
// (por eso las frases van antes que sus palabras: «silla de ruedas» antes que «silla»).
const rules: [RegExp, AssetIcon][] = [
  [/silla de ruedas/, WheelchairIcon], [/camara web|webcam/, WebcamIcon], [/camara de video|filmadora|videocamara/, VideoCameraIcon],
  [/monitor (cardiaco|de signos)|electrocardiograf|desfibrilador|\becg\b/, HeartbeatIcon], [/aire acondicionado|climatizador/, SnowflakeIcon],
  [/modelo anatomico|esqueleto|torso anatomico/, BoneIcon], [/panel(es)? solar/, SolarPanelIcon], [/silla (ergonomica|de oficina|giratoria)/, OfficeChairIcon],
  [/notebook|laptop|portatil/, LaptopIcon], [/torre|\bcpu\b/, DesktopTowerIcon], [/computador|todo en uno|all in one|\bpc\b|imac/, DesktopIcon],
  [/monitor|pantalla/, MonitorIcon], [/impresora|multifuncional|plotter/, PrinterIcon], [/escaner|scanner/, ScanIcon], [/teclado/, KeyboardIcon],
  [/\bmouse\b|raton/, MouseIcon], [/tablet|ipad/, DeviceTabletIcon], [/servidor|\bnas\b/, HardDrivesIcon], [/disco (duro|externo)|\bssd\b/, HardDriveIcon],
  [/router|switch|access point|\bwifi\b|antena/, WifiHighIcon], [/audifono|headset|auricular|diadema/, HeadsetIcon],
  [/microscopio/, MicroscopeIcon], [/fonendoscopio|estetoscopio/, StethoscopeIcon], [/esfigmomanometro|presion arterial|tensiometro/, GaugeIcon],
  [/ecografo|ultrasonido/, HeartbeatIcon], [/termometro/, ThermometerIcon], [/balanza|bascula|\bpesa\b/, ScalesIcon], [/tallimetro|podometro/, RulerIcon], [/centrifuga|tubos? de ensayo/, TestTubeIcon],
  [/termociclador|\bpcr\b|secuenciador/, DnaIcon], [/matraz|pipeta|incubadora|agitador|laboratorio/, FlaskIcon], [/jeringa|bomba de infusion/, SyringeIcon],
  [/botiquin/, FirstAidKitIcon], [/camilla|\bcama\b/, BedIcon], [/dental|odontolog/, ToothIcon],
  [/proyector|data ?show|telon/, ProjectorScreenIcon], [/televisor|\btv\b|smart tv/, TelevisionIcon], [/camara/, CameraIcon], [/microfono/, MicrophoneIcon],
  [/parlante|altavoz|amplificador/, SpeakerHifiIcon], [/telefono|anexo/, PhoneIcon], [/calculadora/, CalculatorIcon], [/pizarra|pizarron/, ChalkboardIcon],
  [/atril|podio/, LecternIcon], [/escritorio/, DeskIcon], [/sillon dental|unidad dental/, ToothIcon], [/sillon|butaca/, ArmchairIcon], [/silla|taburete/, ChairIcon], [/sofa/, CouchIcon],
  [/\bmesa\b|meson/, TableIcon], [/casillero|locker/, LockersIcon], [/estante|repisa|biblioteca|librero/, BooksIcon], [/archivador|kardex/, ArchiveIcon],
  [/lampara/, LampIcon], [/ventilador/, FanIcon], [/generador|motor/, EngineIcon], [/horno|autoclave|estufa/, OvenIcon], [/lavadora/, WashingMachineIcon],
  [/tablero electrico|transformador|\bups\b/, LightningIcon], [/herramienta|taladro|caja de herramientas/, ToolboxIcon], [/escalera fija|graderia/, StairsIcon], [/escalera/, LadderIcon],
  [/vehiculo|camioneta|furgon|automovil|\bauto\b/, VanIcon], [/edificio|pabellon|construccion/, BuildingsIcon], [/bodega|galpon/, WarehouseIcon],
  [/puerta|porton/, DoorIcon], [/cable|adaptador|\bhub\b|alargador/, PlugsConnectedIcon], [/cargador/, PlugChargingIcon],
  [/pendrive|\busb\b/, UsbIcon], [/bateria|pila/, BatteryFullIcon], [/candado/, LockKeyIcon], [/\bllaves?\b/, KeyIcon], [/mochila|bolso|maletin/, BackpackIcon],
  [/extintor/, FireExtinguisherIcon], [/reloj/, ClockIcon],
];
const normalize = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase('es');

export function assetIcon(description: string, kind?: AssetKind): AssetIcon {
  const text = normalize(description);
  let best: { at: number; icon: AssetIcon } | undefined;
  for (const [pattern, icon] of rules) {
    const at = text.search(pattern);
    if (at >= 0 && (!best || at < best.at)) best = { at, icon };
  }
  // Sin palabra completa conocida («modelo anatomic»), el ícono del bien del catálogo que se está escribiendo.
  return best?.icon ?? predictCatalog(description)?.icon ?? (kind ? kinds[kind].icon : PackageIcon);
}

// Catálogo de sugerencias para «Descripción»: nombre habitual, tipo de bien e ícono. Las palabras clave son sinónimos que también lo encuentran.
// Es sólo ayuda para escribir: se puede guardar cualquier descripción.
export type CatalogEntry = { name: string; kind: AssetKind; icon: AssetIcon; keywords?: string };
const entry = (name: string, kind: AssetKind, icon: AssetIcon, keywords?: string): CatalogEntry => ({ name, kind, icon, keywords });
export const assetCatalog: CatalogEntry[] = [
  entry('Notebook', 'equipo_computacional', LaptopIcon, 'laptop portatil computador'),
  entry('Computador de escritorio', 'equipo_computacional', DesktopIcon, 'pc todo en uno all in one imac'),
  entry('Torre de computador (CPU)', 'equipo_computacional', DesktopTowerIcon, 'cpu gabinete pc'),
  entry('Monitor', 'equipo_computacional', MonitorIcon, 'pantalla'),
  entry('Impresora multifuncional', 'equipo_computacional', PrinterIcon, 'impresora laser fotocopiadora'),
  entry('Escáner', 'equipo_computacional', ScanIcon, 'scanner digitalizador'),
  entry('Teclado', 'equipo_computacional', KeyboardIcon),
  entry('Mouse', 'accesorio', MouseIcon, 'raton'),
  entry('Tablet', 'equipo_computacional', DeviceTabletIcon, 'ipad'),
  entry('Servidor', 'equipo_computacional', HardDrivesIcon, 'nas rack'),
  entry('Disco duro externo', 'accesorio', HardDriveIcon, 'ssd almacenamiento'),
  entry('Router o switch de red', 'equipo_computacional', WifiHighIcon, 'access point wifi antena red'),
  entry('Cámara web', 'accesorio', WebcamIcon, 'webcam'),
  entry('Audífonos con micrófono', 'accesorio', HeadsetIcon, 'headset auriculares diadema'),
  entry('Microscopio óptico', 'equipo', MicroscopeIcon, 'binocular laboratorio'),
  entry('Fonendoscopio', 'equipo', StethoscopeIcon, 'estetoscopio'),
  entry('Electrocardiógrafo', 'equipo', HeartbeatIcon, 'ecg monitor cardiaco'),
  entry('Monitor de signos vitales', 'equipo', HeartbeatIcon, 'multiparametro'),
  entry('Desfibrilador', 'equipo', HeartbeatIcon, 'dea'),
  entry('Ecógrafo', 'equipo', HeartbeatIcon, 'ultrasonido ecografia'),
  entry('Esfigmomanómetro', 'equipo', GaugeIcon, 'presion arterial tensiometro'),
  entry('Termómetro', 'equipo', ThermometerIcon),
  entry('Balanza', 'equipo', ScalesIcon, 'bascula pesa'),
  entry('Tallímetro', 'equipo', RulerIcon, 'estatura antropometria'),
  entry('Centrífuga', 'equipo', TestTubeIcon, 'tubos laboratorio'),
  entry('Termociclador (PCR)', 'equipo', DnaIcon, 'pcr adn'),
  entry('Incubadora de laboratorio', 'equipo', FlaskIcon, 'estufa cultivo'),
  entry('Pipeta automática', 'accesorio', FlaskIcon, 'micropipeta'),
  entry('Agitador magnético', 'equipo', FlaskIcon, 'vortex'),
  entry('Bomba de infusión', 'equipo', SyringeIcon, 'jeringa'),
  entry('Botiquín', 'otro', FirstAidKitIcon, 'primeros auxilios'),
  entry('Camilla', 'mueble', BedIcon, 'cama clinica'),
  entry('Silla de ruedas', 'equipo', WheelchairIcon),
  entry('Sillón dental', 'equipo', ToothIcon, 'odontologico unidad dental'),
  entry('Modelo anatómico', 'otro', BoneIcon, 'esqueleto torso simulador'),
  entry('Proyector', 'equipo', ProjectorScreenIcon, 'data show datashow'),
  entry('Telón de proyección', 'equipo', ProjectorScreenIcon, 'pantalla'),
  entry('Televisor', 'equipo', TelevisionIcon, 'tv smart pantalla'),
  entry('Cámara fotográfica', 'equipo', CameraIcon, 'reflex'),
  entry('Cámara documental', 'equipo', CameraIcon, 'visualizador'),
  entry('Cámara de video', 'equipo', VideoCameraIcon, 'filmadora'),
  entry('Micrófono', 'equipo', MicrophoneIcon),
  entry('Parlante', 'equipo', SpeakerHifiIcon, 'altavoz amplificador audio'),
  entry('Teléfono', 'equipo', PhoneIcon, 'anexo'),
  entry('Calculadora', 'accesorio', CalculatorIcon),
  entry('Pizarra', 'mueble', ChalkboardIcon, 'pizarron interactiva'),
  entry('Atril', 'mueble', LecternIcon, 'podio'),
  entry('Escritorio', 'mueble', DeskIcon),
  entry('Silla de oficina', 'mueble', OfficeChairIcon, 'ergonomica giratoria'),
  entry('Silla', 'mueble', ChairIcon, 'taburete'),
  entry('Sillón', 'mueble', ArmchairIcon, 'butaca'),
  entry('Sofá', 'mueble', CouchIcon),
  entry('Mesa', 'mueble', TableIcon, 'meson'),
  entry('Casillero', 'mueble', LockersIcon, 'locker'),
  entry('Estante', 'mueble', BooksIcon, 'repisa biblioteca librero'),
  entry('Archivador', 'mueble', ArchiveIcon, 'kardex'),
  entry('Lámpara', 'accesorio', LampIcon),
  entry('Aire acondicionado', 'maquinaria', SnowflakeIcon, 'climatizador'),
  entry('Ventilador', 'maquinaria', FanIcon),
  entry('Generador eléctrico', 'maquinaria', EngineIcon, 'motor'),
  entry('Autoclave', 'maquinaria', OvenIcon, 'esterilizador horno'),
  entry('Horno', 'maquinaria', OvenIcon, 'estufa'),
  entry('Lavadora', 'maquinaria', WashingMachineIcon),
  entry('UPS', 'maquinaria', LightningIcon, 'tablero electrico transformador respaldo'),
  entry('Caja de herramientas', 'accesorio', ToolboxIcon, 'herramienta taladro'),
  entry('Escalera', 'otro', LadderIcon),
  entry('Vehículo', 'maquinaria', VanIcon, 'camioneta furgon auto'),
  entry('Edificio', 'construccion', BuildingsIcon, 'pabellon'),
  entry('Bodega', 'construccion', WarehouseIcon, 'galpon'),
  entry('Puerta', 'construccion', DoorIcon, 'porton'),
  entry('Escalera fija', 'construccion', StairsIcon, 'graderia'),
  entry('Panel solar', 'construccion', SolarPanelIcon),
  entry('Cable o adaptador', 'accesorio', PlugsConnectedIcon, 'hub alargador hdmi'),
  entry('Cargador', 'accesorio', PlugChargingIcon),
  entry('Pendrive', 'accesorio', UsbIcon, 'usb'),
  entry('Batería', 'accesorio', BatteryFullIcon, 'pila'),
  entry('Candado', 'accesorio', LockKeyIcon),
  entry('Llaves', 'accesorio', KeyIcon),
  entry('Mochila o maletín', 'accesorio', BackpackIcon, 'bolso'),
  entry('Extintor', 'otro', FireExtinguisherIcon),
  entry('Reloj', 'otro', ClockIcon),
];

/** Sugerencias para lo escrito: cada palabra debe empezar alguna palabra del nombre o de sus sinónimos; primero las que empiezan el nombre. */
export function suggestAssets(text: string, limit = 8): CatalogEntry[] {
  const typed = normalize(text).split(/[^a-z0-9ñ]+/).filter(Boolean);
  if (!typed.length || typed.join('').length < 2) return [];
  const scored = assetCatalog.flatMap(item => {
    const name = normalize(item.name), words = `${name} ${normalize(item.keywords ?? '')}`.split(/[^a-z0-9ñ]+/).filter(Boolean);
    if (!typed.every(word => words.some(candidate => candidate.startsWith(word)))) return [];
    return [{ item, score: name.startsWith(typed[0]!) ? 0 : name.split(/\s+/).some(word => word.startsWith(typed[0]!)) ? 1 : 2 }];
  });
  return scored.sort((a, b) => a.score - b.score || a.item.name.localeCompare(b.item.name, 'es')).slice(0, limit).map(({ item }) => item);
}

/**
 * Bien del catálogo al que corresponde lo escrito, aunque no se elija la sugerencia: el texto empieza con su nombre
 * («Pipeta automática Eppendorf», «Notebook ThinkBook 14») o su primera palabra es un sinónimo («laptop Dell»). Gana el nombre más largo.
 */
export function matchCatalog(text: string): CatalogEntry | undefined {
  const typed = normalize(text).split(/[^a-z0-9ñ]+/).filter(Boolean);
  if (!typed.length) return undefined;
  let best: { item: CatalogEntry; score: number } | undefined;
  for (const item of assetCatalog) {
    const name = normalize(item.name).split(/[^a-z0-9ñ]+/).filter(Boolean);
    const score = name.length <= typed.length && name.every((word, index) => typed[index] === word) ? name.length
      : normalize(item.keywords ?? '').split(/\s+/).includes(typed[0]!) ? 0.5 : 0;
    if (score && (!best || score > best.score)) best = { item, score };
  }
  if (best) return best.item;
  // Nombre a medio escribir («pipeta», «silla de r»): la primera palabra completa y las demás como inicio; sólo si todos los candidatos son del mismo tipo.
  const partial = assetCatalog.filter(item => {
    const name = normalize(item.name).split(/[^a-z0-9ñ]+/).filter(Boolean);
    return name[0] === typed[0] && typed.slice(1).every((word, index) => name[index + 1]?.startsWith(word));
  });
  return partial.length && partial.every(item => item.kind === partial[0]!.kind) ? partial[0] : undefined;
}

/**
 * Lo que se está escribiendo, aunque falten letras: primero el nombre exacto (`matchCatalog`); si no, las sugerencias
 * que calzan con lo escrito (desde tres letras) cuando todas son del mismo tipo («modelo anatomic», «microsc», «pipe»).
 * Si apuntan a tipos distintos («cam», «silla»), no adivina.
 */
export function predictCatalog(text: string): CatalogEntry | undefined {
  const typed = normalize(text).trim().replace(/\s+/g, ' ');
  if (typed.replace(/[^a-z0-9ñ]/g, '').length < 3) return matchCatalog(text);
  const candidates = suggestAssets(text, assetCatalog.length), exact = matchCatalog(text);
  // Lo escrito sigue siendo el comienzo de un nombre más largo de otro tipo («silla de r», «monitor de s», «cáma»): se espera.
  const pending = candidates.some(item => item.kind !== (exact ?? candidates[0])?.kind && normalize(item.name).startsWith(typed) && normalize(item.name) !== typed);
  if (exact) return pending && normalize(exact.name) !== typed ? undefined : exact;
  return candidates.length && candidates.every(item => item.kind === candidates[0]!.kind) ? candidates[0] : undefined;
}

