import {retime} from './playback.js'
import {savedDefault,setDefault} from './defaults.js'
import {draw,ease,quartCSS,timing} from './motion.js'
const $=id=>document.getElementById(id)
const form=document.querySelector('form'),ctx=document.querySelector('canvas').getContext('2d')
document.querySelector('h1 a').setAttribute('aria-current','page')
const palette=['#29BEFF','#2D5737','#B5C327','#D1000F','#F098B1','#FEFC00','#FF6B0B']
for(const color of palette){
 const button=document.createElement('button')
 button.type='button'
 button.style.background=color
 button.setAttribute('aria-label','Ball color '+color)
 button.onclick=()=>{$('ball').value=color;update()}
 $('palette').append(button)
}
let slide=null,info=null,revision=0
let settings,phase=0,start=performance.now(),playing=false,frame
function fill(input){
 input.style.setProperty('--p',100*(input.value-input.min)/(input.max-input.min)+'%')
}
function paint(){
 ctx.save()
 draw(ctx,settings,phase)
 ctx.restore()
 $('seek').value=phase*1000
 fill($('seek'))
 $('time').value=(phase*settings.total).toFixed(2)
}
function tick(now){
 phase=Math.max(0,(now-start)/(settings.total*1000))%1
 paint()
 frame=requestAnimationFrame(tick)
}
function playback(run){
 cancelAnimationFrame(frame)
 playing=run
 $('play').setAttribute('aria-label',run?'Pause':'Play')
 $('play').querySelector('path').setAttribute('d',run?'M5 3h3v14H5zm7 0h3v14h-3z':'M4 2L18 10 4 18Z')
 start=performance.now()-phase*settings.total*1000
 paint()
 if(run)frame=requestAnimationFrame(tick)
}
function update(changed){
 const previous=settings
 const s=settings={frame:slide}
 for(const key of ['width','height','mp4Fps','gifFps','ramp'])s[key]=+$(key).value
 const scale=$('mp4Scale')
 for(const option of scale.options){
  const factor=Number(option.value)
  option.textContent=factor+'× · '+s.width*factor+' × '+s.height*factor
  option.disabled=Math.max(s.width,s.height)*factor>3840||s.width*s.height*factor**2>3840*2160
 }
 if(scale.selectedOptions[0].disabled)scale.value='1'
 s.mp4Scale=+scale.value
 $('size').max=$('sizeValue').max=Math.min(s.width,s.height)
 for(const key of ['travel','size','initial','middle','finish']){
  const input=$(key)
  s[key]=+input.value
  if(document.activeElement!==$(key+'Value'))$(key+'Value').value=input.value
  fill(input)
 }
 for(const key of ['ball','bg']){
  s[key]=$(key).value.toUpperCase()
  if(document.activeElement!==$(key+'Hex'))$(key+'Hex').value=s[key]
 }
 s.ease=$('ease').value
 $('ease').title=s.ease==='quart'?quartCSS:''
 s.transparent=$('transparent').checked
 s.trail=$('trail').checked
 s.timing=timing(s)
 s.total=s.timing.total
 if(previous&&['initial','middle','ramp','finish'].includes(changed)){
  const time=phase*previous.total
  const spans=shot=>[shot.timing.slow,shot.ramp,shot.timing.hold]
  const next=retime(time,spans(previous),spans(s))
  start+=(time-next)*1000
  phase=next/s.total
 }
 if(ctx.canvas.width!==s.width)ctx.canvas.width=s.width
 if(ctx.canvas.height!==s.height)ctx.canvas.height=s.height
 ctx.canvas.style.setProperty("--ratio",s.width/s.height)
 $('end').value=s.total.toFixed(2)
 Array.from($('palette').children).forEach((b,i)=>b.setAttribute('aria-pressed',palette[i]===s.ball))
 if(previous?.ball!==s.ball||previous.ease!==s.ease)$('spacing').innerHTML=Array.from({length:19},(_,i)=>
  '<circle cx="'+(7+276*ease(i/18,s.ease))+'" cy="14" r="5" fill="'+s.ball+'" fill-opacity=".72" stroke="#0001"/>').join('')
 if(!playing)paint()
 else if(!changed)start=performance.now()-phase*s.total*1000
}
$('play').onclick=()=>playback(!playing)
$('restart').onclick=()=>{phase=0;playback(true)}
$('seek').oninput=()=>{phase=$('seek').value/1000;playback(false)}
const typed=document.querySelectorAll('input[type=number],input[type=text]')
for(const field of typed){
 field.required=true
 field.onfocus=()=>field.select()
 field.onkeydown=e=>{
  if(e.key==='Enter'){e.preventDefault();field.blur()}
 }
 field.onblur=()=>{
  const key=field.id
  if(key==='width'||key==='height'){
   if(!field.validity.valid)field.value=settings[key]
   ctx.canvas.style.aspectRatio=''
   update()
  }
  if(key.endsWith('Hex'))field.value=settings[key.slice(0,-3)]
  else if(key.endsWith('Value'))field.value=settings[key.slice(0,-5)]
  else field.value=settings[key]
 }
}
document.addEventListener('input',({target:t})=>{
 if(t.form!==form||!t.validity.valid)return
 if(t.id==='width'||t.id==='height'){
  // Reserve the new preview size before blur so the next click stays on target.
  ctx.canvas.style.setProperty('--ratio',$('width').value/$('height').value)
  ctx.canvas.style.aspectRatio=$('width').value+'/'+$('height').value
  return
 }
 if(t.id.endsWith('Hex'))$(t.id.slice(0,-3)).value='#'+t.value.replace('#','')
 if(t.id.endsWith('Value'))$(t.id.slice(0,-5)).value=t.value
 update(t.id.replace(/Value$/,''))
})
form.onsubmit=e=>e.preventDefault()
const defaultKey='idep.side-to-side.v1'
form.querySelector('[type=reset]').onclick=e=>{
 e.preventDefault()
 form.reset()
 revision++
 phase=0
 setSlide(null,null)
 const saved=savedDefault(defaultKey)
 if(saved)try{applyParams(saved)}catch{}
}
setDefault(defaultKey,()=>({...parameters(),frame:null}))
update()
playback(!matchMedia('(prefers-reduced-motion: reduce)').matches)

