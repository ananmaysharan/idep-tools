import {defaults,textStoreKey,savedText,headingStyle,wordStyle} from './blocks.js'
import {savedDefault,setDefault,defaultButton} from './defaults.js'
import {TextMorph} from './vendor/torph.mjs'
import {mask} from './vendor/torph-mask.mjs'
import {roll} from './vendor/torph-roll.mjs'
import {blur} from './vendor/torph-blur.mjs'

// Torph uses the first matching hook, so compose the selected effects on
// a single whole-word animation with one timing curve.
function lineTransition(effects,amount){
 const masked=effects.has('mask'),rolling=effects.has('roll')
 const plugin=masked?mask():rolling?roll():blur({amount:amount+'px',rise:'0.444444em',stagger:0})
 const hooks=masked||!rolling?plugin.animate.text:plugin.kinds.face
 for(const action of ['enter','exit']){
  const run=hooks[action]
  hooks[action]=(box,ctx)=>run(box,{
   ...ctx,delta:{x:0,y:0},
   animate(element,frames,options){
    // Keep the exit shorter as the user changes the morph duration.
    if(!masked&&!rolling&&action==='exit'){
     options={...options,duration:options.duration*180/280}
    }
    if(masked||rolling){
     frames=frames.map((frame,i)=>{
      const progress=frame.offset??i/(frames.length-1)
      const away=action==='enter'?1-progress:progress
      const result={...frame}
      if(effects.has('blur'))result.filter=away?'blur('+amount*away+'px)':'none'
      if(masked&&rolling){
       const angle=(action==='enter'?-90:90)*away
       result.transform=frame.transform+' perspective(12em) rotateX('+angle+'deg)'
       result.transformOrigin='50% 50%'
      }
      return result
     })
    }
    return ctx.animate(element,frames,options)
   }
  })
 }
 if(rolling&&!masked)return plugin
 return {...plugin,letters:false,whole:(value,{id})=>value?[{id:id(),string:value}]:[]}
}

