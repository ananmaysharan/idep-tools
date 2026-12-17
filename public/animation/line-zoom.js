import {zoomKey as key,readZoom,framingFields,blur,phases} from './line-zoom-scene.js'
import {key as linesKey,clamp} from './line-scene.js'
import {readCone,coneKey} from './cone-scene.js'
import {runtime} from './cone-render.js'
import {savedDefault,setDefault,defaultButton} from './defaults.js'
import {renderDownload} from './line-export.js'
import {sliders,transport,exportPanel} from './sequence-ui.js'
import {cameraDrawing,completedCone,zoomDefaults,sideOffset,arrival} from './line-zoom-render.js'

const $=id=>document.getElementById(id)
const canvas=document.querySelector('.preview canvas'),ctx=canvas.getContext('2d')
const form=$('controls')
document.body.classList.add('coneMode','lineZoom')
document.querySelector('h1 a[href="?mode=line-zoom"]').setAttribute('aria-current','page')
canvas.setAttribute('aria-label','Drag to position the cone in the final frame')
document.querySelector('.transport').insertAdjacentHTML('afterend',`
 <div class="row trackTitle"><h2>Camera move</h2><button id="first">First frame</button><button id="last">Last frame</button></div>
 <div class="stages" role="group" aria-label="Camera timing">
  ${phases.map(([id,label,min,max,step])=>`
   <div class="phase" id="${id}Phase"><button aria-label="Play from ${label}" data-stage="${id}">${label}</button>
    <label><input type="number" aria-label="${label} duration" form="controls" id="${id}" data-key="${id}" min="${min}" max="${max}" step="${step}" required>s</label></div>`).join('')}
 </div>
 <div class="row foot"><span>Drag the drawing to set its final position.</span><button id="screen">Full screen</button></div>`)
form.innerHTML=`
 <section>
  <div class="row"><h2>Final frame</h2><button id="undo">Undo</button>${defaultButton}<button id="reset">Reset</button></div>
  <div class="modeSwitch" role="group" aria-label="Position in the final frame">
   ${['Left','Center','Right'].map((label,i)=>`<button data-side="${i-1}">${label}</button>`).join('')}
  </div>
  ${sliders(framingFields)}
 </section>
 <section>
  <div class="row"><h2>Motion</h2><label class="check"><input id="repeat" type="checkbox" checked>Loop</label></div>
  <label class="row">Easing<select id="easing">
   <option value="sine">Ease in-out</option><option value="quart">Ease in-out quart</option><option value="linear">Linear</option>
  </select></label>
  ${sliders([blur])}
 </section>
 ${exportPanel}`
form.querySelectorAll('button').forEach(b=>b.type='button')
form.onsubmit=e=>e.preventDefault()

let z=readZoom(),scene,outline,draw,editing
const history=[]
function save(){
 try{localStorage.setItem(key,JSON.stringify(z))}
 catch{$('message').textContent='Camera settings could not be saved in this browser.'}
}
function checkpoint(){
 history.push({...z})
 if(history.length>60)history.shift()
}
function start(id){
 return id==='delay'?0:id==='duration'?z.delay:arrival(z)
}
const {play,pause,refresh}=transport(()=>runtime(z),time=>{
 draw(z,time)
 for(const [id] of phases){
  const el=$(id+'Phase'),at=start(id)
  const current=time>=at&&(id==='hold'||time<(id==='delay'?z.delay:arrival(z)))
  if(current)el.setAttribute('aria-current','step')
  else el.removeAttribute('aria-current')
  el.style.setProperty('--played',100*clamp((time-at)/(z[id]||1),0,1)+'%')
 }
},canvas.parentNode,()=>[z.delay,z.duration,z.hold])
const sides=[...document.querySelectorAll('[data-side]')]
function aligned(){
 // At 1× all three alignments coincide. Keep the choice for the next zoom edit.
 if(z.zoom===1&&z.panX===0)return z.side??0
 const button=sides.find(b=>sideOffset(z.zoom,+b.dataset.side)===z.panX)
 return button?+button.dataset.side:null
}
function inputs(){
 for(const el of document.querySelectorAll('[data-key]')){
  const value=z[el.dataset.key]
  if(document.activeElement!==el||el.type==='range')el.value=value
  if(el.type==='range')el.style.setProperty('--p',100*(value-el.min)/(el.max-el.min)+'%')
 }
 $('easing').value=z.easing
 $('undo').disabled=!history.length
 const side=aligned()
 for(const b of sides)b.setAttribute('aria-pressed',side===+b.dataset.side)
}
function update(){
 inputs()
 refresh()
 save()
}
function load(){
 const source=readCone()
 scene=source.scene
 outline=source.outline
 $('message').textContent=source.warning
 draw=cameraDrawing(ctx,completedCone(ctx,{...scene,outline}))
 inputs()
 play(0)
}
for(const button of sides)button.onclick=()=>{
 checkpoint()
 z.side=+button.dataset.side
 z.panX=sideOffset(z.zoom,z.side)
 z.panY=0
 update()
}
for(const button of document.querySelectorAll('[data-stage]'))button.onclick=()=>play(start(button.dataset.stage))
for(const el of document.querySelectorAll('[data-key]')){
 const id=el.dataset.key
 el.oninput=()=>{
  if(!el.validity.valid)return
  if(editing!==el){checkpoint();editing=el}
  const side=aligned()
  z[id]=el.valueAsNumber
  if(id==='zoom'&&side!==null){z.side=side;z.panX=sideOffset(z.zoom,side)}
  if(id==='panX')delete z.side
  update()
 }
 el.onchange=()=>{editing=null}
 el.onblur=()=>{el.value=z[id];editing=null}
 el.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();el.blur()}}
}
$('easing').onchange=e=>{checkpoint();z.easing=e.target.value;update()}
setDefault(key,()=>z)
$('reset').onclick=()=>{checkpoint();z={...zoomDefaults,...savedDefault(key)};update()}
$('undo').onclick=()=>{if(history.length){z=history.pop();update()}}
canvas.onpointerdown=e=>{
 if(!e.isPrimary||e.button!==0||document.fullscreenElement)return
 e.preventDefault()
 const bounds=canvas.getBoundingClientRect(),x=z.panX,y=z.panY
 let moved=false
 canvas.setPointerCapture(e.pointerId)
 canvas.onpointermove=ev=>{
  if(e.pointerId!==ev.pointerId)return
  const dx=ev.clientX-e.clientX,dy=ev.clientY-e.clientY
  if(!moved){
   if(Math.hypot(dx,dy)<2)return
   checkpoint()
   moved=true
  }
  if(dx)delete z.side
  z.panX=clamp(Math.round(x+dx*1920/bounds.width),-960,960)
  z.panY=clamp(Math.round(y+dy*1080/bounds.height),-540,540)
  inputs()
  refresh()
 }
 canvas.onlostpointercapture=()=>{
  canvas.onpointermove=canvas.onlostpointercapture=null
  if(moved)save()
 }
}
for(const format of ['mp4','gif'])$(format).onclick=()=>{
 pause()
 renderDownload({...scene,outline,lineZoom:z,total:runtime(z),format,width:1920,height:1080,
  transparent:format==='gif'&&$('alpha').checked,mp4Fps:60,gifFps:25,bg:'#ffffff',ball:'#000000'},'line-zoom')
}
window.addEventListener('storage',e=>{if(e.key===linesKey||e.key===coneKey)load()})
window.addEventListener('pageshow',e=>{if(e.persisted)load()})
load()
