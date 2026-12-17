import {dotsKey,backdropKeys,readShots} from './dots-scene.js'
import {focusSource,fitFocus} from './cone-focus.js?v=future-5'
import {futureDefaults,futureLines,futureColor,expandedCone,duration,futureRenderer,futurePaths} from './future-render.js?v=future-6'
import {sliders,transport,exportPanel} from './sequence-ui.js?v=cone-7'
import {renderDownload} from './line-export.js?v=future-6'
import {lanes,runInk,latestJob} from './ink-jobs.js?v=future-5'

const $=id=>document.getElementById(id)
const form=$('controls'),canvas=document.querySelector('.preview canvas'),ctx=canvas.getContext('2d')
document.body.classList.add('coneMode')
document.querySelector('h1 a[href="?mode=future"]').setAttribute('aria-current','page')
canvas.setAttribute('aria-label','Lines from intention widen the cone as the orange dots fade to grey')
document.querySelector('.transport').insertAdjacentHTML('afterend',`
 <div class="row foot"><button id="first">First frame</button><button id="last">Last frame</button><button id="screen">Full screen</button></div>`)
const fields=[
 ['opacity','Dot opacity',0,100,1,'%'],['fade','Fade dots',.1,4,.05,'s'],
 ['delay','Start',0,5,.05,'s'],['duration','Avg. draw',1,8,.05,'s'],
 ['interval','Stagger',0,1.5,.01,'s'],['hold','Hold',.1,10,.05,'s']
]
form.innerHTML=`
 <section>
  <div class="row"><h2>Future</h2><button id="shuffle">Shuffle lines</button><button id="reset">Reset</button></div>
  <label class="check"><input type="checkbox" id="multicolor">Multicolor lines</label>
  ${sliders(fields.slice(0,2))}
 </section>
 <section>
  <div class="row"><h2>Timing</h2><label class="check"><input id="repeat" type="checkbox" checked>Loop</label></div>
  ${sliders(fields.slice(2))}
 </section>
 ${exportPanel}`
form.querySelectorAll('button').forEach(b=>b.type='button')
form.onsubmit=e=>e.preventDefault()
const key='idep.future.v1'
let future={...futureDefaults,turnVersion:2}
try{
 const saved=JSON.parse(localStorage.getItem(key))
 if(typeof saved?.multicolor==='boolean')future.multicolor=saved.multicolor
 if(saved?.turnVersion===1&&saved.duration===2.5&&saved.interval===.57){
  saved.duration=futureDefaults.duration
  saved.interval=futureDefaults.interval
 }
 if(saved?.seed===407&&saved.turnVersion!==2)saved.seed=futureDefaults.seed
 if(Number.isInteger(saved?.seed))future.seed=saved.seed
 for(const [id,,min,max] of fields)if(Number.isFinite(saved?.[id])&&saved[id]>=min&&saved[id]<=max)future[id]=saved[id]
}catch{}
function sync(){
 $('multicolor').checked=future.multicolor
 for(const el of form.querySelectorAll('[data-key]')){
  const value=future[el.dataset.key]
  if(el!==document.activeElement||el.type==='range')el.value=value
  if(el.type==='range')el.style.setProperty('--p',100*(value-el.min)/(el.max-el.min)+'%')
 }
}
function save(){
 try{localStorage.setItem(key,JSON.stringify(future))}
 catch{$('message').textContent='Future settings could not be saved.'}
 sync()
}

const readSource=await focusSource()
let source,settings,draw,total=1
const {pause,play,seek,refresh}=transport(()=>total,t=>draw?.(t),canvas.parentNode,
 ()=>{
  const {delay,hold}=settings?.future??future
  return [delay,total-delay-hold,hold]
 })
const loader=latestJob(async({take,source})=>{
 const {outline,layers,scene}=source
 const cone=expandedCone(scene.cone,outline),ink=scene.ink
 const lines=futureLines(scene,take)
 const paths=futurePaths(lines,cone,outline,take.duration,ink),prepared=[]
 await Promise.all(Array.from({length:lanes},async(_,lane)=>{
  for(let i=lane;i<lines.length;i+=lanes){
   const line=lines[i],path=paths[i]
   prepared[i]=await runInk({kind:'line',line,ink,cone,path},lane)
  }
 }))
 return {prepared,shot:{ink,cone,lines,outline,slideLayers:layers,shots:readShots(),future:take}}
},({prepared,shot},{restart})=>{
 // A timing drag may have queued a newer take while the workers ran.
 if(shot.future.seed!==future.seed||['delay','interval','duration'].some(k=>shot.future[k]!==future[k]))return
 settings=shot
 Object.assign(settings.future,future)
 applyColors()
 draw=futureRenderer(ctx,settings,prepared)
 total=duration(settings.lines,settings.future)
 form.inert=false
 sync()
 if(restart)play(0)
 else refresh()
},canvas)
function load(){
 pause()
 form.inert=true
 source=readSource()
 fitFocus(source.outline)
 loader.request({source,take:{...future},restart:true})
}
function applyColors(){
 settings.lines.forEach((line,i)=>line.color=futureColor(source.scene,future,i))
}
$('multicolor').onchange=e=>{
 future.multicolor=settings.future.multicolor=e.target.checked
 applyColors()
 save()
 refresh()
}
form.oninput=e=>{
 const el=e.target
 if(!el.dataset.key||!el.validity.valid)return
 future[el.dataset.key]=+el.value
 save()
 if(['delay','interval','duration'].includes(el.dataset.key)){
  loader.request({source,take:{...future}})
 }else{
  settings.future[el.dataset.key]=future[el.dataset.key]
  total=duration(settings.lines,settings.future)
  refresh()
 }
}
form.onfocusout=()=>sync()
$('shuffle').onclick=()=>{
 future.seed=Math.floor(Math.random()*2**32)
 save()
 load()
}
$('reset').onclick=()=>{
 Object.assign(future,futureDefaults)
 save()
 load()
}
for(const format of ['mp4','gif'])$(format).onclick=async()=>{
 pause()
 await loader.ready()
 renderDownload({...settings,total,format,width:1920,height:1080,transparent:format==='gif'&&$('alpha').checked,
  mp4Fps:60,gifFps:25,bg:'#ffffff',ball:'#000000'},'future')
}
window.addEventListener('storage',e=>{if(!e.key||e.key===dotsKey||backdropKeys.includes(e.key))load()})
window.addEventListener('pageshow',e=>{if(e.persisted)load()})
load()
await loader.ready()
