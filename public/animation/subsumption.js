import {sliders,transport} from './sequence-ui.js'
import {savedDefault,setDefault,defaultButton} from './defaults.js'
import {encodeVideo} from './zoom-export.js'
import {download} from './line-export.js'
import {artwork,renderer,defaults,spans,duration,tracks} from './subsumption-scene.js'

const $=id=>document.getElementById(id),key='idep.subsumption.v1'
const canvas=document.querySelector('.preview canvas'),form=$('controls')
const ctx=canvas.getContext('2d',{alpha:false})
document.body.classList.add('coneMode')
document.title='Subsumption · Animation Lab · IDEP Tools'
document.querySelector('h1 a[href="?mode=subsumption"]').setAttribute('aria-current','page')
canvas.setAttribute('aria-label','Tools, notations and cultural artifacts sweeping behind a computer')
const timing=[
 ['before','Start hold',0,4,.05,'s'],['fade','Title fade',.1,2,.05,'s'],
 ['shift','Slide left',.45,3,.05,'s'],
 ['draw','Pull in',1,7,.05,'s'],['settle','Settle',.2,3,.05,'s'],['after','End hold',0,4,.05,'s']
]
const motion=[
 ['stagger','Stagger',15,80,1,'%'],['arc','Curve',0,100,1,'%'],
 ['turn','Rotation',0,50,1,'°'],['blur','Shutter',0,16,1,'ms']
]
document.querySelector('.transport').insertAdjacentHTML('afterend',`
 <div class="row trackTitle"><h2>Subsumption</h2><button id="first">First frame</button><button id="last">Last frame</button></div>
 <div id="sequenceTracks"></div>
 <div class="row foot"><span>1920 × 1080</span><button id="screen">Full screen</button></div>`)
form.innerHTML=`
 <section>
  <div class="row"><h2>Timing</h2>${defaultButton}<button id="reset">Reset</button></div>
  ${sliders(timing)}
 </section>
 <section><div class="row"><h2>Motion</h2><label class="check"><input type="checkbox" id="repeat" checked>Loop</label></div>
  ${sliders(motion)}
 </section>
 <section><div class="row"><h2>Export</h2><select id="fps" aria-label="Export frame rate"><option value="30">30 fps</option><option value="60" selected>60 fps</option></select></div>
 <div class="actions"><button id="mp4" disabled>↓ MP4</button></div>
 <div id="message" role="status">Loading artwork…</div></section>`
form.querySelectorAll('button').forEach(b=>b.type='button')
form.onsubmit=e=>e.preventDefault()

function parse(values){
 const options={...defaults}
 for(const [id,,min,max] of [...timing,...motion]){
  const v=values?.[id]
  if(Number.isFinite(v)&&v>=min&&v<=max)options[id]=v
 }
 return options
}
let s=parse(savedDefault(key))
try{
 const saved=JSON.parse(localStorage.getItem(key))
 if(saved)s=parse(saved)
}catch{}
let draw
const player=transport(()=>duration(s),t=>{
 draw?.(ctx,t,s)
 $('sequenceTracks').style.setProperty('--pos',100*t/duration(s)+'%')
},canvas.parentNode,()=>spans(s))

function sync(){
 for(const el of form.querySelectorAll('[data-key]')){
  if(el!==document.activeElement||el.type==='range')el.value=s[el.dataset.key]
  if(el.type==='range')el.style.setProperty('--p',100*(el.value-el.min)/(el.max-el.min)+'%')
 }
 $('sequenceTracks').innerHTML=tracks(s).map(([name,start,len])=>`
  <div class="track"><span>${name}</span><div class="rail"><button class="bar"
   aria-label="Play from ${name}" data-at="${start}"
   style="left:${100*start/duration(s)}%;width:${100*len/duration(s)}%"></button></div>
   <span>${len.toFixed(2)} s</span></div>`).join('')
 player.refresh()
}
function change(){
 try{localStorage.setItem(key,JSON.stringify(s))}catch{}
 sync()
}
$('sequenceTracks').onclick=e=>{
 if(e.target.dataset.at!==undefined)player.play(+e.target.dataset.at)
}
setDefault(key,()=>s)
$('reset').onclick=()=>{s=parse(savedDefault(key));change()}
form.oninput=e=>{
 const el=e.target,k=el.dataset.key
 if(!k||!el.validity.valid)return
 s[k]=el.valueAsNumber
 change()
}
form.onfocusout=e=>{
 const k=e.target.dataset.key
 if(k)e.target.value=s[k]
}
$('mp4').onclick=async()=>{
 player.pause()
 const shot={...s},fps=+$('fps').value,frames=Math.round(duration(shot)*fps)
 const btn=$('mp4')
 btn.disabled=true
 $('message').textContent=''
 try{
  const part={frames,draw:(ctx,i)=>draw(ctx,i===frames-1?duration(shot):i/fps,shot)}
  const blob=await encodeVideo([part],{fps,progress:p=>btn.textContent='Rendering '+Math.round(100*p)+'%'})
  download(blob,'Subsumption.mp4')
 }catch(e){$('message').textContent=e.message}
 finally{btn.disabled=false;btn.textContent='↓ MP4'}
}
sync()
try{
 draw=renderer(await artwork())
 $('mp4').disabled=false
 $('message').textContent=''
 player.play(0)
}catch(e){$('message').textContent='Unable to load the slide artwork. '+e.message}
