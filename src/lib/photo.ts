import { supabase, must, UserError } from "./supabase";

const MAX = 1600;

/** Reduz para no máximo 1600px (ou `max`) e regrava em JPEG, o que também remove a localização embutida na foto. */
export async function toJpeg(source: HTMLVideoElement | File, max = MAX): Promise<Blob> {
  let w: number, h: number, img: CanvasImageSource;
  if (source instanceof File) {
    const bmp = await createImageBitmap(source, { imageOrientation: "from-image" }).catch(() => null);
    if (!bmp) throw new UserError("Não consegui abrir essa imagem. Tente outra.");
    [w, h, img] = [bmp.width, bmp.height, bmp];
  } else {
    [w, h, img] = [source.videoWidth, source.videoHeight, source];
  }
  const k = Math.min(1, max / Math.max(w, h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * k);
  canvas.height = Math.round(h * k);
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.85));
  if (!blob) throw new UserError("Não consegui preparar a foto. Tente de novo.");
  return blob;
}

const randomName = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");

export async function uploadPhoto(uid: string, blob: Blob): Promise<string> {
  const id = randomName();
  const path = `${uid}/${id}.jpg`;
  await must(supabase.storage.from("photos").upload(path, blob, { contentType: "image/jpeg" }));
  return path;
}

export async function uploadVideo(uid: string, blob: Blob): Promise<string> {
  const type = blob.type.split(";")[0] || "video/mp4"; // sem os codecs, que o servidor não reconhece
  const path = `${uid}/${randomName()}.${type === "video/webm" ? "webm" : "mp4"}`;
  await must(supabase.storage.from("videos").upload(path, blob, { contentType: type }));
  return path;
}

/** Limpeza de arquivo sem uso: se falhar, ele continua privado, então não interrompe a pessoa. */
export async function removePhoto(path: string | null, bucket: "photos" | "videos" = "photos") {
  if (path) await supabase.storage.from(bucket).remove([path]).catch(() => undefined);
}
