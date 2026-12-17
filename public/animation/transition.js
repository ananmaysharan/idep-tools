// Transition: the shot between Zoom and Lines. Both versions open on Zoom's
// last frame. Scribble: the pen goes round the circle again and again,
// slowly at first and then faster. Perspective: the camera leans over the
// page until the circle looks like the first loop of the Lines tab.
import {paper} from './paper.js'
import {savedDefault,setDefault,defaultButton} from './defaults.js'
import {lettering} from './lettering.js'
import {nibRadius} from './marker.js'
import {track} from './circle.js'
import {zoomStrokeDefaults,zoomHolds,buildShot,zoomBlocks,frameAt as zoomFrame,bakeCircle,circleStroke} from './zoom-shot.js'
import {encodeVideo,zoomPart,offscreenHost} from './zoom-export.js'
import {lanes,runInk} from './ink-jobs.js'
import {loadDiagram,slideCone,loadSlideScene} from './slide16.js'
import {prepareLine,makeRenderer} from './line-ink.js'
import {download} from './line-export.js'
import {textStoreKey} from './blocks.js'
import {pose,handheld,focal} from './camera.js'
import {defaultLayout} from './layouts.js'
import {scribblePath,scribbleTiming} from './scribble.js'
import {inkCanvas} from './scribble-ink.js'
import {lineTime,firstLoop,linesTarget,strokeOnLines,ease,tiltAt,tiltCSS,tiltPoint} from './tilt.js'
import {pathFor} from './line-path.js'
import {key as linesKey} from './line-scene.js'

const $=id=>document.getElementById(id)
const form=$('controls')
const stage=document.querySelector('.preview')
document.querySelector('h1 a[href="?mode=transition"]').setAttribute('aria-current','page')
document.title='Transition · Animation Lab · IDEP Tools'
document.querySelector('.toolbar').insertAdjacentHTML('beforeend','<span class="modeSwitch" role="group" aria-label="Transition version"><button id="shotScribble" aria-pressed="true">Scribble</button><button id="shotTilt" aria-pressed="false">Perspective</button></span>')
// The ink leans while the label stays upright.
stage.innerHTML='<div id="paper" aria-hidden="true"><div></div></div><div id="camera" aria-hidden="true"></div><div id="tilt"><div id="leanType" aria-hidden="true"></div></div>'
const tiltView=$('tilt')
const camera=$('camera')
const drawPaper=paper($('paper'))
const diagram=await loadDiagram()
const backdrop=camera.appendChild(document.createElement('canvas'))
backdrop.width=1920
backdrop.height=1080
const backdropCtx=backdrop.getContext('2d')
const drawInk=inkCanvas(camera,focal)
const liveInk=camera.lastElementChild
const type=lettering($('leanType'))

// Zoom's settings as it saves them, over its defaults, so this shot always
// opens on the frame Zoom ends on.
const zoomKey='idep-tools.zoom.v3'
const zoomDefaults={size:36,scale:5,margin:10,left:14,blur:10,handheld:40,radius:300,thickness:7,
 ...Object.fromEntries(Object.entries(zoomStrokeDefaults).filter(([k])=>k!=='bend')),...zoomHolds,
 before:1,duration:1.8,pause:1,drawTime:8,pullOut:2.4,word:'intention',x:167,y:516}
function zoomSettings(){
 let saved={}
 try{saved=JSON.parse(localStorage.getItem(zoomKey))??{}}catch{}
 const z={...zoomDefaults}
 for(const key in zoomDefaults){
  const value=saved[key]
  if(typeof zoomDefaults[key]==='number'?Number.isFinite(value):typeof value==='string')z[key]=value
 }
 z.layout=saved.layout&&typeof saved.layout==='object'?saved.layout:structuredClone(defaultLayout)
 z.path=Array.isArray(saved.path)?saved.path.filter(edit=>Number.isFinite(edit?.at)&&Array.isArray(edit.offset)):[]
 return z
}

