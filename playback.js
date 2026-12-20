// Mono PCM de 16 bits a 22050 Hz. Completa el último bloque de 100 ms
// antes de la pausa para mantener constante el ritmo de envío a FFmpeg.
const block = 4410;
export function spaceSpeech(pcm) {
  const out = Buffer.alloc((Math.ceil(pcm.length / block) + 4) * block);
  pcm.copy(out);
  return out;
}

export function enqueue(queue, kind, text) {
  const gift = kind === "gift";
  if (queue.length >= (gift ? 110 : 100)) return false;
  const firstRegular = gift ? queue.findIndex((item) => !item.gift) : -1;
  queue.splice(firstRegular < 0 ? queue.length : firstRegular, 0, {
    text,
    gift,
  });
  return true;
}
