import { config, defaults, fonts, interactions, studio } from "./studio.js";
const $ = (id) => document.getElementById(id);
const all = (selector) => [...document.querySelectorAll(selector)];
const paths = {
  menu: "M3 5h18M3 12h18M3 19h18",
  close: "M6 6l12 12M6 18L18 6",
  home: "M3 10l9-7 9 7v10H3zM9 20v-7h6v7",
  board: "M3 20h5V10H3zM9.5 20h5V4h-5zM16 20h5v-7h-5z",
  voicePage: "M3 10v4M7.5 5v14M12 2v20M16.5 7v10M21 9v6",
  timer: "M21 14a9 9 0 1 1-18 0 9 9 0 1 1 18 0M9 2h6M12 5V2M12 14l4-4M19 7l2-2",
  right: "M9 5l7 7-7 7",
  help: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 4 2.8q-1 .2-1 2M12 17h.01",
  copy: "M8 8h12v13H8zM4 16V3h12",
  sliders: "M4 6h4m4 0h8M4 18h8m4 0h4M8 4h4v4H8zM12 16h4v4h-4z",
};
function icon(key) {
  return `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[key]}"/></svg>`;
}
const pages = [
  ["home", "Inicio", "Conexión y actividad", "purple"],
  ["voicePage", "Voz y filtros", "Lectura y permisos", "blue"],
  ["board", "Ranking", "Likes y posiciones", "pink"],
  ["timer", "Temporizador", "Tiempo e interacciones", "mint"],
];
const example = ["Luna", "Mateo", "Sofía", "Diego", "Valeria"].map(
  (name, i) => ({ name, score: [15005, 10536, 7056, 1533, 830][i] }),
);
const node = (tag, text) => {
  const n = document.createElement(tag);
  n.textContent = text;
  return n;
};
const clockText = (ms) => {
  const sec = Math.ceil(ms / 1000);
  return [Math.floor(sec / 3600), Math.floor(sec / 60) % 60, sec % 60]
    .slice(sec >= 3600 ? 0 : 1)
    .map((x) => String(x).padStart(2, "0"))
    .join(":");
};
function paint(target, key, data, style = data[key]) {
  const content =
    key === "timer"
      ? data.finished && data.end === "message"
        ? data.message
        : clockText(data.ms)
      : data.rows.slice(0, style.limit);
  const signature = JSON.stringify([content, style, data.finished, data.end]);
  if (signature === target.signature) return;
  target.signature = signature;
  target.replaceChildren();
  if (key === "timer" && data.finished && data.end === "hide") return;
  const wrap = node("div", "");
  wrap.className = "widget " + key;
  wrap.style.setProperty("--size", style.size + "px");
  Object.assign(wrap.style, {
    fontFamily: '"' + style.font + '",sans-serif',
    fontSize: style.size + "px",
    letterSpacing: style.tracking + "px",
    color: style.color,
    gap: style.spacing + "px",
    textAlign: style.right ? "right" : "left",
    alignItems: style.right ? "end" : "start",
  });
  if (style.shadow)
    wrap.style.background =
      style.background +
      Math.round(style.opacity * 2.55)
        .toString(16)
        .padStart(2, "0");
  if (key === "timer") wrap.textContent = content;
  else
    content.forEach((row, i) => {
      const line = node("div", "");
      line.className = "person";
      if (style.right) line.style.flexDirection = "row-reverse";
      if (style.ranks) {
        const place = node(
          "span",
          style.medals && i < 3 ? ["🥇", "🥈", "🥉"][i] : String(i + 1),
        );
        place.style.color = style.rank;
        line.append(place);
      }
      const badge = node(
        "div",
        style.photos ? Array.from(row.name)[0] || "?" : "",
      );
      if (style.photos) {
        badge.className = "portrait";
        if (row.photo) {
          const img = new Image();
          img.referrerPolicy = "no-referrer";
          img.alt = "";
          img.onerror = () => img.remove();
          img.src = row.photo;
          badge.append(img);
        }
      }
      if (i === 0 && style.crown) badge.append(node("em", "👑"));
      if (
        style.photos ||
        badge.childNodes.length > 1 ||
        badge.querySelector("em")
      )
        line.append(badge);
      const info = node("div", "");
      info.append(node("b", row.name));
      if (style.likes) {
        const score = node("div", row.score.toLocaleString("es-PE"));
        score.className = "score";
        score.style.color = style.score;
        if (style.heart) score.prepend(node("span", "♥ "));
        info.append(score);
      }
      line.append(info);
      wrap.append(line);
    });
  if (key === "timer" || content.length) target.append(wrap);
}
function tick(data, since) {
  if (!data.running) return data;
  const ms = Math.max(0, data.ms - (Date.now() - since));
  return { ...data, ms, running: ms > 0, finished: ms === 0 };
}
let context;
function bell() {
  if (!context) return;
  const osc = context.createOscillator(),
    gain = context.createGain(),
    now = context.currentTime;
  osc.frequency.value = 740;
  gain.gain.setValueAtTime(0.12, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 1);
  osc.connect(gain).connect(context.destination);
  osc.start();
  osc.stop(now + 1);
}
export function overlay(remote) {
  const [, key, token] = location.hash.split("/");
  const surface = node("div", "");
  document.body.replaceChildren(surface);
  if (!["timer", "board"].includes(key) || !/^[a-f0-9]{48}$/.test(token))
    return;
  let data, since;
  const refresh = async () => {
    try {
      const res = await fetch(remote + "/widgets/" + token + "/" + key, {
        signal: AbortSignal.timeout(6000),
      });
      if (res.status === 404) {
        data = null;
        surface.replaceChildren();
        return;
      }
      if (res.ok) {
        data = await res.json();
        since = Date.now();
        paint(surface, key, data);
      }
    } catch {}
    setTimeout(refresh, 2000);
  };
  refresh();
  setInterval(() => {
    if (!data) return;
    if (Date.now() - since > 12000) {
      surface.replaceChildren();
      surface.signature = null;
      return;
    }
    if (key === "timer") paint(surface, key, tick(data, since));
  }, 200);
}
let hideNotice;
function notice(text) {
  $("notice").textContent = text;
  $("notice").hidden = false;
  clearTimeout(hideNotice);
  hideNotice = setTimeout(() => ($("notice").hidden = true), 3500);
}
function navigate(id) {
  for (const panel of all(".page")) panel.hidden = panel.id !== id;
  for (const item of all("#tiles button"))
    item.setAttribute(
      "aria-current",
      item.dataset.go === id ? "page" : "false",
    );
  $("drawer").close();
  window.scrollTo(0, 0);
}
function navigation() {
  for (const n of all("[data-icon]")) n.innerHTML = icon(n.dataset.icon);
  for (const [key, title, subtitle, color] of pages) {
    const item = document.createElement("button");
    item.dataset.go = key;
    item.innerHTML = `<span class="badge ${color}">${icon(key)}</span><span><b>${title}</b><span class="sub">${subtitle}</span></span>`;
    $("tiles").append(item);
    if (key !== "home") {
      const link = item.cloneNode(true);
      link.className = "strip";
      link.insertAdjacentHTML("beforeend", icon("right"));
      $("links").append(link);
    }
  }
  $("menu").onclick = () => {
    const label = $("user").value.trim().replace(/^@/, "");
    $("handle").textContent =
      $("account").dataset.user || (label ? "@" + label : "Mi estudio");
    $("avatar").textContent =
      $("handle").textContent.replace(/^@/, "")[0]?.toUpperCase() || "V";
    $("drawer").showModal();
  };
  for (const item of all("[data-go]"))
    item.onclick = () => navigate(item.dataset.go);
  for (const item of all("[data-close]"))
    item.onclick = () => item.closest("dialog").close();
  $("drawer").onclick = (e) => {
    if (
      e.target === $("drawer") &&
      e.clientX > $("drawer").getBoundingClientRect().right
    )
      $("drawer").close();
  };
  navigate("home");
}
const flags = {
  photos: "Fotos de perfil",
  ranks: "Posición",
  likes: "Puntos",
  crown: "Corona del líder",
  medals: "Medallas del podio",
  heart: "Corazón",
};
function customize(key, style, data, apply) {
  const draft = { ...style },
    fields = $("fields");
  function preview() {
    paint(
      $("editPreview"),
      key,
      {
        ...data,
        finished: false,
        rows: data.rows.length ? data.rows : example,
      },
      draft,
    );
  }
  function init() {
    fields.replaceChildren();
    function add(label, prop, type, min, max) {
      const row = node("label", label);
      const input = document.createElement(
        type === "font" ? "select" : "input",
      );
      if (type === "font") {
        for (const value of fonts) {
          const opt = new Option(value, value);
          opt.style.fontFamily = value;
          input.add(opt);
        }
      } else input.type = type;
      if (type === "checkbox") {
        input.checked = draft[prop];
        row.className = "switch";
      } else input.value = draft[prop];
      if (min !== undefined) {
        input.min = min;
        input.max = max;
      }
      input.oninput = () => {
        if (!input.checkValidity() || input.value === "") return;
        draft[prop] =
          type === "checkbox"
            ? input.checked
            : type === "number"
              ? input.valueAsNumber
              : input.value;
        preview();
      };
      row.append(input);
      fields.append(row);
    }
    add("Fuente", "font", "font");
    add("Tamaño (px)", "size", "number", 12, 120);
    add("Color de texto", "color", "color");
    add("Letras (px)", "tracking", "number", 0, 16);
    if (key === "board") {
      add("Posiciones", "limit", "number", 1, 20);
      add("Separación (px)", "spacing", "number", 0, 80);
      add("Color de puntos", "score", "color");
      add("Color de rango", "rank", "color");
      for (const [prop, title] of Object.entries(flags))
        add(title, prop, "checkbox");
    }
    add("Alinear a la derecha", "right", "checkbox");
    add("Fondo", "shadow", "checkbox");
    add("Color de fondo", "background", "color");
    add("Opacidad (%)", "opacity", "number", 0, 100);
    preview();
  }
  init();
  $("restore").onclick = () => {
    Object.assign(draft, defaults[key]);
    init();
  };
  $("save").onclick = () => {
    for (const input of all("#fields input"))
      if (!input.value || !input.reportValidity()) {
        input.focus();
        return;
      }
    apply(draft);
    $("editor").close();
  };
  $("editor").showModal();
  $("editor").scrollTop = 0;
}

