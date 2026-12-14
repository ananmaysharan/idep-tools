import {coneFields,endFields,dotField,lineFields,inkFields,coords,timing,hold,initial,key,clamp,round,parse} from './line-scene.js'
import {download,renderDownload} from './line-export.js'
import {paperDot} from './line-dot.js'
import {layer,pathFor,defaultCone,defaultColor,endpoint,setEndpoint,endControls,moveInOval,origin,coneGeometry,stickerColors} from './line-path.js'
import {prepareLine,makeRenderer} from './line-ink.js'
import {variedWidth} from './marker.js'

const $=id=>document.getElementById(id)
const canvas=document.querySelector('.preview canvas')
canvas.setAttribute('aria-label','Animated marker strokes on a 1920 by 1080 slide')
const ctx=canvas.getContext('2d',{alpha:false})
const form=$('controls'),preview=canvas.parentNode
document.querySelector('h1 a[href="?mode=lines"]').setAttribute('aria-current','page')
document.querySelector('.title').insertAdjacentHTML('beforeend','<button id="shape" aria-pressed="false">Edit path</button>')
preview.insertAdjacentHTML('beforeend','<div id="handles"></div>')
document.querySelector('.transport').insertAdjacentHTML('afterend',`
 <div class="row trackTitle"><h2>Layers</h2>
 <button id="allDots" aria-pressed="false" title="Toggle stickers on every line">End dots</button><button id="solo" aria-pressed="false">Solo</button><button id="add">+ Add line</button></div>
 <div id="tracks"></div>
 <div class="row foot"><span id="hint">Drag a bar to change when a line starts.</span>
 <button id="screen">Full screen</button></div>`)

function field([key,label,min,max,step,unit=''],slider=false){
 const attrs='min="'+min+'" max="'+max+'" step="'+step+'" data-field="'+key+'"'
 return `<label class="${slider?'slider':'pair'}"><span>${label}</span>
 ${slider?'<input type="range" aria-label="'+label+' slider" '+attrs+'>':''}
 <span><input type="number" id="${key}" aria-label="${label}" ${attrs} required>${unit}</span></label>`
}
const sliders=a=>a.map(v=>field(v,true)).join('')
const pair=a=>'<div class="duo">'+a.map(v=>field(v)).join('')+'</div>'
preview.insertAdjacentHTML('beforebegin',`
 <div class="coneTools">
  <div class="modeSwitch" role="group" aria-label="Looping style">
   <button id="free" aria-pressed="true">Free</button>
   <button id="surface" aria-pressed="false">Surface</button>
  </div>
  <div class="coneSize" role="group" aria-label="Cone size in pixels">
   ${sliders(coneFields)}
  </div>
 </div>`)
const coneTools=document.querySelector('.coneTools')
form.innerHTML=`
 <section>
  <div class="row"><h2 id="which"></h2><button id="redraw">New take</button><button id="remove">Remove</button></div>
  <div class="lineColor"><label for="pen">Color</label>
   <div id="pens">${[defaultColor,'#ee5422','#ec9a14','#3c895c','#2660c9','#8b54bd'].map(c=>
    '<button data-pen="'+c+'" aria-label="Use '+c+'" style="background:'+c+'"></button>').join('')}</div>
   <input type="color" id="pen" aria-label="Custom line color">
   <input type="text" id="hex" aria-label="Line color hex" maxlength="7" spellcheck="false">
  </div>
  ${sliders(lineFields)}
  <div id="endCoords">${pair(coords)}</div>
  <div id="endAngle">${sliders(endFields)}</div>
  ${pair(timing)}
  <div class="dotRow">
   <label class="check"><input type="checkbox" id="dot">End dot</label>
   <div id="dotPalette">${stickerColors.map(c=>'<button aria-label="Dot '+c+'" data-dot="'+c+'" style="background:'+c+'"></button>').join('')}
    <input type="color" id="dotColor" aria-label="Custom dot color">
   </div>
  </div>
  <div id="dotScale">${field(dotField,true)}</div>
 </section>
 <section>
  <div class="row"><h2>Marker</h2><span class="note">All lines</span></div>
  ${sliders(inkFields.slice(0,2))}
  <details><summary>Ink & pressure</summary>${sliders(inkFields.slice(2))}</details>
 </section>
 <section>
  <div class="row"><h2>Playback</h2><button id="undo">Undo</button><button id="reset">Reset</button></div>
  <div class="duo"><label class="check"><input type="checkbox" id="repeat" checked>Loop</label>${field(hold)}</div>
  <div class="row files"><button id="save">Save settings</button><button id="load">Load settings</button>
   <input type="file" id="settings" accept="application/json,.json" hidden></div>
 </section>
 <section>
  <div class="row"><h2>Export</h2><span class="note">1920 × 1080</span></div>
  <label class="check"><input id="alpha" type="checkbox">Transparent GIF</label>
  <div class="actions"><button id="mp4">↓ MP4</button><button id="gif">↓ GIF</button></div>
  <div id="progress" hidden><span role="status"></span><button id="cancel">Cancel</button></div>
  <div id="message" role="status"></div>
 </section>`
