import {markerImage,strokeProgress,markerPadding,baseline,nibRadius} from './marker.js'
import {defaults} from './blocks.js'
import {ease} from './motion.js'
import {pose,project,movePoint} from './camera.js'
import {studio} from './studio.js'

const $=id=>document.getElementById(id)
const form=$('controls')
const stage=document.querySelector('.preview')
document.querySelector('h1 a[href="?mode=zoom"]').setAttribute('aria-current','page')
document.querySelector('.title').insertAdjacentHTML('beforeend',`<button id="inspect" aria-pressed="false">Camera path</button>`)
stage.innerHTML=`<div id="camera" aria-hidden="true"></div>
 <div id="reveal"></div><div id="rig" hidden>
  <canvas aria-label="3D camera path" title="Drag empty space to orbit" aria-describedby="gestures"></canvas>
  <div class="position" role="group" aria-label="Camera position in pixels">
   ${['X','Y','Height'].map((label,i)=>`<label>${label}<input type="number" aria-label="Camera ${label}" ${i===2?'min="73" max="5000"':''}>px</label>`).join('')}
  </div>
  <div class="viewTools"><button id="home">Reset view</button><button id="undo" disabled>Undo</button></div>
 </div>`
const rig=$('rig')
const camera=$('camera')
const reveal=$('reveal')
const samples=Array.from({length:9},()=>{
 const slide=camera.appendChild(document.createElement('div'))
 const text=slide.appendChild(document.createElement('span'))
 const ink=slide.appendChild(document.createElement('img'))
 ink.alt=''
 ink.draggable=false
 return {slide,text,ink}
})
const controls=[
 ['size','Size',12,120,1,36,'px'],
 ['scale','Zoom',1,20,.1,3,'×'],
 ['duration','Duration',.2,6,.05,1,'s'],
 ['left','Left margin',0,90,1,14,'%'],
 ['blur','Motion blur',0,50,1,10,'ms'],
 ['before','Start hold',0,5,.1,1,'s'],
 ['after','End hold',0,10,.1,1.5,'s'],
 ['drawTime','Draw time',.3,10,.1,2.4,'s'],
 ['length','Length',40,1800,1,1000,'px'],
 ['thickness','Thickness',1,10,.1,7,'px']
]
function slider([id,label,min,max,step,value,unit]){
 const attrs='min="'+min+'" max="'+max+'" step="'+step+'" value="'+value+'"'
 return '<div class="slider"><label for="'+id+'Value">'+label+'</label><input aria-label="'+label+' slider" id="'+id+'" type="range" '+attrs+'><span><input id="'+id+'Value" type="number" '+attrs+'> '+unit+'</span></div>'
}
form.innerHTML=`
<section>
 <div class="row"><h2>Text</h2><button type="reset">Reset</button></div>
 <input id="word" aria-label="Opening text" maxlength="60" value="intention">
 <details><summary>Size and position</summary>
 <div class="row coords"><label>X <input id="x" type="number" min="0" max="1920" value="167"></label><label>Y <input id="y" type="number" min="0" max="1080" value="516"></label></div>
 ${slider(controls[0])}</details>
</section>
<section>
 <h2>Camera</h2>
 ${controls.slice(1,3).map(slider).join('')}
 <details><summary>Framing and motion</summary>
 ${controls.slice(3,5).map(slider).join('')}
 <label class="row">Easing<select id="ease"><option value="quart">Ease in-out quart</option><option value="sine" selected>Ease in-out</option><option value="linear">Linear</option></select></label></details>
</section>
<section>
 <label class="check"><input type="checkbox" id="marker" checked>Draw line after zoom</label>
 <div id="lineControls">
 ${slider(controls[7])}
 <details><summary>Stroke</summary>${controls.slice(8).map(slider).join('')}</details>
 </div>
</section>
<section>
 <h2>Playback</h2>
 <details><summary>Hold times</summary>${controls.slice(5,7).map(slider).join('')}</details>
 <label class="row">Then<select id="block"><option value="">Hold</option></select></label>
 <div class="row"><label class="check"><input type="checkbox" id="loop" checked>Loop</label><button id="copy" type="button">Copy params</button></div>
</section>`
defaults.forEach(([name],i)=>$('block').add(new Option(name,String(i))))
document.querySelector('.transport').insertAdjacentHTML('afterend',`
<div class="row zoomFooter">
 <span id="gestures" hidden>Drag to orbit · Shift-drag to pan · Scroll to zoom · Drag the line or height arrow</span>
 <span id="dimensions">1920 × 1080 px</span><button id="screen">Full screen</button>
</div>`)
let path=[]
const undoStack=[]
function checkpoint(){
 undoStack.push(structuredClone(path))
 if(undoStack.length>60)undoStack.shift()
 $('undo').disabled=false
}
$('undo').onclick=()=>{
 if(!undoStack.length)return
 path=undoStack.pop()
 s.path=path
 $('undo').disabled=!undoStack.length
 play(false)
}
const drawRig=studio(rig,{
 checkpoint,
 repaint:paint,
 seek(at){
  const drawing=at>1
  const target=drawing?at-1:at
  // Knots use distance along the eased move. Invert the time curve to
  // show the same point in the transport and in the rendered shot.
  let low=0,high=1
  for(let i=0;i<42;i++){
   const mid=(low+high)/2
   if((drawing?strokeProgress(mid):ease(mid,s.ease))<target)low=mid
   else high=mid
  }
  const progress=target===0||target===1?target:(low+high)/2
  play(false,drawing?s.drawStart+progress*s.drawTime:s.before+progress*s.duration)
 },
 change(at,target){
  movePoint(s,at,target)
  paint()
 }
})
const clamp=t=>Math.max(0,Math.min(1,t))
const fill=input=>input.style.setProperty('--p',100*(input.value-input.min)/(input.max-input.min)+'%')
let s,elapsed=0,running=false,start=0,raf
function read(){
 const values=Object.fromEntries(controls.map(([id])=>[id,+$(id).value]))
 return {...values,path,marker:$('marker').checked,word:$('word').value,x:+$('x').value,y:+$('y').value,ease:$('ease').value,block:$('block').value,loop:$('loop').checked}
}
function configure(){
 s=read()
 s.zoomEnd=s.before+s.duration
 s.drawStart=s.zoomEnd+.16
 s.end=s.marker?s.drawStart+s.drawTime:s.zoomEnd
 $('lineControls').hidden=!s.marker
 s.group=defaults[s.block]
 const revealDuration=s.group ? .4+1.55*(s.group.length-1) : 0
 s.total=s.end+s.after+revealDuration
 for(const [id] of controls)fill($(id))
 // Integer oversampling avoids a change of font metrics when editing zoom.
 s.typeScale=Math.max(4,Math.ceil(s.scale))
 // Keep the type fixed on the slide, including the reference's 8px inset.
 for(const {text} of samples){
  text.textContent=s.word
  text.style.fontSize=s.size*s.typeScale+'px'
  text.style.left=(s.x+8)*s.typeScale+'px'
  text.style.top=s.y*s.typeScale+'px'
 }
 s.leftEdge=s.x+8
 s.centerY=s.y+s.size*.66
 // Measure the live word so edits and font size changes preserve the gap.
 s.lineX=s.leftEdge+samples[0].text.offsetWidth/s.typeScale+16
 if(s.marker){
  const {src,pad,height}=markerImage(s.length,s.thickness)
  for(const {ink} of samples){
   if(ink.src!==src)ink.src=src
   ink.style.width=(s.length+2*pad)*s.typeScale+'px'
   ink.style.height=height*s.typeScale+'px'
   ink.style.left=(s.lineX-pad)*s.typeScale+'px'
   ink.style.top=(s.centerY-height/2)*s.typeScale+'px'
  }
 }
 reveal.replaceChildren()
 if(s.group){
  const title=document.createElement('strong')
  title.textContent=s.group[0]
  reveal.append(title)
  for(const text of s.group.slice(1)){
   const word=document.createElement('span')
   word.textContent=text
   reveal.append(word)
  }
 }
 $('end').value=s.total.toFixed(2)
}
// Sample the same shot clock for playback, scrubbing and frame stepping.
function positionAt(time){
 if(s.marker&&time>s.drawStart)return 1+strokeProgress(clamp((time-s.drawStart)/s.drawTime))
 return ease(clamp((time-s.before)/s.duration),s.ease)
}
// Integrate several camera positions over the shutter interval. The live
// text is typeset at final scale so zooming in never magnifies a small bitmap.
function paint(){
 const ratio=camera.getBoundingClientRect().width/1920
 const position=positionAt(elapsed)
 const endProgress=s.group?ease(clamp((elapsed-s.end-s.after)/.4),'smooth'):0
 const view=pose(s,position)
 if(!rig.hidden)drawRig(s,position,view)
 const shutter=Number.isInteger(position)?0:s.blur/1000
 const count=shutter?samples.length:1
 camera.style.opacity=1-endProgress
 for(let i=0;i<samples.length;i++){
  const {slide,ink}=samples[i]
  slide.hidden=i>=count
  if(slide.hidden)continue
  const at=shutter?positionAt(elapsed+(i/(samples.length-1)-.5)*shutter):position
  ink.hidden=at<=1
  if(!ink.hidden){
   // Round the exposed edge around the moving nib.
   const tip=(at-1)*s.length
   const x=(tip+markerPadding)*s.typeScale
   const y=(16+baseline(tip,s.length))*s.typeScale
   const r=(nibRadius(tip,s.length,s.thickness)+.15)*s.typeScale
   // A round nib grows from a dab and joins the baked end cap without a jump.
   ink.style.clipPath=at===2?'none':
    `path("M0 0 H${x} V${y-r} A${r} ${r} 0 0 1 ${x} ${y+r} V${32*s.typeScale} H0 Z")`
  }
  slide.style.opacity=1/count
  slide.style.transform=project(shutter?pose(s,at):view,ratio,s.typeScale)
 }
 if(s.group){
  reveal.style.opacity=endProgress
  const localTime=Math.max(0,elapsed-s.end-s.after-.4)
  const index=Math.min(s.group.length-2,Math.floor(localTime/1.55))
  const blend=ease(clamp((localTime-index*1.55-1.2)/.35),'smooth')
  for(let i=1;i<reveal.children.length;i++){
   const word=reveal.children[i]
   const offset=i-1-index
   const alpha=offset===0?(i===reveal.children.length-1?1:1-blend):offset===1?blend:0
   word.style.opacity=alpha
   word.style.transform='translateY('+((offset===0?-1:1)*(1-alpha)*.44)+'em)'
   word.style.filter='blur('+(1-alpha)*2+'px)'
  }
 }
 $('seek').value=elapsed/s.total*1000
 fill($('seek'))
 $('time').value=elapsed.toFixed(2)
}
function tick(now){
 elapsed=Math.max(0,(now-start)/1000)
 if(elapsed>=s.total){
  if(!s.loop){play(false,s.total);return}
  elapsed%=s.total
  start=now-elapsed*1000
 }
 paint()
 raf=requestAnimationFrame(tick)
}
function play(run,time=elapsed){
 cancelAnimationFrame(raf)
 elapsed=Math.min(time,s.total)
 running=run
 start=performance.now()-elapsed*1000
 $('play').setAttribute('aria-label',run?'Pause':'Play')
 $('play').querySelector('path').setAttribute('d',run?'M5 3h3v14H5zm7 0h3v14h-3z':'M4 2L18 10 4 18Z')
 paint()
 if(run)raf=requestAnimationFrame(tick)
}
$('play').onclick=()=>play(!running,elapsed>=s.total?0:elapsed)
$('restart').onclick=()=>play(true,0)
$('inspect').onclick=()=>{
 rig.hidden=!rig.hidden
 $('inspect').setAttribute('aria-pressed',String(!rig.hidden))
 $('inspect').textContent=rig.hidden?'Camera path':'Preview'
 window.history.replaceState(null,'',location.pathname+location.search+(rig.hidden?'':'#path'))
 $('gestures').hidden=rig.hidden
 $('dimensions').hidden=!rig.hidden
 if(!rig.hidden)play(false,running&&(elapsed<=s.before||elapsed>=s.end)?s.before+s.duration/2:elapsed)
 else paint()
}
$('seek').setAttribute('aria-label','Shot position')
function stepFrame(e){
 if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
  e.preventDefault()
  play(false,Math.max(0,elapsed+(e.key==='ArrowRight'?1:-1)/60))
 }
}
document.addEventListener('keydown',e=>{
 if(e.target!==$('seek')&&e.target.closest('input,select,textarea'))return
 if(!rig.hidden&&(e.metaKey||e.ctrlKey)&&e.key==='z'){e.preventDefault();$('undo').click();return}
 if(e.metaKey||e.altKey||e.ctrlKey)return
 stepFrame(e)
 if(e.code==='Space'&&!e.target.closest('button,summary')){
  e.preventDefault()
  if(!e.repeat)$('play').click()
 }
})
$('seek').oninput=()=>play(false,s.total*$('seek').value/1000)
$('screen').onclick=()=>stage.requestFullscreen()
stage.onclick=()=>{if(rig.hidden&&document.fullscreenElement)play(!running,elapsed>=s.total?0:elapsed)}
form.onsubmit=e=>e.preventDefault()
form.onreset=()=>setTimeout(()=>{
 path=[]
 undoStack.length=0
 $('undo').disabled=true
 $('home').click()
 configure()
 play(running,0)
},0)
form.oninput=({target})=>{
 if(!target.validity.valid||target.type==='number'&&!target.value)return
 const key=target.id.replace(/Value$/,'')
 if(target.type==='range')$(key+'Value').value=target.value
 if(target.id.endsWith('Value'))$(key).value=target.value
 configure()
 if(['word','x','y','size'].includes(key))play(false,0)
 else if(key==='blur')play(running,elapsed<=s.before||elapsed>=s.end?s.before+s.duration/2:elapsed)
 else if(key==='scale'||key==='left')play(false,s.zoomEnd)
 else if(key==='marker'||key==='drawTime')play(true,s.zoomEnd)
 else if(key==='length'||key==='thickness')play(false,s.drawStart+s.drawTime*.45)
 else if(key==='block')play(true,s.block?s.end+s.after:0)
 else if(key==='loop')play(running)
 else play(true,Math.max(0,s.before-.15))
}
for(const input of form.querySelectorAll('[type=number]')){
 input.onfocus=()=>input.select()
 input.onblur=()=>{input.value=s[input.id.replace(/Value$/,'')]}
 input.onkeydown=e=>{if(e.key==='Enter')input.blur()}
}
$('copy').onclick=async()=>{
 try{
  await navigator.clipboard.writeText(JSON.stringify({animation:'Zoom',...read(),block:s.group?.[0]??null},(_,v)=>typeof v==='number'?+v.toFixed(8):v,2))
  $('copy').textContent='Copied'
 }catch{$('copy').textContent='Copy failed'}
 setTimeout(()=>$('copy').textContent='Copy params',1600)
}
await document.fonts.load('500 36px Areal').catch(()=>{})
configure()
new ResizeObserver(paint).observe(stage)
if(location.hash==='#path'){
 play(false,s.before+s.duration/2)
 $('inspect').click()
}else play(!matchMedia('(prefers-reduced-motion: reduce)').matches,0)
