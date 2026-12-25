import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {Exhaust} from '../src/exhaust.js'
import {FrameGrab,StrikeLens} from '../src/lens.js'
import {Pilot} from '../src/pilot.js'
import {BloodSpray} from '../src/blood.js'
import {Splatters} from '../src/splatters.js'
import {turbulence} from '../src/particles.js'
import {World} from '../src/world.js'
import {v} from '../src/math.js'

function camera(){
  const cam=new T.PerspectiveCamera(70,16/9,.06,900)
  cam.position.set(0,2,5)
  cam.updateMatrixWorld()
  return cam
}

test('the two plumes start at the rear nozzles, follow a dive and shed independent vapor',()=>{
  const scene=new T.Scene(),pilot=new Pilot(scene),cam=camera()
  const jets=new Exhaust(scene),combat={}
  const f={settings:{motion:true},boosting:true,right:v(1,0,0),boostDirection:v(0,.8,-.6)}
  const step=(dt=1/60,distort=true)=>jets.update(f,pilot,cam,combat,1,dt,distort)
  step()
  assert.ok(jets.flame.visible&&jets.heat.visible&&jets.mist.mesh.visible)
  const p=jets.vertices,half=p.count/2
  const middle=i=>v().fromBufferAttribute(p,i).lerp(v().fromBufferAttribute(p,i+1),.5)
  for(let j=0;j<2;j++){
    const start=middle(j*half),end=middle((j+1)*half-2)
    assert.ok(start.distanceTo(pilot.nozzles[j].getWorldPosition(v()))<1e-6)
    assert.ok(start.distanceTo(pilot.ports[j].getWorldPosition(v()))>.2)
    assert.ok(end.y<start.y)
  }
  const origin=jets.mist.particles[0].pos.clone()
  pilot.root.position.x+=1
  step()
  assert.deepEqual(jets.mist.particles[0].pos,origin)
  f.diving=true
  step(.016,false)
  assert.ok(middle(half-2).y>middle(0).y)
  assert.ok(!jets.heat.visible&&jets.flame.visible)
  f.diving=false
  combat.dash={}
  step()
  assert.ok(!jets.heat.visible&&jets.uniforms.dash.value===1)
  assert.ok(p.array.every(Number.isFinite))
  f.boosting=false
  combat.dash=null
  step()
  assert.ok(!jets.flame.visible&&jets.mist.mesh.visible)
  step(.55)
  assert.equal(jets.mist.mesh.visible,false)
  f.boosting=true
  step()
  f.settings.motion=false
  step()
  assert.ok(!jets.flame.visible&&!jets.heat.visible&&!jets.mist.mesh.visible)
})

test('cropped heat copies stay inside the drawing buffer and reuse storage until resize',()=>{
  let w=1600,h=900
  const grab=new FrameGrab()
  const renderer={
    getDrawingBufferSize:size=>size.set(w,h),
    copyFramebufferToTexture:({image},offset)=>{
      assert.ok(offset.x>=0&&offset.y>=0)
      assert.ok(offset.x+image.width<=w&&offset.y+image.height<=h)
    }
  }
  grab.copy(renderer,v(-3,1))
  const texture=grab.map.value
  assert.ok(texture.image.width<w&&texture.image.height<h)
  let disposed=false
  texture.addEventListener('dispose',()=>{disposed=true})
  grab.copy(renderer,v(3,-1))
  assert.equal(grab.map.value,texture)
  assert.ok(!disposed)
  w=331;h=701
  grab.copy(renderer,v(.8,.2))
  assert.ok(disposed)
  assert.equal(grab.map.value.image.width,w)
  grab.dispose()
  assert.equal(grab.map.value,null)
})

