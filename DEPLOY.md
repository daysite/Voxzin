# Voxzin sin comprar dominio

Vercel sirve el panel. Pterodactyl mantiene la conexión con TikTok, sintetiza la voz y envía el MP3 directamente al reproductor por HTTPS. No se usan funciones de Vercel para la transmisión.

## 1. Elegir la dirección del servidor

Si tu hosting ofrece un subdominio HTTPS con proxy inverso, úsalo directamente. Pide que admita respuestas MP3 continuas sin almacenamiento en búfer y que solo el proxy pueda alcanzar el puerto HTTP de origen.

En caso contrario, comprueba que el hosting permita ngrok, procesos Node.js persistentes y conexiones salientes. Crea una cuenta gratuita en [ngrok](https://dashboard.ngrok.com/). Copia el nombre de tu **Dev Domain** desde [Domains](https://dashboard.ngrok.com/domains) y localiza [Your Authtoken](https://dashboard.ngrok.com/get-started/your-authtoken). El nombre asignado por ngrok es el que debes usar. Los planes gratuitos tienen cuotas de tráfico, solicitudes y conexiones. Revisa las condiciones de ambos proveedores antes de ofrecer el servicio al público.

## 2. Vercel

1. En [New Project](https://vercel.com/new) importa DevAlexzin/Voxzin, rama main, directorio raíz del repositorio. Selecciona **Other** y Node 24. Deja las opciones de compilación sin sobrescribir. vercel.json instala las dependencias, ejecuta npm run build:vercel y publica dist.
2. En Environment Variables añade **VOXZIN_API_URL** para Production. Su valor debe ser el origen público completo del servidor, por ejemplo `https://nombre-asignado.ngrok-free.app`. Usa el sufijo exacto que recibiste. Sin barra final, puerto interno ni ruta. Solo se publica esta URL. Nunca pongas claves o tokens en este campo.
3. Pulsa Deploy. Copia el origen de producción estable, por ejemplo `https://mi-voxzin.vercel.app`. No uses el enlace de vista previa de un commit. Si cambias variables, vuelve a desplegar.
4. Si omites VOXZIN_API_URL, la web pedirá el servidor HTTPS en pantalla. Introduce solo una dirección que controles, ya que ese servidor recibirá la clave del lector.

## 3. Pterodactyl

Usa una instancia vacía de Node.js 24 en Linux. No reinstales sobre AlexAi2. En Startup especifica lo siguiente.

| Campo | Valor |
|---|---|
| Aplicación que deseas ejecutar | ninguno |
| Git Repo Manual | https://github.com/DevAlexzin/Voxzin.git |
| Rama de instalación | main |
| Archivo principal | server.js |
| Archivos subidos por el usuario | Desactivado para instalar desde Git |
| Actualización automática | Desactivada para controlar cuándo se ejecuta código nuevo con tus claves |
| Comando de ejecución | `npm ci --include=dev && npm run ptero` |

Deja que el panel clone el repositorio. Algunos Eggs solo clonan en la instalación inicial. Si la consola reclama WEB_ORIGIN, detén el servidor y completa la configuración. Verifica que package.json y pterodactyl.js estén en Files. Tras la instalación, crea un archivo llamado exactamente `.env` junto a package.json. También puedes usar variables privadas del panel. Sustituye todos los marcadores.

```dotenv
WEB_ORIGIN=https://TU-PROYECTO.vercel.app
VOXZIN_ACCESS_CODE=TU_CLAVE_PRIVADA_ALEATORIA
NGROK_DOMAIN=TU_SUBDOMINIO_ASIGNADO_POR_NGROK
NGROK_AUTHTOKEN=TU_TOKEN_DE_NGROK
```

- WEB_ORIGIN debe coincidir con el dominio de producción de Vercel, sin barra final.
- Genera una clave única de al menos 16 caracteres, preferiblemente 32 alfanuméricos. No uses la contraseña de TikTok ni el token de ngrok. Solo quien tenga esta clave podrá iniciar sesiones.
- NGROK_DOMAIN es solo el nombre, sin https:// ni ruta. NGROK_AUTHTOKEN se queda en Pterodactyl. No publiques el archivo, capturas ni enlaces de sesiones. Limita el acceso a Files y a las copias de seguridad.
- Con HTTPS propio del hosting omite las dos líneas NGROK. En ese caso Voxzin escucha en todas las interfaces del contenedor. Con ngrok escucha únicamente en el bucle local y el túnel se abre desde dentro.
- El puerto se toma de SERVER_PORT, PORT o 3000, en ese orden. Si el Egg no exporta ninguno, pon SERVER_PORT con el puerto de Network en el archivo.
- Inicia la instancia. Debes ver **Voxzin activo en el puerto** y **HTTPS activo** o **Modo proxy del hosting**. Con el comando npm start no se activa el arranque protegido del panel.

## 4. Probar

Visita la dirección del servidor con `/health` al final. Si ngrok muestra un aviso de visita, continúa únicamente si es tu dominio. Debe aparecer un JSON con Voxzin y ok en true. Abre la web de producción en Vercel y pulsa **Probar demo**. Cuando pida la clave escribe VOXZIN_ACCESS_CODE y pulsa de nuevo el botón. Prueba **Detener**, inicia un LIVE y usa **Conectar LIVE** con tu nombre público.

En Android e iOS instala una compilación que incluya el nuevo campo de clave. Introduce la misma URL que VOXZIN_API_URL, sin /health. Las versiones anteriores a esta actualización no pueden abrir sesiones protegidas. La lectura con TikTok en primer plano requiere pruebas en cada dispositivo.

## Problemas frecuentes

- **No se pudo iniciar ngrok**. Verifica el dominio asignado, el token, los límites de la cuenta y la política de conexiones salientes del proveedor. Cierra otros agentes que estén usando el mismo dominio. Si los túneles están prohibidos, solicita HTTPS al hosting.
- **Health funciona pero la web no conecta**. Compara WEB_ORIGIN con la barra del navegador. Reinicia Pterodactyl tras editar .env. Vuelve a desplegar si cambiaste VOXZIN_API_URL. Comprueba que no haya una página de advertencia en lugar de la API.
- **Audio interrumpido**. Revisa el límite de duración de las conexiones, el buffering, las cuotas del túnel y la consola. A 64 kb/s, una hora por oyente consume unos 29 MB solo en audio. La interfaz también consulta el estado cada dos segundos mientras está activa.
- **La demo funciona, el LIVE no**. Comprueba que el usuario esté en directo y que el proveedor permita TikTok y Euler Stream. La biblioteca no oficial puede sufrir restricciones externas.

Esta configuración está pensada para una beta privada. Una clave compartida no sustituye cuentas, cuotas por usuario ni protección contra abuso. Si se filtra, cámbiala y reinicia el servidor.
