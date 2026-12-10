import { expect, test, type Page } from '@playwright/test';
import { credential, login } from './support/browser.js';
import type { ManagedUser } from '@cenit/contracts/auth';

async function usersBrowser(page:Page, conflict=false) {
  const local=credential('administrativo');
  const users:ManagedUser[]=[
    {id:local.id,name:local.name,email:local.email,role:'administrador',active:true,googleEmail:'admin@ucn.cl',googleEnabled:true,googleLinked:true,version:1},
    {id:'00000000-0000-4000-8000-000000000139',name:'Docente ficticio',email:'docente@ucn.cl',role:'docente',active:true,googleEmail:'docente@ucn.cl',googleEnabled:true,googleLinked:false,version:1},
    {id:'00000000-0000-4000-8000-000000000140',name:'Estudiante ficticio',email:'estudiante@alumnos.ucn.cl',role:'estudiante',active:true,googleEmail:'estudiante@alumnos.ucn.cl',googleEnabled:true,googleLinked:false,version:1},
  ];
  for(const path of ['/auth/login','/auth/session']) await page.route(`**/api/v1${path}`,async route=>{
    const response=await route.fetch();const body=await response.json();
    if(body.data?.account)body.data.account.role='administrador';
    await route.fulfill({response,json:body});
  });
  let writes=0;
  await page.route('**/api/v1/users/**',async route=>{
    const request=route.request(),url=new URL(request.url());
    if(request.method()==='GET') {
      const q=(url.searchParams.get('q') ?? '').toLowerCase(),role=url.searchParams.get('role'),status=url.searchParams.get('status');
      const result=users.filter(user=>(!q || `${user.name} ${user.email}`.toLowerCase().includes(q)) && (!role || user.role===role) && (!status || user.active===(status==='active')));
      await route.fulfill({json:{data:result,total:result.length,page:1,pageSize:20}});return;
    }
    writes++;
    const input=request.postDataJSON();
    if(request.method()==='POST') {
      const user:ManagedUser={id:'00000000-0000-4000-8000-000000000141',name:input.name,email:input.email,role:input.role,active:true,googleEmail:input.email,googleEnabled:true,googleLinked:false,version:1};
      users.push(user);await route.fulfill({status:201,json:{data:user}});return;
    }
    if(conflict){conflict=false;await route.fulfill({status:409,json:{error:{code:'USER_CONFLICT',message:'La cuenta cambió. Recarga su versión antes de volver a guardar.',requestId:'users-browser'}}});return;}
    const user=users.find(user=>url.pathname.endsWith(user.id))!;
    Object.assign(user,{name:input.name,role:input.role,active:input.active,googleEnabled:input.googleEnabled,version:user.version+1});
    await route.fulfill({json:{data:user}});
  });
  await login(page,'administrativo');
  await page.getByRole('link',{name:'Usuarios',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Usuarios',exact:true})).toBeVisible();
  return ()=>writes;
}

test('administrador gestiona cuentas pero no abre el área académica',async({page})=>{
  await usersBrowser(page);
  await expect(page.getByRole('link',{name:'Consulta académica',exact:true})).toHaveCount(0);
  await page.goto('/academico');
  await expect(page).toHaveURL(/\/administracion$/);
  await expect(page.getByLabel('Buscar estudiante',{exact:true})).toHaveCount(0);
});

test('usuarios: alta Google-only, confirmación del servidor y filtros con estética de escritorio',async({page})=>{
  const writes=await usersBrowser(page);
  await page.getByRole('button',{name:'Nuevo usuario',exact:true}).click();
  await page.getByLabel('Nombre completo',{exact:true}).fill('Persona de prueba');
  await page.getByLabel('Correo Google',{exact:true}).fill('persona@ce.ucn.cl');
  await expect(page.getByLabel('Contraseña',{exact:true})).toHaveCount(0);
  for(const width of [1280,1440]){
    await page.setViewportSize({width,height:900});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await page.screenshot({path:`tmp/users-editor-${width}.png`,fullPage:true});
  }
  expect(writes()).toBe(0);
  await page.getByRole('button',{name:'Crear usuario',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Nuevo usuario',exact:true})).toHaveCount(0);
  await expect(page.getByRole('row').filter({hasText:'Persona de prueba'})).toContainText('persona@ce.ucn.cl');
  expect(writes()).toBe(1);
  await page.getByRole('searchbox',{name:'Buscar usuarios'}).fill('persona@ce.ucn.cl');
  await expect(page.getByRole('table')).toContainText('1 usuarios encontrados');
  await expect(page.getByRole('table')).not.toContainText('Docente ficticio');
});
test('usuarios: conflicto conserva borrador y no comunica éxito; acceso requiere confirmación',async({page})=>{
  const writes=await usersBrowser(page,true);
  await page.getByRole('button',{name:'Editar a Docente ficticio',exact:true}).click();
  await page.getByLabel('Nombre completo',{exact:true}).fill('Borrador conservado');
  await page.getByRole('button',{name:'Guardar cambios',exact:true}).click();
  await expect(page.getByRole('alert')).toContainText('La cuenta cambió');
  await expect(page.getByLabel('Nombre completo',{exact:true})).toHaveValue('Borrador conservado');
  await expect(page.getByText('Usuario guardado',{exact:true})).toHaveCount(0);
  await page.getByLabel('Permitir ingreso con Google',{exact:true}).uncheck();
  await page.getByRole('button',{name:'Guardar cambios',exact:true}).click();
  expect(writes()).toBe(1);
  await page.getByRole('button',{name:'Actualizar acceso',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Editar usuario',exact:true})).toHaveCount(0);
  expect(writes()).toBe(2);
  await expect(page.getByRole('row').filter({hasText:'Borrador conservado'})).toContainText('Sin acceso');
});
test('usuarios: rol propio y estudiantil protegidos; navegación avisa de cambios sin guardar',async({page})=>{
  await usersBrowser(page);
  const local=credential('administrativo');
  await page.getByRole('button',{name:`Editar a ${local.name}`,exact:true}).click();
  await expect(page.getByRole('button',{name:'Rol del usuario: Administrador del sistema',exact:true})).toBeDisabled();
  await expect(page.getByLabel('Cuenta activa',{exact:true})).toBeDisabled();
  await page.getByRole('button',{name:'Cancelar',exact:true}).click();
  await page.getByRole('button',{name:'Editar a Estudiante ficticio',exact:true}).click();
  await expect(page.getByRole('button',{name:'Rol del usuario: Estudiante',exact:true})).toBeDisabled();
  await page.getByLabel('Nombre completo',{exact:true}).fill('Cambio sin guardar');
  await page.getByRole('link',{name:'Inicio',exact:true}).click();
  await expect(page.getByRole('alertdialog')).toBeVisible();
  await expect(page).toHaveURL(/\/administracion\/usuarios/);
});
test('usuarios: administrativo no ve la gestión ni puede abrirla por URL',async({page})=>{
  await login(page,'administrativo');
  await expect(page.getByRole('link',{name:'Usuarios',exact:true})).toHaveCount(0);
  await page.goto('/administracion/usuarios');
  await expect(page).toHaveURL(/\/administracion$/);
});