const $=id=>document.getElementById(id)
const composition=$('composition')
// The blocks' type is shared with Zoom, which draws the same blocks.
composition.style.setProperty('--heading-weight',headingStyle.weight)
composition.style.setProperty('--word-weight',wordStyle.weight)
composition.style.setProperty('--word-color',wordStyle.color)
composition.style.setProperty('--word-scale',wordStyle.scale+'em')
const pills=[...$('effects').querySelectorAll('button')]
const defaultEffects=()=>new Set(['blur'])
let effects=defaultEffects()
for(const pill of pills)pill.onclick=()=>{
 const key=pill.dataset.effect
 if(effects.has(key))effects.delete(key)
 else effects.add(key)
 redraw()
 save()
 if(playing)advance()
}
const fields=['fontSize','leading','tracking','hold','morph','blurPx']
const fresh=()=>defaults.map(([heading,...words])=>({heading,words}))
let data=fresh(),selected=0,playing=!matchMedia('(prefers-reduced-motion: reduce)').matches
let timer,copyTimer,due=0,speed=1,cycle=0
function syncSpeed(){
 const slider=$('speed')
 speed=+slider.value
 if(document.activeElement!==$('speedValue'))$('speedValue').value=speed
 slider.style.setProperty('--p',100*(speed-slider.min)/(slider.max-slider.min)+'%')
}
function setRate(){
 for(const animation of composition.getAnimations({subtree:true})){
  animation.updatePlaybackRate(speed)
 }
}
$('speed').oninput=()=>{
 // Preserve the portion of the current word's time that remains.
 const remaining=Math.max(0,due-performance.now())*speed
 syncSpeed()
 setRate()
 if(playing)schedule(remaining)
 save()
}
$('speedValue').oninput=()=>{
 const field=$('speedValue')
 if(field.value&&field.validity.valid){
  $('speed').value=field.value
  $('speed').oninput()
 }
}
$('speedValue').onblur=()=>{$('speedValue').value=speed}
$('speedValue').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();e.target.blur()}}
document.querySelector('h1 a[href="?mode=text"]').setAttribute('aria-current','page')
$('modeTitle').textContent='Text'
const blocks=defaults.map((_,i)=>{
 const root=document.createElement('div')
 root.className='wordBlock'
 root.tabIndex=0
 root.setAttribute('role','button')
 root.innerHTML='<strong></strong><span class="rotator"></span>'
 root.onclick=()=>select(i)
 root.onkeydown=e=>{
  if(e.key==='Enter'||e.key===' '){e.preventDefault();select(i)}
 }
 composition.append(root)
 $('block').add(new Option(data[i].heading,i))
 return {root,title:root.firstChild,element:root.lastChild,index:0}
})
function select(i){
 selected=i
 $('block').value=String(i)
 $('heading').value=data[i].heading
 $('words').value=data[i].words.join('\n')
 blocks.forEach((b,j)=>{
  b.root.classList.toggle('selected',j===i)
  b.root.setAttribute('aria-pressed',String(j===i))
 })
}
function title(i){
 const name=data[i].heading
 blocks[i].title.textContent=name
 blocks[i].root.setAttribute('aria-label','Edit '+name)
 $('block').options[i].text=name||'Block '+(i+1)
}
function mount(i){
 const b=blocks[i]
 b.morph?.destroy()
 b.element.replaceChildren()
 title(i)
 b.morph=new TextMorph({element:b.element,disabled:!effects.size,
  plugins:effects.size?[lineTransition(new Set(effects),+$('blurPx').value)]:[],
  duration:+$('morph').value*1000/(effects.has('mask')?1.25:1),ease:'cubic-bezier(.23,1,.32,1)',
  willChange:true,respectReducedMotion:false})
 b.morph.update(data[i].words[b.index]||'')
}
function schedule(remaining=1000*(+$('hold').value + +$('morph').value)){
 clearTimeout(timer)
 $('pause').textContent=playing?'Pause':'Play'
 if(!playing)return
 due=performance.now()+remaining/speed
 timer=setTimeout(advance,remaining/speed)
}
function advance(){
  blocks.forEach((b,i)=>{
   const list=data[i].words
   if(list.length<2||b.root.offsetWidth===0)return
   b.index=(b.index+1)%list.length
   b.morph.update(list[b.index])
  })
  setRate()
  schedule()
}
function redraw(restart=false){
 const remaining=restart||!cycle?1:Math.max(0,(due-performance.now())*speed/cycle)
 cycle=1000*(+$('hold').value + +$('morph').value)
 syncSpeed()
 for(const pill of pills){
  const active=effects.has(pill.dataset.effect)
  pill.setAttribute('aria-pressed',String(active))
  pill.setAttribute('aria-label',pill.textContent)
  pill.title=(active?'Remove ':'Add ')+pill.textContent
 }
 $('blurRow').hidden=!effects.has('blur')
 composition.style.setProperty('--size',$('fontSize').value)
 composition.style.setProperty('--leading',+$('leading').value/100)
 composition.style.setProperty('--tracking',+$('tracking').value/100+'em')
 blocks.forEach((b,i)=>{if(restart)b.index=0;mount(i)})
 schedule(remaining*cycle)
}
$('block').onchange=()=>select(+$('block').value)
$('heading').oninput=()=>{data[selected].heading=$('heading').value;title(selected);save()}
$('words').oninput=()=>{
 data[selected].words=$('words').value.split(/\r?\n/).map(s=>s.trim()).filter(Boolean)
 blocks[selected].index=0
 mount(selected)
 save()
}
for(const id of fields){
 const input=$(id)
 input.required=true
 let last=input.value
 input.onfocus=()=>{last=input.value}
 input.oninput=()=>{
  if(!input.validity.valid)return
  last=input.value
  redraw()
  save()
 }
 input.onblur=()=>{if(!input.validity.valid)input.value=last}
 input.onkeydown=e=>{if(e.key==='Enter')input.blur()}
}
$('pause').onclick=()=>{playing=!playing;schedule()}
$('restartText').onclick=()=>{playing=true;redraw(true)}
$('solo').onclick=()=>{
 const solo=composition.classList.toggle('isolated')
 $('solo').setAttribute('aria-pressed',String(solo))
 $('solo').textContent=solo?'Show all':'Solo block'
 redraw()
}
$('controls').onsubmit=e=>e.preventDefault()
$('controls').onreset=()=>setTimeout(()=>{
 const saved=savedDefault(textStoreKey)
 try{saved?localStorage.setItem(textStoreKey,JSON.stringify(saved)):localStorage.removeItem(textStoreKey)}catch{}
 effects=defaultEffects();data=fresh()
 restore();syncSpeed();select(0);redraw(true)
},0)
setDefault(textStoreKey,()=>JSON.parse(params()))
// Keep everything across reloads; the Zoom shot reads the blocks too.
function save(){
 try{localStorage.setItem(textStoreKey,params())}catch{}
}
function restore(){
 const p=savedText()
 if(!p)return
 if(Array.isArray(p.blocks)&&p.blocks.length===blocks.length&&p.blocks.every(b=>typeof b?.heading==='string'&&Array.isArray(b.words)))
  data=p.blocks.map(({heading,words})=>({heading,words:words.filter(w=>typeof w==='string')}))
 if(Array.isArray(p.effects))effects=new Set(p.effects.filter(key=>pills.some(b=>b.dataset.effect===key)))
 for(const id of fields)if(Number.isFinite(p[id]))$(id).value=p[id]
 if(Number.isFinite(p.speed))$('speed').value=p.speed
}
function params(){
 return JSON.stringify({animation:'Text morph',effects:[...effects],speed,blocks:data,...Object.fromEntries(fields.map(k=>[k,+$(k).value]))},null,2)
}
$('copy').onclick=async()=>{
 try{await navigator.clipboard.writeText(params());$('copy').textContent='Copied'}
 catch{$('copy').textContent='Copy failed'}
 clearTimeout(copyTimer)
 copyTimer=setTimeout(()=>$('copy').textContent='Copy params',1600)
}
const dialog=document.querySelector('dialog')
$('edit').onclick=()=>{
 $('json').value=params()
 $('jsonError').textContent=''
 dialog.showModal()
 $('json').select()
}
$('close').onclick=()=>dialog.close()
$('apply').onclick=()=>{
 try{
  const p=JSON.parse($('json').value)
  const chosen=p.effects??String(p.transition??'mask').split('-')
  p.blurPx??=2
  p.speed??=1
  const rate=$('speedValue').cloneNode()
  rate.value=p.speed
  if(!Number.isFinite(p.speed)||!rate.checkValidity())throw Error('Use 0.25–4× in steps of 0.05.')
  if(!Array.isArray(chosen)||chosen.some(key=>!pills.some(b=>b.dataset.effect===key)))throw Error('Use mask, blur or roll.')
  const next=p.blocks||data.map((d,i)=>i===selected?p:d)
  if(p.animation!=='Text morph'||!Array.isArray(next)||next.length!==blocks.length||
   next.some(b=>typeof b.heading!=='string'||b.heading.length>80||!Array.isArray(b.words)||
    b.words.some(w=>typeof w!=='string')||b.words.join('\n').length>360))throw Error('Enter five blocks with headings and words.')
  for(const id of fields){
   const input=$(id).cloneNode()
   input.value=p[id]
   if(!Number.isFinite(p[id])||!input.checkValidity())throw Error('Check '+id+'.')
  }
  $('speed').value=p.speed
  effects=new Set(chosen)
  fields.forEach(k=>$(k).value=p[k])
  data=next.map(({heading,words})=>({heading,words}))
  select(selected)
  redraw(true)
  save()
  dialog.close()
 }catch(e){$('jsonError').textContent=e.message}
}
restore()
syncSpeed()
select(0)
await document.fonts.load('400 36px Areal').catch(()=>{})
redraw(true)
