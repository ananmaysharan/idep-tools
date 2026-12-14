import {inkLayer} from './marker.js'
import {lettering} from './lettering.js'
import {focal} from './camera.js'

// Export the Zoom shot as an MP4. Frames are drawn on the page with the same
// renderers as the preview (they need the page's fonts), at twice the output
// size, then scaled into a 1920 × 1080 frame and encoded with WebCodecs.
export async function exportZoom(s,frameAt,{fps=60,progress=()=>{}}={}){
 const width=1920,height=1080
 const n=Math.max(1,Math.round(s.total*fps))
 const bitrate=Math.round(Math.min(120000000,Math.max(8000000,width*height*fps*.32)))
 let config
 for(const profile of ['6400','4200']){
  const candidate={codec:'avc1.'+profile+'2a',width,height,framerate:fps,bitrate,latencyMode:'quality'}
  if(self.VideoEncoder&&(await VideoEncoder.isConfigSupported(candidate)).supported){config=candidate;break}
 }
 if(!config)throw Error('MP4 encoding is unavailable here. Try Chrome.')
 const {Muxer,ArrayBufferTarget}=await import('./vendor/mp4-muxer.mjs')
 const target=new ArrayBufferTarget()
 const muxer=new Muxer({target,video:{codec:'avc',width,height,frameRate:fps},fastStart:'in-memory'})
 // Offscreen renderers, so the preview is left alone.
 const host=document.body.appendChild(document.createElement('div'))
 host.style.cssText='position:fixed;left:-100000px;top:0;width:1920px;height:1080px;pointer-events:none'
 host.setAttribute('aria-hidden','true')
 const ink=inkLayer(host),type=lettering(host)
 type.prepare(s)
 const [inkCanvas,typeCanvas]=host.querySelectorAll('canvas')
 const ratio=2/Math.max(2,devicePixelRatio)
 const canvas=new OffscreenCanvas(width,height)
 const ctx=canvas.getContext('2d',{alpha:false})
 ctx.imageSmoothingQuality='high'
 let failure
 const encoder=new VideoEncoder({output:(chunk,meta)=>muxer.addVideoChunk(chunk,meta),error:e=>{failure=e}})
 encoder.configure(config)
 const stamp=i=>Math.round(i*1000000/fps)
 try{
  for(let i=0;i<n;i++){
   if(failure)throw failure
   const f=frameAt(i/fps)
   ink(s,s.circle,s.stroke,f.strokes,ratio,focal)
   type.draw(f.items,f.views,ratio)
   // The desk, the sheet where the camera sees it, then ink and type.
   const [x,y,z]=f.view.frame,k=focal/z
   ctx.fillStyle='#e2e1de'
   ctx.fillRect(0,0,width,height)
   ctx.fillStyle='#fff'
   ctx.fillRect(960-x*k,540-y*k,1920*k,1080*k)
   ctx.drawImage(inkCanvas,0,0,width,height)
   ctx.drawImage(typeCanvas,0,0,width,height)
   const frame=new VideoFrame(canvas,{timestamp:stamp(i),duration:stamp(i+1)-stamp(i)})
   encoder.encode(frame,{keyFrame:i%120===0})
   frame.close()
   if(encoder.encodeQueueSize>6)await encoder.flush()
   if(i%4===0){
    progress(i/n)
    await new Promise(r=>setTimeout(r))
   }
  }
  await encoder.flush()
  muxer.finalize()
  progress(1)
  return new Blob([target.buffer],{type:'video/mp4'})
 }finally{
  if(encoder.state!=='closed')encoder.close()
  host.remove()
 }
}
