import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Line3,PerspectiveCamera,Scene} from 'three'
import {Combat,patrols} from '../src/combat.js'
import {Flight} from '../src/flight.js'
import {Grapples} from '../src/grapples.js'
import {v} from '../src/math.js'
import {Pilot} from '../src/pilot.js'
import {Instruments} from '../src/view.js'
import {World} from '../src/world.js'

const step=1/120
function rig(flow=true){
  const scene=new Scene(),world=new World(),pilot=new Pilot(scene)
  const cam=new PerspectiveCamera(67,16/9,.06,900)
  const settings={flow,markers:true,reticles:false,motion:true,pull:1.65,grappleSpeed:180}
  const f=new Flight(world,settings,{event(){}},cam)
  const graphics=new Grapples(scene)
  f.onHookContact=(h,releasing)=>graphics.contact(h,releasing)
  function move(pos){
    f.pos.copy(pos)
    f.pitch=0
    f.basis()
    pilot.root.position.copy(pos)
    cam.position.copy(pos).add(v(0,2.29,4.65))
    cam.updateMatrixWorld()
  }
  move(v(0,15,0))
  f.grounded=false
  function advance(n){
    for(let i=0;i<n;i++)f.cables(step,false)
  }
  const paint=(dt=1/60)=>graphics.update(f,pilot,cam,dt)
  return {f,scene,world,cam,pilot,graphics,move,advance,paint}
}

function points(reel){
  const g=reel.line.geometry,p=g.attributes.position
  assert.ok(p.array.every(Number.isFinite))
  return Array.from({length:g.drawRange.count/6+1},(_,i)=>
    v().fromBufferAttribute(p,i*2).lerp(v().fromBufferAttribute(p,i*2+1),.5))
}
function amplitude(reel){
  const path=points(reel),axis=new Line3(path[0],path.at(-1))
  return Math.max(...path.map(p=>p.distanceTo(axis.closestPointToPoint(p,true,v()))))
}
function connected(reel,h,port){
  assert.ok(reel.head.visible&&reel.line.visible)
  assert.ok(reel.head.position.equals(h.tip))
  const path=points(reel)
  assert.ok(path[0].distanceTo(port.getWorldPosition(v()))<1e-5)
  const socket=reel.head.localToWorld(v(0,0,-.65))
  assert.ok(path.at(-1).distanceTo(socket)<1e-5)
}

test('both cables uncoil from their own ports, tighten on contact and reverse independently',()=>{
  const {f,world,pilot,graphics,advance,paint}=rig()
  const [a,b]=graphics.reels
  world.add(0,-46,100,2,50)
  f.keys.add('KeyQ');f.keys.add('KeyE')
  advance(12);paint()
  for(const [i,reel] of graphics.reels.entries()){
    connected(reel,f.hooks[i],pilot.ports[i])
    assert.ok(amplitude(reel)>.2)
    assert.ok(reel.phase<0)
  }
  assert.equal(graphics.bursts.cursor,0)
  advance(48);paint(.25)
  assert.ok(f.hooks.every(h=>h.caught))
  assert.ok(a.head.morphTargetInfluences[0]>.99)
  assert.ok(amplitude(a)<.05)
  const phase=a.phase
  f.keys.delete('KeyQ')
  advance(3);paint(.04)
  assert.ok(a.phase>phase&&amplitude(a)>.15)
  assert.ok(a.head.morphTargetInfluences[0]<.2)
  assert.ok(b.head.morphTargetInfluences[0]>.99)
  connected(a,f.hooks[0],pilot.ports[0])
  advance(40);paint()
  assert.ok(!a.head.visible&&!a.line.visible)
  connected(b,f.hooks[1],pilot.ports[1])
})

