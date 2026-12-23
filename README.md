# Voxzin · Tu directo tiene voz

**Para Vercel y Pterodactyl sin comprar dominio, sigue [la guía de despliegue protegido](DEPLOY.md).**
Beta para escuchar comentarios públicos de TikTok LIVE, seguidores, regalos, entradas y me gusta. La web y las aplicaciones Capacitor comparten el panel en español. Cada sesión tiene una cola, filtros y una emisión MP3 propia. El servidor genera voces en español con Piper mediante sherpa-onnx o con meSpeak como alternativa y codifica el audio con FFmpeg. El lector sigue en el servidor aunque la interfaz pase a segundo plano.

**Antes de invitar a otros creadores**, prueba el audio en cada móvil real. TikTok puede tomar el control del sonido al abrir la cámara o iniciar un directo. El lector está pensado para que lo oigas tú con auriculares. No mezcla su salida con el micrófono del LIVE.

## 1. Iniciar la web y el servidor

Para una prueba local instala Node 24 y FFmpeg con libmp3lame en el PATH.

```sh
npm ci
npm test
npm start
```

Abre http://localhost:3000 y usa el probador en **Voz, velocidad y tono**. Para conectar, inicia el LIVE y escribe tu usuario.

```sh
docker build -t voxzin .
docker run --rm -p 3000:3000 voxzin
```

Para conectar los móviles, despliega el Dockerfile en un servicio web con HTTPS, por ejemplo Render. Selecciona New → Web Service, conecta este repositorio, rama main, elige Docker y configura una instancia que permanezca activa. Copia el origen HTTPS sin rutas. La misma dirección sirve la web y la API. Comprueba primero el probador de voz desde esa URL. GitHub Pages por sí solo no ejecuta el servidor.

- El servidor escucha en PORT o 3000. Mantén una sola réplica, permite respuestas MP3 largas y desactiva el almacenamiento en búfer del proxy. Los cortes por tiempo máximo del alojamiento interrumpen el audio.
- Solo se necesita el nombre público con el LIVE ya iniciado. El conector no oficial tiktok-live-connector depende de TikTok y Euler Stream. Pueden aplicar restricciones, cuotas y cambios. Si necesitas una clave del proveedor define EULER_API_KEY como secreto del servidor. Nunca introduzcas contraseñas o cookies de TikTok.
- La beta admite MAX_SESSIONS sesiones simultáneas (8 por defecto). Cada una usa un proceso FFmpeg y un hilo de voz. Mide CPU, memoria, coste y latencia antes de aumentar el límite.
- Las preferencias se guardan en el dispositivo. Se mantienen en memoria los últimos 20 eventos aceptados y una cola de hasta 100 frases más 10 plazas reservadas para regalos. Se leen los comentarios en orden con una pausa mínima de 400 ms. Los regalos tienen prioridad. Durante 12 segundos se filtran reenvíos del mismo identificador de chat y se agrupan los me gusta. Sin reproductor la sesión caduca tras 45 segundos. Tras un reinicio vuelve a conectar.
- El identificador aleatorio de sesión da acceso a su audio e historial. No compartas esas rutas ni las registres en proxies. Para el piloto limita el acceso a una red de confianza. Antes del lanzamiento abierto añade autenticación, cuotas por usuario y protección contra abuso, revisa privacidad, licencias y las condiciones de TikTok. No hay cuentas, facturación ni panel de administrador en esta beta.

## 2. Instalar las aplicaciones

Ambas apps usan el origen HTTPS definido en `publicAPI` de `client.js`. Revisa el dominio antes de compilar. Para conectar escribe tu usuario de TikTok con o sin @. El primer uso requiere conexión. Tras editar la interfaz ejecuta `npm run sync` para actualizar las dos aplicaciones.

### Android

En GitHub abre **Actions → Voxzin Beta**. Cuando termine correctamente descarga el artefacto **Voxzin-Android-debug**, descomprime el ZIP e instala el APK en un teléfono de pruebas. Para compilar desde el código usa Android Studio, SDK 35 y JDK 21.

```sh
npm ci
npm run sync
cd android
./gradlew assembleDebug
```

El resultado queda en android/app/build/outputs/apk/debug/app-debug.apk. Media3 utiliza un servicio de reproducción en primer plano con controles multimedia. La versión de prueba no es un paquete firmado para distribuir en Play Store.

