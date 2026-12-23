import { TikTokLiveConnection } from "tiktok-live-connector";
TikTokLiveConnection.prototype.connect = async function () {
  this.emit("like", {
    user: { nickname: "Luna", uniqueId: "luna" },
    count: 12,
  });
  this.emit("chat", {
    user: { nickname: "Luna", uniqueId: "luna" },
    comment: "Hola",
  });
};
TikTokLiveConnection.prototype.disconnect = async () => {};
await import("../server.js");
