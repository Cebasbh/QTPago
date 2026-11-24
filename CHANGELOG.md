# Registro de cambios

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y versionado semántico.
Cada entrada cita la historia (HU), el criterio de aceptación (CA) o el caso de prueba (CP) que resuelve.

## [0.2.0] - 2026-11-24

Incluye la HU01 (inicio de sesión y registro) y la HU02 (Mi cuenta).

### Seguridad

- HU01 · Cookies de sesión con `HttpOnly`, `Secure` en producción y `SameSite=Lax` (CA-01.28, CP-01.41).
- HU01 · Política de contraseñas según NIST SP 800-63B-4 y OWASP ASVS 5.0: mínimo de 15 caracteres, máximo de 72 bytes con mensaje propio, sin reglas de composición y rechazo de las 3000 contraseñas más comunes (CA-01.19, CP-01.06 a CP-01.09, CP-01.48).
- HU01 · El registro con un correo ya registrado muestra un mensaje neutro que no confirma la cuenta (CA-01.3, CA-01.23, CP-01.05).

### Cambiado

- HU01 · Al fallar el login o el registro, el foco pasa al aviso de error (C6, CP-01.50).
- HU01 · Área táctil de 44 px en los botones de login, registro y cierre de sesión, y en el ícono de Ajustes en móvil (PA-7, CP-01.42).
- HU01 · Los errores de Supabase Auth se traducen por `error.code` y no por el texto en inglés (CA-01.21).
- HU01 · El inicio de sesión rechaza un correo mal formado con su propio mensaje, y los campos de correo aceptan hasta 254 caracteres (CA-01.18, CP-01.19).
- HU01 · Si el cierre de sesión global falla, se cierra al menos la sesión del dispositivo (CA-01.16, CA-01.26, CP-01.38).
- Configuración: `npm run db:migrate` lee `.env.local` y `.env`, y se restaura `.env.example` con la cuenta de prueba.
- HU02 · Mi cuenta valida nombres y apellidos: letras de cualquier alfabeto, espacios, apóstrofos, guiones y puntos, hasta 60 caracteres y sin caracteres invisibles. Guardar sin cambios no escribe nada y lo avisa.
- HU02 · Cambiar la moneda pide confirmación y aclara que cambia el símbolo, no el monto.
- HU02 · Todas las pantallas muestran y guardan los montos en la moneda de la cuenta.
- HU02 · Si la sesión venció al guardar, la app lleva al inicio de sesión en lugar de mostrar un error.
- HU02 · Botón Volver de 44 px.

### Añadido

- HU01 · Pantalla de error con «Reintentar» y «Cerrar sesión» cuando falla una pantalla, por ejemplo si no existe el perfil o Supabase no responde (CA-01.26, C8, CP-01.49). Es transversal: cubre las pantallas de todas las historias.
- HU01 · Pruebas con Vitest de las acciones de autenticación, la política de credenciales, los mensajes, el proxy y el cliente de servidor.
- HU01 · Pruebas de RLS de `perfiles` en `npm run test:db` (CA-01.25, CP-01.45).
- HU01 · Pruebas de caja negra por HTTP contra el build de producción y Supabase: `npm run test:hu01`.
- Integración continua en GitHub Actions sobre Windows: lint, tipos, pruebas y build.
- Documentación de la política de autenticación y de los riesgos aceptados en el README.
- HU02 · Mi cuenta muestra el correo de la cuenta, que no se edita en esa pantalla.
- HU02 · Pruebas de componente, de base de datos y de caja negra por HTTP: `npm run test:hu02`.

## [0.1.0] - 2026-11-17

### Añadido

- Release 1 (RF1–RF13), commit `861f5eb`. Es la línea base de la HU01.
