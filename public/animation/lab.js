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
let slide=null,info=null,revision=0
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
 const s=settings={frame:slide}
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
 const transparent=format==='gif'&&settings.transparent
 worker.postMessage({...settings,format,transparent,frame:transparent?null:slide})
}
buttons.forEach(b=>b.onclick=()=>exportLoop(b.dataset.format))

function setSlide(bitmap,metadata){
 slide?.close()
 slide=bitmap
 info=metadata
 $('filename').textContent=info?info.name+' · '+info.width+' × '+info.height:'Drop a frame here or paste a PNG'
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
  const scale=Math.min(1920/width,1080/height)
  const w=width*scale,h=height*scale
  const canvas=new OffscreenCanvas(1920,1080)
  const context=canvas.getContext('2d')
  context.imageSmoothingQuality='high'
  context.drawImage(image,(1920-w)/2,(1080-h)/2,w,h)
  setSlide(canvas.transferToImageBitmap(),{name:file.name,width,height})
 }catch{
  if(id===revision)$('fileError').textContent='Choose a valid PNG exported from your slide.'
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
$('copy').onclick=async()=>{
 const s=settings
 const params={
  animation:'Side to side',canvas:{width:1920,height:1080},frame:info,
  easing:$('ease').selectedOptions[0].text,durationSeconds:s.duration,
  travelPercent:s.travel,diameterPx:s.size,ballColor:s.ball,backgroundColor:s.bg,
  transparentGif:s.transparent,mp4Fps:60,gifFps:25
 }
 try{
  await navigator.clipboard.writeText(JSON.stringify(params,null,2))
  $('copy').textContent='Copied'
 }catch{
  $('copy').textContent='Copy failed'
 }
 clearTimeout(copyTimer)
 copyTimer=setTimeout(()=>{$('copy').textContent='Copy params'},1800)
}
