let singles=false,canFit=false
const tray=$('#tray')
const stampSeed=crypto.getRandomValues(new Uint32Array(1))[0]
const stamps=new Map()
let renderVersion=0
function stampKey(color,i){
 return [color,i,...['size','grain','shadow','direction','variation'].map(id=>$('#'+id).value)].join('|')
}
function prepare(color,i){
 const key=stampKey(color,i)
 if(stamps.has(key))return stamps.get(key)
 const c=document.createElement('canvas')
 const size=draw(c,2,true,{color,seed:stampSeed+i}).next().value.size
 const src=c.toDataURL()
 const entry={key,color,size,src}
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
   const {key,size,hash,src}=prepare(color,i)
   post({type:'place',sticker:{key,color,size,alpha:+$('#alpha').value/100,hash,png:hash?undefined:src.split(',')[1]}})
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
function setMode(single){
 if(busy)return
 closeEditor()
 singles=single
 document.body.classList.toggle('singles',single)
 $('#singleMode').setAttribute('aria-pressed',String(single))
 $('#patternMode').setAttribute('aria-pressed',String(!single))
 run.hidden=single
 $('#fit').hidden=single||!canFit
 statusLine.textContent=single?'Click a sticker to insert it.':''
 update()
}
$('#singleMode').onclick=()=>setMode(true)
$('#patternMode').onclick=()=>setMode(false)
