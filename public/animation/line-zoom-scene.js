import {keys} from './sequence-settings.js'
import {zoomDefaults} from './line-zoom-render.js'

export const zoomKey=keys.lineZoom
const framingFields=[['zoom','Zoom out',1,8,.05,'×'],['panX','Pan X',-960,960,1,'px'],['panY','Pan Y',-540,540,1,'px']]
const blur=['blur','Motion blur',0,50,1,'ms']
const phases=[['delay','Start',0,10,.05],['duration','Move',.25,30,.05],['hold','Hold',0,15,.05]]
const fields=[...framingFields,blur,...phases]
export {framingFields,blur,phases}

export function readZoom(){
 const z={...zoomDefaults}
 try{
  const saved=JSON.parse(localStorage.getItem(zoomKey))
  if(saved){
   for(const [id,,min,max] of fields){
    if(Number.isFinite(saved[id])&&saved[id]>=min&&saved[id]<=max)z[id]=saved[id]
   }
   if(['sine','quart','linear'].includes(saved.easing))z.easing=saved.easing
   if([-1,0,1].includes(saved.side))z.side=saved.side
  }
 }catch{}
 return z
}
