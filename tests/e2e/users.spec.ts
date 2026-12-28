import { expect, test, type Page } from '@playwright/test';
import { credential, login } from './support/browser.js';
import type { AccessPolicy, ManagedUser } from '@cenit/contracts/auth';

/** Convierte la sesión ficticia en administradora; el API de cada módulo sigue siendo el real. */
async function asAdministrator(page:Page) {
  for(const path of ['/auth/login','/auth/session']) await page.route(`**/api/v1${path}`,async route=>{
    const response=await route.fetch();const body=await response.json();
    if(body.data?.account)body.data.account.role='administrador';
    await route.fulfill({response,json:body});
  });
}
async function usersBrowser(page:Page, conflict=false) {
  const local=credential('administrativo');
  const person=(n:number,name:string,email:string,role:ManagedUser['role'],more:Partial<ManagedUser>={}):ManagedUser=>({id:`00000000-0000-4000-8000-000000000${n}`,name,email,role,active:true,googleEmail:email,googleEnabled:true,googleLinked:false,hasHistory:false,version:1,...more});
  const users:ManagedUser[]=[
    {...person(100,local.name,local.email,'administrador'),id:local.id,googleEmail:'admin@ucn.cl',googleLinked:true},
    person(139,'Docente ficticio','docente@ucn.cl','docente'),
    person(140,'Estudiante ficticio','estudiante@alumnos.ucn.cl','estudiante',{hasHistory:true}),
    person(142,'Estudiante nueva','nueva@alumnos.ucn.cl','estudiante',{googleLinked:true}),
  ];
  const policy:AccessPolicy={domains:(['alumnos.ucn.cl','ucn.cl','ce.ucn.cl'] as const).map(domain=>({domain,allowed:true,autoCreate:false})),emails:[]};
  await asAdministrator(page);
  let writes=0;
  await page.route('**/api/v1/access-policy/**',async route=>{
    const request=route.request(),path=new URL(request.url()).pathname;
    if(request.method()==='PUT'){writes++;Object.assign(policy.domains.find(item=>path.endsWith(`/${item.domain}`))!,request.postDataJSON());}
    if(request.method()==='POST'){writes++;const {email}=request.postDataJSON();policy.emails=path.endsWith('/remove')?policy.emails.filter(item=>item.email!==email):[...policy.emails,{email,hasAccount:false,own:false}];}
    await route.fulfill({json:{data:policy}});
  });
  await page.route('**/api/v1/users/**',async route=>{
    const request=route.request(),url=new URL(request.url());
    if(request.method()==='GET') {
      const q=(url.searchParams.get('q') ?? '').toLowerCase(),role=url.searchParams.get('role'),status=url.searchParams.get('status');
      const shown=(user:ManagedUser)=>!status || (status==='withoutHistory' ? user.role==='estudiante' && !user.hasHistory : status==='pending' ? !user.googleLinked : user.active===(status==='active'));
      const result=users.filter(user=>(!q || `${user.name} ${user.email}`.toLowerCase().includes(q)) && (!role || user.role===role) && shown(user));
      await route.fulfill({json:{data:result,total:result.length,page:1,pageSize:20}});return;
    }
    writes++;
    const input=request.postDataJSON();
    if(request.method()==='POST') {
      const user=person(141,input.name,input.email,input.role);
      users.push(user);await route.fulfill({status:201,json:{data:user}});return;
    }
    if(conflict){conflict=false;await route.fulfill({status:409,json:{error:{code:'USER_CONFLICT',message:'La cuenta cambió. Recarga su versión antes de volver a guardar.',requestId:'users-browser'}}});return;}
    if(input.users){
      const changed=input.users.map((item:{id:string})=>Object.assign(users.find(user=>user.id===item.id)!,{...(input.role?{role:input.role}:{}),...(input.active===undefined?{}:{active:input.active})}));
      await route.fulfill({json:{data:changed}});return;
    }
    const user=users.find(user=>url.pathname.endsWith(user.id))!;
    Object.assign(user,{name:input.name,role:input.role,active:input.active,googleEnabled:input.googleEnabled,version:user.version+1});
    await route.fulfill({json:{data:user}});
  });
  await login(page,'administrativo');
  await page.getByRole('link',{name:'Administrar',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Cuentas',exact:true})).toBeVisible();
  return ()=>writes;
}
const row=(page:Page,name:string)=>page.getByRole('region',{name:'Listado de cuentas'}).getByRole('listitem').filter({hasText:name});
const open=(page:Page,name:string)=>page.getByRole('button',{name:`Abrir la cuenta de ${name}`,exact:true}).click();
const fits=async(page:Page,shot:string)=>{
  for(const width of [1000,1280,1440,1920]){
    await page.setViewportSize({width,height:900});
    expect(await page.evaluate(()=>[...document.querySelectorAll('#admin-content, #admin-content *')].filter(node=>node.scrollWidth>node.clientWidth+1 && /auto|scroll/.test(getComputedStyle(node).overflowX)).length)).toBe(0);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await page.screenshot({path:`tmp/admin-${shot}-${width}.png`});
  }
};

test('administrador abre la consulta académica desde el menú y vuelve a sus módulos',async({page})=>{
  await asAdministrator(page);
  // La cuenta docente da acceso real al API académico; el marco es el del administrador.
  await login(page,'docente');
  await page.getByRole('link',{name:'Académico',exact:true}).click();
  await expect(page).toHaveURL(/\/academico$/);
  await expect(page.getByLabel('Buscar estudiante',{exact:true})).toBeVisible();
  await expect(page.getByRole('link',{name:'Académico',exact:true})).toHaveAttribute('aria-current','page');
  await page.getByRole('link',{name:'Administrar',exact:true}).click();
  await expect(page).toHaveURL(/\/administracion\/usuarios$/);
});

test('cuentas: alta con cualquier rol, confirmación del servidor, filtros y tamaños de escritorio',async({page})=>{
  const writes=await usersBrowser(page);
  await fits(page,'cuentas');
  await page.getByRole('button',{name:'Nueva cuenta',exact:true}).click();
  await page.getByLabel('Nombre completo',{exact:true}).fill('Persona de prueba');
  await page.getByLabel('Correo Google',{exact:true}).fill('persona@ce.ucn.cl');
  await page.getByRole('radio',{name:/^Administrativo/}).check();
  await expect(page.getByLabel('Contraseña',{exact:true})).toHaveCount(0);
  await fits(page,'nueva');
  expect(writes()).toBe(0);
  await page.getByRole('button',{name:'Crear cuenta',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Persona de prueba',exact:true})).toBeVisible();
  await expect(row(page,'Persona de prueba')).toContainText('Administrativo');
  await expect(row(page,'Persona de prueba')).toContainText('Sin ingresar');
  expect(writes()).toBe(1);
  await page.getByRole('searchbox',{name:'Buscar cuentas'}).fill('persona@ce.ucn.cl');
  await expect(page.getByText('1 cuenta',{exact:true})).toBeVisible();
  await expect(row(page,'Docente ficticio')).toHaveCount(0);
  await page.getByRole('searchbox',{name:'Buscar cuentas'}).fill('');
  await page.getByRole('button',{name:'Filtrar por estado: Todos los estados'}).click();
  await page.getByRole('option',{name:'Sin historial',exact:true}).click();
  await expect(row(page,'Estudiante nueva')).toContainText('sin historial');
  await expect(row(page,'Estudiante ficticio')).toHaveCount(0);
});
test('cuentas: conflicto conserva borrador y no comunica éxito; acceso requiere confirmación',async({page})=>{
  const writes=await usersBrowser(page,true);
  await open(page,'Docente ficticio');
  await page.getByLabel('Nombre completo',{exact:true}).fill('Borrador conservado');
  await page.getByRole('button',{name:'Guardar cambios',exact:true}).click();
  await expect(page.getByRole('alert')).toContainText('La cuenta cambió');
  await expect(page.getByLabel('Nombre completo',{exact:true})).toHaveValue('Borrador conservado');
  await expect(page.getByText('Cuenta guardada',{exact:true})).toHaveCount(0);
  await page.getByRole('switch',{name:'Ingreso con Google',exact:true}).click();
  await page.getByRole('button',{name:'Guardar cambios',exact:true}).click();
  expect(writes()).toBe(1);
  await page.getByRole('button',{name:'Actualizar acceso',exact:true}).click();
  await expect(row(page,'Borrador conservado')).toContainText('Sin Google');
  expect(writes()).toBe(2);
});
test('cuentas: rol propio y con historial protegidos; navegación avisa de cambios sin guardar',async({page})=>{
  await usersBrowser(page);
  await open(page,credential('administrativo').name);
  await expect(page.getByRole('radio',{name:/^Administrador/})).toBeDisabled();
  await expect(page.getByRole('switch',{name:'Cuenta habilitada',exact:true})).toBeDisabled();
  await open(page,'Estudiante nueva');
  await expect(page.getByRole('radio',{name:/^Docente/})).toBeEnabled();
  await open(page,'Estudiante ficticio');
  await expect(page.getByRole('radio',{name:/^Docente/})).toBeDisabled();
  await page.getByLabel('Nombre completo',{exact:true}).fill('Cambio sin guardar');
  await page.getByRole('link',{name:'Inicio',exact:true}).click();
  await expect(page.getByRole('alertdialog')).toBeVisible();
  await expect(page).toHaveURL(/\/administracion\/usuarios/);
});
test('cuentas: varias marcadas se cambian juntas, sin incluir la propia',async({page})=>{
  const writes=await usersBrowser(page);
  await page.getByRole('checkbox',{name:'Seleccionar todas las cuentas de esta página'}).check();
  await expect(page.getByRole('heading',{name:'3 cuentas',exact:true})).toBeVisible();
  await expect(page.getByRole('checkbox',{name:`Seleccionar a ${credential('administrativo').name}`,exact:true})).not.toBeChecked();
  await page.getByRole('button',{name:'Quitar a Estudiante ficticio',exact:true}).click();
  await fits(page,'seleccion');
  await page.getByRole('button',{name:'Deshabilitar',exact:true}).click();
  expect(writes()).toBe(0);
  await page.getByRole('alertdialog').getByRole('button',{name:'Deshabilitar',exact:true}).click();
  await expect(row(page,'Docente ficticio')).toContainText('Deshabilitada');
  await expect(row(page,'Estudiante nueva')).toContainText('Deshabilitada');
  await expect(row(page,'Estudiante ficticio')).not.toContainText('Deshabilitada');
  expect(writes()).toBe(1);
});
test('ingreso UCN: altas automáticas, correos externos y cierre de dominio con confirmación',async({page})=>{
  const writes=await usersBrowser(page);
  await page.getByRole('link',{name:'Ingreso UCN',exact:true}).click();
  const auto=page.getByRole('switch',{name:'Crear cuentas de @alumnos.ucn.cl al entrar',exact:true});
  await expect(auto).toHaveAttribute('aria-checked','false');
  await auto.click();await expect(auto).toHaveAttribute('aria-checked','true');
  await page.getByLabel('Correo por autorizar').fill('persona@gmail.com');
  await page.getByRole('button',{name:'Autorizar',exact:true}).click();
  await expect(page.getByText('Falta crear su cuenta')).toBeVisible();
  await expect(page.getByLabel('Correo por autorizar')).toHaveValue('');
  await fits(page,'ingreso');
  const domain=page.getByRole('switch',{name:'Permitir ingreso con @ce.ucn.cl',exact:true});
  await domain.click();expect(writes()).toBe(2);
  await page.getByRole('button',{name:'Cerrar ingreso',exact:true}).click();
  await expect(domain).toHaveAttribute('aria-checked','false');
  await page.getByRole('link',{name:'Módulos',exact:true}).click();
  await expect(page.getByRole('region',{name:'Académico',exact:true})).toContainText('Consultar');
  await fits(page,'modulos');
});
test('cuentas: administrativo no ve Administrar ni puede abrirlo por URL',async({page})=>{
  await login(page,'administrativo');
  await expect(page.getByRole('link',{name:'Administrar',exact:true})).toHaveCount(0);
  await expect(page.getByRole('link',{name:'Académico',exact:true})).toHaveCount(0);
  for(const path of ['usuarios','usuarios/ingreso','usuarios/modulos']){
    await page.goto(`/administracion/${path}`);
    await expect(page).toHaveURL(/\/administracion$/);
  }
});
