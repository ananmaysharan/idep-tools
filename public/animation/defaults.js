// Set as default keeps a tab's current settings in this browser, and Reset
// returns to them instead of the built-in values.
const name=key=>key+'.default'
export function savedDefault(key){
 try{return JSON.parse(localStorage.getItem(name(key)))}catch{return null}
}
export const defaultButton='<button type="button" id="setDefault" aria-live="polite">Set as default</button>'
export function setDefault(key,value){
 const button=document.getElementById('setDefault')
 let timer
 button.onclick=()=>{
  try{localStorage.setItem(name(key),JSON.stringify(value()));button.textContent='Saved'}
  catch{button.textContent='Not saved'}
  clearTimeout(timer)
  timer=setTimeout(()=>button.textContent='Set as default',1600)
 }
}