// The first loop of the Lines tab's first line, as Lines has it saved.
let linesWidth=5,linesLine,updateLoop,lineRadius
const landing=document.createElement("canvas")
landing.width=1920
landing.height=1080
const loopOnly=landing.cloneNode()
const labelRect=[160,505,165,70]
function drawIntention(ctx){
 ctx.drawImage(loopOnly,...labelRect,...labelRect)
}
const linesScene=()=>loadSlideScene(linesKey)
function linesLoop(){
 const {lines,cone:saved,ink}=linesScene()
 const cone=slideCone(saved)
 const plate=diagram(cone)
 // Use Lines' own ink at the cut, including its grain and pen colour.
 const first={...lines[0],first:true}
 const prepared=[prepareLine(first,ink,cone)]
 // Draw the same advancing tip on both backgrounds throughout the fade.
 const layers=[loopOnly,landing].map(canvas=>{
  const base=canvas===landing?plate.base:null
  const render=makeRenderer(new ImageData(1920,1080),prepared,false,cone,base)
  const ctx=canvas.getContext('2d')
  return seconds=>{
   ctx.putImageData(render([first],seconds),0,0)
   if(!base)ctx.drawImage(plate.canvas,...labelRect,...labelRect)
  }
 })
 let previous
 updateLoop=seconds=>{
  if(previous===seconds)return
  for(const draw of layers)draw(seconds)
  previous=seconds
 }
 updateLoop(0)
 linesWidth=ink.width
 const path=pathFor(first,cone)
 linesLine=linesTarget(path.points.map(p=>p.xy))
 lineRadius=d=>nibRadius(d,path.length,ink.width,ink)
 return linesLine
}
const loop=linesLoop()
const round=v=>Math.round(v)
const controls=[
 ['laps','Laps',1,40,1,5,''],
 ['startSpeed','Start',.05,4,.05,.35,''],
 ['topSpeed','Top',.1,12,.05,2.5,''],
 ['speedUp','Speed up',0,100,1,70,'%'],
 ['thickness','Thickness',1,10,.1,5,'px'],
 ['spread','Spread',0,40,.5,16,'%'],
 ['size','Loop size',40,1200,1,round(loop.length),'px'],
 ['angle','Lean',-90,90,1,round(loop.angle),'°'],
 ['squash','Width',2,100,1,round(loop.squash*100),'%'],
 ['depth','Depth',300,6000,10,1200,'px'],
]
const timings=[['hold','Start hold',.3,0],['endHold','End hold',1.5,0]]
const tiltTimings=[['tiltHold','Start hold',.3,0],['fadeText','Fade text',.8,0],['turn','Turn',2.6,.1],['fadeDiagram','Fade diagram',.8,0],['tiltEnd','End hold',1.5,0]]
const coords=[['tx','X',round(loop.x)],['ty','Y',round(loop.y)]]
function loopSettings(loop){
 return {tx:round(loop.x),ty:round(loop.y),size:round(loop.length),angle:round(loop.angle),squash:round(loop.squash*100)}
}
function matchLoop(){
 for(const [id,value] of Object.entries(loopSettings(linesLine))){
  $(id).value=value
  if($(id+'Value'))$(id+'Value').value=value
 }
}
function slider([id,label,min,max,step,value,unit]){
 const attrs='min="'+min+'" max="'+max+'" step="'+step+'" value="'+value+'"'
 return '<div class="slider"><label for="'+id+'Value">'+label+'</label><input aria-label="'+label+' slider" id="'+id+'" type="range" '+attrs+'><span><input id="'+id+'Value" type="number" '+attrs+'> '+unit+'</span></div>'
}
const pick=ids=>ids.map(id=>slider(controls.find(c=>c[0]===id))).join('')
const timeFields=list=>list.map(([key,label,value,min])=>`<label>${label}<span><input aria-label="${label} duration" id="${key}" type="number" min="${min}" max="60" step="0.01" value="${value}">s</span></label>`).join('')
form.innerHTML=`
<div class="row inspectorTitle"><h2 id="shotTitle">Scribble</h2>${defaultButton}<button type="reset">Reset</button></div>
<div id="scribblePanel">
 <section class="timings">
  ${timeFields(timings)}
  <label>Scribble<span><output id="scribbleTime"></output>s</span></label>
 </section>
 <section><h3>Laps per second</h3>${pick(['startSpeed','topSpeed','speedUp'])}</section>
 <section><h3>Scribble</h3>${pick(['laps','spread','thickness'])}</section>
</div>
<div id="tiltPanel" hidden>
 <section class="timings">${timeFields(tiltTimings)}</section>
 <section>
  <div class="row"><h3>Lines loop</h3><button type="button" id="matchLines">Match Lines</button></div>
  <div class="coords">${coords.map(([id,label,value])=>`<label>${label} <input id="${id}" type="number" min="0" max="${id==='tx'?1920:1080}" value="${value}"></label>`).join('')}</div>
  ${pick(['size','angle','squash','depth'])}
 </section>
</div>
<section class="playback"><div class="row"><label class="check"><input type="checkbox" id="loop" checked>Loop</label><button id="copy" type="button">Copy params</button></div></section>
<section><div class="row"><h2>Export</h2><select id="exportFps" aria-label="Export frame rate"><option value="30">30 fps</option><option value="60" selected>60 fps</option></select></div>
 <div class="actions"><button id="exportVideo" type="button">↓ Zoom, Transition, Lines</button></div></section>`
