import {draw,ease} from './motion.js'
const $=id=>document.getElementById(id)
const form=document.querySelector('form'),ctx=document.querySelector('canvas').getContext('2d')
const palette=['#29BEFF','#2D5737','#B5C327','#D1000F','#F098B1','#FEFC00','#FF6B0B']
for(const color of palette){
 const button=document.createElement('button')
 button.type='button'
 button.style.background=color
 button.setAttribute('aria-label','Ball color '+color)
 button.onclick=()=>{$('ball').value=color;update()}
 $('palette').append(button)
}
let settings,phase=0,start=performance.now(),playing=false,frame
function fill(input){
 input.style.setProperty('--p',100*(input.value-input.min)/(input.max-input.min)+'%')
}
function paint(){
 draw(ctx,settings,phase)
 $('seek').value=phase*1000
 fill($('seek'))
 $('time').value=(phase*settings.duration).toFixed(2)
}
function tick(now){
 phase=Math.max(0,(now-start)/(settings.duration*1000))%1
 paint()
 frame=requestAnimationFrame(tick)
}
function playback(run){
 cancelAnimationFrame(frame)
 playing=run
 $('play').setAttribute('aria-label',run?'Pause':'Play')
 $('play').querySelector('path').setAttribute('d',run?'M5 3h3v14H5zm7 0h3v14h-3z':'M4 2L18 10 4 18Z')
 start=performance.now()-phase*settings.duration*1000
 paint()
 if(run)frame=requestAnimationFrame(tick)
}
function update(){
 const s=settings={}
 for(const [key,unit] of [['duration',' s'],['travel','%'],['size',' px']]){
  const input=$(key)
  s[key]=+input.value
  input.nextElementSibling.value=s[key]+unit
  fill(input)
 }
 for(const key of ['ball','bg']){
  s[key]=$(key).value.toUpperCase()
  $(key).previousElementSibling.value=s[key]
 }
 s.ease=$('ease').value
 s.transparent=$('transparent').checked
 $('end').value=s.duration.toFixed(2)
 Array.from($('palette').children).forEach((b,i)=>b.setAttribute('aria-pressed',palette[i]===s.ball))
 $('spacing').innerHTML=Array.from({length:19},(_,i)=>
  '<circle cx="'+(7+276*ease(i/18,s.ease))+'" cy="14" r="5" fill="'+s.ball+'" fill-opacity=".72" stroke="#0001"/>').join('')
 playback(playing)
}
$('play').onclick=()=>playback(!playing)
$('restart').onclick=()=>{phase=0;playback(true)}
$('seek').oninput=()=>{phase=$('seek').value/1000;playback(false)}
form.oninput=update
form.onreset=()=>queueMicrotask(()=>{phase=0;update()})
update()
playback(!matchMedia('(prefers-reduced-motion: reduce)').matches)

const buttons=document.querySelectorAll('[data-format]')
const status=$('progress').querySelector('span')
function exportLoop(format){
 const worker=new Worker(new URL('./export.js',import.meta.url),{type:'module'})
 const name=format.toUpperCase()
 buttons.forEach(b=>b.disabled=true)
 $('progress').hidden=false
 $('cancel').hidden=false
 status.textContent='Preparing '+name+'…'
 function finish(error){
  worker.terminate()
  buttons.forEach(b=>b.disabled=false)
  $('cancel').hidden=true
  $('progress').hidden=!error
  status.textContent=error||''
 }
 $('cancel').onclick=()=>finish()
 worker.onerror=()=>finish('Export failed. Try Chrome or a shorter loop.')
 worker.onmessage=({data})=>{
  if(data.error)return finish(data.error)
  if(data.blob){
   const a=document.createElement('a')
   a.href=URL.createObjectURL(data.blob)
   a.download='side-to-side.'+format
   a.click()
   setTimeout(()=>URL.revokeObjectURL(a.href),60000)
   finish()
  }else status.textContent='Rendering '+name+' · '+data.percent+'%'
 }
 worker.postMessage({...settings,format,transparent:format==='gif'&&settings.transparent})
}
buttons.forEach(b=>b.onclick=()=>exportLoop(b.dataset.format))
