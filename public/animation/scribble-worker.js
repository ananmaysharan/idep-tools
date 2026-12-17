// Bakes Transition's ink away from the page, so opening the tab never stalls.
import {track} from './circle.js'
import {bakeInk} from './scribble-ink.js'

self.onmessage=({data:{id,points,style,stops,tileLength,start}})=>{
 const tiles=bakeInk(track(points),style,stops,3,tileLength,start)
 self.postMessage({id,tiles},tiles.filter(t=>t.canvas).map(t=>t.canvas))
}
