// Local still decoder for Node. Browser and other runtimes can supply straight RGBA8 to meter().
import sharp from 'sharp';
import {meter, maxPixels, profile} from './index.js';
export const maxBytes = 64 * 1024 * 1024;
export const decoder = 'sharp-' + sharp.versions.sharp + '/vips-' + sharp.versions.vips + '/srgb-rgba8-still-v1';
export async function measureBytes(bytes) {
  if (!(bytes instanceof Uint8Array) || !bytes.length || bytes.length > maxBytes) throw RangeError('Unsupported encoded length');
  const image = sharp(bytes, {limitInputPixels:maxPixels, failOn:'error', pages:1, sequentialRead:true});
  const meta = await image.metadata();
  if (!['jpeg','png','webp','gif','heif','tiff','svg','avif'].includes(meta.format) || (meta.pages || 1)>1) throw Error('Expected a still image');
  const {data,info} = await image.timeout({seconds:20}).autoOrient().toColourspace('srgb').ensureAlpha().raw({depth:'uchar'}).toBuffer({resolveWithObject:true});
  if (info.channels !== 4) throw Error('Incomplete RGBA decode');
  const acc = meter(info.width, info.height);
  acc.add(data);
  return {...profile(acc.finish()), decoder, format:meta.format};
}
