import { Capacitor, registerPlugin } from "@capacitor/core";
import { mountDesk, overlay } from "./desk.js";
// El servidor Node sirve la web en su propio origen. Capacitor y Vercel usan la API pública.
const publicAPI = "https://rocker-stunner-reprocess.ngrok-free.dev";
const remote =
  typeof VOXZIN_REMOTE === "undefined"
    ? Capacitor.isNativePlatform()
      ? publicAPI
      : ""
    : VOXZIN_REMOTE || publicAPI;
if (document.documentElement.classList.contains("overlay")) overlay(remote);
else init();
function init() {
  const $ = (id) => document.getElementById(id);
  const native = Capacitor.isNativePlatform();
  const radio = native && registerPlugin("Radio");
  const audio = new Audio();
  const names = {
    chat: "Comentarios",
    follow: "Seguidores",
    gift: "Regalos",
    member: "Bienvenidas",
    like: "Me gusta",
  };
  const settings = JSON.parse(localStorage.getItem("prefs") || "{}");
  for (const id of ["user", "voice", "pitch", "rate", "volume", "words"])
    if (settings[id] != null) $(id).value = settings[id];
  const sample = new Audio();
  let previewRequest, previewURL;
  function endSample() {
    previewRequest?.abort();
    previewRequest = null;
    if (previewURL) URL.revokeObjectURL(previewURL);
    previewURL = null;
    $("tryVoice").textContent = "▶ Reproducir";
    $("testStatus").textContent = "";
    sample.pause();
    $("sample").textContent = "▶ Escuchar muestra";
  }
  function updateVoice() {
    endSample();
    $("privacy").hidden = $("voice").value !== "peru";
    $("sample").hidden = ["classic", "peru"].includes($("voice").value);
    $("voiceNotice").hidden = true;
  }
  $("voice").onchange = updateVoice;
  updateVoice();
  sample.onended = endSample;
  $("sample").onclick = async () => {
    if (!sample.paused) return endSample();
    endSample();
    sample.src = $("voice").value + ".mp3";
    sample.volume = volume();
    $("sample").textContent = "■ Detener muestra";
    try {
      await sample.play();
    } catch {
      endSample();
      $("sample").textContent = "Reintentar muestra";
    }
  };
  for (const [kind, label] of Object.entries(names)) {
    const row = document.createElement("label"),
      box = document.createElement("input");
    box.type = "checkbox";
    box.value = kind;
    box.checked = (settings.kinds || ["chat", "follow", "gift"]).includes(kind);
    row.textContent = kind === "gift" ? "🎁 Regalos · voz y aviso" : label;
    row.append(box);
    $("kinds").append(row);
    if (kind === "chat") {
      const namesRow = document.createElement("label");
      const toggle = document.createElement("input");
      toggle.id = "readNames";
      toggle.type = "checkbox";
      toggle.checked = settings.readNames === true;
      namesRow.append("Leer nombre en comentarios", toggle);
      $("kinds").append(namesRow);
    }
  }

  $("help").onclick = () => {
    $("drawer").close();
    $("guide").showModal();
  };
  $("close").onclick = () => $("guide").close();
  const desk = mountDesk();
  let session = "",
    timer,
    latest = -1,
    attempt = 0,
    retry;
  const volume = () => Number($("volume").value) / 100;
  $("volume").oninput = () => {
    document.querySelector("output").textContent = $("volume").value + "%";
    audio.volume = sample.volume = volume();
    if (native && session) radio.volume({ value: volume() });
  };
  $("volume").oninput();
  let giftTimer;
  function showGift(text) {
    clearTimeout(giftTimer);
    $("giftText").textContent = text;
    $("alert").hidden = false;
    giftTimer = setTimeout(() => ($("alert").hidden = true), 6000);
  }
  function display(events) {
    const count = events[0]?.n || 0;
    if (latest === count) return;
    const gifts = events.filter((e) => e.kind === "gift" && e.n > latest);
    if (gifts.length)
      showGift(
        gifts[0].text +
          (gifts.length > 1 ? " · +" + (gifts.length - 1) + " más" : ""),
      );
    latest = count;
    $("total").textContent = count;
    $("feed").textContent = count ? "" : "Aquí verás el chat y los regalos.";
    for (const e of events) {
      const row = document.createElement("div"),
        label = document.createElement("b");
      row.className = e.kind;
      label.textContent = e.kind === "gift" ? "🎁 Regalo" : names[e.kind];
      if (e.skipped) label.textContent += " · sin audio, cola llena";
      row.append(label, e.text);
      $("feed").append(row);
    }
  }
  display([]);
  function status(msg) {
    $("status").textContent = msg;
  }
  async function poll(url) {
    if (session !== url) return;
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
      if (session !== url) return;
      if (response.status === 404)
        return stop("Sesión caducada. Vuelve a conectar.");
      const data = await response.json();
      if (session !== url) return;
      status(data.state);
      if ($("voice").value !== "classic" && data.voice !== $("voice").value) {
        $("voiceNotice").hidden = false;
        $("voiceNotice").textContent =
          "La voz seleccionada no está activa. Actualiza el servidor y comprueba las voces instaladas.";
      }
      display(data.events);
      desk.sync(data.studio);
    } catch {
      if (session === url) status("Servidor sin respuesta");
    }
    if (session === url) timer = setTimeout(() => poll(url), 2000);
  }
  function sound(msg) {
    $("audioState").textContent = msg;
    document.body.classList.toggle("playing", msg === "Audio activo");
  }
  if (native)
    radio.addListener("state", (e) => {
      if (session) sound(e.message);
    });
  audio.onplaying = () => {
    attempt = 0;
    sound("Audio activo");
  };
  audio.onpause = () => {
    if (session) sound("Audio pausado · pulsa reanudar");
  };
  audio.onwaiting = () => sound("Cargando audio…");
  audio.onerror = audio.onended = () => {
    if (!session) return;
    clearTimeout(retry);
    sound("Audio interrumpido · reconectando");
    retry = setTimeout(
      () => play().catch(() => sound("Pulsa reanudar")),
      Math.min(15000, 1500 * 2 ** attempt++),
    );
  };
  async function play() {
    if (!session) return;
    const url = session + "/radio.mp3";
    if (native) return radio.play({ url, value: volume() });
    audio.src = url;
    await audio.play();
  }
  function controls(active) {
    $("prefs").disabled = document.querySelector("form fieldset").disabled =
      active;
    $("start").textContent = active ? "■　Detener" : "Conectar LIVE";
    $("resume").hidden = !active;
  }
  function stop(message = "Sin conectar") {
    const url = session;
    $("alert").hidden = true;
    session = "";
    desk.disconnect();
    clearTimeout(timer);
    clearTimeout(retry);
    if (native) radio.stop().catch(() => {});
    else {
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
    }
    if (url) fetch(url, { method: "DELETE" }).catch(() => {});
    controls(false);
    sound("");
    status(message);
  }
  $("resume").onclick = () => {
    if (!session) return;
    clearTimeout(retry);
    play().catch(() => sound("No se pudo reanudar"));
  };
  async function start() {
    if (session) return stop();
    endSample();
    $("voiceNotice").hidden = true;
    if (!validVoice()) return;
    const user = $("user").value.trim().replace(/^@/, "");
    if (!/^[\w.]{1,24}$/.test(user))
      return status("Revisa el usuario de TikTok");
    const kinds = [
      ...document.querySelectorAll("#kinds input[value]:checked"),
    ].map((box) => box.value);
    if (!kinds.length) return status("Selecciona al menos un evento");
    const invalid = ["command", "level", "top", "cost", "initial"]
      .map($)
      .find((input) =>
        input.id === "command"
          ? !/^\S{1,24}$/.test(input.value)
          : !input.value || !input.checkValidity(),
      );
    if (invalid) {
      invalid.closest("details").open = true;
      invalid.focus();
      return status("Revisa el valor seleccionado");
    }
    const options = {
      user,
      kinds,
      readNames: $("readNames").checked,
      rules: readRules(),
      voice: $("voice").value,
      pitch: +$("pitch").value,
      rate: +$("rate").value,
      words: $("words").value,
    };
    localStorage.setItem(
      "prefs",
      JSON.stringify({ ...options, volume: $("volume").value }),
    );
    $("start").disabled = $("resume").disabled = true;
    status("Conectando…");
    display([]);
    try {
      const base = remote + "/sessions";
      const response = await fetch(base, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...options, studio: desk.settings() }),
        signal: AbortSignal.timeout(10000),
      });
      if (response.status === 401)
        return status("Actualiza y reinicia el servidor de Voxzin");
      if (response.status === 503)
        return status("Voz no configurada. Prueba la voz masculina local.");
      if (!response.ok)
        return status(
          response.status === 429
            ? "Servidor lleno · intenta más tarde"
            : "Revisa tus datos",
        );
      const { id, widgets, studio } = await response.json();
      if (!/^[a-f0-9]{48}$/.test(id)) throw new Error("Respuesta inválida");
      session = base + "/" + id;
      desk.connect(session, widgets, studio, user);
      controls(true);
      poll(session);
      sound("Cargando audio…");
      await play();
    } catch {
      if (session) sound("Pulsa reanudar para activar el audio");
      else status("No se pudo conectar al servidor");
    } finally {
      $("start").disabled = $("resume").disabled = false;
    }
  }
  document.querySelector("form").onsubmit = (e) => {
    e.preventDefault();
    start();
  };

  function validVoice() {
    for (const id of ["rate", "pitch"]) {
      const input = $(id);
      if (!input.value || !input.checkValidity()) {
        input.closest("details").open = true;
        input.focus();
        status("Revisa la velocidad y el tono");
        return false;
      }
    }
    return true;
  }
  $("tryVoice").onclick = async () => {
    if (previewRequest || !sample.paused) return endSample();
    const text = $("testText").value.trim();
    if (!text || !validVoice())
      return ($("testStatus").textContent =
        "Revisa la frase, el tono y la velocidad.");
    endSample();
    const controller = (previewRequest = new AbortController());
    $("tryVoice").textContent = "■ Cancelar";
    $("testStatus").textContent = "Generando voz…";
    try {
      const readNames = $("readNames").checked;
      const r = await fetch(remote + "/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.any([
          controller.signal,
          AbortSignal.timeout(30000),
        ]),
        body: JSON.stringify({
          text,
          readNames,
          voice: $("voice").value,
          rate: +$("rate").value,
          pitch: +$("pitch").value,
        }),
      });
      if (r.status === 401)
        throw Error("Actualiza y reinicia el servidor de Voxzin");
      if (r.status === 404)
        throw Error("Actualiza Pterodactyl para activar el probador.");
      if (!r.ok)
        throw Error(
          r.status === 429
            ? "Probador ocupado. Intenta de nuevo."
            : "Voz no disponible. Revisa la configuración del servidor.",
        );
      const blob = await r.blob();
      if (controller.signal.aborted) return;
      previewURL = URL.createObjectURL(blob);
      sample.src = previewURL;
      sample.volume = volume();
      await sample.play();
      if (controller.signal.aborted) return;
      $("tryVoice").textContent = "■ Detener";
      $("testStatus").textContent = "Reproduciendo";
      const entry = document.createElement("div");
      entry.textContent =
        new Date().toLocaleTimeString() +
        " · " +
        (readNames ? "Testuser dijo " : "") +
        text;
      $("testLog").prepend(entry);
      if ($("testLog").childElementCount > 3) $("testLog").lastChild.remove();
    } catch (e) {
      if (controller.signal.aborted) return;
      endSample();
      $("testStatus").textContent = e.message;
    }
  };

  const groups = {
    all: "Todos los usuarios",
    follow: "Seguidores",
    sub: "Superfans / Suscriptores",
    mod: "Moderadores",
    team: "Miembros del equipo",
    top: "Mejores donantes",
    list: "Usuarios de la lista",
  };
  for (const [key, name] of Object.entries(groups)) {
    const label = document.createElement("label"),
      box = document.createElement("input");
    box.type = "checkbox";
    box.value = key;
    box.checked = settings.rules?.groups.includes(key) ?? true;
    label.textContent = name;
    label.append(box);
    $("groups").append(label);
  }
  for (const key of [
    "level",
    "top",
    "list",
    "mode",
    "command",
    "initial",
    "cost",
  ])
    if (settings.rules) $(key).value = settings.rules[key];
  $("paid").value = settings.rules?.paid ? "yes" : "no";
  function readRules() {
    return {
      groups: [...document.querySelectorAll("#groups input:checked")].map(
        (b) => b.value,
      ),
      level: +$("level").value,
      top: +$("top").value,
      list: $("list").value,
      mode: $("mode").value,
      command: $("command").value,
      initial: +$("initial").value,
      cost: +$("cost").value,
      paid: $("paid").value === "yes",
    };
  }
}
