import {background,center,draw} from './motion.js'
const width=1920,height=1080
function report(i,n){
 if(i%4===0)postMessage({percent:Math.floor(i*100/n)})
}
async function video(s){
 const fps=60,n=Math.round(s.duration*fps)
 const config={codec:'avc1.42002a',width,height,framerate:fps,bitrate:12000000}
 if(!self.VideoEncoder||!(await VideoEncoder.isConfigSupported(config)).supported)
  throw Error('MP4 encoding is unavailable here. Try Chrome or export a GIF.')
 const {Muxer,ArrayBufferTarget}=await import('./vendor/mp4-muxer.mjs')
 const target=new ArrayBufferTarget()
 const muxer=new Muxer({target,video:{codec:'avc',width,height,frameRate:fps},fastStart:'in-memory'})
 const canvas=new OffscreenCanvas(width,height)
 const ctx=canvas.getContext('2d',{alpha:false})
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
 const encoder=GIFEncoder(),n=Math.round(s.duration*25)
 const bg=rgb(s.bg),ball=rgb(s.ball)
 // Each index represents circle coverage, so solid exports retain smooth edges.
 // GIF transparency is binary. Threshold coverage to avoid a colored halo.
 let palette=Array.from({length:256},(_,i)=>bg.map((v,j)=>Math.round(v+(ball[j]-v)*i/255)))
 // Index the stationary slide once. Reserve the final entry for the exact ball color.
 let base=null
 if(s.frame){
  const slide=new OffscreenCanvas(width,height).getContext('2d')
  background(slide,s)
  const data=slide.getImageData(0,0,width,height).data
  palette=quantize(data,255)
  base=applyPalette(data,palette)
  palette.push(ball)
 }
 const ballIndex=palette.length-1
 const pixels=new Uint8Array(width*height)
 const side=s.size+2
 const ctx=new OffscreenCanvas(side,side).getContext('2d',{willReadFrequently:true})
 for(let i=0;i<n;i++){
  const x=center(s,i/n),left=Math.floor(x-side/2)
  ctx.clearRect(0,0,side,side)
  ctx.beginPath()
  ctx.arc(x-left,side/2,s.size/2,0,2*Math.PI)
  ctx.fill()
  const rgba=ctx.getImageData(0,0,side,side).data
  if(base)pixels.set(base)
  else pixels.fill(0)
  const first=Math.max(0,-left),last=Math.min(side,width-left)
  for(let y=0;y<side;y++){
   const row=(540-side/2+y)*width+left
   for(let col=first;col<last;col++){
    const alpha=rgba[(y*side+col)*4+3]
    if(base||s.transparent){
     if(alpha>=128)pixels[row+col]=ballIndex
    }else pixels[row+col]=alpha
   }
  }
  encoder.writeFrame(pixels,width,height,{palette:i===0?palette:null,delay:40,repeat:0,
   transparent:s.transparent,transparentIndex:0,dispose:s.transparent?2:1})
  report(i,n)
 }
 encoder.finish()
 return new Blob([encoder.bytesView()],{type:'image/gif'})
}
self.onmessage=async({data:s})=>{
 try{postMessage({blob:await (s.format==='gif'?gif(s):video(s))})}
 catch(e){postMessage({error:e.message||'Export failed. Please try again.'})}
}
