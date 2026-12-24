import {lensSourceUV} from './ue-spec.js'
// Reapply the same Lensfun/PTLens mapping to UE's overscan photo. Rendering
// may fail if the actual viewport is smaller than requested; never label a
// stretched low-res screenshot as a full-resolution photo.
export async function warpUERender(bytes,spec){
 const img=await createImageBitmap(new Blob([bytes],{type:'image/png'}))
 try{
  const {width,height,rawWidth,rawHeight,overscan}=spec.output
  if(img.width!==rawWidth||img.height!==rawHeight)throw Error('UE 实际取景分辨率与请求不符，不能作为精细照片导出')
  const raw=document.createElement('canvas');raw.width=img.width;raw.height=img.height
  const ctx=raw.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0)
  const out=document.createElement('canvas');out.width=width;out.height=height;const dest=out.getContext('2d')
  if(!spec.distortion.abc.some(Boolean)){
   const w=img.width/overscan,h=img.height/overscan;dest.drawImage(raw,(img.width-w)/2,(img.height-h)/2,w,h,0,0,width,height)
  }else{
   const input=ctx.getImageData(0,0,img.width,img.height).data,im=dest.createImageData(width,height),pixels=im.data
   for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const [u,v]=lensSourceUV((x+.5)/width,(y+.5)/height,spec.distortion,overscan)
    const sx=u*img.width-.5,sy=v*img.height-.5,x0=Math.max(0,Math.min(img.width-1,Math.floor(sx))),y0=Math.max(0,Math.min(img.height-1,Math.floor(sy))),x1=Math.min(x0+1,img.width-1),y1=Math.min(y0+1,img.height-1),fx=Math.max(0,Math.min(1,sx-x0)),fy=Math.max(0,Math.min(1,sy-y0)),o=(y*width+x)*4
    for(let k=0;k<3;k++){const t=input[(y0*img.width+x0)*4+k]*(1-fx)+input[(y0*img.width+x1)*4+k]*fx,b=input[(y1*img.width+x0)*4+k]*(1-fx)+input[(y1*img.width+x1)*4+k]*fx;pixels[o+k]=t*(1-fy)+b*fy}pixels[o+3]=255
   }
   dest.putImageData(im,0,0)
  }
  return await new Promise((res,rej)=>out.toBlob(b=>b?res(b):rej(Error('UE 镜头畸变后处理失败')),'image/png'))
 }finally{img.close()}
}