const buttons=document.querySelectorAll('[data-format]')
const status=$('progress').querySelector('span')
const historyKey='idep.side-to-side.exports.v1'
function readHistory(){
 try{
  const records=JSON.parse(localStorage.getItem(historyKey)||'[]')
  if(Array.isArray(records))return records
 }catch{}
 return []
}
function showCount(){
 const count=readHistory().length
 $('history').disabled=!count
 $('history').textContent=count?'History ('+count+')':'History'
}
function saveExport(format){
 const records=readHistory()
 records.unshift({time:Date.now(),format,params:parameters()})
 try{
  localStorage.setItem(historyKey,JSON.stringify(records))
  $('saveWarning').textContent=''
  showCount()
 }catch{
  $('saveWarning').textContent='Settings weren’t saved. Use Copy params.'
 }
}
showCount()
window.addEventListener('storage',showCount)
function exportLoop(format){
 saveExport(format)
 const worker=new Worker(new URL('./export.js',import.meta.url),{type:'module'})
 const name=format.toUpperCase()
 const filename=format==='mp4'&&settings.mp4Scale===2?'side-to-side-2x.mp4':'side-to-side.'+format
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
   a.download=filename
   a.click()
   setTimeout(()=>URL.revokeObjectURL(a.href),60000)
   finish()
  }else status.textContent='Rendering '+name+' · '+data.percent+'%'
 }
 const transparent=format==='gif'&&settings.transparent
 worker.postMessage({...settings,format,transparent,frame:transparent?null:slide})
}
buttons.forEach(b=>b.onclick=()=>exportLoop(b.dataset.format))

function setSlide(bitmap,metadata){
 slide?.close()
 slide=bitmap
 info=metadata
 $('filename').textContent=info?info.name+' · '+info.width+' × '+info.height:'Drop or paste a PNG'
 $('filename').title=info?.name||''
 $('choose').textContent=info?'Replace PNG':'Add PNG'
 $('remove').hidden=!info
 $('fileError').textContent=''
 update()
}
async function loadSlide(file){
 const id=++revision
 let image
 try{
  const header=new DataView(await file.slice(0,24).arrayBuffer())
  if(header.getUint32(0)!==0x89504e47||header.getUint32(4)!==0x0d0a1a0a)throw Error()
  if(header.getUint32(16)*header.getUint32(20)>64000000){
   if(id===revision)$('fileError').textContent='Choose a PNG under 64 megapixels.'
   return
  }
  image=await createImageBitmap(file)
  if(id!==revision)return
  const {width,height}=image
  setSlide(image,{name:file.name,width,height})
  image=null
 }catch{
  if(id===revision)$('fileError').textContent='Choose a valid PNG.'
 }finally{image?.close()}
}
$('choose').onclick=()=>$('file').click()
$('file').onchange=e=>{
 const file=e.target.files[0]
 if(file)loadSlide(file)
 e.target.value=''
}
$('remove').onclick=()=>{revision++;setSlide(null,null)}
window.addEventListener('dragover',e=>{
 e.preventDefault()
 document.body.classList.add('dragover')
})
window.addEventListener('dragleave',e=>{
 if(!e.relatedTarget)document.body.classList.remove('dragover')
})
window.addEventListener('drop',e=>{
 e.preventDefault()
 document.body.classList.remove('dragover')
 const files=e.dataTransfer.files
 if(files.length===1)loadSlide(files[0])
 else $('fileError').textContent='Drop one PNG at a time.'
})
window.addEventListener('paste',e=>{
 const file=e.clipboardData.files[0]
 if(file){e.preventDefault();loadSlide(file)}
})

