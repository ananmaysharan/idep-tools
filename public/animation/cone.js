import {key as linesKey} from './line-scene.js'
import {zoomKey} from './line-zoom-scene.js'
import {longKey,readLong,longDefaults,longGeometry,fitLong,zoomFrame} from './long-cone.js'
import {coneKey,geometry as originalGeometry,stroke,timing,fitOnSlide,readCone} from './cone-scene.js'
import {sliders,transport,exportPanel} from './sequence-ui.js'
import {renderDownload} from './line-export.js'
import {matchLines,defaults,runtime,finalFrame,prepareOutline,drawOutline,schedule} from './cone-render.js'

const long=new URLSearchParams(location.search).get('mode')==='long-cone'
const key=long?longKey:coneKey,geometry=long?longGeometry:originalGeometry
const upstream=long?[linesKey,coneKey,zoomKey]:[linesKey]
const $=id=>document.getElementById(id)
const canvas=document.querySelector('.preview canvas'),preview=canvas.parentNode
const ctx=canvas.getContext('2d',{alpha:long}),form=$('controls')
const output=ctx.createImageData(1920,1080)
document.body.classList.add('coneMode')
if(long)document.body.classList.add('longCone')
document.querySelector(long?'h1 a[href="?mode=long-cone"]':'h1 a[href="?mode=cone"]').setAttribute('aria-current','page')
canvas.setAttribute('aria-label',long?'Long cone from the tip of the zoomed drawing':'Animated dashed cone over the last frame of Lines')
if(!long)document.querySelector('.title').insertAdjacentHTML('beforeend','<button id="fit">Match Lines</button>')
document.querySelector('.transport').insertAdjacentHTML('afterend',`
 <div class="row trackTitle"><h2>Sequence</h2><button id="first">First frame</button><button id="last">Last frame</button></div>
 <div id="sequenceTracks"></div>
 <div class="row foot"><span id="source"></span><button id="screen">Full screen</button></div>`)

const penPanel=`<section><div class="row"><h2>Dashed line</h2>
  <label class="color">Color <input type="color" id="color" aria-label="Outline color"></label></div>
  ${sliders(stroke)}</section>`
const shapePanel=`<section><div class="row"><h2>${long?'Long cone':'Cone'}</h2><button id="undo">Undo</button><button id="reset">Reset</button></div>
  ${sliders(geometry)}</section>`
form.innerHTML=`
 ${long?shapePanel+penPanel:penPanel+shapePanel}
 <section><div class="row"><h2>Playback</h2><label class="check"><input id="repeat" type="checkbox" checked>Loop</label></div>
  <label class="row">Order<select id="order"><option value="sides">Sides first</option><option value="base">Base first</option><option value="together">Together</option></select></label>
  ${sliders(timing)}</section>
 ${exportPanel}`
form.querySelectorAll('button').forEach(b=>b.type='button')
form.onsubmit=e=>e.preventDefault()

let scene,base,o,compiled,draw,previousShape,changing
const history=[]
function loadScene(){
 const source=long?readLong():readCone()
 scene=source.scene
 o=source.outline
 $('message').textContent=source.warning
 base=long?zoomFrame(ctx,scene):finalFrame(ctx,scene)
 const count=scene.lines.length
 if(!long)$('source').textContent=`Lines · ${scene.cone.mode==='surface'?'Surface':'Free'} · ${count} layer${count===1?'':'s'}`
 previousShape=null
 history.length=0
 refresh(0)
 play()
}
function save(){
 try{localStorage.setItem(key,JSON.stringify(long?o:{settings:o,length:scene.cone.length,opening:scene.cone.opening}))}
 catch{$('message').textContent='Cone settings could not be saved in this browser.'}
}
function checkpoint(){
 history.push({...o})
 if(history.length>60)history.shift()
}
const {pause,play,seek}=transport(()=>runtime(o),t=>{
 ctx.putImageData(draw(t),0,0)
 $('sequenceTracks').style.setProperty('--pos',100*t/runtime(o)+'%')
},preview)
function tracks(){
 const phases=schedule(o,compiled.paths),total=runtime(o)
 $('sequenceTracks').innerHTML=[['Sides',phases[0]],['Base',phases[2]]].map(([name,part])=>
  `<div class="track"><span>${name}</span><div class="rail"><button class="bar" aria-label="Play ${name.toLowerCase()} from start"
   style="left:${part.start/total*100}%;width:${part.duration/total*100}%" data-time="${part.start}"></button></div>
   <span>${part.duration.toFixed(2)} s</span></div>`).join('')
}
function refresh(at=runtime(o)){
 pause()
 const {margin,maxDepth,minLength,maxLength,maxRadius}=long?fitLong(o):fitOnSlide(o)
 if(long){
  const [x,y]=o.tip
  $('source').textContent=x<0||y<0||y>1080?'The tip is offscreen. Reposition it in Line zoom.'
   :o.length<=scene.outline.length/scene.lineZoom.zoom?'For more room, zoom out or move left in Line zoom.'
   :`Line zoom · ${scene.lineZoom.zoom}×`
 }
 for(const el of form.querySelectorAll('[data-key]')){
  const id=el.dataset.key
  if(!long&&id==='depth')el.max=maxDepth
  if(long&&id==='length'){el.min=minLength;el.max=maxLength}
  if(long&&id==='radius')el.max=maxRadius
  if(id==='center'){el.min=margin;el.max=1080-margin}
  if(el.type==='range'||document.activeElement!==el)el.value=o[id]
  if(el.type==='range')el.style.setProperty('--p',100*(o[id]-el.min)/(el.max-el.min)+'%')
 }
 $('color').value=o.color
 $('order').value=o.order
 $('undo').disabled=!history.length
 const shape=[...geometry,...stroke].map(([id])=>o[id]).join('/')
 if(shape!==previousShape){
  compiled=prepareOutline(o,scene.ink)
  previousShape=shape
 }
 draw=drawOutline(output,base,compiled,o)
 tracks()
 seek(at)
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
for(const id of ['color','order'])$(id).onchange=e=>{
 checkpoint();o[id]=e.target.value;refresh();save()
}
if(!long)$('fit').onclick=()=>{checkpoint();Object.assign(o,matchLines(scene));refresh();save()}
$('reset').onclick=()=>{checkpoint();o=long?longDefaults(scene):defaults(scene);refresh();save()}
$('undo').onclick=()=>{if(history.length){o=history.pop();refresh();save()}}
for(const format of ['mp4','gif'])$(format).onclick=()=>{
 pause()
 renderDownload({...scene,...(long?{longCone:o}:{outline:o}),format,total:runtime(o),width:1920,height:1080,
  transparent:format==='gif'&&$('alpha').checked,mp4Fps:60,gifFps:25,bg:'#ffffff',ball:'#000000'},long?'long-cone':'cone-drawing')
}
window.addEventListener('storage',e=>{if(upstream.includes(e.key))loadScene()})
window.addEventListener('pageshow',e=>{if(e.persisted)loadScene()})
loadScene()
