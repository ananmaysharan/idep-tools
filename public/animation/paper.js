import {project} from './camera.js'

// A plain white sheet on the desk. It travels with the type and ink,
// including during a manual camera move.
export function paper(element){
 const sheet=element.firstElementChild
 return (s,position,view,ratio)=>{
  sheet.style.transform=project(view,ratio,1)
 }
}
