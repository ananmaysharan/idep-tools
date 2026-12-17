export const defaults=[
 ['Produce','Refine','Complete','Polish','Demo'],
 ['Probe','Draft','Sketch','Share','Mock','Demo','Storyboard','Compare'],
 ['Synthesize','Filter','Collage','Moodboard','Converse','Talk','Outline','Map'],
 ['Reflect','Collect','Archive','Annotate','Ponder'],
 ['Absorb','Read','Interview','Experience','Observe','Consume','Watch']
]

// Text morph saves its settings here; the Zoom shot reads the same blocks.
export const textStoreKey='idep-tools.textmorph'
export function savedText(){
 try{
  const saved=JSON.parse(localStorage.getItem(textStoreKey))
  // Older Text morph settings override the defaults in both shots.
  const produce=saved?.blocks?.[0]
  if(Array.isArray(produce?.words)){
   produce.words=produce.words.map(w=>typeof w==='string'&&/^(demon|demonstrate)$/i.test(w.trim())?'Demo':w)
  }
  if(saved&&typeof saved==='object')return saved
 }catch{}
 return null
}
// The five blocks as [heading, ...words], from Text morph when it has them.
export function currentBlocks(){
 const blocks=savedText()?.blocks
 if(!Array.isArray(blocks)||blocks.length!==defaults.length)return defaults
 return blocks.map((b,i)=>{
  const heading=typeof b?.heading==='string'?b.heading:defaults[i][0]
  const words=Array.isArray(b?.words)?b.words.filter(w=>typeof w==='string'&&w.trim()):[]
  return [heading,...(words.length?words:defaults[i].slice(1))]
 })
}

// Each block's heading, at the weight of the word Zoom starts on.
export const headingStyle={weight:500}
// The changing word under each heading: a little smaller than the heading,
// light and grey, and tucked close beneath it. gap is the distance between
// the two lines' centres, as a share of the heading size.
export const wordStyle={scale:.9,color:'#8a8a8a',weight:300,gap:1.12}

// Type, timing and effect, as set in Text morph. Zoom draws the blocks with
// the same values. Sizes are in slide pixels, durations in seconds.
export const textDefaults={fontSize:36,leading:140,tracking:-1,hold:1.2,morph:.35,blurPx:2,speed:1,effects:['blur']}
export function textSettings(){
 const saved=savedText()??{}
 const pick=k=>Number.isFinite(saved[k])?saved[k]:textDefaults[k]
 const speed=Math.max(.05,pick('speed'))
 const effects=Array.isArray(saved.effects)?saved.effects.filter(e=>['blur','mask','roll'].includes(e)):textDefaults.effects
 return {
  size:pick('fontSize'),leading:pick('leading')/100,tracking:pick('tracking')/100,
  // A word holds, then morphs; Speed scales both, as in Text morph.
  cycle:(pick('hold')+pick('morph'))/speed,
  morph:pick('morph')/speed/(effects.includes('mask')?1.25:1),
  blur:pick('blurPx'),effects
 }
}
