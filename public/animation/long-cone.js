import {keys} from './sequence-settings.js'
import {origin} from './line-path.js'
import {clamp} from './line-scene.js'
import {readCone,stroke,timing} from './cone-scene.js'
import {runtime,drawOutline,prepareOutline} from './cone-render.js'
import {readZoom} from './line-zoom-scene.js'
import {framing,completedCone,cameraDrawing} from './line-zoom-render.js'

export const longKey=keys.longCone
export const longGeometry=[
 ['length','Length',1,2900,1,'px'],['radius','End radius',40,520,1,'px'],
 ['depth','Depth',10,85,1,'%'],['center','Base Y',54,1026,1,'px']
]
export function fitLong(o){
 // Reserve space on both sides of the ellipse so its tangents exist,
 // even if the original drawing has been panned to the right edge.
 const room=1906-o.tip[0],aspect=o.depth/100
 const maxRadius=Math.min(520,Math.floor((room-10)/(2*aspect)))
 o.radius=clamp(o.radius,40,maxRadius)
 const margin=o.radius+14,rx=o.radius*aspect
 const minLength=Math.ceil(rx+6),maxLength=Math.floor(room-rx)
 o.length=clamp(o.length,minLength,maxLength)
 o.center=clamp(o.center,margin,1080-margin)
 o.opening=o.radius*2
 return {margin,maxRadius,minLength,maxLength}
}
export function longDefaults({outline,lineZoom}){
 const {scale,x,y}=framing(lineZoom,runtime(lineZoom))
 const tip=[x+origin[0]*scale,y+origin[1]*scale]
 const o={...outline,tip,radius:430,center:540,length:Math.round(1690-tip[0]),
  width:Math.max(2,Math.round(outline.width*scale*10)/10),
  dash:Math.max(3,Math.round(outline.dash*scale)),gap:Math.max(2,Math.round(outline.gap*scale)),
  delay:.4,duration:2.6,hold:1.1,order:'sides'}
 fitLong(o)
 return o
}
export function readLong(){
 const source=readCone()
 const scene={...source.scene,outline:source.outline,lineZoom:readZoom()}
 const o=longDefaults(scene)
 try{
  const saved=JSON.parse(localStorage.getItem(longKey))
  if(saved){
   for(const [id,,min,max] of [...longGeometry,...stroke,...timing]){
    if(Number.isFinite(saved[id])&&saved[id]>=min&&saved[id]<=max)o[id]=saved[id]
   }
   if(/^#[0-9a-f]{6}$/i.test(saved.color))o.color=saved.color
   if(['sides','base','together'].includes(saved.order))o.order=saved.order
   fitLong(o)
  }
 }catch{}
 return {scene,outline:o,warning:source.warning}
}

// Freeze the actual camera output, including the original paper stickers.
export function zoomFrame(ctx,s){
 const camera=cameraDrawing(ctx,completedCone(ctx,s),s.transparent)
 camera(s.lineZoom,runtime(s.lineZoom))
 return ctx.getImageData(0,0,1920,1080)
}
export function longDrawing(ctx,s){
 const base=zoomFrame(ctx,s)
 return drawOutline(ctx.createImageData(1920,1080),base,prepareOutline(s.longCone,s.ink),s.longCone)
}
