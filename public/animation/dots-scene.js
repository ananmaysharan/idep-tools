import {key as linesKey} from './line-scene.js'
import {focusKey,focusSource,fitFocus,focusRenderer} from './cone-focus.js?v=cone-7'
import {runtime} from './cone-render.js?v=cone-7'
import {dotDefaults,validShots} from './dots-render.js?v=dots-11'

export const dotsKey='idep.dotFlights.v6'
export const backdropKeys=[linesKey,focusKey,'idep-tools.zoom.v3']

// Dots and Future read the same take, including any edited landings.
export function readShots(){
 try{
  const saved=JSON.parse(localStorage.getItem(dotsKey))
  if(validShots(saved,true))return saved
 }catch{}
 return dotDefaults()
}

export async function dotsSource(){
 const readFocus=await focusSource()
 return ()=>{
  const {scene,outline,layers,warning}=readFocus()
  fitFocus(outline)
  // Freeze Cone once so scrubbing and editing only redraw the dots.
  function coneFrame(transparent=false){
   const plate=new OffscreenCanvas(1920,1080).getContext('2d')
   focusRenderer(layers,outline,transparent)(plate,runtime(outline))
   return plate.getImageData(0,0,1920,1080)
  }
  return {scene,outline,warning,coneFrame,base:coneFrame()}
 }
}
