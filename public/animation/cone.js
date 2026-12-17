import {latestJob,runInk} from './ink-jobs.js'
import {savedDefault,setDefault,defaultButton} from './defaults.js'
import {key as linesKey} from './line-scene.js'
import {zoomKey} from './line-zoom-scene.js'
import {longKey,readLong,longDefaults,longGeometry,fitLong,zoomFrame} from './long-cone.js'
import {coneKey,stroke,timing} from './cone-scene.js'
import {sliders,transport,exportPanel} from './sequence-ui.js?v=cone-7'
import {renderDownload} from './line-export.js?v=cone-7'
import {runtime,prepareOutline,drawOutline,schedule,outlinePaths} from './cone-render.js?v=cone-7'
import {focusSource,focusKey,focusShape,focusGeometry,firstCone,focusTiming,focusPhases,focusDefaults,fitFocus,focusRenderer} from './cone-focus.js?v=cone-7'

const long=new URLSearchParams(location.search).get('mode')==='long-cone'
const readFocus=long?null:await focusSource()
const key=long?longKey:focusKey,geometry=long?longGeometry:focusGeometry
const upstream=long?[linesKey,coneKey,zoomKey]:[linesKey,'idep-tools.zoom.v3']
const $=id=>document.getElementById(id)
const canvas=document.querySelector('.preview canvas'),preview=canvas.parentNode
const ctx=canvas.getContext('2d',{alpha:long}),form=$('controls')
const output=long?ctx.createImageData(1920,1080):null
document.body.classList.add('coneMode')
if(long)document.body.classList.add('longCone')
document.querySelector(long?'h1 a[href="?mode=long-cone"]':'h1 a[href="?mode=cone"]').setAttribute('aria-current','page')
canvas.setAttribute('aria-label',long?'Long cone from the tip of the zoomed drawing':'The first cone shrinks as a narrower cone extends to the right')
if(!long)document.querySelector('.toolbar').insertAdjacentHTML('beforeend','<button id="fit">Reset shape</button>')
document.querySelector('.transport').insertAdjacentHTML('afterend',`
 <div class="row trackTitle"><h2>Sequence</h2><button id="first">First frame</button><button id="last">Last frame</button></div>
 <div id="sequenceTracks"></div>
 <div class="row foot"><span id="source"></span><button id="screen">Full screen</button></div>`)

const penPanel=`<section><div class="row"><h2>Dashed line</h2>
  <label class="color">Color <input type="color" id="color" aria-label="Outline color"></label></div>
  ${sliders(stroke)}</section>`
const shapePanel=`<section><div class="row"><h2>${long?'Long cone':'New cone'}</h2><button id="undo">Undo</button>${defaultButton}<button id="reset">Reset</button></div>
  ${sliders(geometry)}</section>`
form.innerHTML=`
 ${long?shapePanel+penPanel:`<section><h2>First cone</h2>${sliders(firstCone)}</section>`+shapePanel+penPanel}
 <section><div class="row"><h2>Playback</h2><label class="check"><input id="repeat" type="checkbox" checked>Loop</label></div>
  ${long?`<label class="row">Order<select id="order"><option value="sides">Sides first</option><option value="base">Base first</option><option value="together">Together</option></select></label>`:''}
  ${sliders(long?timing:focusTiming)}</section>
 ${exportPanel}`
form.querySelectorAll('button').forEach(b=>b.type='button')
form.onsubmit=e=>e.preventDefault()

let scene,base,o,compiled,draw,previousShape,changing
const history=[]
function loadScene(){
 const source=long?readLong():readFocus()
 scene=source.scene
 o=source.outline
 $('message').textContent=source.warning
 base=long?zoomFrame(ctx,scene):source.layers
 previousShape=null
 history.length=0
 refresh(0)
 play()
}
function save(){
 try{localStorage.setItem(key,JSON.stringify(o))}
 catch{$('message').textContent='Cone settings could not be saved in this browser.'}
}
function checkpoint(){
 history.push({...o})
 if(history.length>60)history.shift()
}
const {pause,play,seek,refresh:repaint}=transport(()=>runtime(o),t=>{
 if(long)ctx.putImageData(draw(t),0,0)
 else draw(ctx,t)
 $('sequenceTracks').style.setProperty('--pos',100*t/runtime(o)+'%')
},preview,()=>long?[o.delay,o.duration,o.hold]:
 [o.delay,...Object.values(focusPhases(o,compiled.paths)).map(p=>p.duration),o.hold])
