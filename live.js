import { TikTokLiveConnection } from "tiktok-live-connector";
export function phrase(type, d) {
  const who = String(d.user?.nickname || d.user?.uniqueId || "Alguien").slice(
    0,
    30,
  );
  switch (type) {
    case "chat":
      return who + " dice: " + d.comment;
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
    for (const kind of ["chat", "follow", "gift", "member", "like"]) {
      live.on(kind, (d) => {
        if (active === live) s.add(kind, phrase(kind, d));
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
