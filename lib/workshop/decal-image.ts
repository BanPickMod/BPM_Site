export const MAX_DECAL_IMAGE_LENGTH=90_000;
export const MAX_IMAGE_DECALS=12;
export function validDecalImage(value:unknown):value is string {
  return typeof value==='string'&&value.length<=MAX_DECAL_IMAGE_LENGTH&&/^data:image\/(?:webp|png);base64,(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value);
}

/** Keep uploaded artwork in the project JSON without making history unbounded. */
export async function readDecalImage(file:File):Promise<string> {
  if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>5_000_000)throw Error('Choose a PNG, JPEG or WebP under 5 MB.');
  const bitmap=await createImageBitmap(file);
  try {
    if(bitmap.width>4096||bitmap.height>4096)throw Error('Image dimensions must be 4096 px or less.');
    for(const edge of [512,384,256,192,128]) {
      const scale=Math.min(1,edge/Math.max(bitmap.width,bitmap.height));
      const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
      canvas.getContext('2d')!.drawImage(bitmap,0,0,canvas.width,canvas.height);
      for(const quality of [.85,.7,.5]) {
        const data=canvas.toDataURL('image/webp',quality);
        if(validDecalImage(data))return data;
      }
    }
    throw Error('Image is too detailed to store as a decal. Choose a simpler image.');
  } finally {bitmap.close();}
}
