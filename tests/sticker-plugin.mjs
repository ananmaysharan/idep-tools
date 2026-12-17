import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'

const bundle = readFileSync(new URL('../plugin/code.js', import.meta.url), 'utf8')
const finish = {
  base: 86, color: '#29BEFF', grain: 0.66, shadow: 0.24, variation: 0.45,
  direction: 1.22, seed: 42, lightSeed: 1741,
}

function setup(editorType) {
  const page = { selection: [] }
  const first = {
    id: 'dot-1', name: 'Dot 1 · #29BEFF', type: 'RECTANGLE',
    width: 106, height: 106, opacity: 0.6, relativeTransform: [[0, -1, 220], [1, 0, 100]],
    fills: [{type: 'IMAGE', imageHash: 'original', scaleMode: 'FILL'}],
    resizeWithoutConstraints(w, h) { this.width = w; this.height = h },
    getSharedPluginData(namespace, key) { return this[namespace + key] || '' },
    setSharedPluginData(namespace, key, data) { this[namespace + key] = data },
  }
  const other = { ...first, id: 'dot-2' }
  const ui = { postMessage(message) { this.last = message } }
  let selectionChanged
  const figma = {
    editorType, currentPage: page, ui, commitUndo() {}, showUI() {},
    createImage() { return {hash: 'new'} },
    on(event, callback) { if (event === 'selectionchange') selectionChanged = callback },
  }
  runInNewContext(bundle, { figma, __html__: '' })
  return {
    first, other,
    select(...nodes) {
      page.selection = nodes
      selectionChanged()
      return ui.last.selected
    },
    resize(info, diameter) {
      ui.onmessage({ type:'resize', id:info.id, hash:info.hash, diameter, finish, png:new Uint8Array([1]) })
      return ui.last
    },
  }
}

for (const app of ['figma', 'slides']) {
  test(app + ' resizes a rotated legacy dot around its center and saves the finish', () => {
    const {first, select, resize} = setup(app)
    const old = select(first)
    assert.equal(old.diameter, 86)
    assert.equal(old.finish, null)
    const {selected} = resize(old, 172)
    assert.equal(selected.diameter, 172)
    assert.equal(first.width, 212)
    assert.equal(first.height, 212)
    assert.equal(first.opacity, 0.6)
    assert.equal(first.fills[0].imageHash, 'new')
    assert.equal(JSON.stringify(first.relativeTransform), '[[0,-1,273],[1,0,47]]')
    first.name = 'Renamed'
    assert.deepEqual(structuredClone(select(first).finish), finish)
  })

  test(app + ' rejects stale selections and invalid diameters without changing layers', () => {
    const {first, other, select, resize} = setup(app)
    const old = select(first)
    assert.equal(resize(old, 1921).type, 'error')
    assert.equal(select(first, other), null)
    select(other)
    assert.equal(resize(old, 172).type, 'error')
    assert.equal(other.width, 106)
    assert.equal(first.width, 106)
    other.locked = true
    assert.equal(select(other), null)
    other.locked = false
    other.name = 'Screenshot'
    assert.equal(select(other), null)
  })
}

// Run the bundled rasterizer with an in-memory pixel buffer instead of a DOM.
const ui = readFileSync(new URL('../plugin/ui.html', import.meta.url), 'utf8')
const source = ui.slice(ui.indexOf('function grainRandom'), ui.indexOf('function update()'))
const draw = Function('$', source + ';return draw')(() => ({selectedIndex:0, style:{setProperty(){}}}))
function measure(diameter, settings = {}) {
  let pixels
  const ctx = {
    createImageData(w, h) { return {data: new Uint8ClampedArray(w * h * 4)} },
    putImageData(img) { pixels = img.data },
  }
  const canvas = { getContext: () => ctx }
  const job = draw(canvas, 2, true, { ...finish, direction: Math.PI/2, ...settings }, diameter)
  while (job.next().value === null) { /* yield between strips */ }
  const w = canvas.width
  const at = (x, y, channel) => pixels[4 * (y * w + x) + channel]
  const green = (x, y) =>
    (at(x,y,1) + at(x+1,y,1) + at(x,y+1,1) + at(x+1,y+1,1)) / 4
  // Neighboring display pixels after a 2x image is reduced to slide size.
  let sum = 0, n = 0
  for (let y=w/2-40; y<w/2+40; y+=2)
    for (let x=w/2-40; x<w/2+40; x+=2) {
      sum += (green(x,y) - green(x+2,y)) ** 2
      n++
    }
  let extent = 0, bottom = 0, top = 0
  for (let i=w/2+diameter; i<w; i++) {
    const alpha = at(w/2, i, 3)
    if (alpha > 3) extent = (i+1-w/2-diameter)/2
    bottom += alpha
    top += at(w/2,w-1-i,3)
  }
  return {detail: Math.sqrt(sum/n), extent, bottom, top}
}