document.querySelector('.transport').insertAdjacentHTML('afterend','<div class="row foot"><span></span><button id="screen">Full screen</button></div>')

const storeKey='idep-tools.transition.v1'
const fill=input=>input.style.setProperty('--p',100*(input.value-input.min)/(input.max-input.min)+'%')
const numbers=()=>[...controls,...timings,...tiltTimings,...coords]
let shot=new URLSearchParams(location.search).get('shot')==='perspective'?'tilt':null
function read(){
 return {...Object.fromEntries(numbers().map(([id])=>[id,$(id).valueAsNumber])),loop:$('loop').checked,shot}
}
function save(){try{localStorage.setItem(storeKey,JSON.stringify({...read(),matched:loopSettings(linesLine)}))}catch{}}
function restore(){
 let saved
 try{saved=JSON.parse(localStorage.getItem(storeKey))}catch{}
 if(!saved||typeof saved!=='object')return
 if(!shot&&(saved.shot==='tilt'||saved.shot==='scribble'))shot=saved.shot
 for(const [id] of numbers()){
  if(!Number.isFinite(saved[id]))continue
  $(id).value=saved[id]
  if($(id+'Value'))$(id+'Value').value=saved[id]
 }
 // Keep manual adjustments only while they refer to the same opening loop.
 if(JSON.stringify(saved.matched)!==JSON.stringify(loopSettings(linesLine)))matchLoop()
 if(typeof saved.loop==='boolean')$('loop').checked=saved.loop
}