test('lens centers on the moving mark and copies once per rush or impact frame only',()=>{
  const lens=new StrikeLens(),cam=camera(),point=v(.1,.5,-10)
  let copies=0,passes=0
  const renderer={
    getDrawingBufferSize:s=>s.set(1600,900),autoClear:true,
    copyFramebufferToTexture:()=>copies++,
    render(){passes++;assert.equal(this.autoClear,false)}
  }
  const draw=state=>lens.draw(renderer,cam,state)
  draw({})
  draw({slash:{point,hitAge:.01}})
  draw({slash:{boosted:true,point:null}})
  draw({slash:{boosted:true,point:v(0,0,6),hitAge:0}})
  assert.equal(copies,0)
  const dash={mark:{point},age:.08,remaining:14}
  for(const dx of [-1,2]){
    point.x=dx
    draw({dash})
    const projected=point.clone().project(cam)
    assert.ok(lens.uniforms.focus.value.distanceTo(new T.Vector2(.5+.5*projected.x,.5+.5*projected.y))<1e-6)
    assert.ok(lens.uniforms.rush.value>0&&renderer.autoClear)
  }
  draw({slash:{boosted:true,point,hitAge:.08}})
  assert.ok(lens.uniforms.impact.value>0&&lens.uniforms.rush.value===0)
  draw({slash:{boosted:true,point,hitAge:.25}})
  assert.equal(copies,3)
  assert.equal(passes,copies)
  renderer.render=()=>{throw Error('render failed')}
  assert.throws(()=>draw({dash}),/render failed/)
  assert.equal(renderer.autoClear,true)
})

test('splatter sticks to pitched roofs, walls and pavement and has a fixed lifetime and capacity',()=>{
  const world=new World(),marks=new Splatters(new T.Scene(),turbulence())
  world.add(0,0,10,8,6,3)
  assert.ok(!marks.land(world,v(1,15,0),v(1,11,0),.1))
  assert.ok(marks.land(world,v(1,11,0),v(1,2,0),.1))
  assert.ok(marks.land(world,v(-7,3,0),v(2,3,0),.1))
  assert.ok(marks.land(world,v(7,1,1),v(7,-1,2),.1))
  marks.update(0)
  const {mesh}=marks,m=new T.Matrix4()
  assert.equal(mesh.count,3)
  for(const [i,n] of [v(.6,1,0).normalize(),v(-1,0,0),v(0,1,0)].entries()){
    mesh.getMatrixAt(i,m)
    assert.ok(v().setFromMatrixColumn(m,2).distanceTo(n)<1e-5)
    assert.ok(Math.abs(v().setFromMatrixColumn(m,0).dot(n))<1e-5)
    assert.ok(m.determinant()>0)
  }
  for(let i=0;i<120;i++)marks.land(world,v(10,3,i),v(10,0,i),.1)
  marks.update(0)
  assert.equal(mesh.count,96)
  marks.update(6)
  assert.ok(!mesh.visible&&mesh.count===0)
})

test('one cut emits once, pauses with the world, suppresses sparks with motion off and clears on restart',()=>{
  const scene=new T.Scene(),blood=new BloodSpray(scene),world=new World()
  const node=new T.Object3D()
  const point=v(0,1,0)
  const cut={point,local:point.clone(),hitAge:.035,style:1,normal:v(0,0,1),direction:v(0,0,-1),
    mark:{node,radius:.4}}
  const combat={slash:cut,titans:[]}
  blood.update(combat,.04,world)
  const {mist,impact,splatters}=blood
  assert.ok(impact.sparks.visible&&impact.sheets.visible&&mist.mesh.visible)
  const count=mist.cursor
  const previous=mist.mesh.geometry.attributes.centerSize.array.slice()
  blood.update(combat,0,world,false)
  assert.equal(impact.sparks.visible,false)
  assert.equal(mist.cursor,count)
  assert.deepEqual(mist.mesh.geometry.attributes.centerSize.array,previous)
  assert.equal(blood.bursts.length,1)
  cut.hitAge+=.45
  blood.update(combat,.45,world)
  assert.ok(!impact.sheets.visible&&splatters.mesh.visible)
  blood.update({titans:[]},0,world)
  assert.ok(!splatters.mesh.visible&&!blood.mesh.visible&&!mist.mesh.visible)
})