let copyTimer
function loopParams(k){
 const easing=k.ease==='quart'?quartCSS:Array.from($('ease').options).find(o=>o.value===k.ease).text
 return {easing,travelPercent:k.travel,diameterPx:k.size,
  ballColor:k.ball,backgroundColor:k.bg}
}
function parameters(){
 const s=settings
 return {
  animation:'Side to side',canvas:{width:s.width,height:s.height},frame:info,
  ...loopParams(s),startSpeed:s.initial,middleSpeed:s.middle,finishSpeed:s.finish,
  rampSeconds:s.ramp,trail:s.trail,
  transparentGif:s.transparent,mp4Fps:s.mp4Fps,gifFps:s.gifFps,
  ...(s.mp4Scale===2?{mp4Scale:2}:{})
 }
}
$('copy').onclick=async()=>{
 try{
  await navigator.clipboard.writeText(JSON.stringify(parameters(),null,2))
  $('copy').textContent='Copied'
 }catch{
  $('copy').textContent='Copy failed'
 }
 clearTimeout(copyTimer)
 copyTimer=setTimeout(()=>{$('copy').textContent='Copy params'},1800)
}

const dialog=document.querySelector('dialog')
function openParams(params,saved=false){
 $('savedLabel').hidden=!saved
 $('json').value=JSON.stringify(params,null,2)
 $('jsonError').textContent=''
 dialog.showModal()
 $('json').select()
}
$('edit').onclick=()=>openParams(parameters())
$('history').onclick=()=>{
 const records=readHistory()
 if(!records.length){showCount();return}
 $('saved').replaceChildren(...records.map(({time,format,params:p},i)=>{
  const scale=format==='mp4'?(p.mp4Scale??1):1
  const name=[format.toUpperCase(),new Date(time).toLocaleString(),p.ballColor,p.canvas.width*scale+' × '+p.canvas.height*scale,p.frame?.name]
  return new Option(name.filter(Boolean).join(' · '),i)
 }))
 $('saved').onchange=()=>{
  $('json').value=JSON.stringify(records[$('saved').selectedIndex].params,null,2)
  $('jsonError').textContent=''
 }
 openParams(records[0].params,true)
 $('saved').focus()
}
$('close').onclick=()=>dialog.close()
$('apply').onclick=()=>{
 try{
  applyParams(JSON.parse($('json').value))
  dialog.close()
 }catch(e){$('jsonError').textContent=e.message}
}
function applyParams(p){
  if(p?.animation!=='Side to side')throw Error('Use settings from Side to side.')
  if(p.frame!==null&&(!info||!p.frame||['name','width','height'].some(k=>p.frame[k]!==info[k])))
   throw Error('Load the matching PNG first or set frame to null.')
  if(typeof p.transparentGif!=='boolean')throw Error('Set transparentGif to true or false.')
  if(p.trail!==undefined&&typeof p.trail!=='boolean')throw Error('Set trail to true or false.')
  const fields={width:p.canvas?.width,height:p.canvas?.height,mp4Fps:p.mp4Fps,gifFps:p.gifFps}
  Object.assign(fields,{ramp:p.rampSeconds??3,
   initial:p.startSpeed??Math.round(40/(p.durationSeconds??2))/10,
   middle:p.middleSpeed??4,finish:p.finishSpeed??4*(p.fastCyclesPerSecond??2.5)})
  validateNumbers(fields,fields)
  const next=parseLoop(p,fields)
  if(![1,2].includes(p.mp4Scale??1))throw Error('Choose 1× or 2× for MP4 size.')
  $('mp4Scale').value=p.mp4Scale??1
  $('size').max=Math.min(fields.width,fields.height)
  for(const key of ['travel','size','ease','ball','bg'])$(key).value=next[key]
  $('trail').checked=p.trail??false
  for(const [key,value] of Object.entries(fields))$(key).value=value
  phase=0
  $('transparent').checked=p.transparentGif
  revision++
  if(!p.frame)setSlide(null,null)
  else update()
}

function validateNumbers(values,canvas){
 for(const [key,value] of Object.entries(values)){
  const input=$(key)
  const max=key==='size'?Math.min(canvas.width,canvas.height):+input.max
  const steps=(value-input.min)/(+input.step||1)
  if(!Number.isFinite(value)||value<+input.min||value>max||Math.abs(steps-Math.round(steps))>1e-7)
   throw Error('Use '+input.min+' to '+max+' for '+key+' in steps of '+(input.step||1)+'.')
 }
}
function parseLoop(p,canvas){
  const name=String(p.easing).trim().toLowerCase()
  const quart=name.replaceAll(/\s/g,'')===quartCSS.replaceAll(' ','')
  const easing=Array.from($('ease').options).find(o=>quart?o.value==='quart':o.text.toLowerCase()===name)
  if(!easing)throw Error('Use Ease in-out, Ease in-out quart, Smoothstep, or Linear.')
 const values={travel:p.travelPercent,size:p.diameterPx}
 validateNumbers(values,canvas)
 function color(v){
  if(typeof v!=='string'||!/^#?[a-f0-9]{6}$/i.test(v))throw Error('Use six-digit hex colors.')
  return '#'+v.replace('#','').toUpperCase()
 }
 return {...values,ease:easing.value,ball:color(p.ballColor),bg:color(p.backgroundColor)}
}
