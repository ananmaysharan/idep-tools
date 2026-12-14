// The Dots scene is the resolved state of all upstream tabs. Keep the
// editable parameters only. Long cone derives its tip and opening at render.
export function sequenceSettings(scene,longCone,dots){
 const {outline:cone,lineZoom,...lines}=scene
 const {tip,opening,...shape}=longCone
 return {version:1,lines,cone,lineZoom,longCone:shape,dots}
}

// A preset link gets its own editable copy. Never seed or reset the
// browser's regular sequence when someone follows a shared link.
export const usingPreset=new URLSearchParams(globalThis.location?.search).get('preset')==='neha'
export const keys={
 lines:'idep.lineLab.v1',cone:'idep.coneLab.v1',lineZoom:'idep.lineZoom.v1',
 longCone:'idep.longCone.v1',dots:'idep.dotFlights.v1'
}
if(usingPreset)for(const name in keys)keys[name]+='.preset.neha'

export function seedPreset(data,storage,restore=false){
 if(!usingPreset||data.version!==1||Object.keys(keys).some(k=>!data[k]))throw Error('Invalid sequence')
 const {length,opening}=data.lines.cone
 for(const [name,key] of Object.entries(keys)){
  if(!restore&&storage.getItem(key)!==null)continue
  const value=name==='cone'?{settings:data.cone,length,opening}:data[name]
  storage.setItem(key,JSON.stringify(value))
 }
}

export async function openPreset(){
 const bar=document.createElement('div')
 bar.className='row preset'
 bar.innerHTML=`<span>Neha’s sequence · Editable copy</span><button type="button">Restore preset</button><a>Exit</a>`
 bar.querySelector('a').href=location.pathname+'?mode='+new URLSearchParams(location.search).get('mode')
 document.querySelector('.title').after(bar)
 const button=bar.querySelector('button')
 button.disabled=true
 try{
  const response=await fetch('./presets/neha.json',{cache:'no-cache'})
  if(!response.ok)throw Error('Preset unavailable')
  const data=await response.json()
  seedPreset(data,localStorage)
  button.disabled=false
  button.onclick=()=>{
   if(!confirm('Replace your edits to all five tabs in this copy with Neha’s saved settings?'))return
   seedPreset(data,localStorage,true)
   location.reload()
  }
 }catch(error){
  bar.querySelector('span').textContent='Could not open the preset. Check the file and browser storage.'
  throw error
 }
}
