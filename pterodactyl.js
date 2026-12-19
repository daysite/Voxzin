// Este arranque se usa solo en Pterodactyl. El modo local sigue disponible con npm start.
const { WEB_ORIGIN, VOXZIN_ACCESS_CODE, NGROK_AUTHTOKEN, NGROK_DOMAIN } =
  process.env;
if (
  !WEB_ORIGIN?.startsWith("https://") ||
  new URL(WEB_ORIGIN).origin !== WEB_ORIGIN
)
  throw new Error(
    "Configura WEB_ORIGIN con el origen HTTPS de producción de Vercel, sin barra final.",
  );
if (!VOXZIN_ACCESS_CODE || VOXZIN_ACCESS_CODE.length < 16)
  throw new Error("Crea VOXZIN_ACCESS_CODE de al menos 16 caracteres en .env.");
if (NGROK_AUTHTOKEN && !/^[a-z0-9.-]+$/.test(NGROK_DOMAIN || ""))
  throw new Error("Escribe NGROK_DOMAIN sin https:// ni ruta.");
const { server } = await import("./server.js");
if (NGROK_AUTHTOKEN) {
  if (!server.listening)
    await new Promise((resolve) => server.once("listening", resolve));
  try {
    const { default: ngrok } = await import("@ngrok/ngrok");
    const listener = await ngrok.forward({
      addr: "127.0.0.1:" + server.address().port,
      authtoken_from_env: true,
      domain: NGROK_DOMAIN,
    });
    console.log("HTTPS activo:", listener.url());
  } catch (error) {
    console.error(
      "No se pudo iniciar ngrok. Revisa el dominio, el token y las conexiones salientes del hosting.",
      String(error.message).match(/ERR_NGROK_\d+/)?.[0] || "",
    );
    process.exit(1);
  }
} else console.log("Modo proxy del hosting. Sin túnel ngrok.");