function tracks(){
 const total=runtime(o)
 let parts
 if(long){
  const [sides,,base]=schedule(o,compiled.paths)
  parts=[['Sides',sides],['Base',base]]
 }else{
  const {shrink,sides,rim,fill}=focusPhases(o,compiled.paths)
  parts=[['Shrink',shrink],['Sides',sides],['Rim',rim],['Fill',fill]]
 }
 $('sequenceTracks').innerHTML=parts.map(([name,part])=>
  `<div class="track"><span>${name}</span><div class="rail"><button class="bar" aria-label="Play ${name.toLowerCase()} from start"
   style="left:${part.start/total*100}%;width:${part.duration/total*100}%" data-time="${part.start}"></button></div>
   <span>${part.duration.toFixed(2)} s</span></div>`).join('')
}
const jobs=latestJob(job=>runInk(job), (result,job)=>{
 if(job.sceneId!==sceneId)return
 compiled=result
 draw=drawOutline(output,base,compiled,o)
 tracks()
 repaint()
},preview)
let sceneId=0
function refresh(at){
 const {margin,maxDepth,minLength,maxLength,maxRadius}=long?fitLong(o):fitFocus(o)
 if(long){
  const [x,y]=o.tip
  $('source').textContent=x<0||y<0||y>1080?'The tip is offscreen. Reposition it in Line zoom.'
   :o.length<=scene.outline.length/scene.lineZoom.zoom?'For more room, zoom out or move left in Line zoom.'
   :''
 }
 for(const el of form.querySelectorAll('[data-key]')){
  const id=el.dataset.key
  if(!long&&id==='depth')el.max=maxDepth
  if(id==='length'){if(long)el.min=minLength;el.max=maxLength}
  if(long&&id==='radius')el.max=maxRadius
  if(id==='center'){el.min=margin;el.max=1080-margin}
  if(el.type==='range'||document.activeElement!==el)el.value=o[id]
  if(el.type==='range')el.style.setProperty('--p',100*(o[id]-el.min)/(el.max-el.min)+'%')
 }
 $('color').value=o.color
 if(long)$('order').value=o.order
 $('undo').disabled=!history.length
 const shape=[...geometry,...stroke].map(([id])=>o[id]).join('/')
 if(shape!==previousShape){
  if(!long)compiled={paths:outlinePaths(o)}
  else if(at===0){
   sceneId++
   compiled=prepareOutline(o,scene.ink)
  }else jobs.request({kind:'outline',sceneId,outline:{...o},ink:scene.ink})
  previousShape=shape
 }
 if(at===0||!preview.hasAttribute('aria-busy')){
  draw=long?drawOutline(output,base,compiled,o):focusRenderer(base,o,false,compiled.paths)
  tracks()
 }
 if(at===undefined)repaint()
 else seek(at)
}
$('sequenceTracks').onclick=e=>{if(e.target.dataset.time)play(+e.target.dataset.time)}
form.addEventListener('input',e=>{
 const el=e.target,id=el.dataset.key
 if(!id||!el.validity.valid)return
 if(changing!==el){checkpoint();changing=el}
 o[id]=el.valueAsNumber
 refresh()
 save()
})
form.addEventListener('change',()=>{changing=null})
form.addEventListener('focusout',e=>{
 changing=null
 const id=e.target.dataset.key
 if(id)e.target.value=o[id]
})
for(const id of long?['color','order']:['color'])$(id).onchange=e=>{
 checkpoint();o[id]=e.target.value;refresh();save()
}
if(!long)$('fit').onclick=()=>{checkpoint();Object.assign(o,focusShape(scene));refresh();save()}
setDefault(key,()=>o)
$('reset').onclick=()=>{checkpoint();o={...long?longDefaults(scene):focusDefaults(scene),...savedDefault(key)};refresh();save()}
$('undo').onclick=()=>{if(history.length){o=history.pop();refresh();save()}}
for(const format of ['mp4','gif'])$(format).onclick=()=>{
 pause()
 renderDownload({...scene,...(long?{longCone:o}:{outline:o,slideLayers:base}),format,total:runtime(o),width:1920,height:1080,
  transparent:format==='gif'&&$('alpha').checked,mp4Fps:60,gifFps:25,bg:'#ffffff',ball:'#000000'},long?'long-cone':'cone-drawing')
}
window.addEventListener('storage',e=>{if(upstream.includes(e.key))loadScene()})
window.addEventListener('pageshow',e=>{if(e.persisted)loadScene()})
loadScene()
