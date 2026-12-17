import {retime} from './playback.js'
import {clamp} from './line-scene.js'

export const sliders=list=>list.map(([id,label,min,max,step,unit])=>{
 const attr=`min="${min}" max="${max}" step="${step}" data-key="${id}"`
 return `<label class="slider"><span>${label}</span><input type="range" aria-label="${label} slider" ${attr}>
 <span><input type="number" aria-label="${label}" id="${id}" ${attr} required>${unit}</span></label>`
}).join('')

export const exportPanel=` <section><div class="row"><h2>Export</h2></div>
  <label class="check"><input id="alpha" type="checkbox">Transparent GIF</label>
  <div class="actions"><button id="mp4">↓ MP4</button><button id="gif">↓ GIF</button></div>
  <div id="progress" hidden><span role="status"></span><button id="cancel">Cancel</button></div>
  <div id="message" role="status"></div></section>`

export function transport(runtime,render,preview,spans=()=>[runtime()]){
 const $=id=>document.getElementById(id)
 let playing=false,t=0,frame,last,previous
 function paint(){
  const total=runtime(),fraction=t/total
  render(t)
  $('time').value=t.toFixed(2)
  $('end').value=total.toFixed(2)
  $('seek').value=1000*fraction
  $('seek').style.setProperty('--p',fraction*100+'%')
 }
 function pause(){
  playing=false
  cancelAnimationFrame(frame)
  $('play').setAttribute('aria-label','Play')
  $('play').querySelector('path').setAttribute('d','M4 2L18 10 4 18Z')
 }
 function tick(now){
  t+=Math.max(0,now-last)/1000
  last=now
  if(t>=runtime()){
   if(!$('repeat').checked){t=runtime();pause();paint();return}
   t%=runtime()
  }
  paint()
  frame=requestAnimationFrame(tick)
 }
 function play(from=t){
  pause()
  previous=spans()
  t=from>=runtime()?0:from
  playing=true
  $('play').setAttribute('aria-label','Pause')
  $('play').querySelector('path').setAttribute('d','M5 3h3v14H5zm7 0h3v14h-3z')
  paint()
  last=performance.now()
  frame=requestAnimationFrame(tick)
 }
 function seek(value){pause();previous=spans();t=clamp(value,0,runtime());paint()}
 // Edits preserve the play state and progress within the current phase.
 function refresh(){
  const next=spans()
  t=clamp(retime(t,previous,next),0,runtime())
  previous=next
  if(!playing)paint()
 }
 $('play').onclick=()=>playing?pause():play()
 $('restart').onclick=()=>play(0)
 $('first').onclick=()=>seek(0)
 $('last').onclick=()=>seek(runtime())
 $('seek').oninput=e=>seek(+e.target.value*runtime()/1000)
 $('screen').onclick=()=>preview.requestFullscreen?.()
 document.addEventListener('keydown',e=>{
  if(e.target.matches('input,button,select')||e.metaKey||e.ctrlKey)return
  if(e.code==='Space'){e.preventDefault();$('play').click()}
  if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();seek(t+(e.key==='ArrowLeft'?-1:1)/60)}
 })
 return {play,pause,seek,refresh}
}
