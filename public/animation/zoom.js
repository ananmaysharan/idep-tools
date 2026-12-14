import {paper} from './paper.js'
import {lettering} from './lettering.js'
import {strokeDefaults,bakeCircle,inkLayer} from './marker.js'
import {circlePath,schedule,follow,blockItems,printAt,overview,soak} from './circle.js'
import {textSettings} from './blocks.js'
import {pose,movePoint,handheld,focal} from './camera.js'
import {studio} from './studio.js'
import {layoutEditor} from './layout.js'
import {exportZoom} from './zoom-export.js'
import {defaultLayout} from './layouts.js'

const $=id=>document.getElementById(id)
const form=$('controls')
const stage=document.querySelector('.preview')
document.querySelector('h1 a[href="?mode=zoom"]').setAttribute('aria-current','page')
document.querySelector('.title').insertAdjacentHTML('beforeend',`<span class="modeButtons"><button id="layoutMode" aria-pressed="false">Layout</button><button id="inspect" aria-pressed="false">Camera path</button></span>`)
stage.innerHTML=`<div id="paper" aria-hidden="true"><div></div></div>
 <div id="camera" aria-hidden="true"></div>
 <div id="rig" hidden>
  <canvas aria-label="3D camera path" title="Drag empty space to orbit" aria-describedby="gestures"></canvas>
  <div class="position" role="group" aria-label="Camera position in pixels">
   ${['X','Y','Height'].map((label,i)=>`<label>${label}<input type="number" aria-label="Camera ${label}" ${i===2?'min="73" max="5000"':''}>px</label>`).join('')}
  </div>
  <div class="viewTools"><button id="home">Reset view</button><button id="undo" disabled>Undo</button></div>
 </div>
 <div id="layout" hidden>
  <svg viewBox="0 0 1920 1080" aria-label="Layout of the word and blocks"></svg>
  <div class="viewTools"><button id="clearLine">Clear line</button><button id="resetLayout">Reset positions</button><button id="copyLayout">Copy layout</button></div>
  <span class="layoutHint">Drag the word or a block to move it · Draw on empty space for a reference line</span>
 </div>`
