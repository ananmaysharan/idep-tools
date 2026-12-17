import {linePalette} from './line-palette.js'
import {background,draw as ballDraw} from './motion.js'
async function renderer(ctx,s){
 if(s.future){
  const {futureRenderer}=await import('./future-render.js?v=future-6')
  const draw=futureRenderer(ctx,s)
  return (_,settings,f)=>draw(f*s.total)
 }
 if(s.shots||s.longCone){
  const {extensionRenderer}=await import('./dots-render.js?v=dots-11')
  return extensionRenderer(ctx,s)
 }
 if(s.lineZoom){
  const {zoomRenderer}=await import('./line-zoom-render.js')
  return zoomRenderer(ctx,s)
 }
 if(s.slideLayers){
  const {focusRenderer}=await import('./cone-focus.js?v=cone-7')
  const draw=focusRenderer(s.slideLayers,s.outline,s.transparent)
  return (_,settings,f)=>draw(ctx,f*s.total)
 }
 if(s.outline){
  const {coneRenderer}=await import('./cone-render.js')
  return coneRenderer(ctx,s)
 }
 if(!s.lines)return ballDraw
 const {lineRenderer}=await import('./line-ink.js')
 return lineRenderer(ctx,s)
}
function report(i,n){
 if(i%4===0)postMessage({percent:Math.floor(i*100/n)})
}
async function video(s){
 const {mp4Scale:scale=1,mp4Fps:fps}=s,n=Math.max(1,Math.round(s.total*fps))
 const width=s.width*scale,height=s.height*scale
 const level=width*height>2073600?'34':'2a'
 const bitrate=Math.round(Math.min(120000000,Math.max(8000000,width*height*fps*.32)))
 let config
 for(const profile of ['6400','4200']){
  const candidate={codec:'avc1.'+profile+level,width,height,framerate:fps,bitrate,latencyMode:'quality'}
  if(self.VideoEncoder&&(await VideoEncoder.isConfigSupported(candidate)).supported){
   config=candidate
   break
  }
 }
 if(!config)throw Error(scale===2?'2× MP4 encoding is unavailable. Try 1×.':'MP4 encoding is unavailable here. Try Chrome or export a GIF.')
 const {Muxer,ArrayBufferTarget}=await import('./vendor/mp4-muxer.mjs')
 const target=new ArrayBufferTarget()
 const muxer=new Muxer({target,video:{codec:'avc',width,height,frameRate:fps},fastStart:'in-memory'})
 const canvas=new OffscreenCanvas(width,height)
 const ctx=canvas.getContext('2d',{alpha:!!s.lineZoom})
 ctx.scale(scale,scale)
 const draw=await renderer(ctx,s)
 let failure
 const encoder=new VideoEncoder({
  output:(chunk,meta)=>muxer.addVideoChunk(chunk,meta),
  error:e=>{failure=e}
 })
 encoder.configure(config)
 const timestamp=i=>Math.round(i*1000000/fps)
 for(let i=0;i<n;i++){
  if(failure)throw failure
  draw(ctx,s,i/n)
  const frame=new VideoFrame(canvas,{timestamp:timestamp(i),duration:timestamp(i+1)-timestamp(i)})
  encoder.encode(frame,{keyFrame:i%120===0})
  frame.close()
  if(encoder.encodeQueueSize>6)await encoder.flush()
  report(i,n)
 }
 await encoder.flush()
 encoder.close()
 muxer.finalize()
 return new Blob([target.buffer],{type:'video/mp4'})
}
function rgb(hex){
 return hex.slice(1).match(/../g).map(v=>parseInt(v,16))
}
async function gif(s){
 const {GIFEncoder,quantize,applyPalette}=await import('./vendor/gifenc.esm.js')
 const {width,height,gifFps:fps}=s,n=Math.max(1,Math.round(s.total*fps))
 const encoder=GIFEncoder()
 const ticks=i=>Math.round(i*100/fps)
 const ctx=new OffscreenCanvas(width,height).getContext('2d',{willReadFrequently:true})
 const draw=await renderer(ctx,s)
 // Keep the slide palette stable. Reserve a color ramp for the moving ball.
 let slideColors=[]
 if(s.frame){
  background(ctx,s)
  slideColors=quantize(ctx.getImageData(0,0,width,height).data,224)
 }
 const threshold=[0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5]
 const a=rgb(s.bg),b=rgb(s.ball),steps=255-slideColors.length
 const pens=s.lines?linePalette([...s.lines,...(s.base||s.future?[{color:"#000000"}]:[]),...[s.outline,s.longCone].filter(Boolean),...(s.shots?.dots??[])]):null
 const palette=pens?pens.palette:slideColors.concat(Array.from({length:steps+1},(_,k)=>
  a.map((v,j)=>Math.round(v+(b[j]-v)*k/steps))))
 for(let i=0;i<n;i++){
  draw(ctx,s,i/n)
  const rgba=ctx.getImageData(0,0,width,height).data
  let pixels
  if(s.transparent){
   // GIF alpha is binary. Ordered dithering keeps faint trail pixels visible.
   pixels=new Uint8Array(width*height)
   for(let y=0;y<height;y++){
    for(let x=0,j=y*width;x<width;x++,j++){
     const alpha=rgba[j*4+3]
     if(alpha>0&&alpha>8+16*threshold[(y%4)*4+x%4])pixels[j]=pens?pens.nearest(rgba[j*4],rgba[j*4+1],rgba[j*4+2]):255
    }
   }
  }else if(s.lines){
   pixels=new Uint8Array(width*height)
   for(let j=0;j<pixels.length;j++){
    const p=j*4
    if((rgba[p]&rgba[p+1]&rgba[p+2])!==255)pixels[j]=pens.nearest(rgba[p],rgba[p+1],rgba[p+2])
   }
  }else pixels=applyPalette(rgba,palette)
  encoder.writeFrame(pixels,width,height,{palette:i===0?palette:null,delay:10*(ticks(i+1)-ticks(i)),repeat:0,
   transparent:s.transparent,transparentIndex:0,dispose:s.transparent?2:1})
  report(i,n)
 }
 encoder.finish()
 return new Blob([encoder.bytesView()],{type:'image/gif'})
}
self.onmessage=async({data:s})=>{
 try{postMessage({blob:await (s.format==='gif'?gif(s):video(s))})}
 catch(e){postMessage({error:e.message||'Export failed. Try again.'})}
}
