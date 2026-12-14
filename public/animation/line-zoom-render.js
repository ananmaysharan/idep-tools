import {ease} from './motion.js'
import {finalFrame,prepareOutline,drawOutline,runtime} from './cone-render.js'

export const zoomDefaults={zoom:2,panX:-480,panY:0,easing:'sine',blur:0,delay:.45,duration:2.2,hold:1.25}
export function sideOffset(zoom,side){
 return Math.round(side*960*(1-1/zoom))
}

// Match the timeline's hundredth-second rounding, even with zero hold.
export const arrival=z=>Math.round((z.delay+z.duration)*100)/100

// The source is a flat slide. Move the camera perpendicular to the plane
// using the same logarithmic scale as Zoom. Pan in proportion to the
// revealed margin so a side-aligned frame stays aligned throughout.
export function framing(z,time){
 const t=time>=arrival(z)?1:Math.max(0,(time-z.delay)/z.duration)
 const u=ease(t,z.easing)
 const scale=z.zoom**(-u)
 const pan=z.zoom===1?u:(1-scale)/(1-1/z.zoom)
 return {scale,x:960*(1-scale)+pan*z.panX,y:540*(1-scale)+pan*z.panY}
}

export function completedCone(ctx,s){
 const ink=finalFrame(ctx,s,s.transparent)
 const render=drawOutline(ctx.createImageData(1920,1080),ink,prepareOutline(s.outline,s.ink),s.outline)
 return render(runtime(s.outline))
}

export function cameraDrawing(ctx,source,transparent=false){
 const plate=new OffscreenCanvas(1920,1080)
 plate.getContext('2d').putImageData(source,0,0)
 return (z,time)=>{
  // Bypass resampling at the handoff, including when Start is zero.
  if(time<=z.delay){ctx.putImageData(source,0,0);return}
  const count=z.blur>0&&time<arrival(z)?4:1
  ctx.save()
  ctx.clearRect(0,0,1920,1080)
  ctx.imageSmoothingEnabled=true
  ctx.imageSmoothingQuality='high'
  if(count>1){
   ctx.globalCompositeOperation='lighter'
   ctx.globalAlpha=1/count
  }
  for(let i=0;i<count;i++){
   const at=count===1?time:time+(i/(count-1)-.5)*z.blur/1000
   const {x,y,scale}=framing(z,at)
   ctx.drawImage(plate,x,y,1920*scale,1080*scale)
  }
  if(!transparent){
   ctx.globalCompositeOperation='destination-over'
   ctx.globalAlpha=1
   ctx.fillStyle='#fff'
   ctx.fillRect(0,0,1920,1080)
  }
  ctx.restore()
 }
}
export function zoomRenderer(ctx,s){
 const draw=cameraDrawing(ctx,completedCone(ctx,s),s.transparent)
 const frames=Math.max(2,Math.round(s.total*(s.format==='gif'?s.gifFps:s.mp4Fps)))
 return (_,settings,f)=>draw(s.lineZoom,f>=(frames-1)/frames?s.total:f*s.total)
}