test('a large sticker retains fine texture and a narrow contact shadow', () => {
  const small = measure(86), large = measure(516)
  assert.ok(large.detail > 4 && large.detail > small.detail * .8)
  assert.ok(large.extent >= 1 && large.extent <= 4)
  assert.equal(measure(86, {grain:0}).detail, 0)
})

test('shadow strength and direction affect the side in contact with paper', () => {
  const normal = measure(86), strong = measure(86, {shadow:.8})
  const flipped = measure(86, {direction:3*Math.PI/2})
  assert.ok(normal.bottom > normal.top)
  assert.ok(flipped.top > flipped.bottom)
  assert.ok(strong.bottom > normal.bottom)
  assert.ok(measure(86, {shadow:0}).bottom < normal.bottom)
})

const { punch, cornerOrigin, grainRandom } = Function(source + ';return {punch,cornerOrigin,grainRandom}')()
function sheet(dots, opacity=1, options={}) {
  const frame = {width:200, height:120, data:new Uint8ClampedArray(200*120*4)}
  punch(frame, 1, dots, '#EFEDE8', opacity, {...finish,...options}, 42)
  return (x,y) => Array.from(frame.data.slice(4*(200*y+x),4*(200*y+x+1)))
}

test('cutouts keep the exact stock color and clear the entire overlap', () => {
  const at = sheet([{x:60,y:60},{x:130,y:60}])
  assert.deepEqual(at(0,0),[239,237,232,255])
  for(let x=60;x<=130;x++)assert.equal(at(x,60)[3],0)
  const half = sheet([{x:60,y:60}],.5)
  assert.equal(half(0,0)[3],128)
  assert.equal(half(60,60)[3],0)
})

test('cutout shadows stay inside the rim, on the side opposite sticker shadows', () => {
  const edge = direction=>sheet([{x:60,y:60}],1,{direction,variation:0,shadow:.9,grain:0})
  const down=edge(Math.PI/2), up=edge(Math.PI*1.5)
  assert.ok(down(60,18)[3]>down(60,101)[3])
  assert.ok(up(60,18)[3]<up(60,101)[3])
  assert.equal(down(60,22)[3],0)
  assert.deepEqual(down(60,16),[239,237,232,255])
})

test('a corner distribution mirrors the same pattern and leaves neutral placement alone',()=>{
  assert.equal(cornerOrigin(''),undefined)
  const a=grainRandom(11),b=grainRandom(11)
  let sum=0
  for(let i=0;i<100;i++){
    const [x,y]=cornerOrigin('top-left')(a)
    assert.deepEqual(cornerOrigin('bottom-right')(b),[1-x,1-y])
    sum+=x+y
  }
  assert.ok(sum/100<.5)
})

test('one full-slide cutout PNG goes above the selected photo and below the title',()=>{
  const photo={type:'RECTANGLE',width:1920,height:1080,x:0,y:0,rotation:0}
  const title={type:'TEXT'}
  const slide=photo.parent={type:'SLIDE',children:[photo,title],insertChild(i,n){this.children.splice(i,0,n)}}
  const page={focusedSlide:slide,selection:[photo]}
  const ui={postMessage(m){this.last=m}}
  const figma={editorType:'slides',currentPage:page,ui,showUI(){},on(){},commitUndo(){},
    createRectangle(){return {resize(width,height){Object.assign(this,{width,height})}}},
    createImage(){return {hash:'cutout-image'}}}
  runInNewContext(bundle,{figma,__html__:''})
  const msg={type:'cutouts',width:1920,height:1080,color:'#EFEDE8',png:new Uint8Array([1])}
  ui.onmessage({...msg,width:1600})
  assert.equal(ui.last.type,'error')
  assert.equal(slide.children.length,2)
  ui.onmessage(msg)
  assert.equal(ui.last.type,'cutoutPlaced')
  const layer=page.selection[0]
  assert.deepEqual(slide.children,[photo,layer,title])
  assert.deepEqual([layer.x,layer.y,layer.width,layer.height],[0,0,1920,1080])
  assert.equal(layer.fills[0].imageHash,'cutout-image')
})
