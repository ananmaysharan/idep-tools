import {key as linesKey,clamp} from './line-scene.js'
import {coneKey} from './cone-scene.js'
import {zoomKey} from './line-zoom-scene.js'
import {longKey,readLong,longDrawing} from './long-cone.js'
import {coneGeometry} from './line-path.js'
import {runtime} from './cone-render.js'
import {sliders,transport,exportPanel} from './sequence-ui.js'
import {download,renderDownload} from './line-export.js'
import {keys,sequenceSettings} from './sequence-settings.js'
import {dotDrawing,dotDefaults,validShots,newDot,maxDots,flights,shotTime,place,target,flightFields,dotFields} from './dots-render.js'

const key=keys.dots
const $=id=>document.getElementById(id)
const canvas=document.querySelector('.preview canvas'),ctx=canvas.getContext('2d')
const form=$('controls')
document.body.classList.add('coneMode','dotMode')
document.querySelector('h1 a[href="?mode=dots"]').setAttribute('aria-current','page')
canvas.setAttribute('aria-label','Drag a dot or click inside the far oval to place the selected dot')
document.querySelector('.transport').insertAdjacentHTML('afterend',`
 <div class="row trackTitle"><h2>Flights</h2><button id="first">First frame</button><button id="last">Last frame</button></div>
 <div id="sequenceTracks"></div>
 <div class="row foot"><span>Drag a dot or click inside the far oval to place it.</span><button id="screen">Full screen</button></div>`)
form.innerHTML=`
 <section>
  <div class="row"><h2>Dots</h2><button id="undo">Undo</button><button id="reset">Reset</button><button id="add">+ Dot</button></div>
  <div id="choices" role="group" aria-label="Select a dot"></div>
  <div class="row"><h2 id="selected"></h2><label class="color">Color <input type="color" aria-label="Dot color" id="dotColor"></label><button id="remove">Remove</button></div>
  ${sliders(dotFields)}
 </section>
 <section>
  <div class="row"><h2>All flights</h2><label class="check"><input id="repeat" type="checkbox" checked>Loop</label></div>
  ${sliders(flightFields)}
 </section>
 <section>
  <div class="row"><h2>Sequence settings</h2><button id="saveSequence">Save JSON</button></div>
  <details id="showSequence"><summary>View settings for all five tabs</summary><pre id="sequenceJson"></pre></details>
 </section>
 ${exportPanel}`
form.querySelectorAll('button').forEach(b=>b.type='button')
form.onsubmit=e=>e.preventDefault()

