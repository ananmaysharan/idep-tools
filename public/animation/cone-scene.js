import {keys} from './sequence-settings.js'
import {key as linesKey,parse,initial,clamp} from './line-scene.js'
import {origin} from './line-path.js'
import {defaults,matchLines} from './cone-render.js'

export const coneKey=keys.cone
const geometry=[
 ['length','Length',480,1560,1,'px'],['opening','Opening',160,960,1,'px'],
 ['depth','Depth',10,85,1,'%'],['center','Base Y',94,986,1,'px']
]
const stroke=[['width','Width',1,16,.1,'px'],['dash','Dash',3,100,1,'px'],['gap','Gap',2,90,1,'px']]
const timing=[['delay','Start',0,10,.05,'s'],['duration','Draw',.25,30,.05,'s'],['hold','Hold',0,15,.05,'s']]
const fields=[...geometry,...stroke,...timing]
export {geometry,stroke,timing}

export function fitOnSlide(o){
 // Keep the rim inside the slide without changing the source drawing.
 const margin=14+Math.ceil(o.opening/2)
 const maxDepth=Math.min(85,Math.floor((1920-origin[0]-o.length-Math.ceil(o.width*.7))*200/o.opening))
 o.center=clamp(o.center,margin,1080-margin)
 o.depth=Math.min(o.depth,maxDepth)
 return {margin,maxDepth}
}

// Cone and Line zoom must interpret the two saved scenes identically.
export function readCone(){
 let scene,o,warning=''
 let saved
 try{saved=localStorage.getItem(linesKey);scene=saved?parse(saved):initial()}
 catch{scene=initial();warning='Could not read the saved Lines scene. Showing the default drawing.'}
 o=defaults(scene)
 try{
  const item=JSON.parse(localStorage.getItem(coneKey))
  if(item){
   const values=item.settings
   for(const [id,,min,max] of fields){
    if(Number.isFinite(values[id])&&values[id]>=min&&values[id]<=max)o[id]=values[id]
   }
   if(/^#[0-9a-f]{6}$/i.test(values.color))o.color=values.color
   if(['sides','base','together'].includes(values.order))o.order=values.order
   if(item.length!==scene.cone.length||item.opening!==scene.cone.opening)Object.assign(o,matchLines(scene))
  }
 }catch{}
 fitOnSlide(o)
 return {scene,outline:o,warning}
}