test('catches and releases between paints each burst once at the original contact in either mode',()=>{
  for(const flow of [false,true]){
    const {f,world,graphics,advance,paint}=rig(flow)
    const {bursts}=graphics
    world.add(0,-37,80,2,50)
    f.keys.add('KeyQ');f.keys.add('KeyE')
    advance(30)
    assert.ok(f.hooks.every(h=>h.caught))
    const tips=f.hooks.map(h=>h.tip.clone())
    f.keys.delete('KeyQ')
    advance(1)
    f.consume(f.gas)
    advance(4);paint()
    assert.equal(bursts.cursor,4)
    for(let i=0;i<4;i++){
      const mesh=bursts.pool[i],{origin,release}=mesh.material.uniforms
      assert.ok(mesh.visible)
      assert.equal(release.value,Number(i>=2))
      assert.ok(origin.value.distanceTo(tips[i%2])<.1)
      assert.ok(origin.value.distanceTo(f.hooks[i%2].tip)>4)
    }
    assert.ok(bursts.mist.mesh.visible)
    paint(.5)
    assert.ok(!bursts.mist.mesh.visible&&bursts.pool.every(m=>!m.visible))
  }
})

test('cancelling before contact produces no impact, and reduced motion keeps the physical gear',()=>{
  const {f,world,graphics,advance,paint,pilot}=rig()
  world.add(0,-40,80,2,50)
  f.keys.add('KeyQ')
  advance(3);paint()
  f.keys.clear()
  advance(5);paint()
  assert.equal(graphics.bursts.cursor,0)
  f.settings.motion=false
  f.keys.add('KeyQ')
  advance(30);paint()
  connected(graphics.reels[0],f.hooks[0],pilot.ports[0])
  assert.ok(amplitude(graphics.reels[0])<1e-5)
  assert.ok(graphics.bursts.pool.every(m=>!m.visible))
  graphics.reset()
  assert.ok(graphics.reels.every(r=>!r.line.visible&&!r.head.visible))
})

test('an edge stays on the rendered line during a roof hold and a return around the lip',()=>{
  const {f,world,pilot,graphics,move,advance,paint}=rig()
  move(v(8,11.95,0))
  const h=f.hooks[0],reel=graphics.reels[0]
  h.target=world.add(0,0,10,10,10)
  h.preview.set(0,10,0)
  f.keys.add('KeyQ')
  f.fire(h,true)
  advance(8)
  move(v(8,4.95,0))
  for(const returning of [false,true]){
    if(returning)f.keys.clear()
    advance(1);paint()
    assert.equal(h.returning,returning)
    assert.ok(h.rope.edge)
    connected(reel,h,pilot.ports[0])
    assert.ok(points(reel).at(-2).distanceTo(h.rope.bend)<1e-6)
  }
})

test('hiding reticles preserves aimed grapples and strikes, and hooks turn with moving anchors',()=>{
  const {f,cam,graphics,pilot,move,paint,advance}=rig()
  const combat=f.combat=new Combat([{...patrols[0],x:0,z:-40}])
  const t=combat.titans[0]
  t.yaw=Math.PI
  t.body.pose(t,v(),0)
  move(t.body.nape.clone().add(v(0,-2.29,35)))
  f.settings.titans=f.settings.assist=true
  const calls=[]
  const ctx=new Proxy({},{get:(_,key)=>(...args)=>calls.push([key,...args])})
  const hud=new Instruments({getContext:()=>ctx})
  hud.w=1440;hud.h=810
  const draw=()=>{
    calls.length=0
    hud.draw(f,cam,pilot,0,step,combat)
  }
  f.acquire(f.hooks[0])
  assert.ok(f.hooks[0].napeAim)
  f.settings.reticles=true
  draw()
  assert.ok(calls.some(([key,text])=>key==='fillText'&&text==='STRIKE'))
  assert.ok(calls.some(([key])=>key==='arc'))
  f.settings.reticles=false
  f.keys.add('KeyQ')
  advance(26);paint()
  const h=f.hooks[0],reel=graphics.reels[0]
  assert.ok(h.caught&&h.node)
  connected(reel,h,pilot.ports[0])
  draw()
  assert.ok(!calls.some(([key,text])=>['strokeRect','arc','stroke'].includes(key)||text==='STRIKE'))
  assert.ok(!calls.some(([key,text])=>key==='fillText'&&text===t.kind.toUpperCase()))
  const old=reel.head.quaternion.clone()
  t.yaw+=.35
  t.body.pose(t,f.pos,.1)
  advance(1);paint()
  connected(reel,h,pilot.ports[0])
  assert.ok(old.angleTo(reel.head.quaternion)>.15)
  cam.lookAt(t.body.nape)
  cam.updateMatrixWorld()
  combat.pressSlash(f)
  assert.ok(combat.dash?.t===t&&h.returning)
})
