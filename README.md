# Plataforma Robótica Sin Fronteras 2026

## 1. Supabase
1. Crear un proyecto en https://supabase.com.
2. **SQL Editor**: pegar todo `supabase/schema.sql` y ejecutar.
3. **Authentication > Users > Add user**: crear cada organizador (marcar *Auto Confirm User*).
4. **SQL Editor**: ejecutar, con el correo de cada organizador:
   ```sql
   insert into public.admins (user_id)
   select id from auth.users where email = 'correo@ejemplo.com' on conflict do nothing;
   ```
5. **Authentication > Sign In / Providers**: desactivar *Allow new users to sign up*.
6. Copiar la Project URL y la clave pública (publishable o anon) en `js/config.js`.
   Nunca usar la clave `service_role` / `secret`.

## 2. Comprobar antes de publicar
Ejecutar `python -m http.server 8765` y abrir http://localhost:8765.

- Sin sesión: se puede inscribir, no aparece "Participantes" y el cuadro es de solo lectura.
- Inscribir dos veces el mismo documento debe rechazarse.
- Con sesión de organizador (pestaña "Organizadores"): ver participantes, agregar equipos, sortear y poner goles.
- En otra ventana privada: el cuadro se actualiza en unos 15 segundos.

## 3. Política de datos
Completar `privacidad.html` y hacerla revisar.

## 4. Publicar en Vercel
Desde esta carpeta (requiere Node.js): `npx vercel` para una vista previa y `npx vercel --prod` para producción.
No requiere compilación (framework: *Other*).

## Limitaciones
- El formulario público no tiene CAPTCHA: alguien podría enviar inscripciones falsas.
- Manejar el campeonato desde un solo computador a la vez; si dos organizadores editan al tiempo, se guarda el último cambio.
