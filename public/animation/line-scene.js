import {keys} from './sequence-settings.js'
import {layer,defaultColor,defaultCone} from './line-path.js'
import {strokeDefaults} from './marker.js'

const coneFields=[['length','Cone length',480,1560,1],['opening','Opening',160,960,1]]
const endFields=[['rim','End angle',0,359,1,'°'],['reach','End radius',0,100,1,'%']]
const dotField=['dotSize','Dot size',16,180,1,'px']
const lineFields=[
 ['loops','Loops',1,12,1],['scale','Loop size',40,145,1,'%'],['variation','Irregularity',0,100,1,'%']
]
const inkFields=[['width','Width',1,10,.1,'px'],['jitter','Jitter',0,100,1,'%'],...['pressure','taper','dryness','split','roughness','grain']
 .map(k=>[k,k==='split'?'Split nib':k[0].toUpperCase()+k.slice(1),0,100,1,'%'])]
const coords=[['x','End X',400,1908,1],['y','End Y',12,1068,1]]
const timing=[['start','Start',0,60,.01,'s'],['duration','Draw',.25,30,.01,'s']]
const hold=['hold','Hold',0,15,.05,'s']
const initial=()=>({cone:{...defaultCone},lines:Array.from({length:5},(_,i)=>layer(i)),
 ink:{...strokeDefaults,width:5,jitter:0,taper:48,split:52},hold:1.25})
const key=keys.lines
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v))
const round=v=>Math.round(v*100)/100
const hasFields=(obj,fields)=>fields.every(([k,,min,max,step])=>Number.isFinite(obj[k])&&obj[k]>=min&&obj[k]<=max&&(step!==1||Number.isInteger(obj[k])))
function parse(json){
 const s=JSON.parse(json)
 s.cone??={...defaultCone}
 s.ink.jitter??=0
 if(!['free','surface'].includes(s.cone.mode)||!hasFields(s.cone,coneFields))throw Error('Invalid cone')
 s.lines.forEach((l,i)=>{
  l.rim??=layer(i).rim
  l.reach??=100
  l.dot??=false
  l.dotSize??=86
  l.dotColor??=layer(i).dotColor
  l.color??=defaultColor
  l.wrapEdits??={}
 })
 const offsetsValid=edits=>edits&&typeof edits==='object'&&Object.values(edits).every(pair=>Array.isArray(pair)&&pair.length===2&&pair.every(v=>Number.isFinite(v)&&Math.abs(v)<4000))
 if(!hasFields(s,[hold])||!hasFields(s.ink,inkFields)||!Array.isArray(s.lines)||!s.lines.length||s.lines.length>12||
  !s.lines.every(l=>hasFields(l,[...lineFields,...endFields,dotField,...timing])&&Number.isInteger(l.seed)&&
   (l.freeEnd===undefined||hasFields(l.freeEnd,endFields))&&typeof l.dot==='boolean'&&
   typeof l.dotColor==='string'&&/^#[0-9a-f]{6}$/i.test(l.dotColor)&&
   (l.wrapPhase===undefined||Number.isInteger(l.wrapPhase)&&l.wrapPhase>=0&&l.wrapPhase<360)&&
   Number.isFinite(l.x)&&l.x>=392&&l.x<5600&&Number.isFinite(l.y)&&Math.abs(l.y)<6000&&
   typeof l.color==='string'&&/^#[0-9a-f]{6}$/i.test(l.color)&&offsetsValid(l.edits)&&offsetsValid(l.wrapEdits)))
  throw Error('Invalid line settings')
 return s
}

export {coneFields,endFields,dotField,lineFields,inkFields,coords,timing,hold,initial,key,clamp,round,parse}
