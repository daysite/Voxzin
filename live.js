import { TikTokLiveConnection } from "tiktok-live-connector";
// Normaliza tipografías y conserva los acentos antes de quitar adornos.
function cleanName(value) {
  const words = String(value || "")
    .replace(/[™℠℡№]/gu, "")
    .normalize("NFKC")
    .replace(/[\p{M}\p{Cf}]/gu, "")
    .replace(/[^a-záéíóúüñ]+/giu, " ")
    .trim()
    .replace(/(?<!\S)(?:[a-záéíóúüñ] ){2,}[a-záéíóúüñ](?!\S)/giu, (run) =>
      run.replaceAll(" ", ""),
    )
    .replace(/(.)\1{3,}/giu, "$1")
    .split(" ");
  return words
    .filter((word) => word.length > 1 || words.length === 1)
    .slice(0, 3)
    .join(" ")
    .slice(0, 30)
    .trim();
}

function chatParts(d) {
  const comment = String(d.comment ?? "")
    .normalize("NFKC")
    .replace(/https?:\S+/gi, "")
    .replace(/(^|\s)@[\w.]+/gu, " ")
    .trim();
  if (!/[\p{L}\p{N}]/u.test(comment)) return;
  const name = speaker(d);
  return {
    text: (name || "Alguien") + " dijo " + comment,
    comment,
    anonymous: !name,
  };
}

function speaker(d) {
  return cleanName(d.user?.nickname) || cleanName(d.user?.uniqueId);
}

export function phrase(type, d) {
  if (type === "chat") return chatParts(d)?.text;
  const who = speaker(d) || "Alguien";
  switch (type) {
    case "follow":
      return who + " te sigue. ¡Gracias!";
    case "gift":
      if (Number(d.giftDetails?.giftType) === 1 && !d.repeatEnd) return;
      return (
        who +
        " envió " +
        (d.repeatCount || 1) +
        " " +
        (d.giftDetails?.giftName || "regalo")
      );
    case "member":
      return "Te damos la bienvenida, " + who;
    case "like":
      return "Gracias por los me gusta, " + who;
  }
}
export function connect(s, Client = TikTokLiveConnection) {
  const receive = chatRules(s.rules, s.add);
  let retry,
    active,
    tries = 0,
    closed = false;
  function attempt() {
    if (closed) return;
    s.state = "Conectando";
    const live = (active = new Client(s.user, {
      processInitialData: false,
      apiKey: process.env.EULER_API_KEY,
    }));
    function failure() {
      if (closed || active !== live) return;
      active = null;
      live.disconnect().catch(() => {});
      s.state = "Sin conexión · revisa el LIVE y la red. Reintentando";
      retry = setTimeout(attempt, Math.min(60000, 3000 * 2 ** tries++));
    }
    live.on("error", failure);
    live.on("disconnected", failure);
    for (const kind of [
      "chat",
      "follow",
      "gift",
      "member",
      "like",
      "share",
      "subNotify",
      "superFanJoin",
    ]) {
      live.on(kind, (d) => {
        if (active !== live) return;
        s.studio?.event(kind, d);
        if (!["share", "subNotify", "superFanJoin"].includes(kind))
          receive(kind, d);
      });
    }
    live
      .connect()
      .then(() => {
        if (active !== live) return live.disconnect();
        tries = 0;
        s.state = "En directo";
      })
      .catch(failure);
  }
  s.leave = () => {
    closed = true;
    clearTimeout(retry);
    const c = active;
    active = null;
    c?.disconnect().catch(() => {});
  };
  attempt();
}

// Los saldos y la clasificación duran una sesión, incluidas sus reconexiones.
export function chatRules(config = {}, add, clock = Date.now) {
  // Solo se registran lecturas aceptadas, sin afectar regalos ni métricas.
  const recent = new Map();
  const cooldown = 12000;
  const {
    groups = ["all"],
    mode = "any",
    command = "!tts",
    level = 1,
    top = 3,
    cost = 5,
    initial = 10,
    paid = false,
    list = "",
  } = config;
  const allowed = new Set(
    list
      .toLowerCase()
      .split(/[,\s]+/)
      .map((v) => v.replace(/^@/, ""))
      .filter(Boolean),
  );
  const gifts = new Map(),
    balance = new Map(),
    followers = new Set();
  let leaders = new Set();
  return (kind, d) => {
    const u = d.user || {},
      identity = d.userIdentity || {};
    const handle = String(u.uniqueId || "")
      .toLowerCase()
      .replace(/^@/, "");
    const id = String(u.userId || u.id || handle);
    if (kind === "follow" && id) followers.add(id);
    if (kind === "gift" && id && phrase(kind, d)) {
      const count = Math.max(1, Number(d.repeatCount) || 1);
      gifts.set(id, (gifts.get(id) || 0) + count);
      leaders = new Set(
        [...gifts]
          .sort((a, b) => b[1] - a[1])
          .slice(0, top)
          .map(([key]) => key),
      );
    }
    if (kind !== "chat") return add(kind, phrase(kind, d));
    const flags = {
      all: true,
      follow:
        identity.isFollowerOfAnchor ||
        identity.isMutualFollowingWithAnchor ||
        u.followInfo?.isFollowing ||
        [1, 2].includes(Number(u.followInfo?.followStatus)) ||
        followers.has(id),
      sub: identity.isSubscriberOfAnchor || u.isSubscriber || d.isSubscriber,
      mod: identity.isModeratorOfAnchor || u.isModerator || d.isModerator,
      team:
        Number(
          u.fansClubInfo?.fansLevel ||
            u.fansClub?.data?.level ||
            d.teamMemberLevel ||
            0,
        ) >= level,
      top: leaders.has(id),
      list: allowed.has(handle),
    };
    if (!groups.some((group) => Object.hasOwn(flags, group) && flags[group]))
      return;
    let comment = String(d.comment ?? d.content ?? "").trim();
    const prefix = { any: "", dot: ".", slash: "/", command }[mode];
    if (!comment.startsWith(prefix)) return;
    if (mode === "command" && !/^\s/.test(comment.slice(prefix.length))) return;
    comment = comment.slice(prefix.length).trim();
    if (!comment) return;
    const remaining = balance.get(id) ?? initial;
    if (paid && (!id || remaining < cost)) return;
    const parts = chatParts({ ...d, comment });
    if (!parts) return;
    const now = clock();
    const author = id || u.nickname;
    const normalized = parts.comment
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim()
      .replace(/(\p{L})\1{2,}/gu, "$1");
    const duplicate = JSON.stringify([author, normalized]);
    const nameKey = "name:" + author;
    if (author && now - recent.get(duplicate) < cooldown) return;
    const omitName = parts.anonymous || now - recent.get(nameKey) < cooldown;
    if (
      !add(
        "chat",
        parts.text,
        d.common?.msgId || d.msgId,
        parts.comment,
        omitName,
      )
    )
      return;
    if (paid) balance.set(id, remaining - cost);
    if (author) {
      recent.set(duplicate, now);
      if (!omitName) recent.set(nameKey, now);
      while (recent.size > 1000) recent.delete(recent.keys().next().value);
    }
  };
}