### iPhone

En un Mac con Xcode y Node 24 ejecuta lo siguiente.

```sh
npm ci
npm run sync
open ios/App/App.xcodeproj
```

Deja que Swift Package Manager resuelva las dependencias. Selecciona App → Signing & Capabilities → Team, configura un identificador de paquete propio si hace falta, conecta tu iPhone y pulsa Run. El reproductor usa AVPlayer y AVAudioSession con mezcla de audio y modo de reproducción en segundo plano. El trabajo de Actions solo compila para simulador. Distribuir por TestFlight requiere firma y una cuenta de desarrollador Apple apta para distribución.

## 3. Validar antes del lanzamiento

1. Con auriculares, prueba la voz antes de transmitir.
2. Inicia tu LIVE, vuelve a Voxzin, escribe tu usuario y pulsa **Conectar LIVE**. Espera **En directo** y **Audio activo**. Regresa a TikTok. Pide a alguien que escriba una frase concreta y verifica que la escuchas.
3. Comprueba seguidores y regalos cuando ocurran. Repite durante una hora, alterna wifi y datos, prueba una llamada y el bloqueo de pantalla por separado. Anota dispositivo, sistema, versión de TikTok, latencia y cualquier corte. Si se corta, pulsa **Reanudar** o detén y conecta de nuevo si caducó.
4. Repite en Android, iPhone y navegadores móviles. Una prueba de voz correcta no demuestra compatibilidad con el micrófono de TikTok.

Las pruebas de npm ejercitan eventos simulados, reconexión, aislamiento, filtros, cierre y decodificación de MP3 con señal. No necesitan credenciales ni un LIVE.

## Prueba local en Pterodactyl sin protección (solo en red privada)

Usa una instancia vacía. En Git Repo Manual indica https://github.com/DevAlexzin/Voxzin.git, rama main, aplicación ninguno, archivo principal server.js y archivos subidos por el usuario desactivados. Comando de ejecución:

```sh
npm ci --include=dev && npm start
```

El servidor usa SERVER_PORT, después PORT y por último 3000. Comprueba que la consola muestre el puerto asignado en Red. Si el Egg no proporciona SERVER_PORT, añade el puerto real al comando, por ejemplo `npm ci --include=dev && SERVER_PORT=24567 npm start`. En Linux x64, si falta FFmpeg, se utiliza el binario incluido por npm.

Para las apps pide al hosting un subdominio HTTPS con proxy inverso al puerto asignado, sin buffering y con soporte para streaming MP3 continuo. Un alias DNS por sí solo no proporciona HTTPS.

## Menú ☰ y herramientas de emisión

- En **Voz y filtros** se elige qué escuchar. El ranking y el reloj reciben las interacciones aunque su lectura esté desactivada.
- **Ranking** suma los likes de cada cuenta desde la conexión. Puedes reducir los puntos cada 10 segundos o restablecer la lista. «Ver ejemplo» solo cambia la vista local.
- **Temporizador** empieza en pausa en cada nueva sesión. Pulsa Iniciar después de conectar. Solo se aplican interacciones mientras corre el reloj. Por ejemplo, 0,05 por like añade un segundo por cada 20 likes y −5 por comentario resta cinco segundos. El valor por moneda usa el valor del regalo comunicado por TikTok y cuenta las rachas al finalizar. El multiplicador afecta a las interacciones. Los atajos Alt + letra funcionan con Voxzin en primer plano y fuera de los campos de edición. La campana suena en el panel.
- **Personalizar** guarda el diseño en el dispositivo. Tras conectar, copia el enlace de cada herramienta en una fuente de navegador de OBS o TikTok LIVE Studio. Cada enlace permite ver una sola superposición y caduca al cerrar la sesión. Cámbialo en la siguiente transmisión.

Actualiza tanto la web como el servidor Node. En Pterodactyl sincroniza el repositorio completo (incluidos studio.js, desk.js y web/fonts), conserva tu .env y reinicia con el comando de [despliegue](DEPLOY.md). WEB_ORIGIN debe apuntar a la web de producción que usa esta misma API. Sin WEB_ORIGIN, los enlaces se abren directamente en el servidor Node.
