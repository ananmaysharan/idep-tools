const $=id=>document.getElementById(id)
export function download(blob,name){
 const a=document.createElement('a')
 a.href=URL.createObjectURL(blob)
 a.download=name
 a.click()
 setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
export function renderDownload(settings,name){
 const format=settings.format
 let worker
 const status=$('progress').querySelector('span')
 function stop(message=''){
  worker?.terminate()
  $('mp4').disabled=$('gif').disabled=false
  $('progress').hidden=true
  $('message').textContent=message
 }
 try{
  worker=new Worker('./export.js',{type:'module'})
  $('mp4').disabled=$('gif').disabled=true
  $('progress').hidden=false
  $('message').textContent=''
  status.textContent='Preparing ink…'
  $('cancel').onclick=()=>stop()
  worker.onerror=()=>stop('Export unavailable. Try opening the lab in Chrome.')
  worker.onmessage=({data})=>{
   if(data.error)return stop(data.error)
   if(data.blob){stop();download(data.blob,name+'.'+format)}
   else status.textContent='Rendering '+data.percent+'%'
  }
  worker.postMessage(settings)
 }catch(e){stop(e.message)}
}