const rig=$('rig')
const camera=$('camera')
const drawPaper=paper($('paper'))
const drawInk=inkLayer(camera)
const type=lettering(camera)
const shutterSamples=8
const strokeControls=[
 ['radius','Circle',120,420,1,300,'px'],
 ['thickness','Thickness',1,10,.1,7,'px'],
 // Bend shapes Lines' straight strokes; the circle uses wobble instead.
 ...Object.entries(strokeDefaults).filter(([key])=>key!=='bend').map(([key,value])=>[
  key,key==='split'?'Split nib':key[0].toUpperCase()+key.slice(1),0,100,1,value,'%'
 ]),
 ['dwell','Pause at each block',0,6,.05,1.6,'s'],
]
const controls=[
 ['size','Size',12,120,1,36,'px'],
 ['scale','Zoom',1,20,.1,5,'×'],
 ['margin','Margin',0,40,1,10,'%'],
 ['left','Left margin',0,90,1,14,'%'],
 ['blur','Motion blur',0,50,1,10,'ms'],
 ['handheld','Handheld',0,100,1,40,'%'],
 ...strokeControls
]
function slider([id,label,min,max,step,value,unit]){
 const attrs='min="'+min+'" max="'+max+'" step="'+step+'" value="'+value+'"'
 return '<div class="slider"><label for="'+id+'Value">'+label+'</label><input aria-label="'+label+' slider" id="'+id+'" type="range" '+attrs+'><span><input id="'+id+'Value" type="number" '+attrs+'> '+unit+'</span></div>'
}
const stages=[
 {id:'zoom',title:'Zoom to intention',timings:[['before','Start hold',1,0],['duration','Move',1.8,.3],['pause','Pause',1,0]],
  fields:`
   <section>
    <h3><label for="word">Text</label></h3>
    <input id="word" maxlength="60" value="intention">
    <div class="coords"><label>X <input id="x" type="number" min="0" max="1920" value="167"></label><label>Y <input id="y" type="number" min="0" max="1080" value="516"></label></div>
    ${slider(controls[0])}
   </section>
   <section>
    <h3>Camera</h3>
    ${['scale','left','handheld','blur'].map(id=>slider(controls.find(c=>c[0]===id))).join('')}
   </section>`},
 {id:'circle',title:'Circle',timings:[['drawTime','Draw',8,1]],
  fields:`
   <section><h3>Blocks</h3>${slider(strokeControls.find(c=>c[0]==='dwell'))}<p class="shared">Words, type, timing and effect come from <a href="?mode=text">Text morph</a>.</p></section>
   <section><h3>Stroke</h3>${['radius','thickness','wobble','pressure','taper'].map(id=>slider(strokeControls.find(c=>c[0]===id))).join('')}</section>
   <section><h3>Ink</h3>${['dryness','split','roughness','grain'].map(id=>slider(strokeControls.find(c=>c[0]===id))).join('')}</section>`},
 {id:'out',title:'Zoom out',timings:[['pullOut','Zoom out',2.4,.3],['after','End hold',1.5,0]],
  fields:`<section><h3>Framing</h3>${slider(controls.find(c=>c[0]==='margin'))}</section>`},
]
const timings=stages.flatMap(stage=>stage.timings)
form.innerHTML=`
<div class="row inspectorTitle"><h2 id="stageTitle"></h2><button type="reset">Reset all</button></div>
${stages.map(({id,timings,fields})=>`
 <div id="${id}Panel" role="group" aria-labelledby="${id}Name" hidden>
  <section class="timings">
   ${timings.map(([key,label,value,min])=>`
    <label>${label}<span><input aria-label="${label} duration" id="${key}" type="number" min="${min}" max="60" step="0.01" value="${value}">s</span></label>
   `).join('')}
  </section>
  ${fields}
 </div>`).join('')}
<div class="row inspectorFooter"><label class="check"><input type="checkbox" id="loop" checked>Loop</label><button id="copy" type="button">Copy params</button></div>
<div class="row exportRow"><select id="exportFps" aria-label="Export frame rate"><option value="30">30 fps</option><option value="60" selected>60 fps</option></select><button id="exportVideo" type="button">Export MP4</button></div>`
document.querySelector('.transport').insertAdjacentHTML('afterend',`
<div class="stages" role="group" aria-label="Animation stages">
 ${stages.map(({id,title})=>`
  <div class="phase" id="${id}Phase">
   <button class="editStage" aria-controls="${id}Panel"><span id="${id}Name">${title}</span><span id="${id}Time"></span></button>
   <button class="playStage" aria-label="Play from ${title}" title="Play from here"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 3L17 10 5 17Z" fill="currentColor"/></svg></button>
  </div>`).join('')}
</div>
<div class="row zoomFooter">
 <span id="gestures" hidden>Drag points to change X and height · Drag empty space to orbit · Shift-drag to pan · Scroll to zoom</span>
 <span id="dimensions">1920 × 1080 px</span><button id="screen">Full screen</button>
</div>`)
function selectStage(id){
 for(const stage of stages){
  const selected=stage.id===id
  $(stage.id+'Panel').hidden=!selected
  stage.edit.setAttribute('aria-pressed',String(selected))
 }
 $('stageTitle').textContent=$(id+'Name').textContent
}
for(const stage of stages){
 const {id}=stage
 stage.phase=$(id+'Phase')
 stage.edit=stage.phase.querySelector('.editStage')
 stage.edit.onclick=()=>{
  selectStage(id)
  play(false,id==='zoom'?s.zoomEnd:id==='circle'?s.outStart:s.end)
 }
 stage.phase.querySelector('.playStage').onclick=()=>{
  selectStage(id)
  play(true,stage.start)
 }
}
let path=[]
let layout=structuredClone(defaultLayout)
const undoStack=[]
// Keep the shot's settings and path edits across reloads. Reset all clears them.
const storeKey='idep-tools.zoom.v3'
function save(){
 try{localStorage.setItem(storeKey,JSON.stringify(read()))}catch{}
}
function restore(){
 let saved
 try{saved=JSON.parse(localStorage.getItem(storeKey))}catch{}
 if(!saved||typeof saved!=='object')return
 for(const [id] of [...controls,...timings]){
  const value=saved[id]
  if(!Number.isFinite(value))continue
  $(id).value=value
  if($(id+'Value'))$(id+'Value').value=value
 }
 for(const id of ['word','x','y'])if(saved[id]!==undefined)$(id).value=saved[id]
 if(typeof saved.loop==='boolean')$('loop').checked=saved.loop
 if(saved.layout&&typeof saved.layout==='object')layout={
  blocks:Object.fromEntries(Object.entries(saved.layout.blocks??{}).filter(([,p])=>Array.isArray(p)&&p.every(Number.isFinite))),
  line:Array.isArray(saved.layout.line)?saved.layout.line.filter(p=>Array.isArray(p)&&p.every(Number.isFinite)):[]}
 if(Array.isArray(saved.path))path=saved.path.filter(edit=>Number.isFinite(edit?.at)&&Array.isArray(edit.offset))
}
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
 save()
 play(false)
}
const drawRig=studio(rig,{
 checkpoint,
 repaint:paint,
 seek(at){
  const drawing=at>1
  if(!drawing){
   // The move is linear in time; its shape lives in the camera curves.
   selectStage('zoom')
   play(false,s.starts.duration+(at+1)/2*s.duration)
   return
  }
  // The circle and the zoom out each run linearly in time.
  selectStage(at>2?'out':'circle')
  play(false,at>2?s.outStart+(at-2)*s.pullOut:s.drawStart+(at-1)*s.drawSpan)
 },
 change(at,target){
  movePoint(s,at,target)
  save()
  paint()
 }
})
const clamp=t=>Math.max(0,Math.min(1,t))
const fill=input=>input.style.setProperty('--p',100*(input.value-input.min)/(input.max-input.min)+'%')
let s,elapsed=0,running=false,start=0,raf
function read(){
 const values=Object.fromEntries([...controls,...timings].map(([id])=>[id,$(id).valueAsNumber]))
 return {...values,path,layout,word:$('word').value,x:+$('x').value,y:+$('y').value,loop:$('loop').checked}
}
function configure(){
 s=read()
 s.starts={}
 s.total=0
 for(const stage of stages){
  stage.start=s.total
  for(const [id] of stage.timings){
   s.starts[id]=s.total
   // The circle also holds a pause at each of the five blocks.
   s.total+=id==='drawTime'?s.drawTime+5*s.dwell:s[id]
  }
  stage.end=s.total
  $(stage.id+'Time').textContent=(stage.end-stage.start).toFixed(2)+' s'
 }
 const title=s.word.trim()?'Zoom to '+s.word.trim():'Zoom'
 $('zoomName').textContent=title
 $('zoomPhase').querySelector('.playStage').setAttribute('aria-label','Play from '+title)
 if(!$('zoomPanel').hidden)$('stageTitle').textContent=title
 s.zoomEnd=s.starts.pause
 s.drawStart=s.starts.drawTime
 s.end=s.starts.after
 for(const [id] of controls)fill($(id))
 s.leftEdge=s.x+8
 s.centerY=s.y+s.size*.66
 s.lineX=s.leftEdge+type.prepare(s)+16
 // The circle, its five blocks, the pen's stops and the camera's track.
 s.outStart=s.starts.pullOut
 s.text=textSettings()
 s.circle=circlePath(s,type.measure)
 s.drawSpan=s.drawTime+5*s.dwell
 s.plan=schedule(s.circle,s.drawTime,s.dwell)
 s.stopLengths=s.circle.blocks.map(b=>b.stop)
 const landing=pose(s,1).frame
 s.follow=follow(s.circle,s.plan,landing,s.pullOut+s.after,[960/s.scale,540/s.scale])
 s.wide=overview(s.circle,s,s.margin)
 s.printed=printAt(s.circle,time=>{
  const [x,y,z]=pose(s,positionAt(time)).frame
  return {x,y,w:960*z/focal,h:540*z/focal}
 },s.starts.duration,s.outStart)
 // Each block's first change waits for the pen to slow beside it.
 s.cues=s.circle.blocks.map(b=>s.drawStart+s.plan.timeAt(b.stop-25))
 s.stroke=bakeCircle(s.circle,s.thickness,s,s.stopLengths)
 $('end').value=s.total.toFixed(2)
}
// Sample the same shot clock for playback, scrubbing and frame stepping.
function positionAt(time){
 if(time>s.outStart)return 2+clamp((time-s.outStart)/s.pullOut)
 if(time>s.drawStart)return 1+clamp((time-s.drawStart)/s.drawSpan)
 return 2*clamp((time-s.starts.duration)/s.duration)-1
}
// Everything needed to draw one moment of the shot. The lettering and the
// stroke are sampled at the same shutter times. The preview and the export
// both draw from this.
function frameAt(time){
 const position=positionAt(time)
 const path=pose(s,position)
 const view=handheld(s,time,path)
 const shutter=Number.isInteger(position)?0:s.blur/1000
 const count=shutter?shutterSamples:1
 const views=[],strokes=[]
 for(let i=0;i<count;i++){
  const when=shutter?time+(i/(count-1)-.5)*shutter:time
  const at=shutter?positionAt(when):position
  const sample=shutter?handheld(s,when,pose(s,at)):view
  views.push(sample)
  // The dot spreads fast as the fibres soak, then settles.
  const soaked=Math.max(0,Math.min(1,(when-s.drawStart)/soak))
  strokes.push({view:sample,tip:at>1?s.plan.pen(when-s.drawStart):-Infinity,grow:1-(1-soaked)**3})
 }
 // The word, plus the five blocks with their words morphing at each stop.
 const items=[{text:s.word,weight:500,size:s.size,tracking:-.02,x:s.leftEdge,y:s.centerY,align:'left',alpha:1,blur:0,dy:0},
  ...blockItems(s.circle,s.printed,time,s.text,s.cues)]
 return {position,path,view,views,strokes,items}
}
function paint(){
 const ratio=camera.getBoundingClientRect().width/1920
 const {position,path,view,views,strokes,items}=frameAt(elapsed)
 drawPaper(s,position,view,ratio)
 if(!rig.hidden)drawRig(s,position,path)
 drawInk(s,s.circle,s.stroke,strokes,ratio,focal)
 type.draw(items,views,ratio)
 const active=stages.find(item=>elapsed<item.end||(!running&&elapsed===item.end&&item.edit.matches('[aria-pressed=true]')))??stages.at(-1)
 for(const {phase} of stages){
  if(phase===active.phase){
   if(!phase.hasAttribute('aria-current'))phase.setAttribute('aria-current','step')
  }else if(phase.hasAttribute('aria-current'))phase.removeAttribute('aria-current')
 }
 active.phase.style.setProperty('--played',100*clamp((elapsed-active.start)/(active.end-active.start||1))+'%')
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
// Layout: place the word and blocks on the full slide and sketch a line.
const layoutView=$('layout')
const drawLayout=layoutEditor(layoutView,{
 get:()=>({s,layout}),
 move(key,[dx,dy]){
  if(key==='word'){
   $('x').value=Math.round(+$('x').value+dx)
   $('y').value=Math.round(+$('y').value+dy)
  }else{
   const b=s.circle.blocks.find(b=>b.heading===key)
   layout.blocks[key]=[Math.round(b.x+dx),Math.round(b.y+dy)]
  }
  configure()
  save()
 },
 commit(points){
  layout.line=points
  save()
 }
})
$('layoutMode').onclick=()=>{
 layoutView.hidden=!layoutView.hidden
 $('layoutMode').setAttribute('aria-pressed',String(!layoutView.hidden))
 if(!layoutView.hidden){
  if(!rig.hidden)$('inspect').click()
  play(false)
  drawLayout()
 }
}
$('clearLine').onclick=()=>{layout.line=[];save();drawLayout()}
$('resetLayout').onclick=()=>{layout.blocks=structuredClone(defaultLayout.blocks);$('x').value=167;$('y').value=516;configure();save();drawLayout()}
$('copyLayout').onclick=async()=>{
 const round=v=>Math.round(v)
 const data={
  intention:{x:+$('x').value,y:+$('y').value,leftEdge:round(s.leftEdge),centerY:round(s.centerY)},
  blocks:Object.fromEntries(s.circle.blocks.map(b=>[b.heading,{x:round(b.x),y:round(b.y),placed:!!layout.blocks[b.heading]}])),
  circle:{center:s.circle.center.map(round),radius:s.radius},
  line:layout.line.map(p=>p.map(round))
 }
 try{
  await navigator.clipboard.writeText(JSON.stringify(data))
  $('copyLayout').textContent='Copied'
 }catch{$('copyLayout').textContent='Copy failed'}
 setTimeout(()=>$('copyLayout').textContent='Copy layout',1600)
}
$('inspect').onclick=()=>{
 if(rig.hidden&&!layoutView.hidden)$('layoutMode').click()
 rig.hidden=!rig.hidden
 $('inspect').setAttribute('aria-pressed',String(!rig.hidden))
 $('inspect').textContent=rig.hidden?'Camera path':'Preview'
 window.history.replaceState(null,'',location.pathname+location.search+(rig.hidden?'':'#path'))
 $('gestures').hidden=rig.hidden
 $('dimensions').hidden=!rig.hidden
 if(!rig.hidden)play(false)
 else paint()
}
$('seek').setAttribute('aria-label','Shot position')
// Words edited in the Text morph tab show up here straight away.
addEventListener('storage',e=>{
 if(e.key!=='idep-tools.textmorph')return
 configure()
 if(!layoutView.hidden)drawLayout()
 paint()
})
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
 if(e.code==='Space'&&!e.target.closest('button')){
  e.preventDefault()
  if(!e.repeat)$('play').click()
 }
})
$('seek').oninput=()=>play(false,s.total*$('seek').value/1000)
$('screen').onclick=()=>stage.requestFullscreen()
stage.onclick=()=>{if(rig.hidden&&document.fullscreenElement)play(!running,elapsed>=s.total?0:elapsed)}
form.onsubmit=e=>e.preventDefault()
form.onreset=()=>setTimeout(()=>{
 try{localStorage.removeItem(storeKey)}catch{}
 layout=structuredClone(defaultLayout)
 path=[]
 undoStack.length=0
 $('undo').disabled=true
 $('home').click()
 configure()
 selectStage('zoom')
 play(running,0)
},0)
form.oninput=({target})=>{
 if(!target.validity.valid||target.type==='number'&&!target.value)return
 const key=target.id.replace(/Value$/,'')
 if(target.type==='range')$(key+'Value').value=target.value
 if(target.id.endsWith('Value'))$(key).value=target.value
 configure()
 save()
 if(timings.some(([id])=>id===key))play(false,s.starts[key])
 else if(['word','x','y','size'].includes(key))play(false,0)
 else if(key==='blur')play(running,elapsed<=s.before||elapsed>=s.end?s.starts.duration+s.duration/2:elapsed)
 else if(key==='handheld')play(true,Math.max(0,s.before-.15))
 else if(key==='scale'||key==='left')play(false,s.zoomEnd)
 else if(key==='dwell')play(true,s.drawStart)
 else if(key==='margin')play(false,s.end)
 else if(strokeControls.some(([id])=>id===key))play(false,elapsed>s.drawStart&&elapsed<=s.total?elapsed:s.end)
 else if(key==='loop')play(running)
 else play(true,Math.max(0,s.before-.15))
}
for(const input of form.querySelectorAll('[type=number]')){
 input.onfocus=()=>input.select()
 input.onblur=()=>{input.value=s[input.id.replace(/Value$/,'')]}
 input.onkeydown=e=>{if(e.key==='Enter')input.blur()}
}
// Render every frame of the loop at 1920 × 1080 and save it as an MP4.
$('exportVideo').onclick=async()=>{
 const button=$('exportVideo')
 if(button.disabled)return
 button.disabled=true
 play(false)
 try{
  const blob=await exportZoom(s,frameAt,{fps:+$('exportFps').value,progress:p=>{button.textContent='Exporting '+Math.round(p*100)+'%'}})
  const link=document.createElement('a')
  link.href=URL.createObjectURL(blob)
  link.download=(s.word.trim().replace(/[^\w-]+/g,'-')||'zoom')+'-zoom.mp4'
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),60000)
  button.textContent='Saved'
 }catch(e){
  button.textContent='Export failed'
  console.error(e)
 }
 setTimeout(()=>{button.textContent='Export MP4';button.disabled=false},1800)
}
$('copy').onclick=async()=>{
 try{
  await navigator.clipboard.writeText(JSON.stringify({animation:'Zoom',...read()},(_,v)=>typeof v==='number'?+v.toFixed(8):v,2))
  $('copy').textContent='Copied'
 }catch{$('copy').textContent='Copy failed'}
 setTimeout(()=>$('copy').textContent='Copy params',1600)
}
await document.fonts.load('500 36px Areal').catch(()=>{})
restore()
configure()
new ResizeObserver(paint).observe(stage)
selectStage('zoom')
if(location.hash==='#path'){
 play(false,s.starts.duration+s.duration/2)
 $('inspect').click()
}else play(!matchMedia('(prefers-reduced-motion: reduce)').matches,0)