form.querySelectorAll('button').forEach(b=>b.type='button')
form.onsubmit=e=>e.preventDefault()
let scene=initial(),selected=0,solo=false,editing=false,playing=false,t=0,last=0,frame
try{const saved=localStorage.getItem(key);if(saved)scene=parse(saved)}catch{}
const current=()=>scene.lines[selected]
const surface=()=>scene.cone.mode==='surface'
const edits=()=>surface()?current().wrapEdits:current().edits
const active=()=>solo?[{...current(),start:0}]:scene.lines
const total=()=>round(Math.max(...active().map(l=>l.start+l.duration))+scene.hold)
const history=[]
function checkpoint(){
 history.push(JSON.stringify({scene,selected,solo}))
 if(history.length>60)history.shift()
 $('undo').disabled=false
}
function save(){
 try{localStorage.setItem(key,JSON.stringify(scene))}
 catch{$('message').textContent='Use Save settings to keep these edits.'}
}
const cache=new Map()
const image=ctx.createImageData(1920,1080)
let render,prepared
function compile(){
 const keep=new Set()
 prepared=active().map(l=>{
  const {start,duration,color,dot,dotColor,dotSize,...shape}=l
  const id=JSON.stringify([shape,scene.ink,scene.cone])
  keep.add(id)
  if(!cache.has(id))cache.set(id,prepareLine(l,scene.ink,scene.cone))
  return cache.get(id)
 })
 for(const id of cache.keys())if(!keep.has(id))cache.delete(id)
 render=makeRenderer(image,prepared,false,scene.cone)
}
function progress(el,p){el.style.setProperty('--p',p*100+'%')}
function paint(){
 const lines=active(),end=total()
 ctx.putImageData(render(lines,t),0,0)
 $('time').value=t.toFixed(2)
 $('end').value=end.toFixed(2)
 $('seek').value=1000*t/end
 progress($('seek'),t/end)
 $('tracks').style.setProperty('--pos',(solo?current().start+t:t)/fullLength()*100+'%')
}
function tick(now){
 t+=Math.max(0,now-last)/1000
 last=now
 if(t>=total()){
  if(!$('repeat').checked){t=total();pause();paint();return}
  t%=total()
 }
 paint()
 frame=requestAnimationFrame(tick)
}
function pause(){
 playing=false
 cancelAnimationFrame(frame)
 $('play').setAttribute('aria-label','Play')
 $('play').querySelector('path').setAttribute('d','M4 2L18 10 4 18Z')
}
function play(restart=false){
 pause()
 editing=false
 handles()
 if(restart||t>=total())t=0
 $('play').setAttribute('aria-label','Pause')
 $('play').querySelector('path').setAttribute('d','M5 3h3v14H5zm7 0h3v14h-3z')
 playing=true
 paint()
 last=performance.now()
 frame=requestAnimationFrame(tick)
}
function seek(seconds){
 pause()
 editing=false
 handles()
 t=clamp(seconds,0,total())
 paint()
}
$('play').onclick=()=>playing?pause():play()
$('restart').onclick=()=>play(true)
$('seek').oninput=e=>seek(+e.target.value/1000*total())
$('screen').onclick=()=>{editing=false;handles();preview.requestFullscreen?.()}
document.addEventListener('keydown',e=>{
 if(e.target.matches('input,button,summary,textarea')||e.metaKey||e.ctrlKey)return
 if(e.code==='Space'){e.preventDefault();$('play').click()}
 if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();seek(t+(e.key==='ArrowLeft'?-1:1)/60)}
})
function inputs(){
 const [x,y]=endpoint(current(),scene.cone)
 const values={...current(),...endControls(current(),scene.cone),...scene.ink,...scene.cone,hold:scene.hold,x:Math.round(x),y:Math.round(y)}
 $('free').setAttribute('aria-pressed',!surface())
 $('surface').setAttribute('aria-pressed',surface())
 $('endCoords').hidden=surface()
 $('dot').checked=current().dot
 $('dotColor').value=current().dotColor
 $('dotPalette').hidden=$('dotScale').hidden=!current().dot
 for(const b of $('dotPalette').querySelectorAll('button'))b.setAttribute('aria-pressed',b.dataset.dot===current().dotColor)
 const count=scene.lines.filter(l=>l.dot).length
 $('allDots').setAttribute('aria-pressed',!count?'false':count===scene.lines.length?'true':'mixed')
 $('pen').value=current().color
 if(document.activeElement!==$('hex'))$('hex').value=current().color
 for(const b of $('pens').children)b.setAttribute('aria-pressed',b.dataset.pen===current().color)
 for(const el of document.querySelectorAll('[data-field]')){
  const v=values[el.dataset.field]
  if(document.activeElement!==el||el.type==='range')el.value=v
  if(el.type==='range')progress(el,(v-el.min)/(el.max-el.min))
 }
 $('which').textContent='Line '+(selected+1)
 $('remove').disabled=scene.lines.length===1
 $('add').disabled=scene.lines.length===12
 $('undo').disabled=!history.length
 $('solo').setAttribute('aria-pressed',solo)
}
const fullLength=()=>Math.max(...scene.lines.map(l=>l.start+l.duration))+scene.hold
function tracks(){
 $('tracks').innerHTML=scene.lines.map((l,i)=>`
 <div class="track" data-i="${i}" aria-current="${i===selected}" data-dim="${solo&&i!==selected}">
 <button class="selectLine"><i style="background:${l.color}"></i>Line ${i+1}</button>
 <div class="rail"><button class="bar" aria-label="Move line ${i+1}" title="Starts at ${l.start}s · draws for ${l.duration}s"
 style="left:${l.start/fullLength()*100}%;width:${l.duration/fullLength()*100}%">${l.dot?'<i style="background:'+l.dotColor+'"></i>':''}</button></div>
 <span>${l.start.toFixed(2)} s</span></div>`).join('')
}
// Tangents from the pen-down point to the opening silhouette.
function coneGuide(){
 const {cx,rx,ry,mid,span}=coneGeometry(scene.cone)
 const point=a=>[cx+rx*Math.cos(a),540+ry*Math.sin(a)].join(' ')
 return `<svg viewBox="0 0 1920 1080" aria-hidden="true">
  <defs><linearGradient id="coneShade" x1="0" y1="0" x2=".1" y2="1">
   <stop stop-color="#4f5055" stop-opacity=".07"/><stop offset=".37" stop-color="#4f5055" stop-opacity=".012"/>
   <stop offset="1" stop-color="#4f5055" stop-opacity=".10"/></linearGradient></defs>
  <path d="M${origin.join(' ')} L${point(mid+span)} A${rx} ${ry} 0 0 0 ${point(mid-span)} Z" fill="url(#coneShade)" stroke="none"/>
  <ellipse cx="${cx}" cy="540" rx="${rx}" ry="${ry}" fill="#505050" fill-opacity=".04"/>
 </svg>`
}
function handles(path=prepared[solo?0:selected]){
 $('shape').setAttribute('aria-pressed',editing)
 $('shape').textContent=editing?'Done':'Edit path'
 $('hint').textContent=editing?'Drag the orange endpoint inside the oval or reshape a loop.':'Drag a bar to change when a line starts.'
 const l=current()
 const guide=editing?coneGuide():''
 $('handles').innerHTML=editing?guide+[...path.tips,endpoint(l,scene.cone)].map(([x,y],i)=>
  `<button class="handle" data-node="${i}" aria-label="${i===l.loops?'Endpoint':'Loop '+(i+1)}" style="left:${x/19.2}%;top:${y/10.8}%"></button>`).join(''):''
}
function refresh(final=true){
 pause()
 compile()
 t=final?total():Math.min(total(),t)
 inputs();tracks();handles();paint();save()
}
for(const mode of ['free','surface'])$(mode).onclick=()=>{
 if(scene.cone.mode===mode)return
 checkpoint()
 scene.cone.mode=mode
 refresh()
}
$('allDots').onclick=()=>{
 checkpoint()
 const on=!scene.lines.every(l=>l.dot)
 for(const line of scene.lines)line.dot=on
 refresh()
}
$('dot').onchange=e=>{checkpoint();current().dot=e.target.checked;refresh()}
function dyeDot(color){
 if(!color||color===current().dotColor)return
 checkpoint();current().dotColor=color;refresh()
}
$('dotPalette').onclick=e=>dyeDot(e.target.dataset.dot)
$('dotColor').onchange=e=>dyeDot(e.target.value)
function recolor(color){
 if(color===current().color)return
 checkpoint()
 current().color=color
 refresh()
}
$('pens').onclick=e=>{if(e.target.dataset.pen)recolor(e.target.dataset.pen)}
$('pen').onchange=e=>recolor(e.target.value)
$('hex').onchange=e=>{
 const match=e.target.value.trim().match(/^#?([0-9a-f]{6})$/i)
 if(match)recolor('#'+match[1].toLowerCase())
 e.target.value=current().color
}
$('hex').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();e.target.blur()}}
$('shape').onclick=()=>{editing=!editing;refresh()}
$('solo').onclick=()=>{solo=!solo;editing=false;refresh();play(true)}
$('add').onclick=()=>{
 checkpoint()
 const l=layer(scene.lines.length)
 l.dot=scene.lines.every(line=>line.dot)
 const angles=new Set(scene.lines.map(l=>l.rim))
 while(angles.has(l.rim))l.rim=(l.rim+137)%360
 const used=new Set(scene.lines.map(l=>l.y))
 while(used.has(l.y))l.y=100+(l.y+89)%900
 l.start=round(Math.min(60,Math.max(...scene.lines.map(l=>l.start))+.42))
 if(scene.lines.length===1)l.start=round(Math.min(60,current().start+current().duration+.35))
 selected=scene.lines.push(l)-1
 solo=false;editing=true;refresh()
}
$('remove').onclick=()=>{checkpoint();scene.lines.splice(selected,1);selected=Math.min(selected,scene.lines.length-1);refresh()}
$('redraw').onclick=()=>{checkpoint();current().seed=Math.floor(1+Math.random()*100000);current().edits={};current().wrapEdits={};refresh()}
$('reset').onclick=()=>{checkpoint();scene=initial();selected=0;solo=editing=false;refresh();play(true)}
$('undo').onclick=()=>{if(history.length){({scene,selected,solo}=JSON.parse(history.pop()));refresh()}}
let changing=false
// While a slider is moving, draw a lightweight vector proof. Rebuild
// textured marker samples once on release, including for global edits.
function proof(){
 pause()
 ctx.fillStyle='white'
 ctx.fillRect(0,0,1920,1080)
 let selectedPath
 active().forEach((l,i)=>{
  const path=pathFor(l,scene.cone)
  if(solo||i===selected)selectedPath=path
  ctx.strokeStyle=l.color
  ctx.lineCap='round'
  ctx.beginPath()
  let start=0
  for(const p of path.points){
   ctx.lineTo(...p.xy)
   if((scene.ink.jitter&&p.s-start>=7)||p.s===path.length){
    ctx.lineWidth=variedWidth((start+p.s)/2,scene.ink.width,scene.ink.jitter,l.seed)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(...p.xy)
    start=p.s
   }
  }
 })
 for(const l of active().filter(l=>l.dot).sort((a,b)=>a.start+a.duration-b.start-b.duration)){
  const {pixels,left,top,w,h}=paperDot(l,scene.cone)
  const sprite=new OffscreenCanvas(w,h)
  sprite.getContext('2d').putImageData(new ImageData(pixels,w,h),0,0)
  ctx.drawImage(sprite,left,top)
 }
 inputs();handles(selectedPath)
}
const useProof=el=>el.type==='range'&&(!(el.dataset.field in scene.ink)||['width','jitter'].includes(el.dataset.field))
for(const panel of [form,coneTools]){
 panel.addEventListener('input',e=>{
  const el=e.target,k=el.dataset.field
  if(!k||!el.validity.valid)return
  if(!changing){checkpoint();changing=true}
  if(k==='x'||k==='y'){
   const [x,y]=endpoint(current(),scene.cone)
   setEndpoint(current(),scene.cone,k==='x'?el.valueAsNumber:x,k==='y'?el.valueAsNumber:y)
  }else if(!surface()&&(k==='rim'||k==='reach')){
   current().freeEnd={...endControls(current(),scene.cone),[k]:el.valueAsNumber}
  }else{
   const obj=k==='hold'?scene:k in scene.cone?scene.cone:k in scene.ink?scene.ink:current()
   if(k==='rim')obj.wrapPhase??=obj.rim
   obj[k]=el.valueAsNumber
   if(k==='loops'){obj.edits={};obj.wrapEdits={}}
  }
  if(useProof(el))proof()
  else refresh()
 })
 panel.addEventListener('change',e=>{
  if(changing&&useProof(e.target))refresh()
  changing=false
 })
 panel.addEventListener('focusout',e=>{
  if(changing&&useProof(e.target))refresh()
  changing=false
  if(e.target.dataset.field)inputs()
 })
}
function drag(e,move,finish){
 const target=e.currentTarget
 target.setPointerCapture(e.pointerId)
 target.onpointermove=ev=>{if(ev.pointerId===e.pointerId)move(ev)}
 target.onlostpointercapture=()=>{target.onpointermove=null;target.onlostpointercapture=null;finish()}
}
$('tracks').onclick=e=>{
 const row=e.target.closest('.track')
 if(row&&!e.target.closest('.bar')){selected=+row.dataset.i;editing=true;refresh()}
}
$('tracks').onpointerdown=e=>{
 if(!e.target.matches('.bar'))return
 const row=e.target.closest('.track')
 const unit=fullLength()/row.querySelector('.rail').clientWidth
 selected=+row.dataset.i
 const l=current(),start=l.start
 pause()
 let moved=false
 drag(e,ev=>{
  const dx=ev.clientX-e.clientX
  if(Math.abs(dx)<2&&!moved)return
  if(!moved){checkpoint();moved=true}
  l.start=round(clamp(start+dx*unit,0,60))
  tracks();inputs()
 },()=>{editing=true;refresh()})
}
$('tracks').onkeydown=e=>{
 if(!e.target.matches('.bar'))return
 selected=+e.target.closest('.track').dataset.i
 if(['Enter',' '].includes(e.key)){e.preventDefault();editing=true;refresh()}
 if(['ArrowRight','ArrowLeft'].includes(e.key)){
  e.preventDefault();checkpoint()
  current().start=round(clamp(current().start+(e.key==='ArrowLeft'?-.1:.1),0,60))
  refresh();$('tracks').querySelectorAll('.bar')[selected].focus()
 }
}
$('handles').onpointerdown=e=>{
 const i=+e.target.dataset.node
 if(!Number.isInteger(i))return
 const l=current(),r=canvas.getBoundingClientRect(),initial=edits()[i]||[0,0]
 const [x,y]=endpoint(l,scene.cone)
 checkpoint()
 drag(e,ev=>{
  const dx=(ev.clientX-e.clientX)*1920/r.width,dy=(ev.clientY-e.clientY)*1080/r.height
  if(i===l.loops)moveInOval(l,scene.cone,x+dx,y+dy)
  else{
   const sx=surface()?1:defaultCone.length/scene.cone.length
   const sy=surface()?1:defaultCone.opening/scene.cone.opening
   edits()[i]=[round(clamp(initial[0]+dx*sx,-1900,1900)),round(clamp(initial[1]+dy*sy,-1060,1060))]
  }
  proof()
 },()=>refresh())
}
$('save').onclick=()=>download(new Blob([JSON.stringify(scene,null,2)],{type:'application/json'}),'line-workshop.json')
$('load').onclick=()=>$('settings').click()
$('settings').onchange=async e=>{
 const file=e.target.files[0]
 if(!file)return
 try{
  const next=parse(await file.text())
  checkpoint();scene=next;selected=0;solo=editing=false
  $('message').textContent=''
  refresh()
 }catch{$('message').textContent='Choose a saved Line Workshop JSON file.'}
 e.target.value=''
}
function exportScene(format){
 pause()
 const settings={format,total:total(),lines:active(),cone:scene.cone,ink:scene.ink,width:1920,height:1080,
  transparent:format==='gif'&&$('alpha').checked,mp4Fps:60,gifFps:25,bg:'#ffffff',ball:'#000000'}
 const name=solo?'line-'+(selected+1):'line-workshop'
 renderDownload(settings,name)
}
$('mp4').onclick=()=>exportScene('mp4')
$('gif').onclick=()=>exportScene('gif')
refresh()
play(true)