let z,s,scene,elapsed=0,running=false,start=0,raf
// Zoom's finished shot: its circle, blocks, camera and clock at the end.
function buildZoom(){
 z=buildShot(zoomSettings(),type)
 z.end=pose(z,3)
 const style={thickness:z.thickness}
 for(const key in zoomStrokeDefaults)style[key]=z[key]
 z.style=style
 z.tiles=null
 // Where the lead-in from the word ends and the circle begins, so the
 // stroke can be laid onto the Lines loop.
 const pts=z.circle.points,ring=Math.min(3001,pts.length)
 let lead=0
 for(let i=1;i<=pts.length-ring;i++)lead+=Math.hypot(pts[i][0]-pts[i-1][0],pts[i][1]-pts[i-1][1])
 z.onLines=strokeOnLines(lead,z.circle.length-lead,linesLine)
 z.endRadius=strokeOnLines(lead,z.circle.length-lead,linesLine,lineRadius)
}
// Ink is baked in a worker; each request answers with its tiles.
const baker=new Worker(new URL('./scribble-worker.js',import.meta.url),{type:'module'})
const waiting=new Map()
let asked=0
baker.onmessage=({data:{id,tiles}})=>{waiting.get(id)?.(tiles);waiting.delete(id)}
const bake=(path,style,stops,tileLength,start)=>new Promise(done=>{
 const id=++asked
 waiting.set(id,done)
 baker.postMessage({id,points:path.points,style,stops,tileLength,start})
})
let bakeTimer,bakeKey={},baked=false
// Resolves once the ink on screen is baked, so nothing shows without it.
let inkReady=Promise.resolve(),inkDone=()=>{}
// The scribble's shape: rebuilt when the laps, spread or nib change.
function buildPath(){
 const points=scribblePath(z.circle,s)
 const old=scene
 scene={points,path:track(points),style:{...z.style,thickness:s.thickness},tiles:null}
 if(old?.tiles)old.tiles.forEach(t=>t.canvas?.close())
 // Baking a long scribble takes a moment; wait for a pause in the edits.
 clearTimeout(bakeTimer)
 const key=bakeKey={},current=scene
 stage.setAttribute('aria-busy','true')
 inkReady=new Promise(done=>{inkDone=done})
 bakeTimer=setTimeout(()=>{
  if(key!==bakeKey)return
  const zoom=z
  if(!zoom.tiles&&!zoom.baking)zoom.baking=bake(zoom.circle,zoom.style,zoom.stopLengths,12)
   .then(tiles=>{zoom.tiles=tiles;paint()})
  // Perspective never shows the scribble, so only bake it when it shows.
  const scribble=s.shot!=='tilt'?bake(current.path,current.style).then(tiles=>{
   if(key!==bakeKey){for(const t of tiles)t.canvas?.close();return}
   current.tiles=tiles
  }):null
  Promise.all([zoom.baking,scribble]).then(()=>{
   if(key!==bakeKey)return
   baked=true
   stage.removeAttribute('aria-busy')
   paint()
   inkDone()
  })
 },baked?150:0)
}
// The scribble's clock: rebuilt for any change.
const turnEnd=o=>o.tiltHold+o.fadeText+o.turn
const transitionEnd=o=>turnEnd(o)+o.fadeDiagram
function buildTiming(){
 scene.plan=scribbleTiming(scene.points,s)
 $('scribbleTime').value=scene.plan.duration.toFixed(2)
 s.total=s.shot==='tilt'?transitionEnd(s)+s.tiltEnd:s.hold+scene.plan.duration+s.endHold
 $('end').value=s.total.toFixed(2)
}
function showShot(){
 const tilt=s.shot==='tilt'
 $('scribblePanel').hidden=tilt
 $('tiltPanel').hidden=!tilt
 $('shotScribble').setAttribute('aria-pressed',String(!tilt))
 $('shotTilt').setAttribute('aria-pressed',String(tilt))
 $('shotTitle').textContent=tilt?'Perspective':'Scribble'
}
function configure(key){
 shot??='tilt'
 s=read()
 if(!key)for(const [id] of controls)fill($(id))
 else if($(key)?.type==='range')fill($(key))
 if(!key){
  for(const t of z?.tiles??[])t.canvas?.close()
  buildZoom()
 }
 if(!key||['laps','spread','thickness'].includes(key)||key==='shot'&&s.shot!=='tilt'&&!scene?.tiles)buildPath()
 buildTiming()
 showShot()
 if(elapsed>s.total)elapsed=s.total
}