export function mountDesk() {
  navigation();
  const prefs = config(JSON.parse(localStorage.getItem("studio") || "{}"));
  const keys = JSON.parse(localStorage.getItem("keys") || "{}");
  let local = studio(prefs),
    data = local.snapshot(),
    since = Date.now(),
    session = "",
    widgets,
    serial = Promise.resolve(),
    pending = 0,
    ended = false,
    sample = false;
  const current = () => (session ? tick(data, since) : local.snapshot());
  function sync(snapshot) {
    if (!snapshot || snapshot.revision < data.revision || !session) return;
    data = snapshot;
    since = Date.now();
    draw();
  }
  function send(action, value) {
    if (!session) {
      local.command(action, value);
      draw();
      return;
    }
    if (!widgets) {
      notice("Actualiza el servidor para usar estas herramientas.");
      return;
    }
    const url = session;
    const body = JSON.stringify({ action, value });
    pending++;
    serial = serial
      .then(async () => {
        if (url !== session) return;
        const res = await fetch(url + "/studio", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body,
          signal: AbortSignal.timeout(6000),
        });
        if (!res.ok) throw Error();
        const update = await res.json();
        if (url === session) sync(update);
      })
      .catch(() =>
        notice(
          "No se pudo sincronizar. Revisa tu conexión y vuelve a intentarlo.",
        ),
      )
      .finally(() => pending--);
  }
  function controls() {
    for (const input of all("[data-setting]")) {
      const key = input.dataset.setting;
      if (input.type === "checkbox") input.checked = prefs[key];
      else if (document.activeElement !== input) input.value = prefs[key];
      if (key === "factor") input.disabled = !prefs.boost;
      if (key === "percent") input.disabled = !prefs.decay;
    }
    $("messageLabel").hidden = prefs.end !== "message";
    $("percentLabel").textContent = prefs.percent + " %";
  }
  function save() {
    localStorage.setItem("studio", JSON.stringify(prefs));
    controls();
    send("configure", prefs);
  }
  function action(name) {
    if (name === "toggle") name = current().running ? "pause" : "start";
    if (name === "start" || prefs.end === "bell") {
      try {
        context ??= new AudioContext();
        context.resume().catch(() => {});
      } catch {}
    }
    send(name);
  }
  function draw() {
    const state = current();
    if (state.finished && !ended && state.end === "bell") bell();
    ended = state.finished;
    $("toggle").textContent = state.running
      ? "Pausar"
      : state.finished
        ? "Reiniciar"
        : "Iniciar";
    $("clockState").textContent = state.running
      ? "En marcha"
      : state.finished
        ? "Finalizado"
        : "En pausa";
    paint($("timerCanvas"), "timer", state, prefs.timer);
    const rows = sample ? example : state.rows;
    $("boardEmpty").hidden = !!rows.length;
    $("examples").textContent = sample ? "Ver ranking real" : "Ver ejemplo";
    $("boardLabel").textContent = sample ? "Ejemplo" : "Clasificación";
    paint($("boardCanvas"), "board", { ...state, rows }, prefs.board);
  }
  function sources() {
    for (const key of ["board", "timer"]) {
      const field = $(key + "Url");
      field.value = widgets
        ? new URL(
            "/#overlay/" + key + "/" + widgets[key],
            widgets.origin || new URL(session, location.href),
          ).href
        : "";
      field.placeholder = session
        ? "Actualiza el servidor"
        : "Conecta tu LIVE para obtener el enlace";
      $(key + "Copy").disabled = !widgets;
      $(key + "Hint").textContent = widgets
        ? "Añade el enlace como fuente de navegador en OBS o TikTok LIVE Studio. Caduca al desconectar."
        : session
          ? "Actualiza y reinicia el servidor para sincronizar."
          : "Enlace de solo lectura para OBS y TikTok LIVE Studio. Se genera al conectar.";
    }
  }
  for (const key of ["board", "timer"]) {
    const board = key === "board";
    $(key + "View").innerHTML =
      `<div class="heading"><h2 id="${key}Label">${board ? "Clasificación" : "Vista previa"}</h2>${board ? '<button id="examples" class="quiet">Ver ejemplo</button>' : ""}</div>
 <div class="canvas"><div id="${key}Canvas"></div>${board ? '<div id="boardEmpty"><b>Esperando los primeros likes</b><span>El podio se llena con los corazones del LIVE.</span></div>' : ""}</div>
 <button id="${key}Edit" class="edit">${icon("sliders")} Personalizar</button>
 <label for="${key}Url">Enlace de superposición</label><div class="copyLine"><input aria-label="Enlace de ${board ? "ranking" : "temporizador"}" readonly id="${key}Url"><button id="${key}Copy" aria-label="Copiar enlace">${icon("copy")} Copiar</button></div>
 <p id="${key}Hint"></p>`;
    $(key + "Edit").onclick = () =>
      customize(key, prefs[key], current(), (style) => {
        prefs[key] = style;
        save();
        draw();
      });
    $(key + "Copy").onclick = async () => {
      const field = $(key + "Url");
      try {
        await navigator.clipboard.writeText(field.value);
        notice("Enlace copiado");
      } catch {
        field.select();
        notice(
          document.execCommand("copy")
            ? "Enlace copiado"
            : "Mantén pulsado el enlace para copiarlo.",
        );
      }
    };
  }
  $("examples").onclick = () => {
    sample = !sample;
    draw();
  };
  $("clear").onclick = () => {
    sample = false;
    send("clear");
  };
  $("toggle").onclick = () => action("toggle");
  for (const button of all("[data-action]"))
    button.onclick = () => action(button.dataset.action);
  for (const [name, label] of Object.entries(interactions)) {
    const row = node("label", label);
    row.insertAdjacentHTML(
      "beforeend",
      `<input type="number" min="-86400" max="86400" step="any" data-setting="${name}">`,
    );
    $("rates").append(row);
  }
  for (const input of all("[data-setting]")) {
    const key = input.dataset.setting;
    input.onchange = () => {
      if (!input.checkValidity() || !input.value.trim()) {
        input.value = prefs[key];
        notice("Revisa el valor y el rango permitido.");
        return;
      }
      prefs[key] =
        input.type === "checkbox"
          ? input.checked
          : ["number", "range"].includes(input.type)
            ? input.valueAsNumber
            : input.value.trim();
      save();
    };
    if (key === "percent")
      input.oninput = () =>
        ($("percentLabel").textContent = input.value + " %");
  }
  for (const [name, title] of Object.entries({
    toggle: "Iniciar / pausar",
    plus: "Aumentar",
    minus: "Disminuir",
  })) {
    const row = node("label", title),
      select = document.createElement("select");
    select.add(new Option("Sin asignar", ""));
    for (const letter of "ABCDEFGHIJKLMNOPQRSTUVWXYZ")
      select.add(new Option("Alt + " + letter, letter));
    select.value = keys[name] || "";
    select.onchange = () => {
      if (select.value && Object.values(keys).includes(select.value)) {
        select.value = keys[name] || "";
        notice("Esa combinación ya está asignada.");
        return;
      }
      keys[name] = select.value;
      localStorage.setItem("keys", JSON.stringify(keys));
    };
    row.append(select);
    $("shortcuts").append(row);
  }
  document.addEventListener("keydown", (e) => {
    if (
      e.repeat ||
      !e.altKey ||
      e.ctrlKey ||
      e.metaKey ||
      e.shiftKey ||
      e.target.matches("input,select,textarea") ||
      document.querySelector("dialog[open]")
    )
      return;
    const key = Object.keys(keys).find(
      (k) => keys[k] && e.code === "Key" + keys[k],
    );
    if (key) {
      e.preventDefault();
      action(key);
    }
  });
  controls();
  sources();
  draw();
  setInterval(draw, 250);
  return {
    settings: () => prefs,
    connect(url, tokens, state, user) {
      session = url;
      widgets = tokens;
      data = state || studio(prefs).snapshot();
      since = Date.now();
      sample = false;
      ended = false;
      $("account").dataset.user = "@" + user;
      $("account").textContent = "@" + user;
      sources();
      draw();
      if (!tokens)
        notice("Actualiza el servidor para usar ranking y temporizador.");
    },
    sync(snapshot) {
      if (!pending) sync(snapshot);
    },
    disconnect() {
      session = "";
      widgets = null;
      local = studio(prefs);
      sample = false;
      $("account").textContent = "Sin conectar";
      delete $("account").dataset.user;
      sources();
      draw();
    },
  };
}
