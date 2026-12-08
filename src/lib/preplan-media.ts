// Preplan photos + PDFs on the device. Rules live in preplans-core (prefetchPlan / staleMedia):
// photos saved ahead only for preplans inside your saved map areas; PDFs when opened or on your scene.
import * as FS from 'expo-file-system/legacy';
import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { supabase } from './supabase';
import { getAreas, loadAreas } from './tiles';
import { allMediaOf, Media, PHOTO_MAX_W, PHOTO_QUALITY, Preplan, prefetchPlan, staleMedia } from './preplans-core';

const ROOT = `${FS.documentDirectory}preplan-media/`;
const BUCKET = 'preplan-media';
export const localUri = (path: string) => ROOT + path;

export async function haveMedia(path: string) {
  return (await FS.getInfoAsync(localUri(path)).catch(() => ({ exists: false }))).exists;
}

/** Make sure a file is on the iPad. Returns its local uri, or null with no signal / no access. */
export async function ensureMedia(m: Media): Promise<string | null> {
  if (await haveMedia(m.path)) return localUri(m.path);
  if (!supabase) return null;
  try {
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(m.path, 120);
    if (error || !data?.signedUrl) return null;
    const dest = localUri(m.path);
    await FS.makeDirectoryAsync(dest.slice(0, dest.lastIndexOf('/')), { intermediates: true }).catch(() => {});
    const tmp = `${dest}.part`;
    const res = await FS.downloadAsync(data.signedUrl, tmp);
    if (res.status !== 200) { await FS.deleteAsync(tmp, { idempotent: true }); return null; }
    await FS.moveAsync({ from: tmp, to: dest });
    return dest;
  } catch { return null; }
}

/** The preplan on your scene: get every photo and PDF now, while there may still be signal. */
export const ensureAllFor = (p: Preplan) => Promise.all(allMediaOf(p).map(ensureMedia));

async function listHave(dir = ROOT, prefix = ''): Promise<string[]> {
  const names = await FS.readDirectoryAsync(dir).catch(() => [] as string[]);
  const out: string[] = [];
  for (const n of names) {
    const info = await FS.getInfoAsync(dir + n).catch(() => null);
    if (info?.isDirectory) out.push(...(await listHave(`${dir}${n}/`, `${prefix}${n}/`)));
    else if (!n.endsWith('.part')) out.push(prefix + n);
  }
  return out;
}

/** After a preplan refresh: fetch the photos for my areas, drop what's no longer needed. Quiet; never blocks. */
export async function syncPreplanMedia(list: Preplan[], keepPaths: string[] = []) {
  await loadAreas().catch(() => {});
  const areas = getAreas().map((a) => a.box);
  const have = await listHave();
  for (const path of staleMedia(have, list, areas, keepPaths)) {
    // keep PDFs someone opened: they're only removed when their preplan is gone
    if (path.endsWith('.pdf') && list.some((p) => p.docs?.some((d) => d.path === path))) continue;
    await FS.deleteAsync(localUri(path), { idempotent: true }).catch(() => {});
  }
  const plan = prefetchPlan(list, areas, new Set(have));
  for (const m of plan.get) await ensureMedia(m);
  return plan;
}

/** Chief: take or pick a photo of a spot, shrink it (~200 KB) and upload it to this preplan. */
export async function addSpotPhoto(preplanId: string, spotId: string, fromCamera: boolean): Promise<Media | null> {
  if (!supabase) throw new Error('Photos need the live backend.');
  const perm = fromCamera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) throw new Error(fromCamera ? 'Camera access is off — turn it on in iPad Settings.' : 'Photo access is off — turn it on in iPad Settings.');
  const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1, exif: false };
  const out = fromCamera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
  if (out.canceled || !out.assets?.[0]) return null;
  const a = out.assets[0];
  const img = await ImageManipulator.manipulateAsync(a.uri, a.width > PHOTO_MAX_W ? [{ resize: { width: PHOTO_MAX_W } }] : [],
    { compress: PHOTO_QUALITY, format: ImageManipulator.SaveFormat.JPEG });
  const path = `${preplanId}/${spotId}-${Date.now().toString(36)}.jpg`;
  const body = await fetch(img.uri).then((r) => r.arrayBuffer());
  const { error } = await supabase.storage.from(BUCKET).upload(path, body, { contentType: 'image/jpeg', upsert: false });
  if (error) throw new Error(error.message);
  // keep our own copy so it shows right away, offline too
  await FS.makeDirectoryAsync(`${ROOT}${preplanId}`, { intermediates: true }).catch(() => {});
  await FS.copyAsync({ from: img.uri, to: localUri(path) }).catch(() => {});
  return { path, bytes: body.byteLength };
}

/** Remove a replaced / deleted file from storage (best effort). */
export async function removeMedia(path: string) {
  await supabase?.storage.from(BUCKET).remove([path]).catch(() => {});
  await FS.deleteAsync(localUri(path), { idempotent: true }).catch(() => {});
}
