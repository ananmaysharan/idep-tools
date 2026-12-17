import {inkLayer} from './marker.js'
import {lettering} from './lettering.js'
import {focal} from './camera.js'

// Encode shots one after another into a single 1920 × 1080 MP4 with
// WebCodecs. Each part is {frames, draw(ctx, frame), done()}: it draws its
// frames, in order, straight into the encoder's canvas.
export async function encodeVideo(parts,{fps=60,progress=()=>{}}={}){
 const width=1920,height=1080
 try{
  const n=parts.reduce((sum,part)=>sum+part.frames,0)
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
  const canvas=new OffscreenCanvas(width,height)
  const ctx=canvas.getContext('2d',{alpha:false})
  ctx.imageSmoothingQuality='high'
  let failure
  const encoder=new VideoEncoder({output:(chunk,meta)=>muxer.addVideoChunk(chunk,meta),error:e=>{failure=e}})
  encoder.configure(config)
  const stamp=i=>Math.round(i*1000000/fps)
  try{
   let i=0
   for(const part of parts){
    for(let k=0;k<part.frames;k++,i++){
     if(failure)throw failure
     part.draw(ctx,k)
     const frame=new VideoFrame(canvas,{timestamp:stamp(i),duration:stamp(i+1)-stamp(i)})
     encoder.encode(frame,{keyFrame:i%120===0})
     frame.close()
     if(encoder.encodeQueueSize>6)await encoder.flush()
     if(i%4===0){
      progress(i/n)
      await new Promise(r=>setTimeout(r))
     }
    }
   }
   await encoder.flush()
   muxer.finalize()
   progress(1)
   return new Blob([target.buffer],{type:'video/mp4'})
  }finally{
   if(encoder.state!=='closed')encoder.close()
  }
 }finally{
  for(const part of parts)part.done?.()
 }
}

// A hidden 1920 × 1080 layer for a shot's renderers, drawn at twice the
// output size so ink and type stay sharp when scaled into the frame.
export function offscreenHost(){
 const host=document.body.appendChild(document.createElement('div'))
 host.style.cssText='position:fixed;left:-100000px;top:0;width:1920px;height:1080px;pointer-events:none'
 host.setAttribute('aria-hidden','true')
 return {host,ratio:2/Math.max(2,devicePixelRatio)}
}

// Settle intention during the pullback, using the same slide coordinates
// for the preview, the standalone Zoom export and the combined movie.
export function drawReturningLabel(ctx,s,position,view,drawLabel){
 const [x,y,z]=view.frame,scale=focal/z
 const u=position-2,follow=1-u*u*(3-2*u)
 const left=960+(s.leftEdge-x)*scale,center=540+(s.centerY-y)*scale
 const size=1+(s.size*scale/36-1)*follow
 ctx.save()
 ctx.translate(Math.min(left,175+(left-175)*follow),540+(center-540)*follow)
 ctx.scale(size,size)
 ctx.translate(-175,-540)
 ctx.globalCompositeOperation='multiply'
 drawLabel(ctx)
 ctx.restore()
}

// The Zoom shot as frames: the desk, the sheet where the camera sees it,
// then ink and type, drawn with the same renderers as the preview (they
// need the page's fonts).
export function zoomPart(s,frameAt,fps,landingLabel=null){
 const {host,ratio}=offscreenHost()
 const ink=inkLayer(host),type=lettering(host)
 type.prepare(s)
 const [inkCanvas,typeCanvas]=host.querySelectorAll('canvas')
 return {
  frames:Math.max(1,Math.round(s.total*fps)),
  draw(ctx,k){
   const f=frameAt(k/fps)
   ink(s,s.circle,s.stroke,f.strokes,ratio,focal)
   const returning=landingLabel&&f.position>2
   if(returning)f.items[0].alpha=0
   type.draw(f.items,f.views,ratio)
   const [x,y,z]=f.view.frame,scale=focal/z
   ctx.fillStyle='#e2e1de'
   ctx.fillRect(0,0,1920,1080)
   ctx.fillStyle='#fff'
   ctx.fillRect(960-x*scale,540-y*scale,1920*scale,1080*scale)
   ctx.drawImage(inkCanvas,0,0,1920,1080)
   ctx.drawImage(typeCanvas,0,0,1920,1080)
   if(returning)drawReturningLabel(ctx,s,f.position,f.view,landingLabel)
  },
  done:()=>host.remove()
 }
}

export function exportZoom(s,frameAt,{fps=60,progress,landingLabel}={}){
 return encodeVideo([zoomPart(s,frameAt,fps,landingLabel)],{fps,progress})
}
