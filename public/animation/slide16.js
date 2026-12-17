// Slide 16, Figma 153:996. Keep the saved notebook dimensions intact for
// the other shots. Only Transition and Lines use this presentation space.
import {coneVolume} from './cone-volume.js'
import {defaultCone} from './line-path.js'
import {parse,inkFields,initial} from './line-scene.js'
import {strokeDefaults} from './marker.js'
// The built-in paths match Neha's take. Keep them available if the
// optional preset can't be loaded by the local server.
let preset=initial()
async function loadPreset(){
 try{
  const response=await fetch(new URL('./presets/neha.json',import.meta.url))
  if(response.ok)preset=parse(JSON.stringify((await response.json()).lines))
 }catch(error){console.warn('Using built-in line settings',error)}
}

// Use the saved take without its end stickers. Preserve user edits to the
// Lines pen, but replace the old stock nib with Zoom's current felt tip.
export function slideScene(saved,zoom={}){
 const scene=parse(saved||JSON.stringify(preset))
 if(!saved)for(const line of scene.lines)line.dot=false
 if(!scene.feltPen){
  for(const [key,,min,max] of inkFields){
   if(scene.ink[key]!==preset.ink[key]||key==='jitter')continue
   const value=zoom[key==='width'?'thickness':key]
   scene.ink[key]=Number.isFinite(value)&&value>=min&&value<=max?value:key==='width'?7:strokeDefaults[key]
  }
  scene.feltPen=true
 }
 if(!scene.softNib){
  scene.ink.split=Math.min(scene.ink.split,24)
  scene.softNib=true
 }
 return scene
}

export function loadSlideScene(key,reset=false){
 let saved,zoom
 try{
  zoom=JSON.parse(localStorage.getItem('idep-tools.zoom.v3'))??{}
  if(!reset)saved=localStorage.getItem(key)
  return slideScene(saved,zoom)
 }catch{return slideScene(null,zoom)}
}

const tip=[345.164,540],length=1483.907-tip[0],radius=90.926,opening=800
export const slideUnits={length:length/defaultCone.length,opening:opening/defaultCone.opening}
export function slideCone(cone){
 const sx=cone.length/defaultCone.length,sy=cone.opening/defaultCone.opening
 // Widen the diagram without stretching the recorded freehand strokes.
 return {mode:cone.mode,tip,length:length*sx,opening:opening*sy,strokeOpening:540*sy,depth:200*radius*sx/(opening*sy)}
}

// Shade each cross-section by its local height, so the light follows the
// taper all the way to the tip. The mouth has a recessed, lighter interior.
export function shadeCone(ctx,cone,transparent){
 const [x0,y0]=cone.tip,rx=cone.depth*cone.opening/200,ry=cone.opening/2
 const cx=x0+cone.length,slope=ry/Math.sqrt(cone.length**2-rx**2)
 const {ray}=coneVolume(cone)
 const left=Math.floor(x0),top=Math.floor(y0-ry)
 const w=Math.ceil(cx+rx)-left,h=Math.ceil(y0+ry)-top
 const image=ctx.createImageData(w,h),data=image.data
 const clamp=v=>Math.min(1,Math.max(0,v))
 const band=(d,r)=>Math.exp(-((d/r)**2))
 for(let j=0;j<h;j++){
  const y=top+j+.5-y0
  const rim=rx*Math.sqrt(Math.max(0,1-(y/ry)**2))
  const front=cx-rim,back=cx+rim
  for(let i=0;i<w;i++){
   const x=left+i+.5,r=(x-x0)*slope
   if(r<Math.abs(y)||x>back||Math.abs(y)>ry)continue
   const hit=ray(x,y+y0)
   if(!hit)continue
   const v=hit.vertical,u=(x-x0)/cone.length
   // Soft key light above the axis and reflected light at the lower edge.
   const wall=(.08+.16*v*v+.055*v-.075*band(v+.48,.27)
    +.05*band(v-.76,.25)-.04*band(v-.94,.08))*(.55+.45*u)
   const t=(x-front)/Math.max(1,2*rim)
   const inside=.04+.15*(1-t)**2+.07*(y/ry)**2+.045*y/ry
   const d=x-front
   const shade=(hit.open?inside:wall)+.04*band(d-5,8)-.11*band(d+3,4)
   const alpha=.29*clamp(shade)*clamp(back-x+.5)*clamp(r-Math.abs(y)+.5)
   const k=4*(j*w+i)
   data[k]=transparent?91:255-164*alpha
   data[k+1]=transparent?106:255-149*alpha
   data[k+2]=transparent?122:255-133*alpha
   data[k+3]=transparent?255*alpha:255
  }
 }
 ctx.putImageData(image,left,top)
}

// Decode the outlined Figma type and dashes once on the main thread. The
// export worker receives the same pixels, including for transparent GIFs.
export async function loadDiagram(layer='all'){
 const svg=new Image()
 const url=new URL('./slide16.svg?v=5',import.meta.url)
 if(layer==='all')svg.src=url.href
 else{
  // The vertical label belongs to the cone. Only the three exterior
  // labels stay on the slide when the drawing shrinks.
  const xml=new DOMParser().parseFromString(await (await fetch(url)).text(),'image/svg+xml')
  const remove=layer==='labels'?'#cone':'#intention,#outcome,#capability'
  xml.querySelectorAll(remove).forEach(node=>node.remove())
  svg.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(xml))
 }
 await Promise.all([svg.decode(),layer==='labels'?null:loadPreset()])
 const canvas=document.createElement('canvas')
 canvas.width=1920
 canvas.height=1080
 const ctx=canvas.getContext('2d',{willReadFrequently:true})
 let last
 return (cone,transparent=false)=>{
  const key=[cone.length,cone.opening,transparent].join('/')
  if(last?.key===key)return last
  ctx.clearRect(0,0,1920,1080)
  if(layer!=='labels')shadeCone(ctx,cone,transparent)
  if(!transparent){
   ctx.globalCompositeOperation="destination-over"
   ctx.fillStyle='#fff'
   ctx.fillRect(0,0,1920,1080)
   ctx.globalCompositeOperation="source-over"
  }
  const sx=cone.length/length,sy=cone.opening/opening
  if(sx===1&&sy===1)ctx.drawImage(svg,0,0)
  else{
   // Resize only the cone about the stem. Keep all three labels at 36px.
   const region=(x,y,w,h,dx=0,dy=0)=>ctx.drawImage(svg,x,y,w,h,x+dx,y+dy,w,h)
   region(160,505,165,70)
   region(1600,505,170,70,(length+radius)*(sx-1))
   region(875,916,188,70,(length+radius)*(sx-1)/2,opening/2*(sy-1))
   ctx.save()
   ctx.translate(...tip)
   ctx.scale(sx,sy)
   ctx.translate(-tip[0],-tip[1])
   // Exclude the capability label below the sloping edge.
   region(340,135,1240,781)
   region(1300,916,280,29)
   ctx.restore()
  }
  last={key,canvas,base:ctx.getImageData(0,0,1920,1080)}
  return last
 }
}