// Where the circle sits on screen in Zoom's last frame, and the camera's
// lean at a time in the Perspective version.
function tiltFrame(time,o=s){
 const [x,y,zz]=z.end.frame,k=focal/zz
 const [cx,cy]=z.circle.center
 return tiltAt(ease((time-o.tiltHold-o.fadeText)/o.turn),{
  from:[960+(cx-x)*k,540+(cy-y)*k],r:z.circle.R*k,
  target:[o.tx,o.ty],length:o.size,angle:o.angle,squash:o.squash/100,depth:o.depth})
}
function frameAt(time,o=s){
 const at=z.total+time
 let view=handheld(z,at,z.end)
 const textView=view
 const tilt=o.shot==='tilt'
 const lean=tilt?tiltFrame(time,o):null
 if(lean){
  // Scale the ink about the circle before projecting it into the loop.
  const [x,y,zz]=view.frame,[cx,cy]=z.circle.center,k=lean.scale
  view={eye:view.eye,frame:[cx-(cx-x)/k,cy-(cy-y)/k,zz/k]}
 }
 const tip=tilt||time<o.hold?0:scene.plan.pen(time-o.hold)
 const items=[{text:z.word,weight:500,size:z.size,tracking:-.02,x:z.leftEdge,y:z.centerY,align:'left',alpha:1,blur:0,dy:0},
  ...zoomBlocks(z,z.total)]
 // The slide owns the intention label for the entire Perspective shot.
 if(lean){
  const gone=o.fadeText?Math.max(0,Math.min(1,(time-o.tiltHold)/o.fadeText)):+(time>=o.tiltHold)
  const keep=1-gone*gone*(3-2*gone)
  if(z.word==='intention')items[0].alpha=0
  for(const item of items.slice(1))item.alpha*=keep
 }
 const strokes=[
  {path:z.circle,tiles:z.tiles,tip:z.circle.length+z.thickness,style:z.style,stops:z.stopLengths},
  {path:scene.path,tiles:scene.tiles,tip:tip>=scene.path.length?tip+o.thickness:tip,style:scene.style}
 ]
 return {view,textView,items,strokes,tilt:lean}
}
// The pen keeps moving as the diagram becomes visible.
function reveal(ctx,inkLayer,e,time,o){
 const handoff=ease((e-.995)/.0045)
 if(handoff>0)updateLoop(lineTime(time,o))
 const fade=time<turnEnd(o)?0:o.fadeDiagram?ease((time-turnEnd(o))/o.fadeDiagram):1
 ctx.save()
 if(handoff<1){
  ctx.fillStyle='#fff'
  ctx.fillRect(0,0,1920,1080)
  if(z.word==='intention')drawIntention(ctx)
  ctx.drawImage(inkLayer,0,0,1920,1080)
 }
 // Blend two opaque frames once. Fading both layers over white lightens
 // the stroke halfway through the handoff, even when they align exactly.
 if(handoff>0&&fade<1){
  ctx.globalAlpha=handoff
  ctx.drawImage(loopOnly,0,0)
 }
 if(fade>0){
  ctx.globalAlpha=fade
  ctx.drawImage(landing,0,0)
 }
 ctx.restore()
 return handoff
}
function draw(time,o,{ink,inkLayer,words,ratio,background}){
 const {view,textView,items,strokes,tilt}=frameAt(time,o)
 let warp=null
 if(tilt){
  const [x,y,zz]=z.end.frame,k=focal/zz,[cx,cy]=z.circle.center
  const origin=[960+(cx-x)*k,540+(cy-y)*k],lean={...tilt,scale:1}
  // The line leans with the camera and settles exactly onto the first loop
  // of Lines, easing from its width on the page to the width Lines draws.
  const flat=focal/view.frame[2],[fx,fy]=view.frame,point=tiltPoint(lean,origin),w=tilt.e
  warp={
   at:(path,d)=>{
    const p=path.at(d),q=point(960+(p.x-fx)*flat,540+(p.y-fy)*flat)
    if(!w)return q
    const r=z.onLines(d)
    return [q[0]+(r[0]-q[0])*w,q[1]+(r[1]-q[1])*w]
   },
   endRadius:z.endRadius,flat,
   across:flat+(linesWidth/z.thickness-flat)*w,held:w,key:tiltCSS(lean,1)}
 }
 ink(strokes,view,ratio,String(!!scene.tiles)+(warp?.key??''),warp)
 if(tilt){
  const handoff=reveal(background,inkLayer,tilt.e,time,o)
  if(z.word!=='intention')items[0].alpha=1-handoff
 }else{
  background.fillStyle='#fff'
  background.fillRect(0,0,1920,1080)
 }
 words.draw(items,[textView],ratio)
 return {view,opacity:tilt?0:1}
}
function paint(){
 if(!s)return
 const ratio=tiltView.offsetWidth/1920
 const {view,opacity}=draw(elapsed,s,{ink:drawInk,inkLayer:liveInk,words:type,ratio,background:backdropCtx})
 liveInk.style.opacity=opacity
 drawPaper(z,3,view,ratio)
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
function pickShot(next){
 shot=next
 configure('shot')
 save()
 const url=new URL(location.href)
 if(next==='tilt')url.searchParams.set('shot','perspective')
 else url.searchParams.delete('shot')
 history.replaceState(null,'',url)
 play(false,0)
 inkReady.then(()=>{if(shot===next)play(true,0)})
}
$('shotScribble').onclick=()=>pickShot('scribble')
$('shotTilt').onclick=()=>pickShot('tilt')
$('matchLines').onclick=()=>{
 linesLoop()
 matchLoop()
 configure()
 save()
 play(running,running?elapsed:s.total)
}
$('play').onclick=()=>play(!running,elapsed>=s.total?0:elapsed)
$('restart').onclick=()=>play(true,0)
$('seek').setAttribute('aria-label','Shot position')
$('seek').oninput=()=>play(false,s.total*$('seek').value/1000)
$('screen').onclick=()=>stage.requestFullscreen()
stage.onclick=()=>{if(document.fullscreenElement)play(!running,elapsed>=s.total?0:elapsed)}
document.addEventListener('keydown',e=>{
 if(e.target!==$('seek')&&e.target.closest('input,select,textarea'))return
 if(e.metaKey||e.altKey||e.ctrlKey)return
 if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
  e.preventDefault()
  play(false,Math.max(0,elapsed+(e.key==='ArrowRight'?1:-1)/60))
 }
 if(e.code==='Space'&&!e.target.closest('button')){
  e.preventDefault()
  if(!e.repeat)$('play').click()
 }
})
form.onsubmit=e=>e.preventDefault()
setDefault(storeKey,()=>({...read(),matched:loopSettings(linesLine)}))
form.onreset=()=>setTimeout(()=>{
 const saved=savedDefault(storeKey)
 try{saved?localStorage.setItem(storeKey,JSON.stringify(saved)):localStorage.removeItem(storeKey)}catch{}
 restore()
 configure()
 play(running,0)
},0)
form.oninput=({target})=>{
 if(!target.validity.valid||target.type==='number'&&!target.value)return
 const key=target.id.replace(/Value$/,'')
 if(target.type==='range')$(key+'Value').value=target.value
 if(target.id.endsWith('Value'))$(key).value=target.value
 configure(key)
 save()
 if(!running)paint()
}
for(const input of form.querySelectorAll('[type=number]')){
 input.onfocus=()=>input.select()
 input.onblur=()=>{input.value=s[input.id.replace(/Value$/,'')]}
 input.onkeydown=e=>{if(e.key==='Enter')input.blur()}
}
// Changes made in Zoom or Text morph in another tab show up here.
addEventListener('storage',e=>{
 if(e.key!==zoomKey&&e.key!==textStoreKey&&e.key!==linesKey)return
 if(e.key===linesKey||e.key===zoomKey){
  const before=JSON.stringify(loopSettings(linesLine))
  linesLoop()
  if(before!==JSON.stringify(loopSettings(linesLine)))matchLoop()
 }
 configure()
 paint()
})
$('copy').onclick=async()=>{
 try{
  await navigator.clipboard.writeText(JSON.stringify({animation:'Transition',...read()},null,2))
  $('copy').textContent='Copied'
 }catch{$('copy').textContent='Copy failed'}
 setTimeout(()=>$('copy').textContent='Copy params',1600)
}
// Zoom, then the Perspective version, then Lines, as one MP4. The camera
// settles while the pen moves on and the diagram fades in.
function tiltPart(fps){
 const o={...s,shot:'tilt',tiltEnd:0}
 const {host,ratio}=offscreenHost()
 const ink=inkCanvas(host,focal),words=lettering(host)
 words.prepare(z)
 const [inkLayer,typeLayer]=host.querySelectorAll('canvas')
 return {
  frames:Math.max(1,Math.round(transitionEnd(o)*fps)),
  draw(ctx,k){
   draw(k/fps,o,{ink,inkLayer,words,ratio,background:ctx})
   ctx.drawImage(typeLayer,0,0,1920,1080)
  },
  done:()=>host.remove()
 }
}
async function linesPart(fps){
 const {lines:saved,ink,cone:source,hold}=linesScene()
 const cone=slideCone(source)
 const lines=saved.map((l,i)=>i?l:{...l,first:true})
 const prepared=[]
 let next=0
 await Promise.all(Array.from({length:Math.min(lanes,lines.length)},async(_,lane)=>{
  while(next<lines.length){const i=next++;prepared[i]=await runInk({kind:'line',line:lines[i],ink,cone},lane)}
 }))
 const render=makeRenderer(new ImageData(1920,1080),prepared,false,cone,diagram(cone).base)
 const total=Math.max(...lines.map(l=>l.start+l.duration))+hold
 // The transition has already drawn the first part of the line.
 const offset=lineTime(Math.round(transitionEnd(s)*fps)/fps,s)
 const frames=Math.max(1,Math.round((total-offset)*fps))
 // The last frame shows every line finished, with its dot.
 return {frames,draw:(ctx,k)=>ctx.putImageData(render(lines,k===frames-1?total:offset+k/fps),0,0)}
}
let exports=0
$('exportVideo').onclick=async()=>{
 const button=$('exportVideo'),label=button.textContent,fps=+$('exportFps').value
 if(button.disabled)return
 button.disabled=true
 play(false)
 let stroke
 try{
  button.textContent='Preparing ink…'
  await inkReady
  await z.baking
  const shot={...z,geometryVersion:'export'+ ++exports,inkVersion:'export'+exports}
  shot.stroke=stroke=circleStroke(shot,await bakeCircle(shot))
  const lines=await linesPart(fps)
  const zoom=zoomPart(shot,time=>zoomFrame(time,shot),fps,shot.word==='intention'?drawIntention:null)
  const blob=await encodeVideo([zoom,tiltPart(fps),lines],
   {fps,progress:p=>{button.textContent='Exporting '+Math.round(p*100)+'%'}})
  download(blob,'zoom-transition-lines.mp4')
  button.textContent='Saved'
 }catch(e){
  button.textContent='Export failed'
  console.error(e)
 }finally{
  for(const tile of stroke?.tiles??[])tile.canvas?.close()
 }
 setTimeout(()=>{button.textContent=label;button.disabled=false},1800)
}
await document.fonts.load('500 36px Areal').catch(()=>{})
restore()
configure()
// The page shows once the circle's ink is ready, so it never pops in.
await inkReady
new ResizeObserver(paint).observe(stage)
play(!matchMedia('(prefers-reduced-motion: reduce)').matches,0)