let scene,o,base,s,tracks,total,draw,editing,index=0
const history=[]
const sequenceJson=()=>JSON.stringify(sequenceSettings(scene,o,s),null,2)+'\n'
$('saveSequence').onclick=()=>download(new Blob([sequenceJson()],{type:'application/json'}),'animation-sequence.json')
function showSettings(){
 if($('showSequence').open)$('sequenceJson').textContent=sequenceJson()
}
$('showSequence').ontoggle=showSettings
const {pause,play,seek}=transport(()=>total,t=>{
 draw(t)
 $('sequenceTracks').style.setProperty('--pos',100*t/total+'%')
},canvas.parentNode)
function load(){
 const source=readLong()
 scene=source.scene
 o=source.outline
 base=longDrawing(ctx,{...scene,longCone:o})(runtime(o))
 $('message').textContent=source.warning
 s=dotDefaults(scene.lines)
 try{
  const saved=JSON.parse(localStorage.getItem(key))
  if(validShots(saved))s=saved
 }catch{}
 history.length=0
 index=0
 refresh(0)
 play(0)
}
function save(){
 try{localStorage.setItem(key,JSON.stringify(s))}
 catch{$('message').textContent='Dot settings could not be saved in this browser.'}
}
function checkpoint(){
 history.push({s:structuredClone(s),index})
 if(history.length>60)history.shift()
}
function sync(){
 showSettings()
 const d=s.dots[index]
 $('selected').textContent='Dot '+(index+1)
 $('dotColor').value=d.color
 $('undo').disabled=!history.length
 $('add').disabled=s.dots.length===maxDots
 $('remove').disabled=s.dots.length===1
 for(const el of form.querySelectorAll('[data-key]')){
  const k=el.dataset.key,value=d[k]??s[k]
  if(el.type==='range'||el!==document.activeElement)el.value=value
  if(el.type==='range')el.style.setProperty('--p',100*(value-el.min)/(el.max-el.min)+'%')
 }
 for(const el of document.querySelectorAll('[data-dot]')){
  el.setAttribute('aria-pressed',+el.dataset.dot===index)
 }
}
function rows(){
 $('choices').innerHTML=s.dots.map((d,i)=>`
  <button type="button" data-dot="${i}" aria-label="Select dot ${i+1}"><i style="background:${d.color}"></i>${i+1}</button>`).join('')
 $('sequenceTracks').innerHTML=tracks.map((f,i)=>`
  <div class="track"><button data-dot="${i}" aria-label="Edit dot ${i+1}">Dot ${i+1}</button>
   <div class="rail"><button class="bar" data-play="${i}" aria-label="Play from dot ${i+1}"
    style="left:${f.start/total*100}%;width:${f.duration/total*100}%;background:${s.dots[i].color}"></button></div>
   <span>${f.duration.toFixed(2)} s</span></div>`).join('')
}
function refresh(at){
 tracks=flights(o,s)
 total=shotTime(tracks,s)
 draw=dotDrawing(ctx,base,o,s,tracks)
 rows()
 sync()
 seek(at??total)
}
function update(){
 refresh()
 save()
}
function select(i){
 index=i
 sync()
 seek(total)
}
$('choices').onclick=e=>{
 const b=e.target.closest('[data-dot]')
 if(b)select(+b.dataset.dot)
}
$('sequenceTracks').onclick=e=>{
 const {dot,play:from}=e.target.dataset
 if(dot!==undefined)select(+dot)
 if(from!==undefined){index=+from;sync();play(tracks[index].start)}
}
$('add').onclick=()=>{
 if(s.dots.length>=maxDots)return
 checkpoint()
 index=s.dots.length
 const options=Array.from({length:maxDots},(_,i)=>newDot((index+i)%maxDots,scene.lines))
 s.dots.push(options.find(p=>s.dots.every(d=>Math.hypot(p.u-d.u,p.v-d.v)>15))??options[0])
 update()
}
$('remove').onclick=()=>{
 if(s.dots.length<2)return
 checkpoint()
 s.dots.splice(index,1)
 index=Math.min(index,s.dots.length-1)
 update()
}
$('reset').onclick=()=>{checkpoint();s=dotDefaults(scene.lines);index=0;update()}
$('undo').onclick=()=>{
 if(!history.length)return
 const last=history.pop()
 s=last.s;index=last.index
 update()
}
form.addEventListener('input',e=>{
 const el=e.target,k=el.dataset.key
 if((!k&&el.id!=='dotColor')||!el.validity.valid)return
 if(editing!==el){checkpoint();editing=el}
 const d=s.dots[index]
 if(el.id==='dotColor')d.color=el.value
 else if(k==='u'||k==='v'){
  const other=k==='u'?'v':'u'
  d[k]=el.valueAsNumber
  const limit=Math.floor(Math.sqrt(10000-d[k]**2))
  d[other]=clamp(d[other],-limit,limit)
 }else if(k in d)d[k]=el.valueAsNumber
 else s[k]=el.valueAsNumber
 update()
})
form.addEventListener('change',e=>{
 editing=null
 const k=e.target.dataset.key
 if(k==='rate')play(tracks[index].start)
 if(k==='speed'||k==='interval')play(0)
})
form.addEventListener('focusout',e=>{
 editing=null
 const k=e.target.dataset.key
 if(k)e.target.value=s.dots[index][k]??s[k]
})
canvas.onpointerdown=e=>{
 if(!e.isPrimary||e.button!==0||document.fullscreenElement)return
 const bounds=canvas.getBoundingClientRect()
 const point=ev=>[(ev.clientX-bounds.left)*1920/bounds.width,(ev.clientY-bounds.top)*1080/bounds.height]
 const [x,y]=point(e)
 const {cx,center,rx,ry}=coneGeometry(o)
 const tol=8*1920/bounds.width
 let closest=null,best=Infinity
 for(const [i,{end}] of tracks.entries()){
  const dist=Math.hypot((x-end.x)/(end.size*end.aspect*.5+tol),(y-end.y)/(end.size*.5+tol))
  if(dist<=1&&dist<best){closest=i;best=dist}
 }
 if(closest===null&&Math.hypot((x-cx)/rx,(y-center)/ry)>1)return
 e.preventDefault()
 canvas.setPointerCapture(e.pointerId)
 select(closest??index)
 const end=tracks[index].end
 const dx=closest===null?0:end.x-x,dy=closest===null?0:end.y-y
 let moved=false
 function move(ev){
  if(ev.pointerId!==e.pointerId)return
  const [px,py]=point(ev)
  if(!moved){
   if(closest!==null&&Math.hypot(px-x,py-y)<2)return
   checkpoint()
   moved=true
  }
  const d=s.dots[index]
  place(o,d,px+dx,py+dy)
  tracks[index].end=target(o,d)
  sync()
  seek(total)
 }
 if(closest===null)move(e)
 canvas.onpointermove=move
 canvas.onlostpointercapture=()=>{
  canvas.onpointermove=canvas.onlostpointercapture=null
  if(moved)save()
 }
}
for(const format of ['mp4','gif'])$(format).onclick=()=>{
 pause()
 renderDownload({...scene,longCone:o,shots:s,total,format,width:1920,height:1080,
  transparent:format==='gif'&&$('alpha').checked,mp4Fps:60,gifFps:25,bg:'#ffffff',ball:'#000000'},'dots')
}
window.addEventListener('storage',e=>{if([linesKey,coneKey,zoomKey,longKey].includes(e.key))load()})
window.addEventListener('pageshow',e=>{if(e.persisted)load()})
load()
