import { existsSync } from "node:fs";
export const models = {
  dave: {
    name: "es_ES-davefx-medium",
    hash: "a3f6beb54a9cb893279f72978a22f807a4d9fc9c7848157b524d5cc7b7f58b22",
  },
  claude: {
    name: "es_MX-claude-high",
    hash: "ec33fb689c248fe64810aab564cba97babf0f506672cfd404928d46e751a4721",
  },
  daniela: {
    name: "es_AR-daniela-high",
    hash: "71cbf6b7f646ab74f3c51336151abef41e6c54467ac929ffdb19ed706a07dd7b",
  },
};
export function folder(key) {
  const { name, hash } = models[key];
  return ".voices/" + name + "-" + hash.slice(0, 12);
}
export function installed(key) {
  return (
    Object.hasOwn(models, key) &&
    existsSync(folder(key) + "/tokens.txt") &&
    existsSync(folder(key) + "/" + models[key].name + ".onnx")
  );
}
