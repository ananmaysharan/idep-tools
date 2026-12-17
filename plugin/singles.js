let singles=false,cutouts=false,canFit=false
const tray=$('#tray')
const stampSeed=crypto.getRandomValues(new Uint32Array(1))[0]
const stamps=new Map()
let renderVersion=0
function stampKey(color,i){
 return [color,i,...['grain','shadow','direction','variation'].map(id=>$('#'+id).value)].join('|')
}
function prepare(color,i){
 const key=stampKey(color,i)
 if(stamps.has(key))return stamps.get(key)
 const c=document.createElement('canvas')
 const seed=(stampSeed+i)>>>0
 const finish={...finishSettings(86),color,seed,lightSeed:(seed^1741)>>>0}
 // One small thumbnail per color, independent of the requested print size.
 draw(c,2,true,finish).next()
 const entry={key,finish,src:c.toDataURL(),hashes:new Map()}
 stamps.set(key,entry)
 return entry
}
function renderTray(){
 const version=++renderVersion
 const keys=new Set(colors.map(stampKey))
 for(const key of stamps.keys())if(!keys.has(key))stamps.delete(key)
 const pending=[]
 const cards=colors.map((color,i)=>{
  const key=stampKey(color,i)
  const card=tray.children[i]||document.createElement('button')
  card.className='stamp'
  card.title=color
  card.setAttribute('aria-label','Place '+color)
  const image=card.firstChild||document.createElement('img')
  image.draggable=false
  image.alt=''
  image.style.opacity=$('#alpha').value/100
  if(!card.firstChild)card.append(image)
  if(image.dataset.key!==key){
   if(card.dataset.color!==color)image.removeAttribute('src')
   card.dataset.color=color
   pending.push(()=>{
    image.src=prepare(color,i).src
    image.dataset.key=key
   })
  }
  card.onclick=()=>{
   if(busy||!singles||colors[i]!==color)return
   const {key,finish,hashes}=prepare(color,i)
   const diameter=+$('#size').value
   const sticker={key,finish,diameter,alpha:+$('#alpha').value/100,hash:hashes.get(diameter)}
   if(sticker.hash){lock(true);post({type:'place',sticker})}
   else renderSticker(finish,diameter,png=>post({type:'place',sticker:{...sticker,png}}))
  }
  return card
 })
 if(cards.length!==tray.children.length)tray.replaceChildren(...cards)
 function next(){
  if(!singles||version!==renderVersion||!pending.length)return
  pending.shift()()
  if(pending.length)setTimeout(next,0)
 }
 next()
}
let selection=null,patternSize=86,singleSize=86
const diameterField=$('#diameter')
function selectSticker(info){
 selection=info
 $('#selection').hidden=!info
 $('#legacy').hidden=!info||!!info.finish
 if(!info)return
 $('#selection').style.setProperty('--selected',info.color)
 diameterField.value=info.diameter
 $('#double').disabled=info.diameter*2>+diameterField.max
}
async function renderSticker(finish,diameter,send){
 lock(true)
 statusLine.textContent='Rendering sticker…'
 try{
  const side=diameter*(finish.base+20)/finish.base
  const pixels=Math.min(4096,Math.ceil(2*Math.max(side,finish.base+20)))
  const drawing=draw(tile,pixels/side,true,finish,diameter)
  while(drawing.next().value===null)await new Promise(resolve=>setTimeout(resolve,0))
  const blob=await new Promise(resolve=>tile.toBlob(resolve,'image/png'))
  if(!blob)throw Error()
  send(new Uint8Array(await blob.arrayBuffer()))
 }catch{
  fail('Could not render this sticker. Try a smaller diameter.')
 }finally{
  tile.width=tile.height=1
 }
}
function resize(diameter){
 if(busy||!selection)return
 const {id,hash,color}=selection
 const seed=crypto.getRandomValues(new Uint32Array(1))[0]
 const finish=selection.finish||{
  ...finishSettings(Math.max(40,Math.min(250,selection.diameter))),
  color,seed,lightSeed:(seed^1741)>>>0
 }
 renderSticker(finish,diameter,png=>post({type:'resize',id,hash,diameter,finish,png}))
}
$('#selection').onsubmit=e=>{e.preventDefault();resize(+diameterField.value)}
$('#double').onclick=()=>resize(selection.diameter*2)
diameterField.onfocus=()=>diameterField.select()
function syncFrameColor(){
 const picker=$('#framePicker'),hex=$('#frameHex')
 hex.value=picker.value.toUpperCase()
 $('#stock .chip').style.background=picker.value
}
$('#framePicker').oninput=syncFrameColor
$('#frameHex').oninput=e=>{
 if(!e.target.validity.valid)return
 const color='#'+e.target.value.replace(/^#/,'')
 $('#framePicker').value=color
 $('#stock .chip').style.background=color
}
$('#frameHex').onfocus=e=>e.target.select()
$('#frameHex').onblur=e=>{if(e.target.validity.valid)syncFrameColor()}
$('#frameHex').onkeydown=e=>{if(e.key==='Enter')e.target.blur()}
$('#download').onclick=()=>outputCutouts(true)
syncFrameColor()

function setMode(mode){
 const single=mode==='single'
 if(busy||$('#'+mode+'Mode').getAttribute('aria-pressed')==='true')return
 if(single!==singles){
  const slider=$('#size')
  if(single)patternSize=slider.value
  else singleSize=slider.value
  slider.max=slider.parentNode.querySelector('input').max=single?1920:250
  slider.value=single?singleSize:patternSize
 }
 closeEditor()
 singles=single
 cutouts=mode==='cutout'
 document.body.classList.toggle('singles',single)
 document.body.classList.toggle('cutouts',cutouts)
 for(const button of document.querySelectorAll('.modes button'))
  button.setAttribute('aria-pressed',String(button.id===mode+'Mode'))
 $('#layout h2').textContent=cutouts?'Holes':'Stickers'
 $('#shadows h2').textContent=cutouts?'Inner shadow':'Shadow'
 $('label[for=grain]').textContent=cutouts?'Edge grain':'Grain'
 canvas.setAttribute('aria-label',cutouts?'Cutout preview':'Sticker preview')
 run.hidden=single
 run.textContent=cutouts?'Insert cutouts':'Insert stickers'
 $('#fit').hidden=single||cutouts||!canFit
 statusLine.textContent=single?'Click a sticker to insert it.':''
 update()
}
for(const mode of ['pattern','single','cutout'])$('#'+mode+'Mode').onclick=()=>setMode(mode)
